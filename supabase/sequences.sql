-- Clientbase v2 — multi-step email sequences (drip + follow-ups).
-- Run AFTER schema.sql. Idempotent.

begin;

-- The sequence definition: ordered emails with a delay between each.
-- step_no 1 = the whitepaper (delay_days 0). Step 2 = follow-up N days later, etc.
create table if not exists campaign_steps (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references campaigns(id) on delete cascade,
  step_no int not null,
  delay_days int not null default 0,   -- days after the PREVIOUS step was sent
  subject text not null,
  body_html text not null,
  unique (campaign_id, step_no)
);
create index if not exists idx_steps_campaign on campaign_steps(campaign_id);

-- One row per email actually sent (a lead in a 3-step sequence gets up to 3).
-- The Resend webhook correlates delivery/bounce back here by resend_id.
create table if not exists sends (
  id uuid primary key default gen_random_uuid(),
  outreach_id uuid not null references outreach(id) on delete cascade,
  step_no int not null,
  resend_id text,
  sent_at timestamptz not null default now(),
  delivered_at timestamptz,
  bounced_at timestamptz
);
create index if not exists idx_sends_resend on sends(resend_id);
create index if not exists idx_sends_outreach on sends(outreach_id);

-- Outreach becomes a per-lead ENROLMENT in the sequence.
alter table outreach add column if not exists current_step int not null default 0;
alter table outreach add column if not exists next_send_at timestamptz;      -- when the next step is due
alter table outreach add column if not exists seq_status text not null default 'active'; -- active/replied/unsubscribed/bounced/completed

-- Heartbeat: one row every time the runner executes. Powers the "is it running?"
-- indicator — if the newest row is stale, the scheduler has stopped firing.
create table if not exists runs (
  id uuid primary key default gen_random_uuid(),
  ran_at timestamptz not null default now(),
  sent int not null default 0,
  completed int not null default 0
);
create index if not exists idx_runs_ran_at on runs(ran_at desc);

alter table campaign_steps enable row level security;
alter table sends enable row level security;
alter table runs enable row level security;
drop policy if exists "anon all runs" on runs;
create policy "anon all runs" on runs for all using (true) with check (true);
drop policy if exists "anon all campaign_steps" on campaign_steps;
create policy "anon all campaign_steps" on campaign_steps for all using (true) with check (true);
drop policy if exists "anon all sends" on sends;
create policy "anon all sends" on sends for all using (true) with check (true);

commit;
