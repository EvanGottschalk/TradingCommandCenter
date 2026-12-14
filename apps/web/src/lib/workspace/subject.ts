import { DEFAULT_GROUPS } from '@tcc/config/assets';
import { ASSET_SYMBOL_PATTERN } from '@tcc/config/subjects';
import {
  DEFAULT_ASSET_SYMBOL,
  PANEL_TYPES,
  type PanelTypeId,
  type SubjectKind,
} from '@tcc/config/panels';
import { DEFAULT_TIMEFRAME } from '@tcc/config/timeframes';
import { PANEL_CHROME_TEXT } from '@tcc/config/ui_text';
import type { PanelParams, Subject } from './types';

export function groupName(id: string): string {
  return DEFAULT_GROUPS.find((g) => g.id === id)?.name ?? id;
}

/** Full label, e.g. "Market", "Crypto Majors", "BTC". */
export function subjectLabel(subject: Subject): string {
  switch (subject.kind) {
    case 'market':
      return PANEL_CHROME_TEXT.subjectMarket;
    case 'group':
      return groupName(subject.id);
    case 'asset':
      return subject.symbol;
  }
}

export function sameSubject(a: Subject, b: Subject): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'group' && b.kind === 'group') return a.id === b.id;
  if (a.kind === 'asset' && b.kind === 'asset') return a.symbol === b.symbol;
  return true;
}

export function acceptsSubject(type: PanelTypeId, subject: Subject): boolean {
  return (PANEL_TYPES[type].subjectKinds as readonly SubjectKind[]).includes(subject.kind);
}

export function defaultSubject(type: PanelTypeId): Subject {
  const kind = PANEL_TYPES[type].subjectKinds[0];
  if (kind === 'asset') return { kind: 'asset', symbol: DEFAULT_ASSET_SYMBOL };
  if (kind === 'group') return { kind: 'group', id: DEFAULT_GROUPS[0]!.id };
  return { kind: 'market' };
}

/** Complete params for a new panel of `type`, with optional overrides. */
export function makePanelParams(
  type: PanelTypeId,
  overrides: Partial<PanelParams> = {},
): PanelParams {
  const subject =
    overrides.subject && acceptsSubject(type, overrides.subject)
      ? overrides.subject
      : defaultSubject(type);
  return {
    type,
    subject,
    timeframe: overrides.timeframe ?? DEFAULT_TIMEFRAME,
    linkColor: PANEL_TYPES[type].linkable ? (overrides.linkColor ?? null) : null,
    settings: overrides.settings ?? {},
  };
}

/** Interpret typed text as a subject: a group (by id or name) or an asset symbol. */
export function parseTypedSubject(text: string): Subject | null {
  const t = text.trim();
  if (!t) return null;
  const lower = t.toLowerCase();
  const group = DEFAULT_GROUPS.find((g) => g.id === lower || g.name.toLowerCase() === lower);
  if (group) return { kind: 'group', id: group.id };
  const symbol = t.toUpperCase();
  return ASSET_SYMBOL_PATTERN.test(symbol) ? { kind: 'asset', symbol } : null;
}
