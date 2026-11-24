"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import type { ChapterNotes, NovelNotes, WorkspaceNovel } from "@/lib/definitions";
import { contentsSections } from "@/lib/contents";
import { useLabels } from "../Labels";
import { api } from "./api";

/** Asks before leaving the page, or following a link within Folio, while notes are unsaved. */
function useLeaveWarning(dirty: boolean, question: string) {
  useEffect(() => {
    if (!dirty) return;
    const unload = (event: BeforeUnloadEvent) => event.preventDefault();
    const navigate = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element).closest?.("a");
      if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download") || anchor.getAttribute("href")?.startsWith("#")) return;
      if (!window.confirm(question)) { event.preventDefault(); event.stopPropagation(); }
    };
    window.addEventListener("beforeunload", unload);
    document.addEventListener("click", navigate, true);
    return () => { window.removeEventListener("beforeunload", unload); document.removeEventListener("click", navigate, true); };
  }, [dirty, question]);
}

function useNotesSave<T extends object>(initial: T, save: (base: T, next: T) => Promise<T>) {
  const t = useLabels();
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const dirty = (Object.keys(draft) as (keyof T)[]).some(key => draft[key] !== saved[key]);
  useLeaveWarning(dirty, t.leave_unsaved);
  async function submit() {
    setBusy(true); setError(""); setDone(false);
    try { const next = await save(saved, draft); setSaved(next); setDraft(next); setDone(true); }
    catch (failure) { setError((failure as Error).message); } finally { setBusy(false); }
  }
  const change = (fields: Partial<T>) => { setDraft(current => ({ ...current, ...fields })); setDone(false); };
  return { draft, change, dirty, busy, error, done, submit };
}

function NotesFooter({ dirty, busy, error, done, onSave }: { dirty: boolean; busy: boolean; error: string; done: boolean; onSave: () => void }) {
  const t = useLabels();
  return <>
    {error && <p className="feedback error" role="alert">{error}</p>}
    <footer className="notes-footer">
      <span className="form-hint">{t.notes_private}</span>
      {dirty ? <span className="state-badge unsaved">{t.notes_unsaved}</span> : done && <span className="notes-saved" role="status">{t.notes_saved}</span>}
      <button className="button primary" disabled={busy || !dirty} onClick={onSave}>{busy ? t.saving : t.save_notes}</button>
    </footer>
  </>;
}

/** A chapter's summary and notes, shown beside the text while reading or writing it. */
export function ChapterNotesPanel({ novelId, number, initial, onSaved }: { novelId: string; number: number; initial: ChapterNotes; onSaved?: (notes: ChapterNotes) => void }) {
  const t = useLabels();
  const notes = useNotesSave(initial, async (base, next) => {
    const result = await api<NovelNotes>({ action: "saveNotes", id: novelId, chapter: number, summary: next.summary, notes: next.notes, base });
    const saved = result.chapters[number] ?? { summary: "", notes: "" };
    onSaved?.(saved);
    return saved;
  });
  const shortcut = (event: React.KeyboardEvent) => {
    if ((event.metaKey || event.ctrlKey) && event.key === "s") { event.preventDefault(); event.stopPropagation(); if (notes.dirty && !notes.busy) notes.submit(); }
  };
  return <section className="notes-panel" aria-label={t.notes} onKeyDown={shortcut}>
    <div className="edit-form notes-fields">
      <label>{t.chapter_summary}<textarea rows={2} maxLength={2000} value={notes.draft.summary} disabled={notes.busy} placeholder={t.chapter_summary_placeholder} onChange={event => notes.change({ summary: event.target.value })} /></label>
      <label>{t.notes}<textarea rows={5} maxLength={100000} value={notes.draft.notes} disabled={notes.busy} placeholder={t.chapter_notes_placeholder} onChange={event => notes.change({ notes: event.target.value })} /></label>
    </div>
    <NotesFooter dirty={notes.dirty} busy={notes.busy} error={notes.error} done={notes.done} onSave={notes.submit} />
  </section>;
}

/** The novel's notes and an outline of chapter summaries in reading order. */
export function NovelNotesPanel({ novel, initial }: { novel: WorkspaceNovel; initial: NovelNotes }) {
  const t = useLabels();
  const notes = useNotesSave({ notes: initial.novel }, async (base, next) => {
    const result = await api<NovelNotes>({ action: "saveNotes", id: novel.id, notes: next.notes, base });
    return { notes: result.novel };
  });
  const position = new Map(novel.chapters.map((chapter, index) => [chapter.number, index + 1]));
  const sections = contentsSections(novel, Infinity);
  return <div className="notes-tab">
    <section className="notes-panel novel-notes" aria-label={t.notes}>
      <div className="edit-form notes-fields">
        <label><span className="sr-only">{t.notes}</span><textarea rows={8} maxLength={100000} value={notes.draft.notes} disabled={notes.busy} placeholder={t.novel_notes_placeholder} onChange={event => notes.change({ notes: event.target.value })}
          onKeyDown={event => { if ((event.metaKey || event.ctrlKey) && event.key === "s") { event.preventDefault(); if (notes.dirty && !notes.busy) notes.submit(); } }} /></label>
      </div>
      <NotesFooter dirty={notes.dirty} busy={notes.busy} error={notes.error} done={notes.done} onSave={notes.submit} />
    </section>
    {novel.chapters.length > 0 && <section className="story-outline" aria-labelledby="outline-heading">
      <div className="panel-heading"><h2 id="outline-heading">{t.outline}</h2></div>
      <p className="form-hint">{t.outline_hint}</p>
      {sections.map(section => <div key={section.key} className="story-outline-section">
        {section.volume && <h3>{section.volume.title}</h3>}
        <ol>{section.numbers.map(number => {
          const chapter = novel.chapters[position.get(number)! - 1], summary = initial.chapters[number]?.summary;
          return <li key={number}>
            <Link href={`/novels/${novel.id}/chapter-${number}/?notes=1`}><span className="chapter-ordinal">{position.get(number)}</span><span className="story-outline-title">{chapter.title}</span></Link>
            <p className={summary ? "story-outline-summary" : "story-outline-summary empty"}>{summary || t.no_summary}</p>
          </li>;
        })}</ol>
      </div>)}
    </section>}
  </div>;
}
