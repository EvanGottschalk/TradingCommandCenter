import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { DATABASE } from '@tcc/config/database';
import * as schema from './schema';

export type Db = ReturnType<typeof drizzle<typeof schema>>;

export interface DbHandle {
  db: Db;
  /** Raw postgres.js client, for health checks and SQL the ORM doesn't cover. */
  sql: postgres.Sql;
  close: () => Promise<void>;
}

/** Create a database handle. Call `close()` when the process shuts down. */
export function createDb(databaseUrl: string): DbHandle {
  const sql = postgres(databaseUrl, {
    max: DATABASE.poolMax,
    idle_timeout: DATABASE.idleTimeoutSec,
    connect_timeout: DATABASE.connectTimeoutSec,
    onnotice: () => {},
  });
  const db = drizzle(sql, { schema });
  return { db, sql, close: () => sql.end({ timeout: DATABASE.connectTimeoutSec }) };
}
