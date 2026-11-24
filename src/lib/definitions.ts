export type NovelStatus = "ongoing" | "completed" | "on-hiatus";
export type ChapterEntry = { type: "chapter"; number: number };
export type Volume = { type: "volume"; id: string; title: string; description: string; chapters: ChapterEntry[] };
export type ContentsEntry = ChapterEntry | Volume;

export type NovelCharacter = {
  /** Stable identity used by relationships. Assigned on load when a hand-written profile has none. */
  id: string;
  name: string;
  role: string;
  introduction: string;
  /** Name of one of the novel's character categories. Omitted when uncategorized. */
  category?: string;
  /** Other names used in the text. Writing workspace only: they find mentions and are never exported. */
  aliases?: string[];
};

export const WORLD_KINDS = ["place", "faction", "item", "other"] as const;
export type WorldKind = typeof WORLD_KINDS[number];
/** A place, faction, item or idea in the story's world. Reader-facing, like characters. */
export type WorldEntry = { id: string; name: string; kind: WorldKind; description: string; aliases?: string[] };

/** A labelled link between two characters: "{from} is {to}'s {label}", or both ways when mutual. */
export type CharacterRelation = { from: string; to: string; label: string; mutual?: boolean };

export type Chapter = {
  /** Stable route/file identity. Loaded chapter arrays follow the flattened reading order. */
  number: number;
  title: string;
  /** Derived from chapter text; never stored in index.json. */
  wordCount?: number;
  /** When the chapter was first published (ISO 8601 with the writer's UTC offset). Reader-facing. */
  date?: string;
};

export type StoredChapter = Chapter & {
  contentFile: string;
  published: { title: string; contentFile: string; date?: string } | null;
};

export type StoredNovel = Omit<Novel, "chapters"> & {
  publication: "draft" | "published";
  genreKey?: string;
  chapters: StoredChapter[];
};

/** Words written per day (net, by the writer's local date) and the novel's goals. */
export type WritingProgress = {
  /** The writer's local date (YYYY-MM-DD) and the words written on it. */
  day: string; today: number;
  daily: number | null; target: number | null;
  days: Record<string, number>;
};
/** Unsaved editor text the writing workspace stored on disk, apart from the draft. */
export type Autosave = { title: string; markdown: string; savedAt: number };

export type WorkspaceNovel = Omit<StoredNovel, "chapters"> & {
  revision: string;
  progress: WritingProgress;
  chapters: (StoredChapter & {
    markdown: string;
    publishedWordCount: number | null;
    /** True when a published chapter's saved title or text differs from its published snapshot. */
    unpublishedChanges: boolean;
  })[];
};

export type Novel = {
  id: string;
  title: string;
  genre: string;
  author: string;
  date: string;  // Format: YYYY-MM-DD
  description: string;
  status: NovelStatus;
  characters?: NovelCharacter[];
  /** Display order of character categories. */
  characterCategories?: string[];
  characterRelations?: CharacterRelation[];
  world?: WorldEntry[];
  contents?: ContentsEntry[];
  chapters: Chapter[];
};

export type BookView = Omit<Novel, "chapters"> & {
  publication?: "draft" | "published";
  genreKey?: string;
  /** CMS only: "revised" is a published chapter whose saved draft has changed since publishing. */
  chapters: (Chapter & { state?: "draft" | "published" | "revised" })[];
};
export type GenreState = { genres: { id: string; name: string }[]; revision: string };

/** One saved state of a chapter: an entry in its history, or the current draft. */
export type ChapterVersion = {
  /** The immutable snapshot holding this text, such as revisions/<sha256>.md. */
  file: string;
  title: string;
  /** When this version was saved (ms since epoch); null for the earliest state history recorded. */
  savedAt: number | null;
  wordCount: number;
  current: boolean;
  /** The text readers currently see. */
  published: boolean;
};
export type DeletedChapter = { number: number; title: string; deletedAt: number; wordCount: number };
/** Disk used by a novel's history, and what a cleanup would remove. */
export type HistoryUsage = { entries: number; bytes: number; removableEntries: number; removableFiles: number; freedBytes: number };
export type TrashedNovel = { trashId: string; id: string; title: string; author: string; chapterCount: number; deletedAt: number; bytes: number };
/** Private writing notes. Never exported. */
export type ChapterNotes = { summary: string; notes: string };
export type NovelNotes = { novel: string; chapters: Record<string, ChapterNotes> };
