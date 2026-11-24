"use client";
import Link from "next/link";
import type { Mentions } from "@/lib/mentions";
import { fill } from "@/lib/format";
import { useLabels } from "./Labels";

/** Where a character or world entry appears: how many chapters, with links to the first and latest. */
export default function MentionLine({ mentions, novelId, chapters }: { mentions?: Mentions; novelId: string; chapters: { number: number; title: string }[] }) {
  const t = useLabels();
  if (!mentions) return null;
  if (!mentions.chapters.length) return <p className="mention-line empty">{t.not_mentioned}</p>;
  const order = new Map(chapters.map((chapter, index) => [chapter.number, index]));
  const sorted = [...mentions.chapters].sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
  const link = (number: number, label: string) => {
    const index = order.get(number) ?? 0;
    return <Link href={`/novels/${novelId}/chapter-${number}/`} title={chapters[index]?.title}>{label} {t.chapter.replace("{number}", String(index + 1))}</Link>;
  };
  return <p className="mention-line">
    <span>{fill(t.mentioned_in, { count: sorted.length })}</span>
    {link(sorted[0], t.first_mention)}
    {sorted.length > 1 && link(sorted.at(-1)!, t.latest_mention)}
  </p>;
}
