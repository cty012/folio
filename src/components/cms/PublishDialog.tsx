"use client";
import { useMemo, useState } from "react";
import type { WorkspaceNovel } from "@/lib/definitions";
import { contentsSections } from "@/lib/contents";
import { fill } from "@/lib/format";
import { useLabels } from "../Labels";
import WordCount from "../WordCount";
import Modal from "./Modal";
import { api } from "./api";

/** Publishes several chapters at once: whole volumes, or everything that is waiting. */
export default function PublishDialog({ novel, onChanged, onClose }: { novel: WorkspaceNovel; onChanged: (novel: WorkspaceNovel) => void; onClose: () => void }) {
  const t = useLabels();
  const position = useMemo(() => new Map(novel.chapters.map((chapter, index) => [chapter.number, index])), [novel.chapters]);
  // Drafts and published chapters with saved changes, grouped as the contents are.
  const groups = useMemo(() => contentsSections(novel, Infinity).map(section => ({
    key: section.key, title: section.volume?.title ?? t.standalone_chapters,
    chapters: section.numbers.map(number => novel.chapters[position.get(number)!]).filter(chapter => !chapter.published || chapter.unpublishedChanges),
  })).filter(group => group.chapters.length), [novel, position, t.standalone_chapters]);
  const waiting = groups.flatMap(group => group.chapters.map(chapter => chapter.number));
  const [selected, setSelected] = useState(() => new Set(waiting));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const chosen = waiting.filter(number => selected.has(number));
  const toggle = (numbers: number[], on: boolean) => setSelected(current => {
    const next = new Set(current);
    for (const number of numbers) if (on) next.add(number); else next.delete(number);
    return next;
  });

  async function publish() {
    setBusy(true); setError(""); setMessage("");
    try {
      const next = await api<WorkspaceNovel>({ action: "publishChapters", id: novel.id, revision: novel.revision, numbers: chosen });
      onChanged(next);
      setMessage(fill(t.published_many, { count: chosen.length }));
    } catch (failure) { setError((failure as Error).message); } finally { setBusy(false); }
  }

  return <Modal title={t.publish_chapters_title} onClose={onClose} busy={busy}>
    <p className="form-hint">{t.publish_hint}</p>
    {error && <p className="feedback error" role="alert">{error}</p>}
    {message && <p className="feedback success" role="status">{message}</p>}
    {!groups.length ? <p className="panel-empty">{t.nothing_to_publish}</p> : <div className="publish-groups">{groups.map(group => {
      const numbers = group.chapters.map(chapter => chapter.number), count = numbers.filter(number => selected.has(number)).length;
      return <fieldset key={group.key} disabled={busy}>
        <legend><label className="check-field"><input type="checkbox" checked={count === numbers.length} ref={box => { if (box) box.indeterminate = count > 0 && count < numbers.length; }}
          onChange={event => toggle(numbers, event.target.checked)} /><strong>{group.title}</strong><small>{count} / {numbers.length}</small></label></legend>
        <ul>{group.chapters.map(chapter => <li key={chapter.number}><label className="check-field">
          <input type="checkbox" checked={selected.has(chapter.number)} onChange={event => toggle([chapter.number], event.target.checked)} />
          <span className="chapter-ordinal">{position.get(chapter.number)! + 1}</span>
          <span className="publish-title">{chapter.title}</span>
          <span className={chapter.published ? "state-badge revised" : "state-badge draft"}>{chapter.published ? t.revised : t.draft}</span>
          <WordCount count={chapter.wordCount ?? 0} />
        </label></li>)}</ul>
      </fieldset>;
    })}</div>}
    <footer className="form-actions">
      <button className="button" disabled={busy} onClick={onClose}>{t.close}</button>
      <button className="button primary" disabled={busy || !chosen.length} onClick={publish}>{fill(t.publish_selected, { count: chosen.length })}</button>
    </footer>
  </Modal>;
}
