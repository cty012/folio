// Finds which chapters mention each character or world entry, by name or by any other name.

export type MentionTarget = { id: string; names: string[] };
export type Mentions = { count: number; chapters: number[] };

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Counts every name in each chapter's title and text with one pass per chapter. Longer names win where
 * they overlap (林舟 rather than 舟), Latin names only match whole words (Ivo, not Ivory), and case is ignored.
 */
export function mentionIndex(chapters: { number: number; title: string; markdown: string }[], targets: MentionTarget[]): Map<string, Mentions> {
  const owners = new Map<string, string[]>();
  for (const target of targets) for (const name of new Set(target.names.map(name => name.trim().toLocaleLowerCase()).filter(Boolean))) {
    owners.set(name, [...(owners.get(name) ?? []), target.id]);
  }
  const result = new Map(targets.map(target => [target.id, { count: 0, chapters: [] as number[] }]));
  if (!owners.size) return result;
  const pattern = new RegExp([...owners.keys()].sort((a, b) => b.length - a.length)
    .map(name => /^[\p{Script=Latin}\d\s'’-]+$/u.test(name) ? `(?<![\\p{L}\\p{N}])${escape(name)}(?![\\p{L}\\p{N}])` : escape(name)).join("|"), "giu");
  for (const chapter of chapters) {
    const seen = new Set<string>();
    for (const match of `${chapter.title}\n${chapter.markdown}`.matchAll(pattern)) {
      for (const id of owners.get(match[0].toLocaleLowerCase()) ?? []) {
        const mentions = result.get(id)!;
        mentions.count++;
        if (!seen.has(id)) { seen.add(id); mentions.chapters.push(chapter.number); }
      }
    }
  }
  return result;
}
