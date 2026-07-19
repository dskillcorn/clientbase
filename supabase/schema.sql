-- Clientbase — sales-funnel engine for WorkshopMax.
-- Run this in the Supabase SQL editor of a dedicated project.

begin;

-- Prospects discovered from the web. One row per business; email may be blank
-- until the crawler finds one (those can't be emailed but are kept for research).
create table if not exists leads (
  id uuid primary key default gen_random_uuid(),
  company text not null,
  website text,
  email text,
  phone text,
  address text,
  segment text not null default '',      -- e.g. "engineering workshop"
  area text not null default '',         -- e.g. "Auckland"
  source text not null default 'places', -- where we found it
  status text not null default 'new',    -- new/queued/sent/delivered/opened/clicked/replied/won/lost/unsubscribed/bounced
  notes text,
  created_at timestamptz not null default now(),
  unique (company, area)
);
create index if not exists idx_leads_status on leads(status);
create index if not exists idx_leads_email on leads(email);

-- An outreach push: the pitch email + the whitepaper it links to.
create table if not exists campaigns (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  subject text not null,
  body_html text not null,               -- {{company}} / {{unsubscribe}} placeholders
  whitepaper_url text not null,          -- where the tracked link lands (PDF or page)
  created_at timestamptz not null default now()
);

-- One row per email actually sent to a lead. Carries the funnel timestamps.
create table if not exists outreach (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references campaigns(id) on delete cascade,
  lead_id uuid not null references leads(id) on delete cascade,
  resend_id text,                        -- provider message id (webhook correlation)
  sent_at timestamptz not null default now(),
  delivered_at timestamptz,
  opened_at timestamptz,
  clicked_at timestamptz,
  replied_at timestamptz,
  bounced_at timestamptz,
  unique (campaign_id, lead_id)
);
create index if not exists idx_outreach_campaign on outreach(campaign_id);
create index if not exists idx_outreach_resend on outreach(resend_id);

-- Every tracked signal, append-only (the audit trail behind the funnel).
create table if not exists events (
  id uuid primary key default gen_random_uuid(),
  outreach_id uuid not null references outreach(id) on delete cascade,
  kind text not null,                    -- sent/delivered/opened/clicked/replied/bounced/unsubscribed
  meta jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_events_outreach on events(outreach_id);

-- Addresses we must never email again (unsubscribes, complaints, hard bounces).
create table if not exists suppressions (
  email text primary key,
  reason text not null default 'unsubscribed',
  created_at timestamptz not null default now()
);

-- Single-tenant internal tool: permissive RLS, same pattern as WorkshopMax.
alter table leads enable row level security;
alter table campaigns enable row level security;
alter table outreach enable row level security;
alter table events enable row level security;
alter table suppressions enable row level security;
drop policy if exists "anon all leads" on leads;
create policy "anon all leads" on leads for all using (true) with check (true);
drop policy if exists "anon all campaigns" on campaigns;
create policy "anon all campaigns" on campaigns for all using (true) with check (true);
drop policy if exists "anon all outreach" on outreach;
create policy "anon all outreach" on outreach for all using (true) with check (true);
drop policy if exists "anon all events" on events;
create policy "anon all events" on events for all using (true) with check (true);
drop policy if exists "anon all suppressions" on suppressions;
create policy "anon all suppressions" on suppressions for all using (true) with check (true);

commit;
