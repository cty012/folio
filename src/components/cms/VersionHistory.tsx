"use client";
import { useEffect, useMemo, useState } from "react";
import type { ChapterVersion } from "@/lib/definitions";
import { diffText, visibleParagraphs, type Paragraph } from "@/lib/diff";
import { fill, formatTime } from "@/lib/format";
import { proseClass } from "@/lib/prose";
import { useLabels } from "../Labels";
import WordCount from "../WordCount";
import Modal from "./Modal";
import { api } from "./api";

type Loaded = { markdown: string; html: string };

/** Lists a chapter's saved versions and compares the chosen one with the current saved draft. */
export default function VersionHistory({ novelId, number, savedTitle, savedMarkdown, onRestore, onClose }: {
  novelId: string; number: number; savedTitle: string; savedMarkdown: string;
  onRestore: (title: string, markdown: string) => void; onClose: () => void;
}) {
  const t = useLabels();
  const [versions, setVersions] = useState<ChapterVersion[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [texts, setTexts] = useState<Record<string, Loaded>>({});
  const [view, setView] = useState<"changes" | "text">("changes");
  const [error, setError] = useState("");
  const query = `/api/cms/?id=${encodeURIComponent(novelId)}&chapter=${number}`;

  useEffect(() => {
    api<ChapterVersion[]>(`${query}&history=1`).then(list => {
      setVersions(list);
      // Start with the newest version before the current draft, the one most often wanted back.
      setSelected((list.find(version => !version.current) ?? list[0])?.file ?? null);
    }, failure => setError((failure as Error).message));
  }, [query]);
  const version = versions?.find(item => item.file === selected);
  const loaded = selected ? texts[selected] : undefined;
  useEffect(() => {
    if (!selected || texts[selected]) return;
    api<Loaded>(`${query}&version=${encodeURIComponent(selected)}`).then(text => setTexts(all => ({ ...all, [selected]: text })), failure => setError((failure as Error).message));
  }, [selected, texts, query]);
  const changes = useMemo(() => loaded && version && !version.current ? visibleParagraphs(diffText(loaded.markdown, savedMarkdown)) : null, [loaded, version, savedMarkdown]);
  const unchanged = !!changes && changes.every(paragraph => paragraph.type === "same");

  return <Modal title={t.version_history} onClose={onClose} wide>
    <p className="form-hint">{t.version_history_hint}</p>
    {error && <p className="feedback error" role="alert">{error}</p>}
    {!versions ? <p className="panel-empty">{t.loading}</p> : <div className="history-layout">
      <ol className="version-list" aria-label={t.version_history}>{versions.map(item => <li key={`${item.file}:${item.title}`}>
        <button aria-current={item.file === selected ? "true" : undefined} onClick={() => setSelected(item.file)}>
          <span className="version-time">{item.current ? t.version_current : item.savedAt === null ? t.version_earliest : formatTime(item.savedAt)}</span>
          <span className="version-meta">
            <span className="version-title">{item.title}</span>
            <WordCount count={item.wordCount} />
          </span>
          {(item.published || (item.current && item.savedAt !== null)) && <span className="version-badges">
            {item.published && <span className="state-badge published">{t.published}</span>}
            {item.current && item.savedAt !== null && <small>{formatTime(item.savedAt)}</small>}
          </span>}
        </button>
      </li>)}</ol>
      <section className="version-view" aria-live="polite">
        {version && <header className="version-view-heading">
          {!version.current && <div className="segmented">
            <button aria-pressed={view === "changes"} onClick={() => setView("changes")}>{t.version_changes}</button>
            <button aria-pressed={view === "text"} onClick={() => setView("text")}>{t.version_full_text}</button>
          </div>}
          <span className="tools-spacer" />
          {!version.current && <button className="button primary" disabled={!loaded} onClick={() => loaded && onRestore(version.title, loaded.markdown)}>{t.restore_version}</button>}
        </header>}
        {version && version.title !== savedTitle && <p className="version-note">{fill(t.version_title_change, { title: version.title })}</p>}
        {!loaded ? <p className="panel-empty">{t.loading}</p>
          : version?.current || view === "text" ? <article className={`${proseClass(loaded.html)} version-text`} dangerouslySetInnerHTML={{ __html: loaded.html }} />
          : unchanged ? <p className="panel-empty">{t.version_same}</p>
          : changes && <Comparison paragraphs={changes} />}
      </section>
    </div>}
  </Modal>;
}

/** Changed paragraphs with a little context; long unchanged stretches fold into a count. */
function Comparison({ paragraphs }: { paragraphs: Paragraph[] }) {
  const t = useLabels();
  const near = (index: number) => paragraphs.slice(Math.max(0, index - 1), index + 2).some(paragraph => paragraph.type !== "same");
  const rows: React.ReactNode[] = [];
  let folded = 0;
  const flush = (key: number) => {
    if (folded) rows.push(<p key={`fold-${key}`} className="diff-fold">{fill(t.unchanged_paragraphs, { count: folded })}</p>);
    folded = 0;
  };
  paragraphs.forEach((paragraph, index) => {
    if (paragraph.type === "same" && !near(index)) { folded++; return; }
    flush(index);
    rows.push(<p key={index} className={`diff-paragraph ${paragraph.type}`}>{paragraph.parts.map((part, at) =>
      part.type === "same" ? <span key={at}>{part.text}</span> : part.type === "added" ? <ins key={at}>{part.text}</ins> : <del key={at}>{part.text}</del>)}</p>);
  });
  flush(paragraphs.length);
  return <div className="diff">
    <p className="diff-legend"><del>{t.version_only_old}</del><ins>{t.version_only_current}</ins></p>
    {rows}
  </div>;
}
