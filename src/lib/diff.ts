// Compares two chapter texts paragraph by paragraph, then marks the changed words inside
// paragraphs that were edited rather than added or removed.

export type Part = { type: "same" | "added" | "removed"; text: string };
/** One paragraph of the comparison. "changed" paragraphs carry word-level parts. */
export type Paragraph = { type: "same" | "added" | "removed" | "changed"; parts: Part[] };

/** Longest-common-subsequence edit script (Myers), as runs of equal, removed and added items. */
export function diffSequences<T>(a: T[], b: T[]): { type: Part["type"]; items: T[] }[] {
  // Trim the shared start and end, which is most of the text in an ordinary revision.
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length, endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB--; }
  const x = a.slice(start, endA), y = b.slice(start, endB);
  const n = x.length, m = y.length, max = n + m, offset = max + 1;
  const trace: Int32Array[] = [];
  const v = new Int32Array(2 * max + 3);
  outer: for (let d = 0; d <= max; d++) {
    trace.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      let i = k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1]) ? v[offset + k + 1] : v[offset + k - 1] + 1;
      let j = i - k;
      while (i < n && j < m && x[i] === y[j]) { i++; j++; }
      v[offset + k] = i;
      if (i >= n && j >= m) break outer;
    }
  }
  // Walk the trace back from the end to recover the script.
  const ops: Part["type"][] = [];
  let i = n, j = m;
  for (let d = trace.length - 1; d > 0; d--) {
    const previous = trace[d], k = i - j;
    const down = k === -d || (k !== d && previous[offset + k - 1] < previous[offset + k + 1]);
    const prevK = down ? k + 1 : k - 1, prevI = previous[offset + prevK], prevJ = prevI - prevK;
    while (i > prevI && j > prevJ) { ops.push("same"); i--; j--; }
    if (down) { ops.push("added"); j--; } else { ops.push("removed"); i--; }
  }
  while (i > 0 && j > 0) { ops.push("same"); i--; j--; }
  ops.reverse();
  const runs: { type: Part["type"]; items: T[] }[] = [];
  const push = (type: Part["type"], item: T) => {
    const last = runs.at(-1);
    if (last?.type === type) last.items.push(item); else runs.push({ type, items: [item] });
  };
  for (let index = 0; index < start; index++) push("same", a[index]);
  let ai = 0, bi = 0;
  for (const op of ops) {
    if (op === "same") { push("same", x[ai++]); bi++; }
    else if (op === "removed") push("removed", x[ai++]);
    else push("added", y[bi++]);
  }
  for (let index = endA; index < a.length; index++) push("same", a[index]);
  return runs;
}

/** Han characters one at a time; other letters and numbers as words; spaces and punctuation alone. */
export function tokens(text: string) {
  return text.match(/\p{Script=Han}|(?:(?!\p{Script=Han})[\p{L}\p{N}\p{M}'’_-])+|\s+|[\s\S]/gu) ?? [];
}

function wordParts(before: string, after: string): Part[] {
  return diffSequences(tokens(before), tokens(after)).map(run => ({ type: run.type, text: run.items.join("") }));
}

export function diffText(before: string, after: string): Paragraph[] {
  const lines = (text: string) => text.replace(/\r\n?/g, "\n").split("\n");
  const result: Paragraph[] = [];
  const runs = diffSequences(lines(before), lines(after));
  for (let index = 0; index < runs.length; index++) {
    const run = runs[index], next = runs[index + 1];
    if (run.type === "same") { for (const line of run.items) result.push({ type: "same", parts: [{ type: "same", text: line }] }); continue; }
    // A removal followed by an addition is an edit: pair the lines and show what changed within them.
    if (run.type === "removed" && next?.type === "added") {
      const pairs = Math.min(run.items.length, next.items.length);
      for (let line = 0; line < pairs; line++) result.push({ type: "changed", parts: wordParts(run.items[line], next.items[line]) });
      for (const line of run.items.slice(pairs)) result.push({ type: "removed", parts: [{ type: "removed", text: line }] });
      for (const line of next.items.slice(pairs)) result.push({ type: "added", parts: [{ type: "added", text: line }] });
      index++;
      continue;
    }
    for (const line of run.items) result.push({ type: run.type, parts: [{ type: run.type, text: line }] });
  }
  return result;
}

/** Blank lines carry no information in a comparison, whether or not they changed. */
export function visibleParagraphs(paragraphs: Paragraph[]) {
  return paragraphs.filter(paragraph => paragraph.parts.some(part => part.text.trim()));
}
