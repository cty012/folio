"use client";
import { useState } from "react";
import type { WritingProgress } from "@/lib/definitions";
import { fill } from "@/lib/format";
import { useLabels } from "../Labels";
import WordCount from "../WordCount";
import { api } from "./api";

/** The calendar date `offset` days from `day` (both YYYY-MM-DD), computed in UTC so time zones never shift it. */
function shift(day: string, offset: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

/** Consecutive days of writing (meeting the daily goal, when one is set), counting today only once it qualifies. */
export function streak(progress: WritingProgress) {
  const counts = (day: string) => (progress.days[day] ?? 0) >= (progress.daily ?? 1);
  let day = counts(progress.day) ? progress.day : shift(progress.day, -1), days = 0;
  while (counts(day)) { days++; day = shift(day, -1); }
  return days;
}

function Bar({ value, goal }: { value: number; goal: number }) {
  return <span className="goal-bar" aria-hidden="true"><span style={{ width: `${Math.max(0, Math.min(100, (value / goal) * 100))}%` }} /></span>;
}

/** Words written per day over the last 30 days, with the daily goal as a line. */
function Chart({ progress }: { progress: WritingProgress }) {
  const t = useLabels();
  const days = Array.from({ length: 30 }, (_, index) => shift(progress.day, index - 29));
  const values = days.map(day => progress.days[day] ?? 0);
  const top = Math.max(progress.daily ?? 0, ...values, 1);
  const width = 600, height = 150, gap = 4, bar = width / days.length - gap;
  const y = (value: number) => height - (Math.max(value, 0) / top) * (height - 8);
  return <figure className="progress-chart">
    <figcaption>{t.last_30_days}</figcaption>
    <svg viewBox={`0 0 ${width} ${height + 22}`} role="img" aria-label={t.last_30_days}>
      <line className="chart-base" x1="0" x2={width} y1={height} y2={height} />
      {values.map((value, index) => <rect key={days[index]} className={progress.daily && value >= progress.daily ? "met" : value < 0 ? "negative" : ""}
        x={index * (bar + gap) + gap / 2} width={bar} y={value > 0 ? y(value) : height - 2} height={value > 0 ? height - y(value) : 2} rx="2">
        <title>{`${days[index]}: ${value > 0 ? "+" : ""}${value.toLocaleString()}`}</title>
      </rect>)}
      {progress.daily && <line className="chart-goal" x1="0" x2={width} y1={y(progress.daily)} y2={y(progress.daily)} />}
      {[0, 10, 20, 29].map(index => <text key={index} x={index * (bar + gap) + gap / 2 + bar / 2} y={height + 16} textAnchor={index === 29 ? "end" : index === 0 ? "start" : "middle"}>{days[index].slice(5)}</text>)}
    </svg>
  </figure>;
}

/** Today's words against the daily goal, the length against the target, and the last month of writing. */
export default function ProgressPanel({ novelId, progress, length, onChanged }: { novelId: string; progress: WritingProgress; length: number; onChanged: (progress: WritingProgress) => void }) {
  const t = useLabels();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const days = streak(progress);
  return <div className="progress-tab">
    <div className="progress-stats">
      <section>
        <h3>{t.today_words}</h3>
        <p className="progress-value">{progress.today > 0 ? "+" : ""}{progress.today.toLocaleString()}</p>
        {progress.daily ? <><Bar value={progress.today} goal={progress.daily} /><p className="progress-note">{progress.today >= progress.daily ? t.goal_reached : fill(t.goal_left, { count: (progress.daily - progress.today).toLocaleString() })} · {progress.daily.toLocaleString()}</p></>
          : <p className="progress-note">{t.no_goal}</p>}
        {days > 0 && <p className="progress-note">{fill(t.streak, { count: days })}</p>}
      </section>
      <section>
        <h3>{t.length_so_far}</h3>
        <p className="progress-value"><WordCount count={length} /></p>
        {progress.target ? <><Bar value={length} goal={progress.target} /><p className="progress-note">{fill(t.of_target, { percent: Math.floor((length / progress.target) * 100), target: progress.target.toLocaleString() })}</p></>
          : <p className="progress-note">{t.no_goal}</p>}
      </section>
    </div>
    <Chart progress={progress} />
    <p className="form-hint">{t.progress_hint}</p>
    <form className="edit-form goals-form" onSubmit={async event => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      const number = (name: string) => { const value = String(fields.get(name) ?? "").trim(); return value ? Number(value) : null; };
      setBusy(true); setError(""); setSaved(false);
      try { onChanged(await api<WritingProgress>({ action: "setGoals", id: novelId, daily: number("daily"), target: number("target") })); setSaved(true); }
      catch (failure) { setError((failure as Error).message); } finally { setBusy(false); }
    }}><fieldset disabled={busy}>
      <div className="form-columns">
        <label>{t.daily_goal}<input name="daily" type="number" min={1} step={1} inputMode="numeric" defaultValue={progress.daily ?? ""} onChange={() => setSaved(false)} /></label>
        <label>{t.target_length}<input name="target" type="number" min={1} step={1} inputMode="numeric" defaultValue={progress.target ?? ""} onChange={() => setSaved(false)} /></label>
      </div>
      {error && <p className="feedback error" role="alert">{error}</p>}
      <footer className="notes-footer"><span className="form-hint" />{saved && <span className="notes-saved" role="status">{t.goals_saved}</span>}<button className="button primary">{t.set_goals}</button></footer>
    </fieldset></form>
  </div>;
}
