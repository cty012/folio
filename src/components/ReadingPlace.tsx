"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { BOOKMARKS_EVENT, blocksOf, currentBlock, findInText, readBookmarks, readPlace, savePlace, scrollToBlock, writeBookmarks, type Bookmark } from "@/lib/reading";
import { fill, formatTime } from "@/lib/format";
import { Icon } from "./Icons";
import { useLabels } from "./Labels";

/** The novel's bookmarks, kept in sync with other pages and tabs. */
export function useBookmarks(novelId: string) {
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  useEffect(() => {
    const load = () => setBookmarks(readBookmarks(novelId));
    load();
    window.addEventListener(BOOKMARKS_EVENT, load);
    window.addEventListener("storage", load);
    return () => { window.removeEventListener(BOOKMARKS_EVENT, load); window.removeEventListener("storage", load); };
  }, [novelId]);
  return bookmarks;
}

/** Bookmarks in reading order, each linking to its place. */
export function BookmarkList({ novelId, chapters, bookmarks, onFollow }: { novelId: string; chapters: { number: number; title: string }[]; bookmarks: Bookmark[]; onFollow?: (bookmark: Bookmark) => void }) {
  const t = useLabels();
  const order = new Map(chapters.map((chapter, index) => [chapter.number, index]));
  // Chapters no longer in the novel (or not published) drop out of the list.
  const sorted = bookmarks.filter(item => order.has(item.chapter))
    .sort((a, b) => order.get(a.chapter)! - order.get(b.chapter)! || a.block - b.block);
  if (!sorted.length) return <p className="panel-empty">{t.no_bookmarks}</p>;
  return <ul className="bookmark-list">{sorted.map(item => <li key={`${item.chapter}:${item.block}`}>
    <Link href={`/novels/${novelId}/chapter-${item.chapter}/#b${item.block}`} onClick={() => onFollow?.(item)}>
      <span className="bookmark-chapter">{t.chapter.replace("{number}", String(order.get(item.chapter)! + 1))} · {chapters[order.get(item.chapter)!].title}</span>
      <span className="bookmark-excerpt">{item.excerpt}</span>
      <small>{formatTime(item.at)}</small>
    </Link>
    <button className="icon-button" aria-label={`${t.remove_bookmark}: ${item.excerpt}`} title={t.remove_bookmark}
      onClick={() => writeBookmarks(novelId, readBookmarks(novelId).filter(other => other.chapter !== item.chapter || other.block !== item.block))}><Icon name="close" size={14} /></button>
  </li>)}</ul>;
}

/**
 * Keeps the reader's place in a chapter: returns to it on the next visit, follows bookmark
 * (#b12) and search (#q=word&n=2) links, and offers bookmarks from a small dock.
 */
export default function ReadingPlace({ novelId, number, title, chapters, article, editing = false }: {
  novelId: string; number: number; title: string; chapters: { number: number; title: string }[];
  article: React.RefObject<HTMLElement | null>; editing?: boolean;
}) {
  const t = useLabels();
  const bookmarks = useBookmarks(novelId);
  const [resumed, setResumed] = useState(false);
  const [open, setOpen] = useState(false);
  const [here, setHere] = useState(0);
  const dock = useRef<HTMLDivElement>(null);

  // Arriving: a bookmark or search link wins; otherwise return to a chapter left part-way through.
  useEffect(() => {
    const element = article.current;
    if (!element) return;
    setResumed(false);
    const hash = location.hash.slice(1);
    const bookmark = /^b(\d+)$/.exec(hash);
    const search = new URLSearchParams(hash);
    if (bookmark) { scrollToBlock(element, Number(bookmark[1]), 96, true); return; }
    if (search.get("q")) {
      let scrolled = false;
      const mark = () => {
        const range = findInText(element, search.get("q")!, Number(search.get("n") ?? 0));
        if (!range) return;
        const highlights = (globalThis as { CSS?: { highlights?: Map<string, unknown> } }).CSS?.highlights;
        const Highlight = (globalThis as { Highlight?: new (range: Range) => unknown }).Highlight;
        if (highlights && Highlight) {
          if (!document.getElementById("folio-search-style")) {
            // Assembled here: the stylesheet build (and Tailwind's scan of this file) can't parse this selector yet.
            const selector = ["::", "highlight", "(folio-search)"].join("");
            const style = Object.assign(document.createElement("style"), { id: "folio-search-style", textContent: `${selector}{background:var(--draft-soft);color:var(--foreground)}` });
            document.head.append(style);
          }
          highlights.set("folio-search", new Highlight(range));
        }
        else { getSelection()?.removeAllRanges(); getSelection()?.addRange(range); }
        if (!scrolled) window.scrollTo({ top: range.getBoundingClientRect().top + window.scrollY - window.innerHeight / 3, behavior: "instant" as ScrollBehavior });
        scrolled = true;
      };
      mark();
      // The chapter text can be rendered again while the page starts; mark the match again if so.
      const observer = new MutationObserver(mark);
      observer.observe(element, { childList: true, subtree: true });
      const stop = setTimeout(() => observer.disconnect(), 3000);
      return () => { observer.disconnect(); clearTimeout(stop); };
    }
    const place = readPlace(novelId, number);
    if (place && place.block > 0 && place.block < blocksOf(element).length - 1) {
      scrollToBlock(element, place.block);
      setResumed(true);
    }
  }, [novelId, number, article]);

  // Remember the place while reading, once scrolling settles.
  useEffect(() => {
    let timer = 0;
    const remember = () => {
      const element = article.current;
      if (!element) return;
      const { index, total } = currentBlock(element);
      setHere(index);
      savePlace(novelId, number, index, total);
    };
    const schedule = () => { clearTimeout(timer); timer = window.setTimeout(remember, 400); };
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("pagehide", remember);
    return () => { clearTimeout(timer); window.removeEventListener("scroll", schedule); window.removeEventListener("pagehide", remember); };
  }, [novelId, number, article]);
  useEffect(() => {
    if (!resumed) return;
    const timer = setTimeout(() => setResumed(false), 8000);
    return () => clearTimeout(timer);
  }, [resumed]);
  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !dock.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", dismiss);
    return () => { document.removeEventListener("pointerdown", dismiss); document.removeEventListener("keydown", dismiss); };
  }, [open]);

  const marked = bookmarks.some(item => item.chapter === number && item.block === here);
  function toggle() {
    const element = article.current;
    if (!element) return;
    const { index } = currentBlock(element);
    const list = readBookmarks(novelId);
    if (list.some(item => item.chapter === number && item.block === index)) {
      writeBookmarks(novelId, list.filter(item => item.chapter !== number || item.block !== index));
      return;
    }
    const text = blocksOf(element)[index]?.textContent?.replace(/\s+/g, " ").trim() ?? "";
    writeBookmarks(novelId, [...list, { chapter: number, block: index, title, excerpt: text.length > 60 ? `${text.slice(0, 60)}…` : text, at: Date.now() }]);
    setHere(index);
  }

  if (editing) return null;
  return <>
    {resumed && <div className="resume-notice" role="status">
      <span>{t.resumed_place}</span>
      <button className="text-button" onClick={() => { setResumed(false); window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior }); }}>{t.back_to_start}</button>
    </div>}
    <div className="reader-dock" ref={dock}>
      <button className="dock-button" aria-pressed={marked} onClick={toggle} title={marked ? t.remove_bookmark : t.add_bookmark} aria-label={marked ? t.remove_bookmark : t.add_bookmark}><Icon name="bookmark" size={17} /></button>
      <button className="dock-button" aria-expanded={open} onClick={() => setOpen(!open)} title={t.bookmarks} aria-label={t.bookmarks}><Icon name="list" size={17} />{bookmarks.length > 0 && <small>{bookmarks.length}</small>}</button>
      {open && <div className="dock-panel" role="dialog" aria-label={t.bookmarks}>
        <p className="appearance-label">{fill(t.bookmarks_count, { count: bookmarks.length })}</p>
        <BookmarkList novelId={novelId} chapters={chapters} bookmarks={bookmarks} onFollow={item => {
          setOpen(false);
          // A link within this chapter only changes the address's #, which doesn't scroll by itself.
          if (item.chapter === number && article.current) scrollToBlock(article.current, item.block, 96, true);
        }} />
      </div>}
    </div>
  </>;
}
