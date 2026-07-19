import { redirect } from "next/navigation";
import { supabase } from "@/lib/supabase";

// Tracked whitepaper link: stamps clicked (and implies opened — image blocking
// hides pixels but a click is undeniable), then redirects to the real whitepaper.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const { data: o } = await supabase
    .from("outreach")
    .select("id, lead_id, clicked_at, opened_at, campaign:campaign_id(whitepaper_url)")
    .eq("id", id)
    .maybeSingle();

  const url =
    (o as unknown as { campaign?: { whitepaper_url?: string } } | null)?.campaign?.whitepaper_url ??
    "https://workshopmax.app";

  if (o) {
    const now = new Date().toISOString();
    if (!o.clicked_at) {
      await supabase
        .from("outreach")
        .update({ clicked_at: now, ...(o.opened_at ? {} : { opened_at: now }) })
        .eq("id", id);
      await supabase.from("events").insert({ outreach_id: id, kind: "clicked" });
      await supabase
        .from("leads")
        .update({ status: "clicked" })
        .eq("id", o.lead_id)
        .in("status", ["sent", "delivered", "opened"]);
    }
  }

  redirect(url);
}
