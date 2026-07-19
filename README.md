# Clientbase — WorkshopMax sales funnel

Finds real prospect businesses in your sales zone, emails them a tracked whitepaper
pitch, and shows the funnel: **sent → delivered → opened → clicked → replied → won**.

## How it works

1. **Get leads** (`/leads`) — two ways:
   - **Find** via Google Places ("<segment> in <area>"), then crawl each business's own
     website for a **publicly published** email (info@/sales@ etc). Public data only.
   - **Import** — paste a CSV (company, email, phone, website, area, segment). Dedupes,
     skips suppressed.
2. **Build a sequence** (`/campaigns`) — a whitepaper email (step 1) plus optional
   follow-ups (step 2 at +N days, step 3 at +M days). `{{company}}` personalises,
   `{{whitepaper}}` is the tracked link, `{{unsubscribe}}` the opt-out.
3. **Enrol + run** — "Enrol" adds every eligible lead to the sequence. The **runner**
   (`/api/cron/run`) sends whatever's due: step 1 immediately, follow-ups once their
   delay elapses. Throttled per run for domain warm-up. Point a scheduler at it.
4. **Track** — open pixel (`/api/t/o/[id]`), tracked whitepaper click (`/api/t/c/[id]`),
   delivery/bounce via Resend webhook, one-click unsubscribe (`/u/[id]`), and a
   "Mark replied" button.
5. **Auto-stop** — the follow-up sequence halts the instant a lead **replies,
   unsubscribes, or bounces**. No more chasing someone who's already answered.

### Running the sequence (the runner)

`GET /api/cron/run?key=CRON_SECRET&limit=20` sends everything due right now. Wire it to a
schedule — Vercel Cron (hourly), or any uptime pinger. `limit` caps sends per run: start
at 10–20/day on a fresh domain, raise as it warms up. "Run due now" on a sequence page
does the same thing manually.

### Setup addition

Run `supabase/schema.sql` **then** `supabase/sequences.sql`. Add `CRON_SECRET` to
`.env.local`.

## Setup

```bash
npm install
cp .env.local.example .env.local   # fill in the keys
# Run supabase/schema.sql in a NEW Supabase project (SQL editor)
npm run dev
```

Then in **Resend**: verify your sending domain, and add a webhook pointing at
`{APP_URL}/api/webhooks/resend` with events `email.delivered`, `email.bounced`,
`email.complained`.

**Tracking requires a public APP_URL** — pixels and links in recipients' inboxes
must be able to reach this app. Deploy it (e.g. Vercel) or tunnel it; localhost
only works for your own test sends.

## Ground rules (read this once)

- **NZ UEMA compliance is built in**: every email carries your business name,
  physical address (`SENDER_POSTAL_ADDRESS`), and a working one-click unsubscribe.
  Don't remove the footer.
- Emailing publicly-published **business** addresses about something relevant to
  that business is the basis for "inferred consent" under NZ law — keep the pitch
  relevant to workshops/trades, and honour every unsubscribe (the app does this
  automatically via the suppression list).
- Bounces and complaints auto-suppress. Never re-import a suppressed address.
- Start small (10–20 sends) to warm up your domain; watch bounces before scaling.
- This app has **no login** — it's an internal tool. If you deploy it publicly,
  put it behind auth/Vercel protection *except* the tracking routes
  (`/api/t/*`, `/api/webhooks/*`, `/u/*`), which must stay public.

## Status flow

`new → sent → delivered → opened → clicked → replied → won/lost`
(dead ends: `bounced`, `unsubscribed` — auto-suppressed)
