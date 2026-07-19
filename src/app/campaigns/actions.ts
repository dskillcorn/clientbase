"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { enrollCampaign, processDue, stopSequence } from "@/lib/sequence";

// Create a multi-step sequence. The form posts parallel arrays:
// step_subject[], step_body[], step_delay[] (step 1 delay is always 0).
export async function createCampaignAction(formData: FormData): Promise<void> {
  const name = String(formData.get("name") ?? "").trim();
  const whitepaperUrl = String(formData.get("whitepaperUrl") ?? "").trim();
  const subjects = formData.getAll("step_subject").map((v) => String(v).trim());
  const bodies = formData.getAll("step_body").map((v) => String(v).trim());
  const delays = formData.getAll("step_delay").map((v) => Number(v) || 0);
  if (!name || !whitepaperUrl || !subjects[0] || !bodies[0]) throw new Error("Name, whitepaper URL, and at least one step are required");

  const { data: c, error } = await supabase
    .from("campaigns")
    .insert({ name, whitepaper_url: whitepaperUrl, subject: subjects[0], body_html: bodies[0] })
    .select("id")
    .single();
  if (error) throw new Error(error.message);

  const steps = subjects
    .map((subject, i) => ({
      campaign_id: c.id,
      step_no: i + 1,
      delay_days: i === 0 ? 0 : Math.max(0, delays[i] || 0),
      subject,
      body_html: bodies[i] ?? "",
    }))
    .filter((s) => s.subject && s.body_html);
  await supabase.from("campaign_steps").insert(steps);

  revalidatePath("/campaigns");
  redirect(`/campaigns/${c.id}`);
}

// Enrol every eligible lead — step 1 fires on the next runner pass.
export async function enrollAction(campaignId: string): Promise<void> {
  await enrollCampaign(campaignId);
  revalidatePath(`/campaigns/${campaignId}`);
  revalidatePath("/");
}

// Manually kick the runner (also runs on the cron). Sends whatever is due now.
export async function runNowAction(campaignId: string): Promise<void> {
  await processDue(50);
  revalidatePath(`/campaigns/${campaignId}`);
  revalidatePath("/");
}

// Someone replied — stop their follow-ups and mark them replied.
export async function markRepliedAction(outreachId: string, campaignId: string): Promise<void> {
  const { data: o } = await supabase
    .from("outreach")
    .update({ replied_at: new Date().toISOString() })
    .eq("id", outreachId)
    .select("lead_id")
    .single();
  await stopSequence(outreachId, "replied");
  await supabase.from("events").insert({ outreach_id: outreachId, kind: "replied" });
  if (o) await supabase.from("leads").update({ status: "replied" }).eq("id", o.lead_id);
  revalidatePath(`/campaigns/${campaignId}`);
  revalidatePath("/");
}
