-- ============================================================
-- Migration 008 — Bookings wait for the branch to confirm
--
-- New bookings start as 'pending'; branch staff confirm or cancel them
-- in Admin > Bookings. A pending booking still nobody confirmed by the
-- end of the day before the appointment is cancelled by the API
-- (server/src/autoCancel.js) with cancel_reason = 'not_confirmed'.
--
-- Statuses: pending | confirmed | completed | cancelled | no_show
-- Existing bookings are not changed.
--
-- The API already saves new bookings as 'pending' and works before
-- this runs; this makes the database agree and records why a booking
-- was cancelled.
--
-- Run once against RDS from the server/ folder:
--   node scripts/run-migrations.js migration-008-pending-bookings.sql
-- Safe to run again.
-- ============================================================

alter table bookings alter column status set default 'pending';

alter table bookings add column if not exists cancel_reason text not null default '';  -- '' | not_confirmed

-- the auto-cancel check looks up pending bookings by date
create index if not exists bookings_pending_idx on bookings (booking_date) where status = 'pending';
