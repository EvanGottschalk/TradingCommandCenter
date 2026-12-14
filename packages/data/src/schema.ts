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

export const assetGroups = pgTable('asset_groups', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description'),
  /** null = built-in default group (seeded from config/assets.ts). */
  ownerUserId: uuid('owner_user_id').references(() => users.id, { onDelete: 'cascade' }),
  builtIn: boolean('built_in').notNull().default(false),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const assetGroupMembers = pgTable(
  'asset_group_members',
  {
    groupId: uuid('group_id')
      .notNull()
      .references(() => assetGroups.id, { onDelete: 'cascade' }),
    assetId: integer('asset_id')
      .notNull()
      .references(() => assets.id, { onDelete: 'cascade' }),
    /** Optional fixed weight; null = weight by liquidity when scoring the group. */
    weight: doublePrecision('weight'),
  },
  (t) => [primaryKey({ columns: [t.groupId, t.assetId] })],
);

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
