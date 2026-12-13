-- Migration 010: indexes for the inventory report, stock history and order counts.
-- Indexes only: no table or data changes. Safe to run more than once.
--
-- Run from server/:  node scripts/run-migrations.js migration-010-report-indexes.sql
--
-- The tables are small today, so the indexes are built inline. If a table
-- grows large, build them with CREATE INDEX CONCURRENTLY outside a transaction.

-- Inventory report and the stock history filter by branch, medicine and date.
create index if not exists stock_movements_branch_product_time_idx
  on stock_movements (branch_id, product_id, created_at);

-- Dashboard counts and reports read a branch's orders by date.
create index if not exists orders_branch_created_idx
  on orders (branch_id, created_at desc);

-- To undo:
--   drop index if exists stock_movements_branch_product_time_idx;
--   drop index if exists orders_branch_created_idx;
