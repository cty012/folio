"use client";
import { useDeferredValue, useMemo, useState } from "react";
import Link from "next/link";
import type { WorkspaceNovel } from "@/lib/definitions";
import { countMatches, searchPattern, snippets, MAX_FIND, MAX_REPLACE } from "@/lib/search";
import { fill } from "@/lib/format";
import { useLabels } from "../Labels";
import Modal from "./Modal";
import { api } from "./api";

/** Searches chapter titles and saved drafts across the novel, and replaces in the chapters you choose. */
export default function FindReplace({ novel, onChanged, onClose }: { novel: WorkspaceNovel; onChanged: (novel: WorkspaceNovel) => void; onClose: () => void }) {
  const t = useLabels();
  const [find, setFind] = useState("");
  const [replacement, setReplacement] = useState("");
  const [matchCase, setMatchCase] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [excluded, setExcluded] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const query = useDeferredValue(find);
  const results = useMemo(() => {
    const pattern = searchPattern(query, { matchCase, wholeWord });
    if (!pattern) return [];
    return novel.chapters.flatMap((chapter, index) => {
      const inTitle = countMatches(chapter.title, pattern), inText = countMatches(chapter.markdown, pattern);
      return inTitle + inText ? [{ chapter, ordinal: index + 1, inTitle, inText, snippets: snippets(chapter.markdown, pattern) }] : [];
    });
  }, [query, matchCase, wholeWord, novel.chapters]);
  const chosen = results.filter(result => !excluded.has(result.chapter.number));
  const total = (list: typeof results) => list.reduce((sum, result) => sum + result.inTitle + result.inText, 0);

  async function replace() {
    if (!window.confirm(fill(t.replace_confirm, { count: total(chosen), chapters: chosen.length }))) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const done = { count: total(chosen), chapters: chosen.length };
      const next = await api<WorkspaceNovel>({ action: "replaceText", id: novel.id, revision: novel.revision, find, replace: replacement, matchCase, wholeWord, chapters: chosen.map(result => result.chapter.number) });
      onChanged(next); setExcluded(new Set());
      setMessage(fill(t.replace_done, done));
    } catch (failure) { setError((failure as Error).message); } finally { setBusy(false); }
  }

  return <Modal title={t.find_replace} onClose={onClose} busy={busy} wide>
    <div className="edit-form find-form">
      <fieldset disabled={busy}>
        <div className="form-columns">
          <label>{t.find_text}<input type="search" value={find} maxLength={MAX_FIND} data-autofocus onChange={event => { setFind(event.target.value); setMessage(""); setExcluded(new Set()); }} /></label>
          <label>{t.replace_with}<input value={replacement} maxLength={MAX_REPLACE} onChange={event => setReplacement(event.target.value)} /></label>
        </div>
        <div className="find-options">
          <label className="check-field"><input type="checkbox" checked={matchCase} onChange={event => setMatchCase(event.target.checked)} />{t.match_case}</label>
          <label className="check-field"><input type="checkbox" checked={wholeWord} onChange={event => setWholeWord(event.target.checked)} />{t.whole_word}</label>
        </div>
      </fieldset>
    </div>
    <p className="form-hint">{t.replace_hint}</p>
    {error && <p className="feedback error" role="alert">{error}</p>}
    {message && <p className="feedback success" role="status">{message}</p>}
    {query && (results.length ? <>
      <div className="find-summary">
        <label className="check-field"><input type="checkbox" checked={!excluded.size} ref={box => { if (box) box.indeterminate = excluded.size > 0 && excluded.size < results.length; }}
          onChange={event => setExcluded(event.target.checked ? new Set() : new Set(results.map(result => result.chapter.number)))} />{t.select_all}</label>
        <span>{fill(t.match_summary, { count: total(results), chapters: results.length })}</span>
      </div>
      <ol className="find-results">{results.map(result => <li key={result.chapter.number}>
        <input type="checkbox" aria-label={result.chapter.title} checked={!excluded.has(result.chapter.number)} disabled={busy}
          onChange={event => setExcluded(current => { const next = new Set(current); if (event.target.checked) next.delete(result.chapter.number); else next.add(result.chapter.number); return next; })} />
        <div className="find-result">
          <p className="find-result-title"><span className="chapter-ordinal">{result.ordinal}</span><Link href={`/novels/${novel.id}/chapter-${result.chapter.number}/`}>{result.chapter.title}</Link>
            {result.inTitle > 0 && <span className="state-badge">{t.in_title}</span>}<small>{result.inTitle + result.inText}</small></p>
          {result.snippets.map((snippet, index) => <p key={index} className="find-snippet">{snippet.before}<mark>{snippet.match}</mark>{snippet.after}</p>)}
          {result.inText > result.snippets.length && <p className="find-more">{fill(t.more_matches, { count: result.inText - result.snippets.length })}</p>}
        </div>
      </li>)}</ol>
    </> : <p className="panel-empty">{t.no_text_matches}</p>)}
    <footer className="form-actions">
      <button className="button" disabled={busy} onClick={onClose}>{t.close}</button>
      <button className="button primary" disabled={busy || !chosen.length || query !== find} onClick={replace}>{fill(t.replace_in, { chapters: chosen.length })}</button>
    </footer>
  </Modal>;
}
