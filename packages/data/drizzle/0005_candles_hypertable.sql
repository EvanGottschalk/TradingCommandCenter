-- Custom SQL migration: turn `candles` (all intervals) into a TimescaleDB hypertable partitioned on
-- its time column (`ts`, see config/database.ts → candleHypertable.timeColumn). Replaces the
-- Phase 0 `candles_1m` hypertable (dropped in 0004; it never held data).
CREATE EXTENSION IF NOT EXISTS timescaledb;
--> statement-breakpoint
SELECT create_hypertable('candles', by_range('ts'), if_not_exists => TRUE, migrate_data => TRUE);
