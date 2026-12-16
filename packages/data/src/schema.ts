// Drizzle schema. See docs/dev_notes/App Software Architecture.md → "Database".
// The candle table is turned into a TimescaleDB hypertable by a custom migration.

import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { ASSET_CLASSES } from '@tcc/config/assets';

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp('updated_at', { withTimezone: true }).notNull().defaultNow();

export const assetClassEnum = pgEnum('asset_class', ASSET_CLASSES);

// ---------------------------------------------------------------------------
// Users (single user for now; schema is multi-user ready)
// ---------------------------------------------------------------------------
export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  displayName: text('display_name').notNull(),
  email: text('email').unique(),
  createdAt: createdAt(),
});

export const userPreferences = pgTable('user_preferences', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  /** User overrides of config/shortcuts.ts, keyed by action id. */
  shortcutOverrides: jsonb('shortcut_overrides')
    .$type<Record<string, string>>()
    .notNull()
    .default({}),
  /** Current workspace id per app section, e.g. { analysis: '<uuid>' }. */
  currentWorkspaces: jsonb('current_workspaces')
    .$type<Record<string, string>>()
    .notNull()
    .default({}),
  theme: text('theme'),
  updatedAt: updatedAt(),
});

// ---------------------------------------------------------------------------
// Assets and groups
// ---------------------------------------------------------------------------
export const assets = pgTable(
  'assets',
  {
    id: serial('id').primaryKey(),
    symbol: text('symbol').notNull(),
    assetClass: assetClassEnum('asset_class').notNull(),
    name: text('name').notNull(),
    quoteCurrency: text('quote_currency').notNull(),
    /** Venue treated as the price of record (e.g. coinbase for crypto spot). */
    primaryVenue: text('primary_venue'),
    active: boolean('active').notNull().default(true),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('assets_symbol_class_uq').on(t.symbol, t.assetClass)],
);

/**
 * A user's groups (Phase 4). Built-in groups live in config/assets.ts; a row whose slug equals a
 * built-in id (built_in = true) is the user's edited copy of it, and deleting the row restores the
 * default. Members are stored as symbols so they can be kept even when no provider serves them
 * yet (e.g. US stocks before Alpaca keys are set).
 */
export const assetGroups = pgTable('asset_groups', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description'),
  ownerUserId: uuid('owner_user_id').references(() => users.id, { onDelete: 'cascade' }),
  builtIn: boolean('built_in').notNull().default(false),
  symbols: text('symbols')
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  /** Hidden from the heatmap and pickers (still scored if another panel shows it). */
  hidden: boolean('hidden').notNull().default(false),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

// ---------------------------------------------------------------------------
// Workspaces (panel layouts). See docs/dev_notes/Features/1 - Panel & Workspace System.md
// ---------------------------------------------------------------------------
export const workspaces = pgTable(
  'workspaces',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** App section the workspace belongs to (e.g. analysis). */
    section: text('section').notNull(),
    name: text('name').notNull(),
    /** Menu order; drives the Alt+Shift+N shortcut number. */
    sortOrder: integer('sort_order').notNull(),
    /** Hidden from the Workspace menu (still saved). */
    hidden: boolean('hidden').notNull().default(false),
    /** Key of the built-in workspace in config/workspaces.ts this was created from, if any. */
    builtInKey: text('built_in_key'),
    /** Saved dockview layout (dockview toJSON()); panel params hold each PanelInstance. null = never saved. */
    layout: jsonb('layout').$type<unknown>(),
    /** PanelInstance[] derived from the layout, for querying without parsing dockview JSON. */
    panels: jsonb('panels').$type<unknown[]>().notNull(),
    savedAt: timestamp('saved_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('workspaces_user_section_name_uq').on(t.userId, t.section, t.name),
    index('workspaces_user_section_idx').on(t.userId, t.section),
  ],
);

// ---------------------------------------------------------------------------
// Market data: OHLCV candles per interval (TimescaleDB hypertable on ts; see
// drizzle/0005_candles_hypertable.sql). 1m bars come from the live feed and provider backfill;
// higher intervals are fetched from the provider and cached here (Phase 2 design note in
// docs/dev_notes/Features/2 - Market Data & Price Chart.md).
// ---------------------------------------------------------------------------
export const candles = pgTable(
  'candles',
  {
    assetId: integer('asset_id')
      .notNull()
      .references(() => assets.id, { onDelete: 'cascade' }),
    venue: text('venue').notNull(),
    /** One of CANDLE_INTERVALS (config/timeframes.ts). */
    interval: text('interval').notNull(),
    ts: timestamp('ts', { withTimezone: true }).notNull(),
    open: doublePrecision('open').notNull(),
    high: doublePrecision('high').notNull(),
    low: doublePrecision('low').notNull(),
    close: doublePrecision('close').notNull(),
    volume: doublePrecision('volume').notNull(),
  },
  (t) => [primaryKey({ columns: [t.assetId, t.venue, t.interval, t.ts] })],
);

// ---------------------------------------------------------------------------
// Score history (Phase 4; TimescaleDB hypertable on ts, see drizzle/0008_scores_hypertable.sql).
// One row per subject, timeframe and closed bar, written by the worker's score service. Used by
// the validation report (npm run report:scores).
// ---------------------------------------------------------------------------
export const scores = pgTable(
  'scores',
  {
    /** 'market' | 'composite:<id>' | 'group:<id>' | 'asset:<symbol>' (core SUBJECT_KEYS). */
    subject: text('subject').notNull(),
    timeframe: text('timeframe').notNull(),
    /** Open time of the bar the score is for. */
    ts: timestamp('ts', { withTimezone: true }).notNull(),
    score: doublePrecision('score').notNull(),
    confidence: doublePrecision('confidence').notNull(),
    /** Component scores (0–100, null = missing). */
    components: jsonb('components').$type<Record<string, number | null>>().notNull(),
    /** Asset close on that bar (assets only). */
    price: doublePrecision('price'),
    computedAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.subject, t.timeframe, t.ts] })],
);

// ---------------------------------------------------------------------------
// News + Surge Mode (Phase 6; Plans/4 §5). Rows hold the core objects as JSON, with the columns
// the worker filters on.
// ---------------------------------------------------------------------------
export const newsItems = pgTable(
  'news_items',
  {
    /** Hash of the normalized URL (core newsItemId). */
    id: text('id').primaryKey(),
    sourceId: text('source_id').notNull(),
    title: text('title').notNull(),
    url: text('url').notNull(),
    publishedAt: timestamp('published_at', { withTimezone: true }).notNull(),
    fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull(),
    /** The core NewsItem. */
    data: jsonb('data').$type<Record<string, unknown>>().notNull(),
    /** The LLM view of the cluster this item leads (cluster id = its first item's id). */
    llm: jsonb('llm').$type<Record<string, unknown>>(),
  },
  (t) => [index('news_items_published_idx').on(t.publishedAt)],
);

export const surgeEvents = pgTable(
  'surge_events',
  {
    id: text('id').primaryKey(),
    symbol: text('symbol').notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
    simulated: boolean('simulated').notNull().default(false),
    /** The core SurgeEvent (with its Event Card). */
    data: jsonb('data').$type<Record<string, unknown>>().notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [index('surge_events_started_idx').on(t.startedAt)],
);

// ---------------------------------------------------------------------------
// Forecast Tool (Phase 7; Plans/5 §3–4)
// ---------------------------------------------------------------------------

/** Saved forecasts; the worker writes the outcome once it's known. */
export const forecastJournal = pgTable(
  'forecast_journal',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    symbol: text('symbol').notNull(),
    question: text('question').notNull(),
    /** open | resolved */
    status: text('status').notNull().default('open'),
    createdAt: createdAt(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    /** Request, inputs and the forecast's answer (journal entry body). */
    data: jsonb('data').$type<Record<string, unknown>>().notNull(),
    /** Core ForecastOutcome plus the headline result. */
    outcome: jsonb('outcome').$type<Record<string, unknown>>(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  },
  (t) => [
    index('forecast_journal_user_idx').on(t.userId, t.createdAt),
    index('forecast_journal_status_idx').on(t.status),
  ],
);

/** Backtest calibration reports (`npm run report:forecast`); the newest is shown in the UI. */
export const forecastCalibrations = pgTable('forecast_calibrations', {
  id: serial('id').primaryKey(),
  createdAt: createdAt(),
  /** Core CalibrationReport. */
  data: jsonb('data').$type<Record<string, unknown>>().notNull(),
});
