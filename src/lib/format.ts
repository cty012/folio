/** Fills {name} placeholders in a label. */
export function fill(label: string, values: Record<string, string | number>) {
  return label.replace(/\{(\w+)\}/g, (match, name: string) => name in values ? String(values[name]) : match);
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024, unit = 0;
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit++; }
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`;
}

/** A moment in this browser's locale and time zone. Only for content rendered after hydration. */
export function formatTime(ms: number) {
  return new Date(ms).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

/** The calendar date of a stored ISO 8601 time, as the writer saw it. The same on server and client. */
export function isoDate(value: string) {
  return value.slice(0, 10);
}
