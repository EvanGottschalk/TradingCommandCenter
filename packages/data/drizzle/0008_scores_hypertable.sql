-- Custom SQL migration: turn `scores` (score history, Phase 4) into a TimescaleDB hypertable
-- partitioned on its bar time (`ts`), like `candles` (0005).
CREATE EXTENSION IF NOT EXISTS timescaledb;
--> statement-breakpoint
SELECT create_hypertable('scores', by_range('ts'), if_not_exists => TRUE, migrate_data => TRUE);
