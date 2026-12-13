-- ============================================================
-- Migration 009 — Activity logs and staff accounts
--
-- 1. activity_log: one record of who did what and when, read in three
--    windows in Admin > Activity:
--      booking   bookings confirmed, cancelled, completed, no-show,
--                and pending bookings the system cancelled
--      pharmacy  orders' status and payment changes, medicines a branch
--                starts carrying, availability and low-stock changes
--                (stock movements themselves stay in stock_movements,
--                which the Pharmacy window reads too)
--      staff     accounts created, renamed, moved, given a new role,
--                password reset, locked, unlocked, disabled, re-enabled,
--                and staff changing their own password
--    Never holds a password, temporary or otherwise. The app only ever
--    adds to this table; nothing in the app edits or deletes from it.
--
-- 2. admins: the name in parts (first name, middle initial, last name,
--    suffix; display_name stays and is built from them), and sign-in
--    protection: wrong passwords in a row are counted and the account
--    locks at 5 until the corporate admin unlocks it. A password reset
--    gives a temporary password the person must replace at next sign-in.
--
-- The API works before this runs: logging is skipped and accounts keep
-- the old fields. Adding or editing accounts in the new form needs it.
--
-- Run once against RDS from the server/ folder:
--   node scripts/run-migrations.js migration-009-activity-log-and-accounts.sql
-- Safe to run again.
-- ============================================================

create table if not exists activity_log (
  id            bigint generated always as identity primary key,
  occurred_at   timestamptz not null default now(),
  area          text not null check (area in ('booking', 'pharmacy', 'staff')),
  action        text not null,
  -- who did it; null = the system (for example the auto-cancel check)
  actor_id      bigint references admins(id) on delete set null,
  actor_name    text not null default '',   -- kept as it was at the time
  branch_id     bigint references branches(id) on delete set null,
  target_type   text not null default '',   -- booking | order | inventory | admin
  target_id     bigint,
  target_label  text not null default '',   -- a booking/order reference, medicine or person's name
  details       jsonb not null default '{}'::jsonb
);

create index if not exists activity_log_area_time_idx   on activity_log (area, occurred_at desc);
create index if not exists activity_log_branch_time_idx on activity_log (branch_id, occurred_at desc);

alter table activity_log enable row level security;

alter table admins add column if not exists first_name           text not null default '';
alter table admins add column if not exists middle_initial       text not null default '';
alter table admins add column if not exists last_name            text not null default '';
alter table admins add column if not exists suffix               text not null default '';
alter table admins add column if not exists failed_logins        integer not null default 0;
alter table admins add column if not exists locked_at            timestamptz;
alter table admins add column if not exists must_change_password boolean not null default false;

-- Existing accounts: split display_name into first and last name
-- (everything before the last space is the first name).
update admins
set first_name = case when position(' ' in btrim(display_name)) > 0
                      then btrim(regexp_replace(btrim(display_name), '\s+\S+$', ''))
                      else '' end,
    last_name  = case when position(' ' in btrim(display_name)) > 0
                      then substring(btrim(display_name) from '\S+$')
                      else btrim(display_name) end
where first_name = '' and last_name = '' and btrim(display_name) <> '';
