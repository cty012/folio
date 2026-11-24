import type { Novel } from "./definitions";
import { listNovels, readNovel, readMarkdown } from "./content-store.ts";
import { renderMarkdown } from "./markdown.ts";
import { countWords, plainText } from "./word-count.ts";
import { atomFeed, excerpt, FEED_LIMIT, type FeedEntry } from "./feed.ts";
import { contentsOf, filterContents } from "./contents.ts";

// Only this public projection reaches reader pages and their serialized props.
function publicNovel(novel: ReturnType<typeof listNovels>[number]): Novel {
  return {
    id: novel.id, title: novel.title, author: novel.author, genre: novel.genre,
    description: novel.description, date: novel.date, status: novel.status,
    // Other names only help the writer find mentions; readers never see them.
    characters: (novel.characters ?? []).map(({ aliases: _private, ...character }) => character),
    characterCategories: novel.characterCategories ?? [],
    characterRelations: novel.characterRelations ?? [],
    world: (novel.world ?? []).map(({ aliases: _private, ...entry }) => entry),
    contents: filterContents(contentsOf(novel), new Set(novel.chapters.filter(chapter => chapter.published).map(chapter => chapter.number))),
    chapters: novel.chapters.filter(chapter => chapter.published).map(chapter => ({
      number: chapter.number, title: chapter.published!.title,
      wordCount: countWords(readMarkdown(novel.id, chapter.published!.contentFile)),
      ...(chapter.published!.date ? { date: chapter.published!.date } : {}),
    })),
  };
}

export function getAllNovels(): Novel[] {
  return listNovels().filter(novel => novel.publication === "published").map(publicNovel);
}

export function getNovelById(id: string): Novel | undefined {
  const novel = readNovel(id);
  return novel?.publication === "published" ? publicNovel(novel) : undefined;
}

export async function getChapter(id: string, number: number) {
  const novel = getNovelById(id);
  if (!novel) return null;
  const index = novel.chapters.findIndex(chapter => chapter.number === number);
  if (index === -1) return null;
  const stored = readNovel(id)!.chapters.find(chapter => chapter.number === number)!;
  const contentHtml = await renderMarkdown(readMarkdown(id, stored.published!.contentFile));
  return { ...novel.chapters[index], contentHtml,
    prevChapter: novel.chapters[index - 1] || null, nextChapter: novel.chapters[index + 1] || null };
}

// Reserved (not a valid novel ID): Next 15 rejects empty static parameter lists.
export const EMPTY_EXPORT_ID = "_folio-empty";

/** The site-wide feed, or one novel's: the most recently published chapters, newest first. */
export function feedDocument(id?: string): string {
  const stored = listNovels().filter(novel => novel.publication === "published" && (id === undefined || novel.id === id));
  const entries: FeedEntry[] = stored.flatMap(novel => {
    const titled = publicNovel(novel), position = new Map(titled.chapters.map((chapter, index) => [chapter.number, index + 1]));
    // Chapters published before Folio recorded dates have none, and stay out of feeds.
    return novel.chapters.filter(chapter => chapter.published?.date).map(chapter => ({
      id: `urn:folio:${novel.id}:chapter-${chapter.number}`,
      title: id ? chapter.published!.title : `${novel.title} · ${chapter.published!.title}`,
      link: `/novels/${novel.id}/chapter-${chapter.number}/`,
      published: chapter.published!.date!, author: novel.author, category: novel.genre,
      summary: excerpt(plainText(readMarkdown(novel.id, chapter.published!.contentFile))),
      order: position.get(chapter.number) ?? 0,
    }));
  }).sort((a, b) => Date.parse(b.published) - Date.parse(a.published) || b.order - a.order).slice(0, FEED_LIMIT);
  const novel = id === undefined ? undefined : stored[0];
  return atomFeed({
    id: novel ? `urn:folio:${novel.id}` : "urn:folio:library",
    title: novel ? novel.title : "Folio",
    subtitle: novel ? novel.description.slice(0, 500) || undefined : undefined,
    path: novel ? `/novels/${novel.id}/feed.xml` : "/feed.xml",
    // Without dated chapters, a feed is as new as the most recently added novel in it.
    updated: entries[0]?.published ?? `${stored.map(item => item.date).sort().at(-1) ?? "1970-01-01"}T00:00:00Z`,
    entries,
  });
}

/** Each published chapter's readable text, for searching a novel in the reader. */
export function searchDocument(id: string) {
  const novel = readNovel(id);
  if (!novel || novel.publication !== "published") return { chapters: [] };
  return { chapters: novel.chapters.filter(chapter => chapter.published).map(chapter => ({
    number: chapter.number, title: chapter.published!.title, text: plainText(readMarkdown(id, chapter.published!.contentFile)),
  })) };
}

/** The start of a published chapter's text, for link previews. */
export function chapterExcerpt(id: string, number: number) {
  const chapter = readNovel(id)?.chapters.find(item => item.number === number);
  return chapter?.published ? excerpt(plainText(readMarkdown(id, chapter.published.contentFile)), 160) : "";
}
