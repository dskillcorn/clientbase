import { supabase } from "@/lib/supabase";
import { stopSequence } from "@/lib/sequence";

// Resend webhook: delivery + bounce + complaint, correlated to the specific SEND
// (a sequence lead has several) by resend_id, then bubbled up to the enrolment.
// Configure in Resend → Webhooks → {APP_URL}/api/webhooks/resend with events
// email.delivered, email.bounced, email.complained.
export async function POST(req: Request) {
  let payload: { type?: string; data?: { email_id?: string; to?: string[] } } = {};
  try {
    payload = await req.json();
  } catch {
    return Response.json({ ok: false }, { status: 400 });
  }

  const type = payload.type ?? "";
  const resendId = payload.data?.email_id;
  if (!resendId) return Response.json({ ok: true });

  const { data: send } = await supabase
    .from("sends")
    .select("id, outreach_id, delivered_at")
    .eq("resend_id", resendId)
    .maybeSingle();
  if (!send) return Response.json({ ok: true });

  const now = new Date().toISOString();

  if (type === "email.delivered" && !send.delivered_at) {
    await supabase.from("sends").update({ delivered_at: now }).eq("id", send.id);
    const { data: o } = await supabase
      .from("outreach")
      .select("lead_id, delivered_at")
      .eq("id", send.outreach_id)
      .maybeSingle();
    if (o && !o.delivered_at) {
      await supabase.from("outreach").update({ delivered_at: now }).eq("id", send.outreach_id);
      await supabase.from("events").insert({ outreach_id: send.outreach_id, kind: "delivered" });
      await supabase.from("leads").update({ status: "delivered" }).eq("id", o.lead_id).eq("status", "sent");
    }
  }

  if (type === "email.bounced" || type === "email.complained") {
    await supabase.from("sends").update({ bounced_at: now }).eq("id", send.id);
    await supabase.from("outreach").update({ bounced_at: now }).eq("id", send.outreach_id);
    await stopSequence(send.outreach_id, "bounced"); // no more follow-ups to a dead address
    await supabase.from("events").insert({ outreach_id: send.outreach_id, kind: "bounced", meta: { type } });

    const { data: o } = await supabase.from("outreach").select("lead_id").eq("id", send.outreach_id).maybeSingle();
    if (o) await supabase.from("leads").update({ status: "bounced" }).eq("id", o.lead_id);

    const email = payload.data?.to?.[0];
    if (email) await supabase.from("suppressions").upsert({ email, reason: type }, { onConflict: "email" });
  }

  return Response.json({ ok: true });
}
