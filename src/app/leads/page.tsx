import { supabase } from "@/lib/supabase";
import { findLeadsAction, importLeadsAction, setLeadStatusAction, deleteLeadAction } from "./actions";
import { SubmitButton } from "./SubmitButton";

export const dynamic = "force-dynamic";

const PILL: Record<string, string> = {
  new: "bg-stone-100 text-stone-700",
  sent: "bg-blue-50 text-blue-700",
  delivered: "bg-blue-50 text-blue-700",
  opened: "bg-amber-50 text-amber-700",
  clicked: "bg-orange-50 text-orange-700",
  replied: "bg-green-50 text-green-700",
  won: "bg-green-100 text-green-800",
  lost: "bg-stone-200 text-stone-600",
  unsubscribed: "bg-red-50 text-red-600",
  bounced: "bg-red-50 text-red-600",
};

export default async function LeadsPage({ searchParams }: { searchParams: Promise<{ added?: string; dupes?: string }> }) {
  const sp = await searchParams;
  const added = sp.added !== undefined ? Number(sp.added) : null;
  const dupes = sp.dupes !== undefined ? Number(sp.dupes) : 0;

  const { data: leads } = await supabase
    .from("leads")
    .select("*")
    .order("created_at", { ascending: false });

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold">Leads</h1>
        <p className="text-sm text-stone-500 mt-1">
          {(18367).toLocaleString()}
        </p>
      </div>

      {added !== null && (
        <div className="rounded-xl border border-green-200 bg-green-50 text-green-800 px-4 py-3 text-sm">
          <b>{added} new lead{added === 1 ? "" : "s"} saved.</b>
          {dupes > 0 ? ` ${dupes} already in the base — skipped (no duplicates created).` : " Nothing was already in the base."}
        </div>
      )}

      {/* Discovery: Places search + website crawl for published emails */}
      <form action={findLeadsAction} className="rounded-xl border bg-white p-5 flex flex-wrap items-end gap-4">
        <div>
          <label className="block text-xs font-semibold text-stone-500 mb-1">Segment</label>
          <input
            name="segment"
            required
            defaultValue="engineering workshop"
            className="rounded-lg border px-3 py-2 text-sm w-64"
            placeholder="e.g. engineering workshop"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-stone-500 mb-1">Sales zone</label>
          <input
            name="area"
            required
            defaultValue="Auckland, New Zealand"
            className="rounded-lg border px-3 py-2 text-sm w-64"
            placeholder="e.g. Auckland, New Zealand"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-stone-500 mb-1">How many</label>
          <input name="count" type="number" min={1} max={60} defaultValue={20} className="rounded-lg border px-3 py-2 text-sm w-24" />
        </div>
        <SubmitButton
          idle="Find leads"
          pending="Finding & crawling… (~1s each)"
          className="rounded-lg bg-primary px-5 py-2.5 text-white text-sm font-semibold"
        />
        <p className="basis-full text-xs text-stone-400">
          Searches Google Places for real businesses in the zone, then reads each business&apos;s own
          website for a published contact email — about 1 second per business, so 20 takes ~20–40s.
          The button spins while it works; new rows appear below when it finishes.
        </p>
      </form>

      {/* Or bring your own list — paste a CSV of contacts */}
      <details className="rounded-xl border bg-white p-5">
        <summary className="cursor-pointer font-semibold text-sm">Import contacts from CSV</summary>
        <form action={importLeadsAction} className="mt-4 space-y-3">
          <p className="text-xs text-stone-500">
            Paste CSV with a header row. Recognised columns: <code>company</code> (or name),
            <code> email</code>, <code>phone</code>, <code>website</code>, <code>area</code> (or region/town),
            <code> segment</code> (or trade). Extra columns are ignored; duplicates and suppressed emails are skipped.
          </p>
          <textarea
            name="csv"
            rows={6}
            className="w-full rounded-lg border px-3 py-2 text-sm font-mono"
            placeholder={"company,email,phone,area,segment\nHarbour Steel,info@harboursteel.co.nz,09 415 2200,Albany,steel fabrication"}
          />
          <div className="flex flex-wrap gap-3 items-end">
            <div>
              <label className="block text-xs font-semibold text-stone-500 mb-1">Default segment (if column missing)</label>
              <input name="segment" className="rounded-lg border px-3 py-2 text-sm w-56" placeholder="trades" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-500 mb-1">Default area (if column missing)</label>
              <input name="area" className="rounded-lg border px-3 py-2 text-sm w-56" placeholder="New Zealand" />
            </div>
            <SubmitButton idle="Import CSV" pending="Importing…" className="rounded-lg bg-stone-800 px-5 py-2.5 text-white text-sm font-semibold" />
          </div>
        </form>
      </details>

      <div className="rounded-xl border bg-white overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs text-stone-500">
              <th className="px-4 py-2.5">Company</th>
              <th className="px-4 py-2.5">Email</th>
              <th className="px-4 py-2.5">Phone</th>
              <th className="px-4 py-2.5">Zone</th>
              <th className="px-4 py-2.5">Status</th>
              <th className="px-4 py-2.5"></th>
            </tr>
          </thead>
          <tbody>
            {(leads ?? []).length === 0 && (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-stone-400">No leads yet — run a search above.</td></tr>
            )}
            {(leads ?? []).map((l) => (
              <tr key={l.id} className="border-b last:border-b-0">
                <td className="px-4 py-2.5">
                  <div className="font-medium">{l.company}</div>
                  {l.website && (
                    <a href={l.website} target="_blank" className="text-xs text-primary hover:underline">
                      {l.website.replace(/^https?:\/\/(www\.)?/, "").slice(0, 40)}
                    </a>
                  )}
                </td>
                <td className="px-4 py-2.5">{l.email ?? <span className="text-stone-400">—</span>}</td>
                <td className="px-4 py-2.5 text-stone-500">{l.phone ?? "—"}</td>
                <td className="px-4 py-2.5 text-stone-500">{l.area}</td>
                <td className="px-4 py-2.5">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${PILL[l.status] ?? PILL.new}`}>
                    {l.status}
                  </span>
                </td>
                <td className="px-4 py-2.5">
                  <div className="flex gap-2 justify-end text-xs">
                    {["replied", "won", "lost"].map((s) => (
                      <form key={s} action={setLeadStatusAction.bind(null, l.id, s)}>
                        <button className="rounded border px-2 py-1 hover:bg-stone-50 capitalize">{s}</button>
                      </form>
                    ))}
                    <form action={deleteLeadAction.bind(null, l.id)}>
                      <button className="rounded border px-2 py-1 text-red-600 hover:bg-red-50">✕</button>
                    </form>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
