import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { createCampaignAction } from "./actions";

export const dynamic = "force-dynamic";

const STEP1 = `<p>Hi there,</p>
<p>I noticed {{company}} runs a busy workshop — so you'll know the pain of quoting at night,
chasing job sheets, and stock that never matches the shelf.</p>
<p>We built <b>WorkshopMax</b> to fix exactly that: quotes, jobs, time, stock and invoicing in one
place, with a field app your team will actually use — barcode scanning, receipt capture, travel
tracking, one-tap client texts.</p>
<p>Short whitepaper on what workshops like yours save in admin hours per week — a 5-minute read:</p>
<p>{{whitepaper}}</p>
<p>If it resonates, just reply — happy to show you around.</p>
<p>Cheers,<br/>Dave<br/>WorkshopMax</p>`;

const STEP2 = `<p>Hi again,</p>
<p>Just bumping this up your inbox in case it got buried — the whitepaper on cutting workshop
admin is here whenever you get a spare five minutes:</p>
<p>{{whitepaper}}</p>
<p>Happy to answer anything. Cheers, Dave</p>`;

const STEP3 = `<p>Hi,</p>
<p>Last one from me — if reducing double-handling between the workshop floor and the office is on
your list this year, I'd genuinely love 15 minutes to show you how {{company}} could run it.</p>
<p>Either way, thanks for your time. The whitepaper stays here: {{whitepaper}}</p>
<p>Cheers,<br/>Dave</p>`;

export default async function CampaignsPage() {
  const { data: campaigns } = await supabase
    .from("campaigns")
    .select("id, name, subject, created_at")
    .order("created_at", { ascending: false });

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-bold">Sequences</h1>

      <div className="rounded-xl border bg-white divide-y">
        {(campaigns ?? []).length === 0 && (
          <p className="p-4 text-sm text-stone-500">No sequences yet — build your first below.</p>
        )}
        {(campaigns ?? []).map((c) => (
          <Link key={c.id} href={`/campaigns/${c.id}`} className="flex items-center justify-between px-4 py-3 hover:bg-stone-50">
            <div>
              <div className="font-medium">{c.name}</div>
              <div className="text-xs text-stone-500">{c.subject}</div>
            </div>
            <span className="text-xs text-stone-400">{new Date(c.created_at).toLocaleDateString("en-NZ")}</span>
          </Link>
        ))}
      </div>

      <form action={createCampaignAction} className="rounded-xl border bg-white p-5 space-y-5">
        <h2 className="font-semibold">New sequence</h2>
        <div className="grid md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-stone-500 mb-1">Sequence name (internal)</label>
            <input name="name" required className="w-full rounded-lg border px-3 py-2 text-sm" placeholder="NZ engineering — whitepaper drip" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-stone-500 mb-1">Whitepaper URL (the tracked link lands here)</label>
            <input name="whitepaperUrl" required className="w-full rounded-lg border px-3 py-2 text-sm" placeholder="https://workshopmax.app/whitepapers/admin-hours.pdf" />
          </div>
        </div>

        <Step n={1} title="Step 1 — the whitepaper (sent on enrol)" subject="How NZ workshops win back 6 admin hours a week" body={STEP1} fixedDelay />
        <Step n={2} title="Step 2 — follow-up (optional)" subject="Re: winning back admin hours" body={STEP2} delay={4} />
        <Step n={3} title="Step 3 — final nudge (optional)" subject="Last one — 15 min to show you?" body={STEP3} delay={10} />

        <p className="text-xs text-stone-400">
          Placeholders per step: {"{{company}}"}, {"{{whitepaper}}"} (tracked), {"{{unsubscribe}}"}. A pixel,
          whitepaper button and compliant footer are appended to every send. Follow-ups stop
          automatically the moment a lead replies, unsubscribes, or bounces. Leave step 2/3 blank
          for a single email.
        </p>
        <button className="rounded-lg bg-primary px-5 py-2.5 text-white text-sm font-semibold">Create sequence</button>
      </form>
    </div>
  );
}

function Step({ n, title, subject, body, delay, fixedDelay }: { n: number; title: string; subject: string; body: string; delay?: number; fixedDelay?: boolean }) {
  return (
    <div className="rounded-lg border border-stone-200 p-4 space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold">{title}</span>
        {fixedDelay ? (
          <input type="hidden" name="step_delay" value={0} />
        ) : (
          <label className="text-xs text-stone-500 flex items-center gap-2">
            send
            <input name="step_delay" type="number" min={1} max={60} defaultValue={delay} className="rounded border px-2 py-1 w-16 text-sm" />
            days after previous
          </label>
        )}
      </div>
      <input name="step_subject" defaultValue={subject} className="w-full rounded-lg border px-3 py-2 text-sm" placeholder="Subject" />
      <textarea name="step_body" rows={6} defaultValue={body} className="w-full rounded-lg border px-3 py-2 text-sm font-mono" placeholder="Body HTML (leave blank to skip this step)" />
    </div>
  );
}
