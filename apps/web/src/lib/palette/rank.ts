// Command palette matching (Plans/6 §3.7): exact > prefix > word start > substring > subsequence.
// Returns a score (higher is better) and the matched character ranges for highlighting.

export type Range = readonly [start: number, end: number];

export interface Match {
  score: number;
  ranges: Range[];
}

export const MATCH_TIER = {
  exact: 1000,
  prefix: 800,
  wordStart: 600,
  substring: 400,
  subsequence: 200,
} as const;

const isWordStart = (text: string, i: number) => i === 0 || /[\s\-_/().:]/.test(text[i - 1]!);

/** Match `query` against `text` (case-insensitive); null when it does not match at all. */
export function matchText(query: string, text: string): Match | null {
  const q = query.trim().toLowerCase();
  if (!q) return { score: 0, ranges: [] };
  const t = text.toLowerCase();
  // Shorter texts win ties within a tier (a closer match).
  const brevity = Math.max(0, 50 - t.length) / 100;

  if (t === q) return { score: MATCH_TIER.exact, ranges: [[0, t.length]] };
  if (t.startsWith(q)) return { score: MATCH_TIER.prefix + brevity, ranges: [[0, q.length]] };

  let at = t.indexOf(q);
  let firstSub = -1;
  while (at !== -1) {
    if (firstSub === -1) firstSub = at;
    if (isWordStart(t, at))
      return { score: MATCH_TIER.wordStart + brevity, ranges: [[at, at + q.length]] };
    at = t.indexOf(q, at + 1);
  }
  if (firstSub !== -1)
    return { score: MATCH_TIER.substring + brevity, ranges: [[firstSub, firstSub + q.length]] };

  // Subsequence: every query character in order; fewer gaps and word-start hits score higher.
  // Each character prefers its next word-start occurrence when the rest still fits after it.
  const chars = [...q].filter((c) => c !== ' ');
  const fits = (from: number, k: number) => {
    let i = from;
    for (let j = k; j < chars.length; j++) {
      i = t.indexOf(chars[j]!, i);
      if (i === -1) return false;
      i++;
    }
    return true;
  };
  const ranges: [number, number][] = [];
  let ti = 0;
  let gaps = 0;
  let starts = 0;
  for (let k = 0; k < chars.length; k++) {
    const ch = chars[k]!;
    let found = t.indexOf(ch, ti);
    if (found === -1) return null;
    if (!isWordStart(t, found)) {
      for (let w = t.indexOf(ch, found + 1); w !== -1; w = t.indexOf(ch, w + 1)) {
        if (isWordStart(t, w) && fits(w + 1, k + 1)) {
          found = w;
          break;
        }
      }
    }
    if (found > ti && ranges.length) gaps++;
    if (isWordStart(t, found)) starts++;
    const last = ranges[ranges.length - 1];
    if (last && last[1] === found) last[1] = found + 1;
    else ranges.push([found, found + 1]);
    ti = found + 1;
  }
  const quality = Math.max(0, 100 - gaps * 15 + starts * 10);
  return { score: MATCH_TIER.subsequence + Math.min(quality, 190), ranges };
}

/** Best match over several texts (e.g. a symbol and its name); ranges belong to `texts[index]`. */
export function matchAny(
  query: string,
  texts: readonly string[],
): (Match & { index: number }) | null {
  let best: (Match & { index: number }) | null = null;
  texts.forEach((text, index) => {
    const m = matchText(query, text);
    if (m && (!best || m.score > best.score)) best = { ...m, index };
  });
  return best;
}

/** Split `text` into plain and highlighted parts for rendering. */
export function highlightParts(text: string, ranges: readonly Range[]) {
  const parts: { text: string; hit: boolean }[] = [];
  let i = 0;
  for (const [a, b] of [...ranges].sort((x, y) => x[0] - y[0])) {
    if (a > i) parts.push({ text: text.slice(i, a), hit: false });
    if (b > a) parts.push({ text: text.slice(Math.max(a, i), b), hit: true });
    i = Math.max(i, b);
  }
  if (i < text.length) parts.push({ text: text.slice(i), hit: false });
  return parts;
}
