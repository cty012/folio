// Pure rules for reading and thinning a novel's history. The content store does the file work.
//
// Each history file is the novel's index as it was just before one change, with every chapter's
// draft frozen as an immutable snapshot. So entry i holds the state that change i - 1 produced.

/** A chapter as one history entry recorded it. Files are snapshot paths such as revisions/<sha>.md. */
export type HistoryChapter = { title: string; draft: string; published: string | null; volume: string | null };
/** What replaced the recorded state, when Folio noted it. */
export type HistoryChange = { action: string; number?: number };
export type HistoryEntry = {
  file: string;
  /** Milliseconds since epoch, from the file name. */
  time: number;
  change?: HistoryChange;
  /** Chapter numbers in reading order. */
  order: number[];
  chapters: Map<number, HistoryChapter>;
  /** Every snapshot the entry refers to, including those of chapters it could not fully read. */
  references: Set<string>;
};

export const DAY = 86_400_000;
/** Cleanup keeps every entry this recent, */
export const KEEP_ALL_DAYS = 7;
/** then the last entry of each day up to this age, and the last of each month beyond it. */
export const KEEP_DAILY_DAYS = 90;
/** Saves of the same chapter this close together share one history entry. */
export const MERGE_SAVES_MS = 15 * 60_000;

export type VersionState = { title: string; draft: string; savedAt: number | null };

/**
 * The distinct saved states of one chapter, oldest first. `current` is the chapter as it is now;
 * its savedAt is supplied by the caller (when its file was last written).
 */
export function chapterVersions(entries: HistoryEntry[], number: number, current: VersionState | null): VersionState[] {
  const versions: VersionState[] = [];
  let last = "";
  entries.forEach((entry, index) => {
    const chapter = entry.chapters.get(number);
    if (!chapter) { last = ""; return; }
    const key = `${chapter.title}\0${chapter.draft}`;
    if (key === last) return;
    last = key;
    // The change recorded by the previous entry produced this state.
    versions.push({ title: chapter.title, draft: chapter.draft, savedAt: index > 0 ? entries[index - 1].time : null });
  });
  if (current && `${current.title}\0${current.draft}` !== last) versions.push(current);
  return versions;
}

/** Chapters that history knows but the novel no longer has, with the last entry that held each. */
export function deletedChapters(entries: HistoryEntry[], present: Set<number>): { number: number; entry: HistoryEntry }[] {
  const found = new Map<number, HistoryEntry>();
  for (let index = entries.length - 1; index >= 0; index--) {
    for (const number of entries[index].chapters.keys()) {
      if (!present.has(number) && !found.has(number)) found.set(number, entries[index]);
    }
  }
  return [...found].map(([number, entry]) => ({ number, entry })).sort((a, b) => b.entry.time - a.entry.time || a.number - b.number);
}

/**
 * Which entries a cleanup keeps: everything from the last week, the last entry of each day for
 * three months, the last of each month before that, and the entries that can restore deleted chapters.
 */
export function entriesToKeep(entries: Pick<HistoryEntry, "file" | "time">[], now: number, protect: Iterable<string> = []): Set<string> {
  const keep = new Set(protect);
  const latest = new Map<string, Pick<HistoryEntry, "file" | "time">>();
  for (const entry of entries) {
    const age = now - entry.time;
    if (!Number.isFinite(entry.time) || age < KEEP_ALL_DAYS * DAY) { keep.add(entry.file); continue; }
    const date = new Date(entry.time);
    const bucket = age < KEEP_DAILY_DAYS * DAY ? `day ${date.getFullYear()}-${date.getMonth()}-${date.getDate()}` : `month ${date.getFullYear()}-${date.getMonth()}`;
    const best = latest.get(bucket);
    if (!best || entry.time >= best.time) latest.set(bucket, entry);
  }
  for (const entry of latest.values()) keep.add(entry.file);
  return keep;
}

/** Placement for a restored chapter: back in its volume if that still exists, after the nearest earlier chapter that remains. */
export function restoredPosition(entry: HistoryEntry, number: number, present: Set<number>) {
  const index = entry.order.indexOf(number);
  const after = entry.order.slice(0, Math.max(index, 0)).reverse().find(other => present.has(other));
  return { after, volume: entry.chapters.get(number)?.volume ?? null };
}
