-- ============================================================
-- Migration 005 — Contact form inquiries
--
-- The "Send a request" form on the Contact Us page of every route
-- posts to /api/inquiries. Messages are saved here and read by the
-- corporate (super) account in the Ops Console > Inquiries.
--
-- Run once against RDS from the server/ folder:
--   node scripts/run-migrations.js migration-005-inquiries.sql
-- Safe to run again: it only creates what is missing.
-- ============================================================

create table if not exists inquiries (
  id          bigint generated always as identity primary key,
  name        text not null,
  mobile      text not null,
  reason      text not null default 'other',  -- book | yakap | order | branch | other
  message     text not null default '',
  status      text not null default 'new',    -- new | handled
  created_at  timestamptz not null default now(),
  handled_at  timestamptz,
  constraint inquiries_status_check check (status in ('new', 'handled'))
);

create index if not exists inquiries_status_idx on inquiries (status, created_at desc);

alter table inquiries enable row level security;
