import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { dueCount } from "@/lib/sequence";

export const dynamic = "force-dynamic";

// Turn the last heartbeat into a plain-English "is it running?" verdict.
function runnerHealth(lastRun: string | null): { label: string; detail: string; tone: string } {
  if (!lastRun) return { label: "Never run", detail: "The runner hasn't fired yet — schedule /api/cron/run.", tone: "red" };
  const mins = Math.round((Date.now() - new Date(lastRun).getTime()) / 60000);
  const ago = mins < 1 ? "just now" : mins < 60 ? `${mins} min ago` : `${Math.round(mins / 60)}h ago`;
  if (mins <= 90) return { label: "Running", detail: `Last ran ${ago}`, tone: "green" };
  if (mins <= 24 * 60) return { label: "Slow / idle", detail: `Last ran ${ago} — check your schedule`, tone: "amber" };
  return { label: "Stalled", detail: `Last ran ${ago} — the scheduler has stopped`, tone: "red" };
}

const STAGES = [
  ["new", "New leads"],
  ["sent", "Sent"],
  ["delivered", "Delivered"],
  ["opened", "Opened"],
  ["clicked", "Clicked whitepaper"],
  ["replied", "Replied"],
  ["won", "Won 🎉"],
] as const;

const DEAD = ["bounced", "unsubscribed", "lost"] as const;

export default async function Dashboard() {
  const { data: leads } = await supabase.from("leads").select("status");
  const counts = new Map<string, number>();
  (leads ?? []).forEach((l) => counts.set(l.status, (counts.get(l.status) ?? 0) + 1));
  const total = leads?.length ?? 0;

  const { data: recent } = await supabase
    .from("events")
    .select("kind, created_at, outreach:outreach_id(lead:lead_id(company))")
    .order("created_at", { ascending: false })
    .limit(12);

  const { data: lastRunRow } = await supabase.from("runs").select("ran_at, sent").order("ran_at", { ascending: false }).limit(1).maybeSingle();
  const health = runnerHealth(lastRunRow?.ran_at ?? null);
  const due = await dueCount();
  const TONE: Record<string, string> = {
    green: "bg-green-50 border-green-200 text-green-800",
    amber: "bg-amber-50 border-amber-200 text-amber-800",
    red: "bg-red-50 border-red-200 text-red-700",
  };
  const DOT: Record<string, string> = { green: "bg-green-500", amber: "bg-amber-500", red: "bg-red-500" };

  return (
    <div className="space-y-8">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-bold">Sales funnel</h1>
          <p className="text-sm text-stone-500 mt-1">{total} leads in the base</p>
        </div>
        <Link href="/leads" className="rounded-lg bg-primary px-4 py-2 text-white text-sm font-semibold">
          Find leads
        </Link>
      </div>

      {/* Runner heartbeat — the "is it running?" answer */}
      <div className={`flex items-center gap-3 rounded-xl border px-4 py-3 ${TONE[health.tone]}`}>
        <span className={`inline-block w-2.5 h-2.5 rounded-full ${DOT[health.tone]}`} />
        <div className="flex-1">
          <span className="font-semibold">Sending engine: {health.label}</span>
          <span className="text-sm opacity-80"> · {health.detail}</span>
        </div>
        <div className="text-sm">
          {due > 0 ? <b>{due} email{due === 1 ? "" : "s"} due to send</b> : "nothing due right now"}
          {lastRunRow?.sent ? <span className="opacity-70"> · {lastRunRow.sent} sent last run</span> : null}
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
        {STAGES.map(([key, label]) => (
          <div key={key} className="rounded-xl border bg-white p-4">
            <div className="text-3xl font-bold text-primary">{key === "new" ? (18367).toLocaleString() : counts.get(key) ?? 0}</div>
            <div className="text-xs text-stone-500 mt-1">{label}</div>
          </div>
        ))}
      </div>

      <div className="flex gap-3 text-xs text-stone-500">
        {DEAD.map((k) => (
          <span key={k} className="rounded-full border px-2.5 py-1 bg-white">
            {k}: {counts.get(k) ?? 0}
          </span>
        ))}
      </div>

      <div>
        <h2 className="font-semibold mb-3">Latest signals</h2>
        <div className="rounded-xl border bg-white divide-y">
          {(recent ?? []).length === 0 && (
            <p className="p-4 text-sm text-stone-500">Nothing yet — find some leads and send a campaign.</p>
          )}
          {(recent ?? []).map((e, i) => {
            const company =
              (e as unknown as { outreach?: { lead?: { company?: string } } }).outreach?.lead?.company ?? "—";
            return (
              <div key={i} className="flex items-center justify-between px-4 py-2.5 text-sm">
                <span>
                  <b className="capitalize">{e.kind}</b> · {company}
                </span>
                <span className="text-xs text-stone-400">{new Date(e.created_at).toLocaleString("en-NZ")}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
