"use client";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { countMatches, searchPattern, snippets } from "@/lib/search";
import { fill } from "@/lib/format";
import { useLabels } from "./Labels";

type SearchIndex = { chapters: { number: number; title: string; text: string }[] };
const SHOWN = 50;

/** Finds a phrase in the novel's chapter text, loading the text the first time someone searches. */
export default function TextSearch({ novelId, url, query, chapters }: { novelId: string; url: string; query: string; chapters: { number: number }[] }) {
  const t = useLabels();
  const [index, setIndex] = useState<SearchIndex | null>(null);
  const [failed, setFailed] = useState(false);
  const deferred = useDeferredValue(query.trim());
  useEffect(() => {
    if (index || failed || !deferred) return;
    fetch(url, { cache: "no-store" }).then(response => response.ok ? response.json() : Promise.reject()).then(setIndex, () => setFailed(true));
  }, [deferred, index, failed, url]);
  const ordinal = useMemo(() => new Map(chapters.map((chapter, position) => [chapter.number, position + 1])), [chapters]);
  const results = useMemo(() => {
    const pattern = searchPattern(deferred);
    if (!index || !pattern) return null;
    return index.chapters.filter(chapter => ordinal.has(chapter.number)).flatMap(chapter => {
      const count = countMatches(chapter.text, pattern);
      return count ? [{ chapter, count, snippets: snippets(chapter.text, pattern, 2) }] : [];
    });
  }, [index, deferred, ordinal]);
  if (failed) return null;
  const total = results?.reduce((sum, result) => sum + result.count, 0) ?? 0;
  // Opening a result highlights that occurrence in the chapter.
  const link = (number: number, occurrence: number) => `/novels/${novelId}/chapter-${number}/#${new URLSearchParams({ q: deferred, n: String(occurrence) })}`;
  return <section className="text-search" aria-live="polite">
    <h3 className="eyebrow">{t.search_text}{results && results.length > 0 && <small>{fill(t.text_match_count, { count: total, chapters: results.length })}</small>}</h3>
    {!results ? <p className="panel-empty">{t.searching_text}</p> : !results.length ? <p className="panel-empty">{t.no_text_results}</p> : <>
      <ol className="text-results">{results.slice(0, SHOWN).map(result => <li key={result.chapter.number}>
        <Link className="text-result-title" href={link(result.chapter.number, 0)}><span className="chapter-ordinal">{ordinal.get(result.chapter.number)}</span><span>{result.chapter.title}</span><small>{result.count}</small></Link>
        {result.snippets.map((snippet, occurrence) => <Link key={occurrence} className="find-snippet" href={link(result.chapter.number, occurrence)}>{snippet.before}<mark>{snippet.match}</mark>{snippet.after}</Link>)}
      </li>)}</ol>
      {results.length > SHOWN && <p className="find-more">{fill(t.more_chapters, { count: results.length - SHOWN })}</p>}
    </>}
  </section>;
}
