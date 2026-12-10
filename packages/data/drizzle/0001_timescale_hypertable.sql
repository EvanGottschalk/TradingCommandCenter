-- Custom SQL migration: enable TimescaleDB and turn candles_1m into a hypertable
-- partitioned on its time column (`ts`, see config/database.ts → candleHypertable.timeColumn).
-- Higher-timeframe continuous aggregates are added in Phase 2.
CREATE EXTENSION IF NOT EXISTS timescaledb;
--> statement-breakpoint
SELECT create_hypertable('candles_1m', by_range('ts'), if_not_exists => TRUE, migrate_data => TRUE);
