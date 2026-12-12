-- ============================================================
-- Migration 007 — Email on contact form inquiries
--
-- The Ask us form lets the patient choose mobile or email as their
-- main contact, so a request may now come with an email and an empty
-- mobile. Existing rows get '' (no rewrite needed on PostgreSQL 11+).
--
-- Until this runs, the API still accepts mobile requests and asks
-- email-only senders for a mobile number.
--
-- Run once against RDS from the server/ folder:
--   node scripts/run-migrations.js migration-007-inquiry-email.sql
-- Safe to run again.
-- ============================================================

alter table inquiries add column if not exists email text not null default '';
