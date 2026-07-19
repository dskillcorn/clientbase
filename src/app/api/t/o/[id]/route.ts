import { supabase } from "@/lib/supabase";

// Open pixel: a 1x1 transparent GIF. First hit stamps opened_at and bumps the
// lead's funnel stage (never downgrades a further-along lead).
const GIF = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const { data: o } = await supabase.from("outreach").select("id, lead_id, opened_at").eq("id", id).maybeSingle();
  if (o && !o.opened_at) {
    await supabase.from("outreach").update({ opened_at: new Date().toISOString() }).eq("id", id);
    await supabase.from("events").insert({ outreach_id: id, kind: "opened" });
    // Only advance: sent/delivered -> opened
    await supabase.from("leads").update({ status: "opened" }).eq("id", o.lead_id).in("status", ["sent", "delivered"]);
  }

  return new Response(GIF, {
    headers: {
      "Content-Type": "image/gif",
      "Cache-Control": "no-store, no-cache, must-revalidate",
    },
  });
}
