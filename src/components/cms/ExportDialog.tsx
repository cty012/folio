"use client";
import { useState } from "react";
import { useLabels } from "../Labels";
import Modal from "./Modal";

type Format = "epub" | "docx" | "pdf";

/** Downloads the novel as an EPUB or Word file, or opens a print view for saving a PDF. */
export default function ExportDialog({ novelId, hasPublished, onClose }: { novelId: string; hasPublished: boolean; onClose: () => void }) {
  const t = useLabels();
  const [format, setFormat] = useState<Format>("epub");
  const [source, setSource] = useState<"draft" | "published">("draft");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const query = `id=${encodeURIComponent(novelId)}&source=${source}`;

  async function download() {
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/cms/?${query}&export=${format}`, { cache: "no-store" });
      if (!response.ok) throw new Error((await response.json()).error || "Unable to export.");
      const name = /filename\*=UTF-8''([^;]+)/.exec(response.headers.get("content-disposition") ?? "")?.[1];
      const link = document.createElement("a");
      link.href = URL.createObjectURL(await response.blob());
      link.download = name ? decodeURIComponent(name) : `${novelId}.${format}`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
    } catch (failure) { setError((failure as Error).message); } finally { setBusy(false); }
  }

  const option = <T extends string>(name: string, value: T, current: T, set: (value: T) => void, label: string, hint: string, disabled = false) =>
    <label className={`choice${disabled ? " disabled" : ""}`}><input type="radio" name={name} value={value} checked={current === value} disabled={disabled} onChange={() => set(value)} /><span><strong>{label}</strong><small>{hint}</small></span></label>;
  return <Modal title={t.export} onClose={onClose} busy={busy}>
    <div className="edit-form export-form"><fieldset disabled={busy}>
      <fieldset className="choices"><legend>{t.export_format}</legend>
        {option("format", "epub", format, setFormat, t.export_epub, t.export_epub_hint)}
        {option("format", "docx", format, setFormat, t.export_docx, t.export_docx_hint)}
        {option("format", "pdf", format, setFormat, t.export_pdf, t.export_pdf_hint)}
      </fieldset>
      <fieldset className="choices"><legend>{t.export_source}</legend>
        {option("source", "draft", source, setSource, t.export_drafts, t.export_drafts_hint)}
        {option("source", "published", source, setSource, t.export_published, t.export_published_hint, !hasPublished)}
      </fieldset>
    </fieldset></div>
    {error && <p className="feedback error" role="alert">{error}</p>}
    <footer className="form-actions">
      <button className="button" disabled={busy} onClick={onClose}>{t.cancel}</button>
      {format === "pdf" ? <a className="button primary" href={`/novels/${encodeURIComponent(novelId)}/print/?source=${source}`} target="_blank" rel="noopener">{t.open_print}</a>
        : <button className="button primary" disabled={busy} onClick={download}>{busy ? t.loading : t.download}</button>}
    </footer>
  </Modal>;
}
