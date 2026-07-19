import { supabase } from "@/lib/supabase";
import { composeHtml, sendOutreach } from "@/lib/email";

// The heart of the drip engine. Two entry points:
//   enrollCampaign()  — put eligible leads into the sequence (fires step 1 on next run)
//   processDue()      — send whatever is due right now (called by /api/cron/run)
// A sequence auto-stops when the lead replies, unsubscribes, or bounces.

const STOP = ["replied", "unsubscribed", "bounced"];

// Add every emailable, un-suppressed, not-yet-enrolled lead to this campaign.
export async function enrollCampaign(campaignId: string): Promise<number> {
  const { data: sup } = await supabase.from("suppressions").select("email");
  const suppressed = new Set((sup ?? []).map((s) => s.email));

  const { data: existing } = await supabase.from("outreach").select("lead_id").eq("campaign_id", campaignId);
  const enrolled = new Set((existing ?? []).map((o) => o.lead_id));

  const { data: leads } = await supabase
    .from("leads")
    .select("id, email, status")
    .not("email", "is", null)
    .not("status", "in", '("unsubscribed","bounced","won","lost")');

  const rows = (leads ?? [])
    .filter((l) => l.email && !suppressed.has(l.email) && !enrolled.has(l.id))
    .map((l) => ({
      campaign_id: campaignId,
      lead_id: l.id,
      current_step: 0,
      seq_status: "active",
      next_send_at: new Date().toISOString(), // due immediately; the runner sends step 1
    }));

  if (rows.length === 0) return 0;
  // insert in chunks to stay well within row limits
  for (let i = 0; i < rows.length; i += 500) {
    await supabase.from("outreach").insert(rows.slice(i, i + 500));
  }
  return rows.length;
}

type Step = { step_no: number; delay_days: number; subject: string; body_html: string };

// Send all steps that are due now. Safe to call repeatedly (idempotent per due row).
// `limit` caps how many emails go out per invocation — the throttle that keeps a
// fresh sending domain healthy (start low, raise as you warm up).
export async function processDue(limit = 50): Promise<{ sent: number; completed: number }> {
  const nowIso = new Date().toISOString();

  const { data: due } = await supabase
    .from("outreach")
    .select("id, campaign_id, lead_id, current_step, lead:lead_id(company, email)")
    .eq("seq_status", "active")
    .not("next_send_at", "is", null)
    .lte("next_send_at", nowIso)
    .order("next_send_at", { ascending: true })
    .limit(limit);

  let sent = 0;
  let completed = 0;

  for (const o of due ?? []) {
    const lead = (o as unknown as { lead?: { company?: string; email?: string } }).lead;
    if (!lead?.email) continue;

    const nextNo = (o.current_step ?? 0) + 1;
    const { data: steps } = await supabase
      .from("campaign_steps")
      .select("step_no, delay_days, subject, body_html")
      .eq("campaign_id", o.campaign_id)
      .order("step_no", { ascending: true });
    const all = (steps ?? []) as Step[];
    const step = all.find((s) => s.step_no === nextNo);

    if (!step) {
      // no more steps — sequence finished
      await supabase.from("outreach").update({ seq_status: "completed", next_send_at: null }).eq("id", o.id);
      completed++;
      continue;
    }

    const html = composeHtml({ bodyHtml: step.body_html, company: lead.company ?? "there", outreachId: o.id });
    const { id: resendId, error } = await sendOutreach({ to: lead.email, subject: step.subject, html });
    if (error) {
      // leave it due; a later run retries. (A hard failure would need manual attention.)
      continue;
    }

    await supabase.from("sends").insert({ outreach_id: o.id, step_no: step.step_no, resend_id: resendId });
    await supabase.from("events").insert({ outreach_id: o.id, kind: "sent", meta: { step: step.step_no } });

    // Schedule the following step (if any), else complete after this send.
    const following = all.find((s) => s.step_no === nextNo + 1);
    if (following) {
      const when = new Date(Date.now() + following.delay_days * 86400_000).toISOString();
      await supabase.from("outreach").update({ current_step: step.step_no, next_send_at: when }).eq("id", o.id);
    } else {
      await supabase.from("outreach").update({ current_step: step.step_no, next_send_at: null, seq_status: "completed" }).eq("id", o.id);
    }

    // First touch moves the lead into the funnel (don't downgrade a warmer lead).
    if (step.step_no === 1) {
      await supabase.from("leads").update({ status: "sent" }).eq("id", o.lead_id).in("status", ["new", "queued"]);
    }

    sent++;
    await new Promise((r) => setTimeout(r, 600)); // ~1.6/sec, under Resend's default limit
  }

  // Heartbeat — records that the runner executed (even when nothing was due),
  // so the dashboard can tell "running" from "scheduler died".
  await supabase.from("runs").insert({ sent, completed });

  return { sent, completed };
}

// How many emails are waiting to go out right now (due step 1s + due follow-ups).
export async function dueCount(): Promise<number> {
  const { count } = await supabase
    .from("outreach")
    .select("*", { count: "exact", head: true })
    .eq("seq_status", "active")
    .not("next_send_at", "is", null)
    .lte("next_send_at", new Date().toISOString());
  return count ?? 0;
}

// Stop a lead's sequence — used on reply / unsubscribe / bounce.
export async function stopSequence(outreachId: string, reason: (typeof STOP)[number]): Promise<void> {
  await supabase.from("outreach").update({ seq_status: reason, next_send_at: null }).eq("id", outreachId);
}
