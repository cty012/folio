import fs from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { countWords, countingRules } from "./word-count.ts";
import { chapterOrder, contentsOf, filterContents } from "./contents.ts";
import { chapterVersions, deletedChapters as findDeleted, entriesToKeep, restoredPosition, MERGE_SAVES_MS, type HistoryChange, type HistoryChapter, type HistoryEntry } from "./history.ts";
import { MAX_REPLACE, replaceAll, searchPattern } from "./search.ts";
import { WORLD_KINDS } from "./definitions.ts";
import type { ContentsEntry, ChapterVersion, DeletedChapter, HistoryUsage, TrashedNovel, NovelNotes, ChapterNotes, WorldEntry, WritingProgress, Autosave, Volume } from "./definitions.ts";
import type { StoredNovel, WorkspaceNovel, GenreState, NovelCharacter, CharacterRelation } from "./definitions.ts";

export class ContentError extends Error {
  status: number;
  constructor(message: string, status = 400) { super(message); this.status = status; }
}

export function dataDirectory() {
  return path.resolve(process.env.FOLIO_DATA_DIR || path.join(process.cwd(), "data"));
}

function safePath(...parts: string[]) {
  const root = dataDirectory();
  let current = root;
  // Never follow symlinks below the chosen data directory.
  for (const part of parts) {
    for (const segment of part.split("/")) {
      if (!segment || segment === "." || segment === ".." || segment.includes("\\"))
        throw new ContentError("Invalid content path.");
      current = path.join(current, segment);
      if (fs.lstatSync(current, { throwIfNoEntry: false })?.isSymbolicLink())
        throw new ContentError("Content paths must not contain symbolic links.");
    }
  }
  return current;
}

function identifier(value: unknown): string {
  if (typeof value !== "string" || !/^[a-z0-9][a-z0-9_-]{0,99}$/i.test(value))
    throw new ContentError("Use letters, numbers, hyphens, or underscores for a novel ID.");
  return value;
}

function text(value: unknown, name: string, max = 200, empty = false): string {
  if (typeof value !== "string" || (!empty && !value.trim()) || value.length > max)
    throw new ContentError(`${name} must be ${empty ? "at most" : "between 1 and"} ${max.toLocaleString()} characters.`);
  return value;
}

function contentFile(value: unknown): string {
  if (typeof value !== "string" || !/^(chapter-[1-9]\d*\.md|revisions\/[a-f0-9-]+\.md)$/.test(value))
    throw new ContentError("Invalid chapter file reference.");
  return value;
}

/** An optional ISO 8601 publication time, kept only when present. */
function publicationDate(value: unknown): { date?: string } {
  if (value === undefined) return {};
  if (typeof value !== "string" || value.length > 40 || Number.isNaN(Date.parse(value))) throw new ContentError("Invalid publication date.");
  return { date: value };
}

/** Now, as an ISO 8601 time in this computer's time zone, so its date part is the writer's local date. */
export function localTimestamp(date = new Date()) {
  const offset = -date.getTimezoneOffset(), sign = offset >= 0 ? "+" : "-", minutes = Math.abs(offset);
  const local = new Date(date.getTime() + offset * 60_000).toISOString().slice(0, 19);
  return `${local}${sign}${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new ContentError("Expected an object.");
  return value as Record<string, unknown>;
}

type Cast = { characters: NovelCharacter[]; categories: string[]; relations: CharacterRelation[] };

/** Other names for a character or world entry, without blanks or repeats. */
function aliases(value: unknown): { aliases?: string[] } {
  if (value === undefined || value === null) return {};
  if (!Array.isArray(value) || value.length > 20) throw new ContentError("Other names must be a list of at most 20 names.");
  const names = [...new Set(value.map(name => text(name, "Other name", 100, true).trim()).filter(Boolean))];
  return names.length ? { aliases: names } : {};
}

/** Validates world entries, giving hand-written ones without an ID a stable one. */
function worldEntries(raw: unknown = []): WorldEntry[] {
  if (!Array.isArray(raw) || raw.length > 300) throw new ContentError("World entries must be a list of at most 300 entries.");
  const ids = new Set<string>();
  const entries = raw.map(value => {
    const entry = record(value);
    let id = "";
    if (entry.id !== undefined) {
      if (typeof entry.id !== "string" || !/^[a-z0-9][a-z0-9_-]{0,99}$/i.test(entry.id)) throw new ContentError("Use letters, numbers, hyphens, or underscores for a world entry ID.");
      if (ids.has(entry.id)) throw new ContentError("World entry IDs must be unique.");
      id = entry.id; ids.add(id);
    }
    if (!WORLD_KINDS.includes(entry.kind as WorldEntry["kind"])) throw new ContentError("Choose a place, faction, item or other kind of world entry.");
    return { id, name: text(entry.name, "Name").trim(), kind: entry.kind as WorldEntry["kind"],
      description: text(entry.description ?? "", "Description", 10000, true), ...aliases(entry.aliases) };
  });
  let next = 1;
  for (const entry of entries) {
    if (entry.id) continue;
    while (ids.has(`entry-${next}`)) next++;
    entry.id = `entry-${next}`; ids.add(entry.id);
  }
  return entries;
}

/** Validates character profiles together with their categories and relationships. */
function cast(rawCharacters: unknown, rawCategories: unknown = [], rawRelations: unknown = []): Cast {
  if (!Array.isArray(rawCharacters) || rawCharacters.length > 100) throw new ContentError("Characters must be a list of at most 100 profiles.");
  if (!Array.isArray(rawCategories) || rawCategories.length > 50) throw new ContentError("Character categories must be a list of at most 50 names.");
  if (!Array.isArray(rawRelations) || rawRelations.length > 500) throw new ContentError("Character relationships must be a list of at most 500 links.");
  const categories: string[] = [];
  for (const value of rawCategories) {
    const name = text(value, "Category name", 100).trim();
    if (categories.includes(name)) throw new ContentError("Character category names must be unique.");
    categories.push(name);
  }
  const ids = new Set<string>();
  const characters = rawCharacters.map(value => {
    const character = record(value);
    let id = "";
    if (character.id !== undefined) {
      if (typeof character.id !== "string" || !/^[a-z0-9][a-z0-9_-]{0,99}$/i.test(character.id)) throw new ContentError("Use letters, numbers, hyphens, or underscores for a character ID.");
      if (ids.has(character.id)) throw new ContentError("Character IDs must be unique.");
      id = character.id; ids.add(id);
    }
    const category = character.category == null ? "" : text(character.category, "Character category", 100, true).trim();
    // A category used by a character but missing from the list joins the end of it.
    if (category && !categories.includes(category)) {
      if (categories.length >= 50) throw new ContentError("Character categories must be a list of at most 50 names.");
      categories.push(category);
    }
    return {
      id, name: text(character.name, "Character name").trim(),
      role: text(character.role ?? "", "Character role", 200, true).trim(),
      introduction: text(character.introduction ?? "", "Character introduction", 10000, true),
      ...(category ? { category } : {}),
      ...aliases(character.aliases),
    };
  });
  // Hand-written profiles may omit IDs; derive stable ones that avoid explicit IDs.
  let next = 1;
  for (const character of characters) {
    if (character.id) continue;
    while (ids.has(`character-${next}`)) next++;
    character.id = `character-${next}`; ids.add(character.id);
  }
  const relations = rawRelations.map(value => {
    const relation = record(value);
    const { from, to } = relation;
    if (typeof from !== "string" || typeof to !== "string" || !ids.has(from) || !ids.has(to))
      throw new ContentError("Each relationship must connect two existing characters.");
    if (from === to) throw new ContentError("A relationship must connect two different characters.");
    if (relation.mutual !== undefined && typeof relation.mutual !== "boolean") throw new ContentError("Invalid relationship direction.");
    const label = text(relation.label, "Relationship", 60).trim();
    return relation.mutual ? { from, to, label, mutual: true } : { from, to, label };
  });
  return { characters, categories, relations };
}

function normalizeContents(value: unknown, numbers: number[]): ContentsEntry[] {
  if (!Array.isArray(value)) throw new ContentError("Contents must be an ordered list.");
  const seen = new Set<number>(); const volumes = new Set<string>();
  const chapter = (value: unknown) => {
    const raw = record(value);
    if (raw.type !== "chapter" || typeof raw.number !== "number" || !numbers.includes(raw.number) || seen.has(raw.number))
      throw new ContentError("Contents must reference every chapter exactly once, with no nested volumes.");
    seen.add(raw.number);
    return { type: "chapter" as const, number: raw.number };
  };
  const contents = value.map((value): ContentsEntry => {
    const raw = record(value);
    if (raw.type === "chapter") return chapter(raw);
    if (raw.type !== "volume") throw new ContentError("Unknown contents entry.");
    const id = identifier(raw.id);
    if (volumes.has(id)) throw new ContentError("Volume IDs must be unique.");
    volumes.add(id);
    if (!Array.isArray(raw.chapters) || !raw.chapters.length) throw new ContentError("A volume must contain at least one chapter.");
    return { type: "volume", id, title: text(raw.title, "Volume title").trim(), description: text(raw.description ?? "", "Volume description", 10000, true), chapters: raw.chapters.map(chapter) };
  });
  if (seen.size !== numbers.length) throw new ContentError("Contents must reference every chapter exactly once.");
  return contents;
}

function normalize(value: unknown, id: string): StoredNovel {
  const raw = record(value);
  if (!Array.isArray(raw.chapters)) throw new ContentError("Missing chapter list.");
  if (!["ongoing", "completed", "on-hiatus"].includes(String(raw.status))) throw new ContentError("Invalid novel status.");
  if (raw.publication !== undefined && !["draft", "published"].includes(String(raw.publication)))
    throw new ContentError("Invalid publication state.");
  const seen = new Set<number>();
  const chapters = raw.chapters.map(value => {
    const chapter = record(value);
    const number = chapter.number;
    if (typeof number !== "number" || !Number.isSafeInteger(number) || number < 1 || seen.has(number))
      throw new ContentError("Chapter numbers must be unique positive integers.");
    seen.add(number);
    const title = text(chapter.title, "Chapter title");
    const file = contentFile(chapter.contentFile ?? `chapter-${number}.md`);
    // Existing hand-authored novels are published until explicitly changed in the CMS.
    const published = chapter.published === undefined ? { title, contentFile: file }
      : chapter.published === null ? null : {
        title: text(record(chapter.published).title, "Published chapter title"),
        contentFile: contentFile(record(chapter.published).contentFile),
        ...publicationDate(record(chapter.published).date),
      };
    return { number, title, contentFile: file, published };
  });
  const contents = raw.contents === undefined ? undefined : normalizeContents(raw.contents, chapters.map(chapter => chapter.number));
  const ordered = contents ? chapterOrder(contents).map(number => chapters.find(chapter => chapter.number === number)!) : chapters;
  return withCast({
    id, title: text(raw.title, "Title"), author: text(raw.author, "Author"),
    genreKey: text(raw.genreKey ?? raw.genre, "Genre key"),
    genre: genreName(text(raw.genreKey ?? raw.genre, "Genre key")), description: text(raw.description, "Description", 10000, true),
    date: text(raw.date, "Date", 40), status: raw.status as StoredNovel["status"],
    characters: [], // Placeholder that keeps the key's position in index.json.
    publication: (raw.publication ?? "published") as StoredNovel["publication"], chapters: ordered,
    ...(contents ? { contents } : {}),
    ...withWorld(worldEntries(raw.world ?? [])),
  }, cast(raw.characters ?? [], raw.characterCategories ?? [], raw.characterRelations ?? []));
}

const withWorld = (world: WorldEntry[]) => world.length ? { world } : {};

/** Stores a validated cast, leaving empty category and relationship lists out of index.json. */
function withCast(novel: StoredNovel, { characters, categories, relations }: Cast): StoredNovel {
  const result: StoredNovel = { ...novel, characters };
  delete result.characterCategories; delete result.characterRelations;
  if (categories.length) result.characterCategories = categories;
  if (relations.length) result.characterRelations = relations;
  return result;
}

export function readNovel(id: string): StoredNovel | undefined {
  identifier(id);
  recoverPending(id);
  const file = safePath("novels", id, "index.json");
  if (!fs.existsSync(file)) return undefined;
  try { return normalize(JSON.parse(fs.readFileSync(file, "utf8")), id); }
  catch (error) { throw new ContentError(`${id}/index.json: ${(error as Error).message}`); }
}

export function listNovels(): StoredNovel[] {
  const directory = safePath("novels");
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && !entry.name.startsWith("."))
    .map(entry => readNovel(entry.name)).filter((novel): novel is StoredNovel => !!novel);
}

export function readMarkdown(id: string, file: string): string {
  try { return fs.readFileSync(safePath("novels", identifier(id), contentFile(file)), "utf8"); }
  catch (error) { throw new ContentError(`${id}/${file}: ${(error as Error).message}`); }
}

const digest = (markdown: string) => createHash("sha256").update(markdown).digest("hex");

/** A text read from disk with its SHA-256, which names its snapshot and keys its cached word count. */
type Text = { markdown: string; digest: string };
type LoadedNovel = { novel: StoredNovel; texts: { draft: Text; published: Text | null }[]; revision: string };

/** Reads a novel with every chapter's draft and published text, and the revision that detects concurrent edits. */
function loadNovel(id: string): LoadedNovel {
  const novel = readNovel(id);
  if (!novel) throw new ContentError("Novel not found.", 404);
  const read = (file: string): Text => { const markdown = readMarkdown(id, file); return { markdown, digest: digest(markdown) }; };
  const hash = createHash("sha256").update(JSON.stringify(novel));
  const texts = novel.chapters.map(chapter => {
    const draft = read(chapter.contentFile);
    const published = chapter.published ? read(chapter.published.contentFile) : null;
    hash.update(`\n${chapter.number}:${draft.digest}:${published?.digest ?? ""}`);
    return { draft, published };
  });
  return { novel, texts, revision: hash.digest("hex") };
}

/** Bounded memo: forgets the oldest entry once full. */
function remember<V>(map: Map<string, V>, key: string, value: V, limit: number) {
  if (!map.has(key) && map.size >= limit) map.delete(map.keys().next().value!);
  map.set(key, value);
}

// Next loads separate copies of this module for pages and for the API within one server process.
// Keep the caches on the process instead, so opening a chapter also prepares its first save.
// historyFiles: parsed history entries by path. History files never change once written.
type Caches = { rules: string; wordCounts: Map<string, number>; verifiedSnapshots: Map<string, string>; historyFiles: Map<string, HistoryEntry> };
const shared = globalThis as typeof globalThis & { folioContentCaches?: Caches };
const rules = countingRules();
if (shared.folioContentCaches?.rules !== rules || !shared.folioContentCaches.historyFiles)
  shared.folioContentCaches = { rules, wordCounts: new Map(), verifiedSnapshots: new Map(), historyFiles: new Map() };
const { wordCounts, verifiedSnapshots, historyFiles } = shared.folioContentCaches;

// Counting words parses Markdown, which dominated every load; reuse a count until the text changes.
function wordCount(text: Text) {
  let count = wordCounts.get(text.digest);
  if (count === undefined) remember(wordCounts, text.digest, count = countWords(text.markdown), 20_000);
  return count;
}

function toWorkspace({ novel, texts, revision }: LoadedNovel): WorkspaceNovel {
  const chapters = novel.chapters.map((chapter, index) => {
    const { draft, published } = texts[index];
    const unpublishedChanges = !!chapter.published && (chapter.published.title !== chapter.title || published?.digest !== draft.digest);
    return { ...chapter, markdown: draft.markdown, wordCount: wordCount(draft), publishedWordCount: published && wordCount(published), unpublishedChanges };
  });
  return { ...novel, chapters, revision, progress: progressSummary(novel.id) };
}

export function workspaceNovel(id: string): WorkspaceNovel {
  return toWorkspace(loadNovel(id));
}

function writeDurably(file: string, value: string) {
  const descriptor = fs.openSync(file, "wx", 0o600);
  try { fs.writeFileSync(descriptor, value); fs.fsyncSync(descriptor); }
  finally { fs.closeSync(descriptor); }
}

// verifiedSnapshots: snapshots already compared byte for byte, with the size and modification time seen then.
// Re-reading every unchanged snapshot on each save made saves slower as novels grew.
function snapshot(id: string, markdown: string, hash = digest(markdown)) {
  const file = `revisions/${hash}.md`;
  const target = safePath("novels", id, file);
  const stat = fs.statSync(target, { throwIfNoEntry: false });
  if (!stat) {
    fs.mkdirSync(safePath("novels", id, "revisions"), { recursive: true });
    atomicWrite(target, markdown);
    return file;
  }
  const stamp = `${stat.size}:${stat.mtimeMs}`;
  if (verifiedSnapshots.get(target) !== stamp) {
    if (fs.readFileSync(target, "utf8") !== markdown) throw new ContentError("A retained snapshot was modified. Restore it from backup before saving.");
    remember(verifiedSnapshots, target, stamp, 100_000);
  }
  return file;
}

function atomicWrite(file: string, value: string) {
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    writeDurably(temporary, value);
    fs.renameSync(temporary, file);
    const descriptor = fs.openSync(path.dirname(file), "r");
    try { fs.fsyncSync(descriptor); } finally { fs.closeSync(descriptor); }
  } finally { if (fs.existsSync(temporary)) fs.unlinkSync(temporary); }
}

type DraftWrite = { file: string; markdown: string };

function finishPending(id: string) {
  const pending = safePath("novels", id, ".pending.json");
  const transaction = record(JSON.parse(fs.readFileSync(pending, "utf8")));
  const novel = normalize(transaction.novel, id);
  if (!Array.isArray(transaction.writes)) throw new ContentError("Invalid recovery journal.");
  for (const value of transaction.writes) {
    const write = record(value);
    const file = contentFile(write.file);
    if (!/^chapter-[1-9]\d*\.md$/.test(file)) throw new ContentError("Invalid draft recovery path.");
    atomicWrite(safePath("novels", id, file), text(write.markdown, "Chapter content", 2_000_000, true));
  }
  atomicWrite(safePath("novels", id, "index.json"), JSON.stringify(novel, null, 2) + "\n");
  fs.unlinkSync(pending);
}

function recoverPending(id: string) {
  if (!fs.existsSync(safePath("novels", id, ".pending.json"))) return;
  const lock = safePath("novels", id, ".write-lock");
  if (fs.existsSync(lock)) throw new ContentError("A save is incomplete or still running. See README recovery instructions before removing the write lock.", 409);
  fs.mkdirSync(lock);
  try { finishPending(id); } finally { fs.rmdirSync(lock); }
}

/** Writes `novel` and its draft files, first recording `previous` (as loaded under the write lock) in history. */
function commit(novel: StoredNovel, writes: DraftWrite[] = [], previous?: LoadedNovel, change?: HistoryChange) {
  if (previous && !mergesWithLastSave(novel.id, change)) {
    const old: StoredNovel & { change?: HistoryChange } = structuredClone(previous.novel);
    // History points to immutable plain-text content, never mutable draft files.
    old.chapters.forEach((chapter, index) => {
      const { draft, published } = previous.texts[index];
      chapter.contentFile = snapshot(novel.id, draft.markdown, draft.digest);
      if (chapter.published && published) chapter.published.contentFile = snapshot(novel.id, published.markdown, published.digest);
    });
    // Notes which edit replaced this state, so quick repeated saves can share one entry.
    if (change) old.change = change;
    const history = safePath("novels", novel.id, "history");
    fs.mkdirSync(history, { recursive: true });
    atomicWrite(path.join(history, `${Date.now()}-${randomUUID()}.json`), JSON.stringify(old, null, 2) + "\n");
  }
  // Durable intent makes a multi-file save recoverable after interruption.
  atomicWrite(safePath("novels", novel.id, ".pending.json"), JSON.stringify({ novel, writes }));
  finishPending(novel.id);
}

/**
 * A save of the chapter whose save opened the newest history entry, within a few minutes of it, adds
 * no entry of its own: that entry already holds the text from before this run of saves.
 */
function mergesWithLastSave(id: string, change?: HistoryChange) {
  if (change?.action !== "saveChapter") return false;
  const newest = newestHistoryEntry(id);
  return !!newest && Date.now() - newest.time < MERGE_SAVES_MS
    && newest.change?.action === "saveChapter" && newest.change.number === change.number;
}

export type Mutation = Record<string, unknown>;

/** Runs `work` holding the novel's write lock, which every change to its folder takes. */
function withNovelLock<T>(id: string, work: (release: (moved: string) => void) => T): T {
  let lock = safePath("novels", id, ".write-lock");
  try { fs.mkdirSync(lock); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST")
      throw new ContentError("This novel is being saved. Retry shortly. If Folio stopped during a save, see the recovery instructions in README.", 409);
    throw error;
  }
  // A novel moved while locked releases the lock at its new location.
  try { return work(folder => { lock = path.join(folder, ".write-lock"); }); }
  finally { fs.rmdirSync(lock); }
}

function syncDirectories(...directories: string[]) {
  for (const directory of directories) {
    const descriptor = fs.openSync(directory, "r");
    try { fs.fsyncSync(descriptor); } finally { fs.closeSync(descriptor); }
  }
}

export function deleteNovel(input: Mutation): { deleted: true; id: string } {
  const id = identifier(input.id);
  if (!readNovel(id)) throw new ContentError("Novel not found.", 404);
  return withNovelLock(id, moved => {
    if (input.revision !== loadNovel(id).revision)
      throw new ContentError("This novel changed in another tab or editor. Reload before deleting it.", 409);
    const trash = safePath(".trash", "novels");
    fs.mkdirSync(trash, { recursive: true });
    const destination = safePath(".trash", "novels", `${id}--${randomUUID()}`);
    // One atomic move retains the complete manuscript, snapshots and history.
    fs.renameSync(safePath("novels", id), destination);
    moved(destination);
    syncDirectories(safePath("novels"), trash);
    return { deleted: true, id };
  });
}

export function mutateContent(input: Mutation): WorkspaceNovel {
  if (input.action === "createNovel") {
    const title = text(input.title, "Title").trim();
    const id = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0,65) || "novel"}-${randomUUID().slice(0,8)}`;
    const novel: StoredNovel = {
      id, title, author: text(input.author, "Author").trim(),
      genreKey: text(input.genreKey || input.genre || "Uncategorized", "Genre"),
      genre: genreName(text(input.genreKey || input.genre || "Uncategorized", "Genre")),
      description: text(input.description || "", "Description", 10000, true),
      date: new Date().toISOString().slice(0,10), status: "ongoing", publication: "draft", chapters: [],
    };
    fs.mkdirSync(safePath("novels"), { recursive: true });
    fs.mkdirSync(safePath("novels", id));
    commit(novel);
    return workspaceNovel(id);
  }
  const id = identifier(input.id);
  if (!readNovel(id)) throw new ContentError("Novel not found.", 404);
  return withNovelLock(id, () => {
    const current = loadNovel(id);
    if (input.revision !== current.revision)
      throw new ContentError("This novel changed in another tab or editor. Copy your unsaved text, then reload the latest version.", 409);
    let novel = structuredClone(current.novel);
    const writes: DraftWrite[] = [];
    let change: HistoryChange = { action: String(input.action) };
    // Net words added by a save, for the daily writing goal.
    let written = 0;
    // Changing a working file first freezes a published text that still points at it.
    const replaceDraft = (position: number, title: string, markdown: string) => {
      const chapter = novel.chapters[position], { published } = current.texts[position];
      if (chapter.published && published) chapter.published.contentFile = snapshot(id, published.markdown, published.digest);
      chapter.title = title;
      chapter.contentFile = `chapter-${chapter.number}.md`;
      writes.push({ file: chapter.contentFile, markdown });
    };
    if (input.action === "updateNovel") {
      novel.title = text(input.title, "Title").trim();
      novel.author = text(input.author, "Author").trim();
      novel.description = text(input.description, "Description", 10000, true);
      novel.genreKey = text(input.genreKey || novel.genreKey || novel.genre, "Genre");
      novel.genre = genreName(novel.genreKey);
      if (!["ongoing", "completed", "on-hiatus"].includes(String(input.status))) throw new ContentError("Invalid novel status.");
      novel.status = input.status as StoredNovel["status"];
    } else if (input.action === "updateCharacters") {
      // Categories and relationships are optional; omitted ones are kept, minus links to removed characters.
      const kept = new Set(Array.isArray(input.characters) ? input.characters.map(character => (character as Record<string, unknown>)?.id) : []);
      const relations = input.relations ?? (novel.characterRelations ?? []).filter(relation => kept.has(relation.from) && kept.has(relation.to));
      novel = withCast(novel, cast(input.characters, input.categories ?? novel.characterCategories ?? [], relations));
    } else if (input.action === "updateContents") {
      novel.contents = normalizeContents(input.contents, novel.chapters.map(chapter => chapter.number));
    } else if (input.action === "createChapter") {
      let number = Math.max(0, ...novel.chapters.map(chapter => chapter.number)) + 1;
      while (fs.existsSync(safePath("novels", id, `chapter-${number}.md`))) number++;
      if (!Number.isSafeInteger(number)) throw new ContentError("No chapter IDs remain available.");
      if (input.volumeId || input.newVolumeTitle || novel.contents) {
        const contents = contentsOf(novel);
        const entry = { type: "chapter" as const, number };
        if (input.newVolumeTitle) {
          contents.push({ type: "volume", id: randomUUID(), title: text(input.newVolumeTitle, "Volume title").trim(), description: "", chapters: [entry] });
        } else if (input.volumeId) {
          const volume = contents.find(entry => entry.type === "volume" && entry.id === input.volumeId);
          if (!volume || volume.type !== "volume") throw new ContentError("Volume not found.", 404);
          volume.chapters.push(entry);
        } else contents.push(entry);
        novel.contents = contents;
      }
      novel.chapters.push({ number, title: text(input.title, "Chapter title"), contentFile: `chapter-${number}.md`, published: null });
      writes.push({ file: `chapter-${number}.md`, markdown: "" });
    } else if (input.action === "reorder") {
      if (novel.contents?.some(entry => entry.type === "volume")) throw new ContentError("Use the contents organizer to move chapters in volumes.");
      const order = input.order;
      if (!Array.isArray(order) || order.length !== novel.chapters.length || new Set(order).size !== order.length || order.some(number => !novel.chapters.some(chapter => chapter.number === number)))
        throw new ContentError("Order must contain every chapter exactly once.");
      novel.chapters = order.map(number => novel.chapters.find(chapter => chapter.number === number)!);
      if (novel.contents) novel.contents = novel.chapters.map(chapter => ({ type: "chapter", number: chapter.number }));
    } else if (input.action === "updateWorld") {
      const world = worldEntries(input.world);
      delete novel.world;
      novel = { ...novel, ...withWorld(world) };
    } else if (input.action === "publishChapters") {
      // Publishes several chapters, such as a whole volume, as one change.
      const numbers = new Set(Array.isArray(input.numbers) ? input.numbers : []), now = localTimestamp();
      novel.chapters.forEach((chapter, position) => {
        if (!numbers.has(chapter.number)) return;
        const { draft } = current.texts[position];
        const date = chapter.published ? chapter.published.date : now;
        chapter.published = { title: chapter.title, contentFile: snapshot(id, draft.markdown, draft.digest), ...(date ? { date } : {}) };
      });
      if (!novel.chapters.some(chapter => numbers.has(chapter.number))) throw new ContentError("Choose chapters to publish.");
      novel.publication = "published";
    } else if (input.action === "importChapters") {
      // Adds chapters, and the volumes they belong to, after the end of the novel.
      const entries = Array.isArray(input.entries) ? input.entries.map(record) : [];
      if (!entries.length || entries.length > 5000) throw new ContentError("An import must contain between 1 and 5,000 chapters and volumes.");
      const volumes = !!novel.contents || entries.some(entry => entry.type === "volume");
      const contents = contentsOf(novel);
      let volume: Volume | null = null, number = Math.max(0, ...novel.chapters.map(chapter => chapter.number)) + 1;
      for (const entry of entries) {
        if (entry.type === "volume") {
          volume = { type: "volume", id: randomUUID(), title: text(entry.title, "Volume title").trim(), description: text(entry.description ?? "", "Volume description", 10000, true), chapters: [] };
          contents.push(volume);
          continue;
        }
        if (entry.type !== "chapter") throw new ContentError("Unknown import entry.");
        while (fs.existsSync(safePath("novels", id, `chapter-${number}.md`))) number++;
        const file = `chapter-${number}.md`;
        novel.chapters.push({ number, title: text(entry.title, "Chapter title"), contentFile: file, published: null });
        writes.push({ file, markdown: text(entry.markdown, "Chapter content", 2_000_000, true) });
        (volume ? volume.chapters : contents).push({ type: "chapter", number });
        number++;
      }
      if (!writes.length) throw new ContentError("The file has no chapters to import.");
      if (volumes) {
        novel.contents = contents.filter(entry => entry.type === "chapter" || entry.chapters.length);
        novel.chapters = chapterOrder(novel.contents).map(number => novel.chapters.find(chapter => chapter.number === number)!);
      }
    } else if (input.action === "replaceText") {
      // One change, and so one history entry, for the whole replacement.
      const pattern = searchPattern(text(input.find, "Search text"), { matchCase: input.matchCase === true, wholeWord: input.wholeWord === true });
      const replacement = text(input.replace ?? "", "Replacement", MAX_REPLACE, true);
      const numbers = new Set(Array.isArray(input.chapters) ? input.chapters : []);
      if (!pattern) throw new ContentError("Search text must be between 1 and 200 characters.");
      novel.chapters.forEach((chapter, position) => {
        if (!numbers.has(chapter.number)) return;
        const draft = current.texts[position].draft.markdown;
        const title = replaceAll(chapter.title, pattern, replacement), markdown = replaceAll(draft, pattern, replacement);
        if (title === chapter.title && markdown === draft) return;
        replaceDraft(position, text(title, "Chapter title"), text(markdown, "Chapter content", 2_000_000, true));
      });
      if (!writes.length) throw new ContentError("Nothing matched in the chosen chapters. Reload to see the latest text.");
    } else if (input.action === "restoreChapter") {
      const number = input.number;
      if (typeof number !== "number" || novel.chapters.some(chapter => chapter.number === number)) throw new ContentError("That chapter is already in the novel.");
      const found = findDeleted(historyEntries(id), new Set(novel.chapters.map(chapter => chapter.number))).find(item => item.number === number);
      if (!found) throw new ContentError("No retained copy of this chapter was found.", 404);
      const old = found.entry.chapters.get(number)!;
      // The retained working file is the newest text: it was the draft at deletion, or edited since.
      const file = `chapter-${number}.md`;
      if (!fs.existsSync(safePath("novels", id, file))) writes.push({ file, markdown: readMarkdown(id, old.draft) });
      // Restored chapters come back as drafts: a deletion is not undone on a published site until you publish again.
      const chapter = { number, title: old.title, contentFile: file, published: null };
      const { after, volume } = restoredPosition(found.entry, number, new Set(novel.chapters.map(chapter => chapter.number)));
      if (!novel.contents) novel.chapters.splice(after === undefined ? 0 : novel.chapters.findIndex(item => item.number === after) + 1, 0, chapter);
      else {
        const contents = structuredClone(novel.contents), entry = { type: "chapter" as const, number };
        const home = contents.find(item => item.type === "volume" && item.id === volume);
        if (home?.type === "volume") home.chapters.splice(home.chapters.findIndex(item => item.number === after) + 1, 0, entry);
        else contents.splice(after === undefined ? 0 : contents.findIndex(item => item.type === "chapter" ? item.number === after : item.chapters.some(child => child.number === after)) + 1, 0, entry);
        novel.chapters.push(chapter);
        novel.contents = contents;
        novel.chapters = chapterOrder(contents).map(number => novel.chapters.find(item => item.number === number)!);
      }
      change = { action: "restoreChapter", number };
    } else {
      const position = novel.chapters.findIndex(chapter => chapter.number === input.number);
      if (position < 0) throw new ContentError("Chapter not found.", 404);
      const chapter = novel.chapters[position], { draft } = current.texts[position];
      change = { action: String(input.action), number: chapter.number };
      if (input.action === "saveChapter") {
        const markdown = text(input.markdown, "Chapter content", 2_000_000, true);
        written = wordCount({ markdown, digest: digest(markdown) }) - wordCount(draft);
        replaceDraft(position, text(input.title, "Chapter title"), markdown);
      } else if (input.action === "publishChapter") {
        // Freeze publication bytes, even for legacy files edited outside Folio. A revision keeps the first publication
        // date, and a chapter published before dates were recorded stays undated rather than appearing new.
        const date = chapter.published ? chapter.published.date : localTimestamp();
        chapter.published = { title: chapter.title, contentFile: snapshot(id, draft.markdown, draft.digest), ...(date ? { date } : {}) };
        novel.publication = "published";
      } else if (input.action === "unpublishChapter") {
        chapter.published = null;
        if (!novel.chapters.some(item => item.published)) novel.publication = "draft";
      } else if (input.action === "deleteChapter") {
        // Retain Markdown and reserve this route ID even for snapshot-only indexes.
        const retainedFile = `chapter-${chapter.number}.md`;
        if (!fs.existsSync(safePath("novels", id, retainedFile)))
          writes.push({ file: retainedFile, markdown: draft.markdown });
        novel.chapters = novel.chapters.filter(item => item.number !== chapter.number);
        if (novel.contents) novel.contents = filterContents(novel.contents, new Set(novel.chapters.map(chapter => chapter.number)));
        if (!novel.chapters.some(item => item.published)) novel.publication = "draft";
      } else throw new ContentError("Unknown action.");
    }
    commit(novel, writes, current, change);
    if (input.action === "saveChapter" || input.action === "deleteChapter") dropAutosave(id, Number(input.number));
    if (written) {
      // The save itself succeeded; a progress file that cannot be written must not report it as failed.
      try { recordWords(id, written); } catch (error) { console.error(error); }
    }
    return workspaceNovel(id);
  });
}

// ---- Writing progress ----

type Progress = { daily: number | null; target: number | null; days: Record<string, number> };

/** Goals and words written per day, in progress.json. Not part of the manuscript or its history. */
function readProgress(id: string): Progress {
  const file = safePath("novels", id, "progress.json");
  const empty: Progress = { daily: null, target: null, days: {} };
  if (!fs.existsSync(file)) return empty;
  try {
    const raw = record(JSON.parse(fs.readFileSync(file, "utf8")));
    const goal = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : null;
    const days: Record<string, number> = {};
    for (const [day, words] of Object.entries(raw.days && typeof raw.days === "object" ? raw.days : {}))
      if (/^\d{4}-\d{2}-\d{2}$/.test(day) && typeof words === "number" && Number.isFinite(words)) days[day] = Math.round(words);
    return { daily: goal(raw.daily), target: goal(raw.target), days };
  } catch { return empty; }
}

const today = () => localTimestamp().slice(0, 10);

function recordWords(id: string, words: number) {
  const progress = readProgress(id), day = today();
  progress.days[day] = (progress.days[day] ?? 0) + words;
  atomicWrite(safePath("novels", id, "progress.json"), JSON.stringify(progress, null, 2) + "\n");
}

/** Today's words, the goals, and the last 90 days. */
function progressSummary(id: string): WritingProgress {
  const { daily, target, days } = readProgress(id);
  const recent = Object.fromEntries(Object.entries(days).sort(([a], [b]) => a.localeCompare(b)).slice(-90));
  const day = today();
  return { day, today: days[day] ?? 0, daily, target, days: recent };
}

/** Sets the daily word goal and the target length; null clears one. */
export function setGoals(input: Mutation): WritingProgress {
  const id = identifier(input.id);
  if (!readNovel(id)) throw new ContentError("Novel not found.", 404);
  const goal = (value: unknown, name: string) => {
    if (value === null || value === undefined || value === "" || value === 0) return null;
    if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1 || value > 100_000_000) throw new ContentError(`${name} must be a whole number of words.`);
    return value;
  };
  return withNovelLock(id, () => {
    const progress = { ...readProgress(id), daily: goal(input.daily, "Daily goal"), target: goal(input.target, "Target length") };
    atomicWrite(safePath("novels", id, "progress.json"), JSON.stringify(progress, null, 2) + "\n");
    return progressSummary(id);
  });
}

// ---- Autosave ----

const autosaveFile = (id: string, number: number) => safePath("novels", id, ".autosave", `chapter-${number}.json`);

/** Unsaved editor text kept on disk apart from the draft, if any. */
export function readAutosave(id: string, number: number): Autosave | null {
  if (!Number.isSafeInteger(number) || number < 1) return null;
  const file = autosaveFile(identifier(id), number);
  if (!fs.existsSync(file)) return null;
  try {
    const raw = record(JSON.parse(fs.readFileSync(file, "utf8")));
    return typeof raw.title === "string" && typeof raw.markdown === "string" && typeof raw.savedAt === "number" ? { title: raw.title, markdown: raw.markdown, savedAt: raw.savedAt } : null;
  } catch { return null; }
}

function dropAutosave(id: string, number: number) {
  if (Number.isSafeInteger(number) && number > 0) fs.rmSync(autosaveFile(id, number), { force: true });
}

/** Stores the editor's unsaved text in .autosave/ without touching the draft or its history. */
export function autosaveChapter(input: Mutation): { savedAt: number } {
  const id = identifier(input.id), novel = readNovel(id);
  if (!novel) throw new ContentError("Novel not found.", 404);
  const number = input.number;
  if (typeof number !== "number" || !novel.chapters.some(chapter => chapter.number === number)) throw new ContentError("Chapter not found.", 404);
  const copy = { title: text(input.title, "Chapter title", 200, true), markdown: text(input.markdown, "Chapter content", 2_000_000, true), savedAt: Date.now() };
  return withNovelLock(id, () => {
    fs.mkdirSync(safePath("novels", id, ".autosave"), { recursive: true });
    atomicWrite(autosaveFile(id, number), JSON.stringify(copy));
    return { savedAt: copy.savedAt };
  });
}

export function discardAutosave(input: Mutation): { discarded: true } {
  const id = identifier(input.id);
  if (!readNovel(id)) throw new ContentError("Novel not found.", 404);
  return withNovelLock(id, () => { dropAutosave(id, Number(input.number)); return { discarded: true }; });
}

// ---- History ----

const HISTORY_FILE = /^(\d{1,16})-[0-9a-f-]{1,64}\.json$/;

/** Reads one history file into the parts the history views need. */
function parseHistory(id: string, file: string): HistoryEntry | null {
  const target = safePath("novels", id, "history", file);
  const cached = historyFiles.get(target);
  if (cached) return cached;
  let raw: Record<string, unknown>;
  try { raw = record(JSON.parse(fs.readFileSync(target, "utf8"))); } catch { return null; }
  const snapshotFile = (value: unknown) => typeof value === "string" && /^revisions\/[a-f0-9-]+\.md$/.test(value) ? value : null;
  const volumes = new Map<number, string>();
  let order: number[] = [];
  if (Array.isArray(raw.contents)) {
    for (const item of raw.contents as ContentsEntry[]) {
      if (item?.type === "chapter") order.push(item.number);
      else if (item?.type === "volume" && Array.isArray(item.chapters)) for (const child of item.chapters) { order.push(child.number); volumes.set(child.number, item.id); }
    }
  }
  const chapters = new Map<number, HistoryChapter>(), references = new Set<string>();
  for (const value of Array.isArray(raw.chapters) ? raw.chapters : []) {
    const chapter = value && typeof value === "object" ? value as Record<string, unknown> : {};
    const draft = snapshotFile(chapter.contentFile);
    const published = chapter.published && typeof chapter.published === "object" ? snapshotFile((chapter.published as Record<string, unknown>).contentFile) : null;
    if (draft) references.add(draft);
    if (published) references.add(published);
    // Entries written before snapshots existed point at working files, which have changed since.
    if (typeof chapter.number !== "number" || typeof chapter.title !== "string" || !draft) continue;
    chapters.set(chapter.number, { title: chapter.title, draft, published, volume: volumes.get(chapter.number) ?? null });
  }
  if (!order.length) order = [...chapters.keys()];
  const change = raw.change && typeof raw.change === "object" ? raw.change as HistoryChange : undefined;
  const entry: HistoryEntry = { file, time: Number(HISTORY_FILE.exec(file)![1]), change, order, chapters, references };
  remember(historyFiles, target, entry, 20_000);
  return entry;
}

function historyFileNames(id: string): string[] {
  const directory = safePath("novels", id, "history");
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory).filter(file => HISTORY_FILE.test(file))
    .sort((a, b) => Number(HISTORY_FILE.exec(a)![1]) - Number(HISTORY_FILE.exec(b)![1]) || a.localeCompare(b));
}

/** The novel's readable history entries, oldest first. */
function historyEntries(id: string): HistoryEntry[] {
  return historyFileNames(id).map(file => parseHistory(id, file)).filter((entry): entry is HistoryEntry => !!entry);
}

/** Only the newest entry, without reading the rest: every save asks for it. */
function newestHistoryEntry(id: string): HistoryEntry | null {
  const newest = historyFileNames(id).at(-1);
  return newest ? parseHistory(id, newest) : null;
}

function snapshotText(id: string, file: string): Text {
  const markdown = readMarkdown(id, file);
  return { markdown, digest: digest(markdown) };
}

/** Every saved version of a chapter, newest first. */
export function chapterHistory(id: string, number: number): ChapterVersion[] {
  const loaded = loadNovel(id);
  const position = loaded.novel.chapters.findIndex(chapter => chapter.number === number);
  if (position < 0) throw new ContentError("Chapter not found.", 404);
  const chapter = loaded.novel.chapters[position], { draft, published } = loaded.texts[position];
  const draftFile = `revisions/${draft.digest}.md`;
  const modified = fs.statSync(safePath("novels", id, chapter.contentFile)).mtimeMs;
  const versions = chapterVersions(historyEntries(id), number, { title: chapter.title, draft: draftFile, savedAt: modified });
  const publishedFile = published && `revisions/${published.digest}.md`;
  return versions.reverse().slice(0, 500).map((version, index) => {
    const current = index === 0 && version.draft === draftFile && version.title === chapter.title;
    const body = current ? draft : snapshotText(id, version.draft);
    return { file: version.draft, title: version.title, savedAt: version.savedAt, wordCount: wordCount(body), current,
      published: !!chapter.published && version.draft === publishedFile && version.title === chapter.published.title };
  });
}

/** The text of one retained version. The current draft is offered under its snapshot name even before one is written. */
export function readVersion(id: string, number: number, file: string): string {
  if (!/^revisions\/[a-f0-9-]+\.md$/.test(file)) throw new ContentError("Invalid version.");
  if (fs.existsSync(safePath("novels", identifier(id), file))) return readMarkdown(id, file);
  const loaded = loadNovel(id), position = loaded.novel.chapters.findIndex(chapter => chapter.number === number);
  const draft = loaded.texts[position]?.draft;
  if (draft && file === `revisions/${draft.digest}.md`) return draft.markdown;
  throw new ContentError("This version is no longer retained.", 404);
}

/** Deleted chapters that can still be restored, most recently deleted first. */
export function deletedChapters(id: string): DeletedChapter[] {
  const novel = readNovel(id);
  if (!novel) throw new ContentError("Novel not found.", 404);
  return findDeleted(historyEntries(id), new Set(novel.chapters.map(chapter => chapter.number))).map(({ number, entry }) => {
    const chapter = entry.chapters.get(number)!;
    const retained = safePath("novels", id, `chapter-${number}.md`);
    const body = fs.existsSync(retained) ? fs.readFileSync(retained, "utf8") : readMarkdown(id, chapter.draft);
    return { number, title: chapter.title, deletedAt: entry.time, wordCount: wordCount({ markdown: body, digest: digest(body) }) };
  });
}

function directorySize(directory: string, files = fs.existsSync(directory) ? fs.readdirSync(directory) : []) {
  return files.reduce((sum, file) => sum + (fs.statSync(path.join(directory, file), { throwIfNoEntry: false })?.size ?? 0), 0);
}

/** What a cleanup would remove: thinned-out history entries, then snapshots nothing refers to any more. */
function cleanupPlan(id: string, now = Date.now()) {
  const novel = readNovel(id);
  if (!novel) throw new ContentError("Novel not found.", 404);
  const entries = historyEntries(id);
  const historyDirectory = safePath("novels", id, "history"), revisionDirectory = safePath("novels", id, "revisions");
  // Keep what restoring each deleted chapter needs.
  const protect = findDeleted(entries, new Set(novel.chapters.map(chapter => chapter.number))).map(item => item.entry.file);
  const keep = entriesToKeep(entries, now, protect);
  const removeEntries = entries.filter(entry => !keep.has(entry.file)).map(entry => entry.file);
  // Snapshots the current index or a kept entry uses stay, including every published text.
  const used = new Set<string>();
  for (const chapter of novel.chapters) { used.add(chapter.contentFile); if (chapter.published) used.add(chapter.published.contentFile); }
  for (const entry of entries) if (keep.has(entry.file)) for (const file of entry.references) used.add(file);
  // Unreadable or unrecognised history files are never removed, and while any exist no snapshot is either.
  const known = new Set(entries.map(entry => entry.file));
  const unknown = fs.existsSync(historyDirectory) && fs.readdirSync(historyDirectory).some(file => file.endsWith(".json") && !known.has(file));
  const removeFiles = unknown || !fs.existsSync(revisionDirectory) ? []
    : fs.readdirSync(revisionDirectory).filter(file => /^[a-f0-9-]+\.md$/.test(file) && !used.has(`revisions/${file}`));
  const bytes = directorySize(historyDirectory) + directorySize(revisionDirectory);
  const freedBytes = directorySize(historyDirectory, removeEntries) + directorySize(revisionDirectory, removeFiles);
  return { entries, removeEntries, removeFiles, usage: { entries: entries.length, bytes, removableEntries: removeEntries.length, removableFiles: removeFiles.length, freedBytes } };
}

export function historyUsage(id: string): HistoryUsage {
  return cleanupPlan(identifier(id)).usage;
}

/** Thins out old history and deletes the snapshots it no longer needs. Returns the usage afterwards. */
export function cleanHistory(input: Mutation): HistoryUsage {
  const id = identifier(input.id);
  if (!readNovel(id)) throw new ContentError("Novel not found.", 404);
  withNovelLock(id, () => {
    const { removeEntries, removeFiles } = cleanupPlan(id);
    const historyDirectory = safePath("novels", id, "history"), revisionDirectory = safePath("novels", id, "revisions");
    // Entries first: a crash part-way leaves only unreferenced snapshots, which the next cleanup removes.
    for (const file of removeEntries) { fs.rmSync(path.join(historyDirectory, file), { force: true }); historyFiles.delete(path.join(historyDirectory, file)); }
    if (removeEntries.length) syncDirectories(historyDirectory);
    for (const file of removeFiles) { fs.rmSync(path.join(revisionDirectory, file), { force: true }); verifiedSnapshots.delete(path.join(revisionDirectory, file)); }
    if (removeFiles.length) syncDirectories(revisionDirectory);
  });
  return historyUsage(id);
}

// ---- Trash ----

const TRASH_ID = /^([a-z0-9][a-z0-9_-]{0,99})--([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

function trashId(value: unknown) {
  if (typeof value !== "string" || !TRASH_ID.test(value)) throw new ContentError("Invalid trash entry.");
  return value;
}

function folderSize(directory: string): number {
  return fs.readdirSync(directory, { withFileTypes: true }).reduce((sum, entry) => {
    const target = path.join(directory, entry.name);
    return sum + (entry.isDirectory() ? folderSize(target) : entry.isFile() ? fs.statSync(target).size : 0);
  }, 0);
}

/** Deleted novels kept in .trash/novels, most recently deleted first. */
export function listTrash(): TrashedNovel[] {
  const directory = safePath(".trash", "novels");
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory, { withFileTypes: true }).filter(entry => entry.isDirectory() && TRASH_ID.test(entry.name)).map(entry => {
    const folder = safePath(".trash", "novels", entry.name);
    let index: Record<string, unknown> = {};
    try { index = record(JSON.parse(fs.readFileSync(path.join(folder, "index.json"), "utf8"))); } catch { /* Listed by its folder name. */ }
    const id = TRASH_ID.exec(entry.name)![1];
    // Moving a folder into the trash updates its change time.
    return { trashId: entry.name, id, title: typeof index.title === "string" ? index.title : id, author: typeof index.author === "string" ? index.author : "",
      chapterCount: Array.isArray(index.chapters) ? index.chapters.length : 0, deletedAt: fs.statSync(folder).ctimeMs, bytes: folderSize(folder) };
  }).sort((a, b) => b.deletedAt - a.deletedAt);
}

/** Moves a deleted novel back into the library under its original ID. */
export function restoreNovel(input: Mutation): { restored: true; id: string } {
  const name = trashId(input.trashId), id = TRASH_ID.exec(name)![1];
  const source = safePath(".trash", "novels", name);
  if (!fs.existsSync(source)) throw new ContentError("This novel is no longer in the trash.", 404);
  if (fs.existsSync(path.join(source, ".write-lock"))) throw new ContentError("This novel was deleted during a save. See the recovery instructions in README.", 409);
  fs.mkdirSync(safePath("novels"), { recursive: true });
  const destination = safePath("novels", id);
  if (fs.existsSync(destination)) throw new ContentError(`The library already has a novel with the ID “${id}”. Move it aside before restoring this one.`, 409);
  fs.renameSync(source, destination);
  syncDirectories(safePath("novels"), safePath(".trash", "novels"));
  return { restored: true, id };
}

/** Permanently deletes novels from the trash. */
export function purgeTrash(input: Mutation): TrashedNovel[] {
  const names = Array.isArray(input.trashIds) ? input.trashIds.map(trashId) : [];
  if (!names.length) throw new ContentError("Choose novels to delete permanently.");
  for (const name of names) {
    const folder = safePath(".trash", "novels", name);
    if (fs.existsSync(folder)) fs.rmSync(folder, { recursive: true });
  }
  syncDirectories(safePath(".trash", "novels"));
  return listTrash();
}

// ---- Notes ----

const NOTES_LIMIT = 100_000, SUMMARY_LIMIT = 2_000;

/** Private notes: one for the novel and a summary and notes for each chapter, in notes.json. Never exported. */
export function readNotes(id: string): NovelNotes {
  const file = safePath("novels", identifier(id), "notes.json");
  if (!fs.existsSync(file)) return { novel: "", chapters: {} };
  try {
    const raw = record(JSON.parse(fs.readFileSync(file, "utf8")));
    const chapters: Record<string, ChapterNotes> = {};
    for (const [number, value] of Object.entries(raw.chapters && typeof raw.chapters === "object" ? raw.chapters : {})) {
      const notes = value as Record<string, unknown>;
      if (/^[1-9]\d*$/.test(number) && notes && typeof notes === "object")
        chapters[number] = { summary: typeof notes.summary === "string" ? notes.summary : "", notes: typeof notes.notes === "string" ? notes.notes : "" };
    }
    return { novel: typeof raw.novel === "string" ? raw.novel : "", chapters };
  } catch (error) { throw new ContentError(`${id}/notes.json: ${(error as Error).message}`); }
}

/**
 * Saves the novel's notes, or one chapter's summary and notes. `base` is the text the editor started
 * from; a different text on disk means another tab or editor changed it, and the save is refused.
 */
export function saveNotes(input: Mutation): NovelNotes {
  const id = identifier(input.id);
  const novel = readNovel(id);
  if (!novel) throw new ContentError("Novel not found.", 404);
  const base = record(input.base ?? {});
  return withNovelLock(id, () => {
    const notes = readNotes(id);
    const conflict = () => new ContentError("These notes changed in another tab or editor. Copy your text, then reload.", 409);
    if (input.chapter === undefined) {
      if (base.notes !== notes.novel) throw conflict();
      notes.novel = text(input.notes, "Notes", NOTES_LIMIT, true);
    } else {
      const number = input.chapter;
      if (typeof number !== "number" || !novel.chapters.some(chapter => chapter.number === number)) throw new ContentError("Chapter not found.", 404);
      const old = notes.chapters[number] ?? { summary: "", notes: "" };
      if (base.summary !== old.summary || base.notes !== old.notes) throw conflict();
      const next = { summary: text(input.summary ?? "", "Summary", SUMMARY_LIMIT, true), notes: text(input.notes ?? "", "Notes", NOTES_LIMIT, true) };
      if (next.summary || next.notes) notes.chapters[number] = next; else delete notes.chapters[number];
    }
    atomicWrite(safePath("novels", id, "notes.json"), JSON.stringify(notes, null, 2) + "\n");
    return notes;
  });
}

function genreNames(): Record<string, string> {
  const file = safePath("genres.json");
  if (!fs.existsSync(file)) return Object.create(null);
  const result: Record<string, string> = Object.create(null);
  for (const [id, name] of Object.entries(record(JSON.parse(fs.readFileSync(file, "utf8"))))) {
    result[text(id, "Genre key")] = text(name, "Genre name");
  }
  return result;
}
function genreName(id: string) { return genreNames()[id] ?? id; }

export function listGenres(): GenreState {
  const names = genreNames();
  for (const novel of listNovels()) names[novel.genreKey ?? novel.genre] ??= novel.genre;
  const genres = Object.entries(names).map(([id, name]) => ({ id, name })).sort((a, b) => a.id.localeCompare(b.id));
  return { genres, revision: createHash("sha256").update(JSON.stringify(genres)).digest("hex") };
}

export function mutateGenres(input: Mutation): GenreState {
  fs.mkdirSync(dataDirectory(), { recursive: true });
  const lock = safePath(".genres-lock");
  try { fs.mkdirSync(lock); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") throw new ContentError("Genres are being saved. Retry shortly.", 409);
    throw error;
  }
  try {
    const current = listGenres();
    if (current.revision !== input.revision) throw new ContentError("Genres changed. Reload the library before saving.", 409);
    const name = text(input.name, "Genre name").trim();
    const id = input.action === "createGenre" ? name : text(input.genreId, "Genre key");
    if (input.action !== "createGenre" && input.action !== "renameGenre") throw new ContentError("Unknown genre action.");
    if (input.action === "renameGenre" && !current.genres.some(genre => genre.id === id)) throw new ContentError("Genre not found.", 404);
    if (current.genres.some(genre => (genre.id !== id || input.action === "createGenre") && (genre.name.toLocaleLowerCase() === name.toLocaleLowerCase() || genre.id === id))) throw new ContentError("That genre already exists.");
    const names: Record<string, string> = Object.create(null);
    for (const genre of current.genres) names[genre.id] = genre.name;
    names[id] = name;
    const file = safePath("genres.json");
    if (fs.existsSync(file)) {
      fs.mkdirSync(safePath("genre-history"), { recursive: true });
      atomicWrite(safePath("genre-history", `${Date.now()}-${randomUUID()}.json`), fs.readFileSync(file, "utf8"));
    }
    atomicWrite(file, JSON.stringify(names, null, 2) + "\n");
    return listGenres();
  } finally { fs.rmdirSync(lock); }
}
