"use client";
import type { WorldEntry } from "@/lib/definitions";
import { WORLD_KINDS } from "@/lib/definitions";
import type { Mentions } from "@/lib/mentions";
import { fill } from "@/lib/format";
import Clamp from "./Clamp";
import { Icon } from "./Icons";
import { useLabels } from "./Labels";
import MentionLine from "./Mentions";

/** Places, factions, items and other parts of the story's world, grouped by kind. */
export default function WorldSection({ entries, onEdit, mentions, novelId, chapters = [], busy = false }: {
  entries: WorldEntry[]; onEdit?: (index: number | null) => void; busy?: boolean;
  /** Writing workspace only: where each entry is mentioned. */
  mentions?: Map<string, Mentions>; novelId: string; chapters?: { number: number; title: string }[];
}) {
  const t = useLabels();
  const groups = WORLD_KINDS.map(kind => ({ kind, members: entries.map((entry, index) => ({ entry, index })).filter(({ entry }) => entry.kind === kind) })).filter(group => group.members.length);
  return <section className="world" aria-labelledby="world-heading">
    <header className="panel-heading">
      <h2 id="world-heading">{t.world_heading}<span className="panel-count">{fill(t.entry_count, { count: entries.length })}</span></h2>
      {onEdit && <div className="section-actions"><button className="button primary" disabled={busy || entries.length >= 300} onClick={() => onEdit(null)}><Icon name="plus" size={15} />{t.add_entry}</button></div>}
    </header>
    {!entries.length ? <p className="panel-empty">{t.world_empty}</p> : groups.map(group => <section className="cast-group" key={group.kind} aria-label={t[`kinds_${group.kind}`]}>
      <h3 className="cast-group-heading"><span className={`world-mark ${group.kind}`} aria-hidden="true" />{t[`kinds_${group.kind}`]}<small>{group.members.length}</small></h3>
      <ul className="character-grid">{group.members.map(({ entry, index }) => <li className="character-card world-card" key={entry.id}>
        <div className="character-heading"><div><h3>{entry.name}</h3></div></div>
        {entry.description && <Clamp className="character-introduction" text={entry.description} />}
        {(onEdit || mentions) && <footer className="character-actions">
          {mentions ? <MentionLine mentions={mentions.get(entry.id)} novelId={novelId} chapters={chapters} /> : <span />}
          {onEdit && <div><button className="icon-button" disabled={busy} aria-label={`${t.edit_entry}: ${entry.name}`} title={t.edit_entry} onClick={() => onEdit(index)}><Icon name="edit" size={15} /></button></div>}
        </footer>}
      </li>)}</ul>
    </section>)}
  </section>;
}
