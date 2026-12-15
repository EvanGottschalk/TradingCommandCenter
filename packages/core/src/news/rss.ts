// Minimal RSS 2.0 / Atom parser (no dependencies). Feeds are untrusted text: everything is
// decoded to plain strings, tags are stripped, and nothing is ever evaluated or rendered as HTML.

import type { RawNewsEntry } from './types';

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  hellip: '…',
};

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, code: string) => {
    if (code[0] === '#') {
      const n =
        code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : Number(code.slice(1));
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
    }
    return NAMED_ENTITIES[code.toLowerCase()] ?? m;
  });
}

/** CDATA unwrapped, tags stripped, entities decoded, whitespace collapsed. */
export function plainText(raw: string): string {
  const unwrapped = raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  // Entity-encoded HTML (common in descriptions) is decoded first, then its tags stripped.
  const decodedOnce = /&lt;[a-z/!]/i.test(unwrapped) ? decodeEntities(unwrapped) : unwrapped;
  return decodeEntities(decodedOnce.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function tag(block: string, names: readonly string[]): string | null {
  for (const name of names) {
    const re = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i');
    const m = re.exec(block);
    if (m) return m[1]!;
  }
  return null;
}

function atomLink(block: string): string | null {
  const links = [...block.matchAll(/<link\b([^>]*?)\/?>/gi)].map((m) => m[1]!);
  const pick =
    links.find((a) => /rel=["']alternate["']/i.test(a)) ??
    links.find((a) => !/rel=/i.test(a)) ??
    links[0];
  const href = pick ? /href=["']([^"']+)["']/i.exec(pick) : null;
  return href ? decodeEntities(href[1]!) : null;
}

function parseDate(text: string | null): number | null {
  if (!text) return null;
  const t = Date.parse(plainText(text));
  return Number.isFinite(t) ? t : null;
}

const HTTP_URL = /^https?:\/\//i;

/** Entries of an RSS or Atom document; entries without a title or an http(s) link are skipped. */
export function parseFeed(xml: string): RawNewsEntry[] {
  const blocks = [
    ...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi),
    ...xml.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi),
  ].map((m) => m[1]!);
  const out: RawNewsEntry[] = [];
  for (const block of blocks) {
    const titleRaw = tag(block, ['title']);
    const title = titleRaw ? plainText(titleRaw) : '';
    const linkText = tag(block, ['link']);
    let url = linkText ? plainText(linkText) : '';
    if (!HTTP_URL.test(url)) url = atomLink(block) ?? '';
    if (!HTTP_URL.test(url)) {
      const guid = tag(block, ['guid', 'id']);
      url = guid ? plainText(guid) : '';
    }
    if (!title || !HTTP_URL.test(url)) continue;
    const summaryRaw = tag(block, ['description', 'summary', 'content']);
    const summary = summaryRaw ? plainText(summaryRaw) : '';
    out.push({
      title,
      url,
      publishedAt: parseDate(tag(block, ['pubDate', 'published', 'updated', 'dc:date'])),
      summary: summary || null,
    });
  }
  return out;
}
