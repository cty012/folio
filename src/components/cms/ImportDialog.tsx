"use client";
import { useMemo, useState } from "react";
import type { WorkspaceNovel } from "@/lib/definitions";
import { readManuscript, type ImportEntry } from "@/lib/manuscript-import";
import { countWords } from "@/lib/word-count";
import { fill } from "@/lib/format";
import { useLabels } from "../Labels";
import WordCount from "../WordCount";
import Modal from "./Modal";
import { api } from "./api";

/** Reads a manuscript file in the browser, shows the chapters found in it, and adds them as drafts. */
export default function ImportDialog({ novel, onChanged, onClose }: { novel: WorkspaceNovel; onChanged: (novel: WorkspaceNovel) => void; onClose: () => void }) {
  const t = useLabels();
  const [file, setFile] = useState<{ name: string; bytes: Uint8Array } | null>(null);
  const [markdown, setMarkdown] = useState(false);
  const [entries, setEntries] = useState<ImportEntry[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const chapters = entries?.filter((entry): entry is Extract<ImportEntry, { type: "chapter" }> => entry.type === "chapter") ?? [];
  const counts = useMemo(() => chapters.map(chapter => countWords(chapter.markdown)), [chapters]);
  const volumes = entries?.filter(entry => entry.type === "volume").length ?? 0;
  const words = <WordCount count={counts.reduce((sum, count) => sum + count, 0)} />;

  async function read(next: { name: string; bytes: Uint8Array }, asMarkdown: boolean) {
    setBusy(true); setError(""); setMessage(""); setEntries(null);
    try { setEntries(await readManuscript(next.name, next.bytes, { markdown: asMarkdown })); }
    catch (failure) { setError((failure as Error).message); } finally { setBusy(false); }
  }

  async function submit() {
    setBusy(true); setError("");
    try {
      const next = await api<WorkspaceNovel>({ action: "importChapters", id: novel.id, revision: novel.revision, entries });
      onChanged(next); setMessage(fill(t.imported, { count: chapters.length })); setEntries(null); setFile(null);
    } catch (failure) { setError((failure as Error).message); } finally { setBusy(false); }
  }

  let ordinal = 0;
  return <Modal title={t.import_chapters} onClose={onClose} busy={busy} wide>
    <p className="form-hint">{t.import_hint}</p>
    <div className="edit-form import-form"><fieldset disabled={busy}>
      <label>{t.import_file}<input type="file" accept=".txt,.md,.markdown,.docx,text/plain,text/markdown,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={async event => {
        const chosen = event.target.files?.[0];
        if (!chosen) return;
        const next = { name: chosen.name, bytes: new Uint8Array(await chosen.arrayBuffer()) }, asMarkdown = /\.(md|markdown)$/i.test(chosen.name);
        setFile(next); setMarkdown(asMarkdown); read(next, asMarkdown);
      }} /></label>
      {file && !/\.docx$/i.test(file.name) && <label className="check-field"><input type="checkbox" checked={markdown} onChange={event => { setMarkdown(event.target.checked); read(file, event.target.checked); }} />{t.import_markdown}</label>}
    </fieldset></div>
    {error && <p className="feedback error" role="alert">{error}</p>}
    {message && <p className="feedback success" role="status">{message}</p>}
    {busy && !entries && file && <p className="panel-empty">{t.reading_file}</p>}
    {entries && (chapters.length ? <>
      <p className="find-summary"><span>{volumes ? fill(t.import_summary, { chapters: chapters.length, volumes, words: "" }) : fill(t.import_summary_flat, { chapters: chapters.length, words: "" })}{words}</span></p>
      <ol className="import-preview">{entries.map((entry, index) => entry.type === "volume"
        ? <li key={index} className="import-volume">{entry.title}</li>
        : <li key={index}><span className="chapter-ordinal">{novel.chapters.length + ++ordinal}</span><span className="import-title">{entry.title}</span><WordCount count={counts[ordinal - 1]} /></li>)}</ol>
    </> : <p className="panel-empty">{t.import_none}</p>)}
    <footer className="form-actions">
      <button className="button" disabled={busy} onClick={onClose}>{t.close}</button>
      <button className="button primary" disabled={busy || !chapters.length} onClick={submit}>{fill(t.import_button, { count: chapters.length })}</button>
    </footer>
  </Modal>;
}
