import { supabase } from "@/lib/supabase";
import { enrollAction, runNowAction, markRepliedAction } from "../actions";

export const dynamic = "force-dynamic";

const SEQ_PILL: Record<string, string> = {
  active: "bg-blue-50 text-blue-700",
  completed: "bg-stone-100 text-stone-600",
  replied: "bg-green-50 text-green-700",
  unsubscribed: "bg-red-50 text-red-600",
  bounced: "bg-red-50 text-red-600",
};

export default async function CampaignDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const { data: campaign } = await supabase.from("campaigns").select("*").eq("id", id).single();
  if (!campaign) return <p className="text-stone-500">Sequence not found.</p>;

  const { data: steps } = await supabase
    .from("campaign_steps").select("step_no, delay_days, subject").eq("campaign_id", id).order("step_no");

  const { data: outreach } = await supabase
    .from("outreach")
    .select("id, current_step, seq_status, next_send_at, delivered_at, opened_at, clicked_at, replied_at, bounced_at, lead:lead_id(company, email)")
    .eq("campaign_id", id)
    .order("next_send_at", { ascending: true, nullsFirst: false });

  const rows = (outreach ?? []) as Array<{
    id: string; current_step: number; seq_status: string; next_send_at: string | null;
    delivered_at: string | null; opened_at: string | null; clicked_at: string | null;
    replied_at: string | null; bounced_at: string | null; lead: { company: string; email: string } | null;
  }>;

  const n = rows.length;
  const cnt = (f: (r: (typeof rows)[number]) => boolean) => rows.filter(f).length;

  // eligibility for enrolment
  const { data: sup } = await supabase.from("suppressions").select("email");
  const suppressed = new Set((sup ?? []).map((s) => s.email));
  const { data: allLeads } = await supabase
    .from("leads").select("id, email, status")
    .not("email", "is", null)
    .not("status", "in", '("unsubscribed","bounced","won","lost")');
  const enrolledIds = new Set(rows.map((r) => (r as unknown as { lead_id?: string }).lead_id));
  const { data: enrolledRows } = await supabase.from("outreach").select("lead_id").eq("campaign_id", id);
  (enrolledRows ?? []).forEach((o) => enrolledIds.add(o.lead_id));
  const eligible = (allLeads ?? []).filter((l) => l.email && !suppressed.has(l.email) && !enrolledIds.has(l.id)).length;

  const active = cnt((r) => r.seq_status === "active");
  const tick = (v: string | null) => (v ? "✓" : "·");

  return (
    <div className="space-y-8">
      <div className="flex items-end justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-bold">{campaign.name}</h1>
          <p className="text-sm text-stone-500 mt-1">{(steps ?? []).length}-step sequence · {n} enrolled · {active} still running</p>
        </div>
        <div className="flex gap-2">
          <form action={enrollAction.bind(null, id)}>
            <button className="rounded-lg bg-primary px-4 py-2.5 text-white text-sm font-semibold disabled:opacity-50" disabled={eligible === 0}>
              Enrol {eligible} lead{eligible === 1 ? "" : "s"}
            </button>
          </form>
          <form action={runNowAction.bind(null, id)}>
            <button className="rounded-lg border px-4 py-2.5 text-sm font-semibold hover:bg-stone-50">Run due now</button>
          </form>
        </div>
      </div>

      {/* sequence steps */}
      <div className="rounded-xl border bg-white p-4">
        <div className="text-xs font-semibold text-stone-500 mb-2">Sequence</div>
        <div className="flex flex-wrap gap-2 text-sm">
          {(steps ?? []).map((s) => (
            <span key={s.step_no} className="rounded-lg border px-3 py-1.5">
              <b>Step {s.step_no}</b>{s.step_no === 1 ? " · on enrol" : ` · +${s.delay_days}d`} — {s.subject}
            </span>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-3 md:grid-cols-6 gap-3">
        {[
          ["Enrolled", n],
          ["Delivered", cnt((r) => !!r.delivered_at)],
          ["Opened", cnt((r) => !!r.opened_at)],
          ["Clicked", cnt((r) => !!r.clicked_at)],
          ["Replied", cnt((r) => !!r.replied_at)],
          ["Bounced", cnt((r) => !!r.bounced_at)],
        ].map(([label, v]) => (
          <div key={label as string} className="rounded-xl border bg-white p-4">
            <div className="text-2xl font-bold text-primary">{v as number}</div>
            <div className="text-xs text-stone-500 mt-1">{label}</div>
          </div>
        ))}
      </div>

      <div className="rounded-xl border bg-white overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs text-stone-500">
              <th className="px-4 py-2.5">Lead</th>
              <th className="px-3 py-2.5">Sequence</th>
              <th className="px-3 py-2.5 text-center">Opened</th>
              <th className="px-3 py-2.5 text-center">Clicked</th>
              <th className="px-3 py-2.5">Next / status</th>
              <th className="px-3 py-2.5"></th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-stone-400">No one enrolled yet.</td></tr>
            )}
            {rows.map((r) => (
              <tr key={r.id} className={`border-b last:border-b-0 ${r.bounced_at ? "opacity-50" : ""}`}>
                <td className="px-4 py-2.5">
                  <div className="font-medium">{r.lead?.company ?? "—"}</div>
                  <div className="text-xs text-stone-500">{r.lead?.email}</div>
                </td>
                <td className="px-3 py-2.5">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${SEQ_PILL[r.seq_status] ?? SEQ_PILL.active}`}>
                    {r.seq_status} · step {r.current_step}/{(steps ?? []).length}
                  </span>
                </td>
                <td className="px-3 py-2.5 text-center">{tick(r.opened_at)}</td>
                <td className="px-3 py-2.5 text-center">{tick(r.clicked_at)}</td>
                <td className="px-3 py-2.5 text-xs text-stone-500">
                  {r.seq_status === "active" && r.next_send_at
                    ? `next ${new Date(r.next_send_at).toLocaleDateString("en-NZ")}`
                    : r.replied_at ? "replied" : r.bounced_at ? "bounced" : r.seq_status}
                </td>
                <td className="px-3 py-2.5 text-right">
                  {!r.replied_at && !r.bounced_at && (
                    <form action={markRepliedAction.bind(null, r.id, id)}>
                      <button className="rounded border px-2 py-1 text-xs hover:bg-stone-50">Mark replied</button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
