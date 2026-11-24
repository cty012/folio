// Find-and-replace rules shared by the browser (to list matches) and the server (to replace them),
// so both always agree on what matches.

export type SearchOptions = { matchCase?: boolean; wholeWord?: boolean };
export const MAX_FIND = 200;
export const MAX_REPLACE = 1000;

/** A global pattern for a literal search; null when there is nothing to search for. */
export function searchPattern(find: string, { matchCase = false, wholeWord = false }: SearchOptions = {}): RegExp | null {
  if (!find || find.length > MAX_FIND) return null;
  const literal = find.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // \b only understands ASCII; treat any letter, number or underscore as part of a word.
  const body = wholeWord ? `(?<![\\p{L}\\p{N}_])${literal}(?![\\p{L}\\p{N}_])` : literal;
  return new RegExp(body, matchCase ? "gu" : "giu");
}

export function countMatches(text: string, pattern: RegExp) {
  pattern.lastIndex = 0;
  let count = 0;
  while (pattern.exec(text)) count++;
  return count;
}

/** Replaces every match with the literal replacement (no $ patterns). */
export function replaceAll(text: string, pattern: RegExp, replacement: string) {
  pattern.lastIndex = 0;
  return text.replace(pattern, () => replacement);
}

export type Snippet = { before: string; match: string; after: string };

/** Up to `limit` matches with some surrounding text, on one line. */
export function snippets(text: string, pattern: RegExp, limit = 3, radius = 28): Snippet[] {
  const result: Snippet[] = [];
  pattern.lastIndex = 0;
  for (let match = pattern.exec(text); match && result.length < limit; match = pattern.exec(text)) {
    const start = match.index, end = start + match[0].length;
    const before = text.slice(Math.max(0, start - radius), start).replace(/\s+/g, " ");
    const after = text.slice(end, end + radius).replace(/\s+/g, " ");
    result.push({ before: (start > radius ? "…" : "") + before, match: match[0], after: after + (end + radius < text.length ? "…" : "") });
  }
  return result;
}
