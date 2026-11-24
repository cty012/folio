// Reading places kept in this browser: where each chapter was left, and the reader's bookmarks.
// A place is the index of a paragraph (a top-level block of the chapter text), so it survives
// changes to text size, spacing and page width.
import { searchPattern } from "./search.ts";

export type Bookmark = { chapter: number; block: number; title: string; excerpt: string; at: number };
type Places = Record<string, { block: number; total: number; at: number }>;

const placesKey = (novelId: string) => `folio:places:${novelId}`;
const bookmarksKey = (novelId: string) => `folio:bookmarks:${novelId}`;
/** Other open pages of the same novel learn about bookmark changes through this event. */
export const BOOKMARKS_EVENT = "folio:bookmarks";

function read<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) || "null") ?? fallback; } catch { return fallback; }
}
function write(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Places are optional. */ }
}

export function readPlace(novelId: string, chapter: number) {
  return read<Places>(placesKey(novelId), {})[chapter] ?? null;
}
export function savePlace(novelId: string, chapter: number, block: number, total: number) {
  const places = read<Places>(placesKey(novelId), {});
  places[chapter] = { block, total, at: Date.now() };
  // Keep the most recent 500 chapters of each novel.
  const kept = Object.entries(places).sort(([, a], [, b]) => b.at - a.at).slice(0, 500);
  write(placesKey(novelId), Object.fromEntries(kept));
}

export function readBookmarks(novelId: string): Bookmark[] {
  const list = read<Bookmark[]>(bookmarksKey(novelId), []);
  return Array.isArray(list) ? list.filter(item => typeof item?.chapter === "number" && typeof item.block === "number") : [];
}
export function writeBookmarks(novelId: string, list: Bookmark[]) {
  write(bookmarksKey(novelId), list.slice(0, 1000));
  window.dispatchEvent(new Event(BOOKMARKS_EVENT));
}

/** The chapter text's paragraphs, headings, lists and other top-level blocks. */
export const blocksOf = (article: Element) => [...article.children] as HTMLElement[];

/** The first block whose bottom is below `top` pixels from the top of the window. */
export function currentBlock(article: Element, top = 96) {
  const blocks = blocksOf(article);
  const index = blocks.findIndex(block => block.getBoundingClientRect().bottom > top);
  return { index: index < 0 ? Math.max(blocks.length - 1, 0) : index, total: blocks.length };
}

export function scrollToBlock(article: Element, index: number, top = 96, flash = false) {
  const block = blocksOf(article)[Math.min(index, blocksOf(article).length - 1)];
  if (!block) return;
  window.scrollTo({ top: block.getBoundingClientRect().top + window.scrollY - top, behavior: "instant" as ScrollBehavior });
  if (flash) { block.classList.remove("place-flash"); void block.offsetWidth; block.classList.add("place-flash"); }
}

/** The `occurrence`-th match of `query` in the chapter's visible text, as a DOM range (the first one if there are fewer). */
export function findInText(article: Element, query: string, occurrence = 0): Range | null {
  const pattern = searchPattern(query);
  if (!pattern) return null;
  const walker = document.createTreeWalker(article, NodeFilter.SHOW_TEXT);
  const pieces: { node: Text; start: number }[] = [];
  let text = "";
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    // KaTeX repeats each formula as hidden MathML; search the visible copy only.
    if (node.parentElement?.closest(".katex-mathml")) continue;
    pieces.push({ node: node as Text, start: text.length });
    text += (node as Text).data;
  }
  const matches = [...text.matchAll(pattern)];
  const match = matches[occurrence] ?? matches[0];
  if (!match) return null;
  const locate = (offset: number) => {
    const piece = pieces.findLast(item => item.start <= offset)!;
    return { node: piece.node, offset: Math.min(offset - piece.start, piece.node.data.length) };
  };
  const start = locate(match.index), end = locate(match.index + match[0].length);
  const range = document.createRange();
  range.setStart(start.node, start.offset);
  range.setEnd(end.node, end.offset);
  return range;
}
