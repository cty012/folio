"use client";
import { useEffect, useState } from "react";
import type { DeletedChapter, HistoryUsage, TrashedNovel, WorkspaceNovel } from "@/lib/definitions";
import { fill, formatBytes, formatTime } from "@/lib/format";
import { Icon } from "../Icons";
import { useLabels } from "../Labels";
import WordCount from "../WordCount";
import Modal from "./Modal";
import { api } from "./api";

/** Loads a list for a dialog and tracks the dialog's own busy and error state. */
function useDialogData<T>(url: string) {
  const [data, setData] = useState<T | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  useEffect(() => { api<T>(url).then(setData, failure => setError((failure as Error).message)); }, [url]);
  async function run(action: () => Promise<string | void>) {
    setBusy(true); setError(""); setMessage("");
    try { setMessage((await action()) || ""); } catch (failure) { setError((failure as Error).message); } finally { setBusy(false); }
  }
  return { data, setData, busy, error, message, run };
}

function Feedback({ error, message }: { error: string; message: string }) {
  return <>
    {error && <p className="feedback error" role="alert">{error}</p>}
    {message && <p className="feedback success" role="status">{message}</p>}
  </>;
}

/** Chapters deleted from the novel that history can still bring back. */
export function DeletedChaptersDialog({ novel, onChanged, onClose }: { novel: WorkspaceNovel; onChanged: (novel: WorkspaceNovel) => void; onClose: () => void }) {
  const t = useLabels();
  const [revision, setRevision] = useState(novel.revision);
  const dialog = useDialogData<DeletedChapter[]>(`/api/cms/?id=${encodeURIComponent(novel.id)}&deleted=1`);
  return <Modal title={t.deleted_chapters} onClose={onClose} busy={dialog.busy}>
    <p className="form-hint">{t.deleted_chapters_hint}</p>
    <Feedback error={dialog.error} message={dialog.message} />
    {!dialog.data ? <p className="panel-empty">{t.loading}</p> : !dialog.data.length ? <p className="panel-empty">{t.no_deleted_chapters}</p>
      : <ul className="item-list">{dialog.data.map(chapter => <li key={chapter.number}>
        <div><strong>{chapter.title}</strong><small>{fill(t.deleted_on, { date: formatTime(chapter.deletedAt) })} · <WordCount count={chapter.wordCount} /></small></div>
        <button className="button" disabled={dialog.busy} onClick={() => dialog.run(async () => {
          const next = await api<WorkspaceNovel>({ action: "restoreChapter", id: novel.id, revision, number: chapter.number });
          setRevision(next.revision); onChanged(next);
          dialog.setData(list => list?.filter(item => item.number !== chapter.number) ?? null);
          return fill(t.chapter_restored, { title: chapter.title });
        })}>{t.restore}</button>
      </li>)}</ul>}
    <footer className="form-actions"><button className="button" disabled={dialog.busy} onClick={onClose}>{t.close}</button></footer>
  </Modal>;
}

/** How much space the novel's history takes, and a cleanup that thins it out. */
export function StorageDialog({ novelId, onClose }: { novelId: string; onClose: () => void }) {
  const t = useLabels();
  const dialog = useDialogData<HistoryUsage>(`/api/cms/?id=${encodeURIComponent(novelId)}&storage=1`);
  const usage = dialog.data;
  return <Modal title={t.history_storage} onClose={onClose} busy={dialog.busy}>
    {!usage ? <p className="panel-empty">{t.loading}</p> : <>
      <p className="storage-total">{fill(t.history_usage, { entries: usage.entries, size: formatBytes(usage.bytes) })}</p>
      <p className="form-hint">{t.cleanup_policy}</p>
      <Feedback error={dialog.error} message={dialog.message} />
      <p className={usage.removableEntries || usage.removableFiles ? "feedback" : "panel-empty"}>{usage.removableEntries || usage.removableFiles
        ? fill(t.cleanup_plan, { entries: usage.removableEntries, files: usage.removableFiles, size: formatBytes(usage.freedBytes) }) : t.cleanup_nothing}</p>
    </>}
    {!usage && <Feedback error={dialog.error} message="" />}
    <footer className="form-actions">
      <button className="button" disabled={dialog.busy} onClick={onClose}>{t.close}</button>
      <button className="button danger" disabled={dialog.busy || !usage || !(usage.removableEntries || usage.removableFiles)} onClick={() => dialog.run(async () => {
        const freed = usage!.freedBytes;
        dialog.setData(await api<HistoryUsage>({ action: "cleanHistory", id: novelId }));
        return fill(t.cleanup_done, { size: formatBytes(freed) });
      })}>{dialog.busy ? t.cleaning : t.clean_up}</button>
    </footer>
  </Modal>;
}

/** Deleted novels: restore them, or delete them for good. */
export function TrashDialog({ onRestored, onClose }: { onRestored: (id: string) => void; onClose: () => void }) {
  const t = useLabels();
  const dialog = useDialogData<TrashedNovel[]>("/api/cms/?trash=1");
  const purge = (items: TrashedNovel[], question: string) => dialog.run(async () => {
    if (!window.confirm(question)) return;
    dialog.setData(await api<TrashedNovel[]>({ action: "purgeTrash", trashIds: items.map(item => item.trashId) }));
  });
  return <Modal title={t.trash} onClose={onClose} busy={dialog.busy}>
    <p className="form-hint">{t.trash_hint}</p>
    <Feedback error={dialog.error} message={dialog.message} />
    {!dialog.data ? <p className="panel-empty">{t.loading}</p> : !dialog.data.length ? <p className="panel-empty">{t.trash_empty}</p>
      : <ul className="item-list">{dialog.data.map(item => <li key={item.trashId}>
        <div><strong>{item.title}</strong><small>{item.author && `${item.author} · `}{fill(t.trashed_details, { chapters: item.chapterCount, size: formatBytes(item.bytes), date: formatTime(item.deletedAt) })}</small></div>
        <div className="item-actions">
          <button className="button" disabled={dialog.busy} onClick={() => dialog.run(async () => {
            await api({ action: "restoreNovel", trashId: item.trashId });
            dialog.setData(list => list?.filter(other => other.trashId !== item.trashId) ?? null);
            onRestored(item.id);
            return fill(t.novel_restored, { title: item.title });
          })}>{t.restore}</button>
          <button className="icon-button danger" disabled={dialog.busy} aria-label={`${t.delete_forever}: ${item.title}`} title={t.delete_forever}
            onClick={() => purge([item], fill(t.delete_forever_confirm, { title: item.title }))}><Icon name="trash" size={16} /></button>
        </div>
      </li>)}</ul>}
    <footer className="form-actions">
      {!!dialog.data?.length && <button className="button danger subtle split-start" disabled={dialog.busy} onClick={() => purge(dialog.data!, fill(t.empty_trash_confirm, { count: dialog.data!.length }))}>{t.empty_trash}</button>}
      <button className="button" disabled={dialog.busy} onClick={onClose}>{t.close}</button>
    </footer>
  </Modal>;
}
