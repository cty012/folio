"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { countWords } from "@/lib/word-count";
import type { Autosave, ChapterNotes, WorkspaceNovel } from "@/lib/definitions";
import { fill, formatTime } from "@/lib/format";
import { bookView } from "@/lib/book-view";
import ReaderView from "../ReaderView";
import { Icon } from "../Icons";
import { useLabels } from "../Labels";
import { api } from "./api";
import DeleteDialog from "./DeleteDialog";
import Menu from "./Menu";
import WordCount from "../WordCount";
import { lastInVolume } from "@/lib/contents";
import { proseClass } from "@/lib/prose";
import VersionHistory from "./VersionHistory";
import { ChapterNotesPanel } from "./Notes";

const NOTES_OPEN_KEY = "folio:notes-open";
const AUTOSAVE_KEY = "folio:autosave";
/** Seconds of quiet typing before the editor's text is copied to disk. */
const AUTOSAVE_DELAY = 4_000;

export default function ChapterEditor({ initialNovel, number, initialHtml, initialPublishedHtml, initialNotes, initialAutosave = null, startEditing = false, startNotes = false }: {
  initialNovel: WorkspaceNovel; number: number; initialHtml: string; initialPublishedHtml: string | null;
  initialNotes: ChapterNotes; initialAutosave?: Autosave | null; startEditing?: boolean; startNotes?: boolean;
}) {
  const t = useLabels();
  const [novel, setNovel] = useState(initialNovel);
  const chapter = novel.chapters.find(chapter => chapter.number === number)!;
  const [title, setTitle] = useState(chapter.title);
  const [markdown, setMarkdown] = useState(chapter.markdown);
  const liveWordCount = useMemo(() => countWords(markdown), [markdown]);
  const [savedHtml, setSavedHtml] = useState(initialHtml);
  const [publishedHtml, setPublishedHtml] = useState(initialPublishedHtml);
  const [editing, setEditing] = useState(startEditing);
  const [showPublished, setShowPublished] = useState(false);
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [history, setHistory] = useState(false);
  const [notesOpen, setNotesOpen] = useState(startNotes);
  const [hasNotes, setHasNotes] = useState(!!(initialNotes.summary || initialNotes.notes));
  const [message, setMessage] = useState("");
  const [recovery, setRecovery] = useState<{ title: string; markdown: string } | null>(null);
  const [focus, setFocus] = useState(false);
  const [autosaveOn, setAutosaveOn] = useState(false);
  const [autosavedAt, setAutosavedAt] = useState<number | null>(null);
  // An autosaved copy from an earlier visit that differs from the saved draft.
  const [autosaved, setAutosaved] = useState(initialAutosave && (initialAutosave.title !== initialNovel.chapters.find(item => item.number === number)?.title
    || initialAutosave.markdown !== initialNovel.chapters.find(item => item.number === number)?.markdown) ? initialAutosave : null);
  const key = `folio:draft:${novel.id}:${number}`;
  const dirty = title !== chapter.title || markdown !== chapter.markdown;
  const allowNavigation = useRef(false);

  // The notes panel stays open or closed across chapters, in this browser.
  useEffect(() => {
    try { if (localStorage.getItem(NOTES_OPEN_KEY) === "1") setNotesOpen(true); } catch { /* Closed by default. */ }
  }, []);
  function toggleNotes() {
    const open = !notesOpen;
    setNotesOpen(open);
    try { localStorage.setItem(NOTES_OPEN_KEY, open ? "1" : "0"); } catch { /* Not remembered. */ }
  }
  useEffect(() => {
    try {
      const copy = JSON.parse(localStorage.getItem(key) || "null");
      // The browser's copy and the autosave usually hold the same text; offer it once.
      const sameAsAutosave = autosaved && copy?.title === autosaved.title && copy?.markdown === autosaved.markdown;
      if (typeof copy?.title === "string" && typeof copy?.markdown === "string" && (copy.title !== chapter.title || copy.markdown !== chapter.markdown) && !sameAsAutosave) setRecovery(copy);
    } catch { /* Browser storage is optional. */ }
  }, [key]);
  useEffect(() => {
    try { setAutosaveOn(localStorage.getItem(AUTOSAVE_KEY) === "1"); } catch { /* Off by default. */ }
  }, []);
  // Copies unsaved text to disk shortly after typing pauses. Failures are retried on the next pause.
  useEffect(() => {
    if (!autosaveOn || !editing || !dirty) return;
    const timer = setTimeout(() => {
      api<{ savedAt: number }>({ action: "autosave", id: novel.id, number, title, markdown }).then(result => setAutosavedAt(result.savedAt), () => {});
    }, AUTOSAVE_DELAY);
    return () => clearTimeout(timer);
  }, [autosaveOn, editing, dirty, title, markdown, novel.id, number]);
  function toggleAutosave(on: boolean) {
    setAutosaveOn(on);
    try { localStorage.setItem(AUTOSAVE_KEY, on ? "1" : "0"); } catch { /* Not remembered. */ }
  }
  function discardAutosave() {
    setAutosaved(null); setAutosavedAt(null);
    api({ action: "discardAutosave", id: novel.id, number }).catch(() => {});
  }
  // Focus mode hides everything but the text; Escape leaves it.
  useEffect(() => {
    if (!focus) return;
    document.documentElement.dataset.focus = "1";
    const leave = (event: KeyboardEvent) => { if (event.key === "Escape") setFocus(false); };
    window.addEventListener("keydown", leave);
    return () => { delete document.documentElement.dataset.focus; window.removeEventListener("keydown", leave); };
  }, [focus]);
  useEffect(() => { if (!editing) setFocus(false); }, [editing]);
  useEffect(() => {
    if (dirty) {
      try { localStorage.setItem(key, JSON.stringify({ title, markdown })); } catch { /* Disk saving remains available. */ }
    }
  }, [dirty, key, title, markdown]);
  useEffect(() => {
    allowNavigation.current = false;
    const unload = (event: BeforeUnloadEvent) => { if (dirty && !allowNavigation.current) event.preventDefault(); };
    const navigate = (event: MouseEvent) => {
      if (!dirty || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element).closest?.("a");
      if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download") || anchor.getAttribute("href")?.startsWith("#")) return;
      if (!window.confirm(t.leave_unsaved)) { event.preventDefault(); event.stopPropagation(); }
      else allowNavigation.current = true;
    };
    window.addEventListener("beforeunload", unload);
    document.addEventListener("click", navigate, true);
    return () => { window.removeEventListener("beforeunload", unload); document.removeEventListener("click", navigate, true); };
  }, [dirty, t.leave_unsaved]);

  function forgetRecovery() {
    try { localStorage.removeItem(key); } catch {}
    setRecovery(null);
  }
  async function run(action: () => Promise<void>) {
    setBusy(true); setError(""); setMessage("");
    try { await action(); } catch (error) { setError((error as Error).message); } finally { setBusy(false); }
  }
  async function mutate(action: string, fields: object = {}) {
    return api<WorkspaceNovel>({ action, id: novel.id, revision: novel.revision, number, ...fields });
  }
  async function save() {
    if (!dirty || busy || !title.trim()) return;
    await run(async () => {
      // Render the reading view alongside the save instead of before it; a failure is reported after saving.
      const rendering = api<{ html: string }>({ action: "preview", markdown });
      rendering.catch(() => {});
      const next = await mutate("saveChapter", { title, markdown });
      // Saving the chapter also removes its autosaved copy on disk.
      setNovel(next); forgetRecovery(); setAutosaved(null); setAutosavedAt(null);
      setSavedHtml((await rendering).html); setMessage(t.saved);
    });
  }
  async function publish(remove = false) {
    await run(async () => {
      const next = await mutate(remove ? "unpublishChapter" : "publishChapter");
      setNovel(next); setPublishedHtml(remove ? null : savedHtml); setShowPublished(false);
      setMessage(remove ? t.unpublished_notice : t.published_notice);
    });
  }
  async function reload() {
    if (dirty && !window.confirm(t.confirm_discard)) return;
    await run(async () => {
      const next = await api<WorkspaceNovel>(`/api/cms/?id=${encodeURIComponent(novel.id)}`);
      const item = next.chapters.find(chapter => chapter.number === number);
      if (!item) throw new Error("This chapter was removed from the index. Return to the novel to load its latest contents.");
      const rendered = await api<{ html: string }>({ action: "preview", markdown: item.markdown });
      // Reload the whole document to also refresh the published snapshot.
      setNovel(next); setTitle(item.title); setMarkdown(item.markdown); setSavedHtml(rendered.html);
      forgetRecovery(); allowNavigation.current = true; window.location.reload();
    });
  }
  // ⌘S / Ctrl+S saves from anywhere on the page while editing, not only from the text fields.
  // The notes panel handles the shortcut first for its own fields.
  const latestSave = useRef(save);
  latestSave.current = save;
  useEffect(() => {
    if (!editing) return;
    const shortcut = (event: KeyboardEvent) => { if ((event.metaKey || event.ctrlKey) && event.key === "s") { event.preventDefault(); latestSave.current(); } };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [editing]);
  // Compares the saved draft with the published snapshot; unsaved typing is reported separately.
  const changed = !!chapter.published && chapter.unpublishedChanges;
  const upToDate = !!chapter.published && !chapter.unpublishedChanges;
  const comparing = showPublished && changed;
  const status = dirty ? <span className="state-badge unsaved">{t.unsaved}</span>
    : changed ? <span className="state-badge revised" title={t.revised_hint}>{t.unpublished_changes}</span>
    : upToDate ? <span className="state-badge published">{t.matches_published}</span>
    : <span className="state-badge">{t.working_draft}</span>;
  const progress = novel.progress;
  const today = editing && <span className={progress.daily && progress.today >= progress.daily ? "today-words met" : "today-words"} title={t.progress}>
    {fill(t.words_today, { count: `${progress.today > 0 ? "+" : ""}${progress.today.toLocaleString()}` })}{progress.daily ? ` / ${progress.daily.toLocaleString()}` : ""}
  </span>;
  const saveButton = <button className="button primary" disabled={busy || !dirty || !title.trim()} onClick={save}><Icon name="check" size={15} />{busy ? t.saving : t.save_draft}</button>;
  // In focus mode only the essentials stay: where the text stands, saving, and the way out.
  const focusBar = <>
    {status}<WordCount count={liveWordCount} />{today}
    <span className="tools-spacer" />
    {saveButton}
    <button className="button" onClick={() => setFocus(false)} title="Esc"><Icon name="close" size={15} />{t.exit_focus}</button>
  </>;
  const toolbar = focus ? focusBar : <>
    {changed && !editing && !dirty && <div className="segmented">
      <button aria-pressed={!comparing} disabled={busy} onClick={() => setShowPublished(false)}>{t.working_draft}</button>
      <button aria-pressed={comparing} disabled={busy} onClick={() => setShowPublished(true)}>{t.published_version}</button>
    </div>}
    {status}
    {editing && <WordCount count={liveWordCount} />}
    {today}
    <span className="tools-spacer" />
    {editing && <button className="button" onClick={() => setFocus(true)} title={t.focus}><Icon name="focus" size={15} />{t.focus}</button>}
    <button className={hasNotes ? "button has-notes" : "button"} aria-pressed={notesOpen} aria-controls="chapter-notes" onClick={toggleNotes}><Icon name="note" size={15} />{t.notes}</button>
    {!editing ? <button className="button primary" disabled={busy} onClick={() => { setShowPublished(false); setEditing(true); }}><Icon name="edit" size={15} />{t.edit_chapter}</button> : <>
      <button className="button" disabled={busy} onClick={() => {
        if (dirty && !window.confirm(t.confirm_discard)) return;
        setTitle(chapter.title); setMarkdown(chapter.markdown); setEditing(false); setPreviewHtml(null); forgetRecovery();
        // Discarding the text also discards the copy autosaved during this visit.
        if (autosavedAt) discardAutosave();
      }}>{t.close}</button>
      {saveButton}
    </>}
    <button className="button" disabled={busy || dirty || upToDate} title={upToDate ? t.matches_published : undefined} onClick={() => publish()}>{chapter.published ? t.publish_revision : t.publish_chapter}</button>
    <Menu label={t.more_actions}>
      <button disabled={busy} onClick={() => { setError(""); setHistory(true); }}><Icon name="history" size={15} />{t.version_history}</button>
      {chapter.published && <button disabled={busy || dirty} onClick={() => publish(true)}>{t.unpublish}</button>}
      <button className="danger" disabled={busy || dirty || !!recovery} title={dirty || recovery ? t.delete_save_first : undefined} onClick={() => { setError(""); setDeleting(true); }}><Icon name="trash" size={15} />{t.delete_chapter}</button>
    </Menu>
  </>;
  const notice = <>
    {error && <p className="feedback error" role="alert">{error}</p>}
    {message && <p className="feedback success" role="status">{message}</p>}
    {recovery && <div className="feedback recovery"><span>{t.recover_title}</span><button className="text-button" disabled={busy} onClick={() => { setTitle(recovery.title); setMarkdown(recovery.markdown); setEditing(true); setShowPublished(false); setRecovery(null); }}>{t.restore_text}</button><button className="text-button" disabled={busy} onClick={forgetRecovery}>{t.dismiss}</button></div>}
    {autosaved && !dirty && <div className="feedback recovery"><span>{fill(t.autosave_available, { time: formatTime(autosaved.savedAt) })}</span>
      <button className="text-button" disabled={busy} onClick={() => { setTitle(autosaved.title); setMarkdown(autosaved.markdown); setEditing(true); setShowPublished(false); setPreviewHtml(null); }}>{t.restore_autosave}</button>
      <button className="text-button" disabled={busy} onClick={discardAutosave}>{t.dismiss}</button></div>}
  </>;
  // While editing, the chapter heading itself becomes the title field.
  const titleField = editing ? <label className="inline-title"><span className="sr-only">{t.chapter_title}</span><input className="chapter-title-input" value={title} maxLength={200} disabled={busy} placeholder={t.chapter_title} onChange={event => { setTitle(event.target.value); setMessage(""); }} /></label> : undefined;
  const editor = editing ? <section className="inline-editor">
    <div className="editor-tabs"><div className="segmented"><button aria-pressed={previewHtml === null} onClick={() => setPreviewHtml(null)} disabled={busy}>{t.write}</button><button aria-pressed={previewHtml !== null} disabled={busy} onClick={() => run(async () => { setPreviewHtml((await api<{ html: string }>({ action: "preview", markdown })).html); })}>{t.preview_draft}</button></div><span>Markdown</span></div>
    {previewHtml !== null ? <article className={`${proseClass(previewHtml)} editor-preview`} dangerouslySetInnerHTML={{ __html: previewHtml }} /> : <label className="manuscript-field"><span className="sr-only">{t.markdown}</span><textarea value={markdown} disabled={busy} spellCheck placeholder={t.begin_writing} onChange={event => { setMarkdown(event.target.value); setMessage(""); }} /></label>}
    <div className="editor-footnote"><div><p>{t.save_hint}</p><p>{t.draft_hint} <code>{chapter.contentFile}</code></p></div>
      <div className="editor-footnote-actions">
        <label className="check-field" title={t.autosave_hint}><input type="checkbox" checked={autosaveOn} onChange={event => toggleAutosave(event.target.checked)} />{t.autosave}</label>
        {autosaveOn && autosavedAt && dirty && <small>{fill(t.autosaved_at, { time: formatTime(autosavedAt) })}</small>}
        <button className="text-button" disabled={busy} onClick={reload}>{t.reload_files}</button>
      </div></div>
  </section> : undefined;
  // Kept mounted while hidden, so closing the panel never loses notes being typed.
  const panel = <div id="chapter-notes" hidden={!notesOpen}><ChapterNotesPanel novelId={novel.id} number={number} initial={initialNotes} onSaved={notes => setHasNotes(!!(notes.summary || notes.notes))} /></div>;
  return <><ReaderView panel={panel} wordCount={comparing ? chapter.publishedWordCount ?? 0 : liveWordCount} novel={bookView(novel)} number={number} title={comparing ? chapter.published!.title : title} html={comparing ? publishedHtml! : savedHtml} toolbar={toolbar} notice={notice} editor={editor} titleField={titleField} />
    {history && <VersionHistory novelId={novel.id} number={number} savedTitle={chapter.title} savedMarkdown={chapter.markdown} onClose={() => setHistory(false)}
      onRestore={(oldTitle, oldMarkdown) => {
        if (dirty && !window.confirm(t.restore_discard)) return;
        setTitle(oldTitle); setMarkdown(oldMarkdown); setEditing(true); setShowPublished(false); setPreviewHtml(null); setHistory(false);
        setError(""); setMessage(t.restored_version);
      }} />}
    {deleting && <DeleteDialog kind="chapter" removesVolume={lastInVolume(novel, number)} title={chapter.title} busy={busy} error={error} onClose={() => { setDeleting(false); setError(""); }} onConfirm={() => run(async () => {
      await mutate("deleteChapter");
      forgetRecovery(); allowNavigation.current = true;
      window.location.assign(`/novels/${novel.id}/`);
    })} />}
  </>;
}
