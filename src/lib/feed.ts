// Atom feeds of newly published chapters, for readers who follow a novel in a feed reader.

export type FeedEntry = { id: string; title: string; link: string; published: string; summary: string; author: string; category?: string };
export const FEED_LIMIT = 50;

const escape = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
  // Characters XML 1.0 cannot carry at all.
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "");

/** The address the exported site is served from (FOLIO_SITE_URL), without a trailing slash; "" when unset. */
export function siteUrl() {
  const value = process.env.FOLIO_SITE_URL?.trim() ?? "";
  if (!value) return "";
  const url = new URL(value);
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("FOLIO_SITE_URL must be an http or https address.");
  return url.href.replace(/\/+$/, "");
}

/**
 * An Atom document. Links are made absolute when FOLIO_SITE_URL is set; otherwise they are
 * root-relative, which feed readers resolve against the feed's own address.
 */
export function atomFeed({ id, title, subtitle, path, entries, updated }: { id: string; title: string; subtitle?: string; path: string; entries: FeedEntry[]; updated: string }) {
  const site = siteUrl();
  const href = (link: string) => escape(site + link);
  const lines = [
    `<?xml version="1.0" encoding="utf-8"?>`,
    `<feed xmlns="http://www.w3.org/2005/Atom">`,
    `  <id>${escape(id)}</id>`,
    `  <title>${escape(title)}</title>`,
    ...(subtitle ? [`  <subtitle>${escape(subtitle)}</subtitle>`] : []),
    `  <updated>${escape(updated)}</updated>`,
    `  <link rel="alternate" type="text/html" href="${href(path.replace(/feed\.xml$/, ""))}"/>`,
    ...(site ? [`  <link rel="self" type="application/atom+xml" href="${href(path)}"/>`] : []),
    `  <generator>Folio</generator>`,
    ...entries.flatMap(entry => [
      `  <entry>`,
      `    <id>${escape(entry.id)}</id>`,
      `    <title>${escape(entry.title)}</title>`,
      `    <link rel="alternate" type="text/html" href="${href(entry.link)}"/>`,
      `    <published>${escape(entry.published)}</published>`,
      `    <updated>${escape(entry.published)}</updated>`,
      `    <author><name>${escape(entry.author)}</name></author>`,
      ...(entry.category ? [`    <category term="${escape(entry.category)}"/>`] : []),
      `    <summary>${escape(entry.summary)}</summary>`,
      `  </entry>`,
    ]),
    `</feed>`,
  ];
  return lines.join("\n") + "\n";
}

/** Shortens text to about `length` characters, ending at a word where the language has spaces. */
export function excerpt(text: string, length = 160) {
  if (text.length <= length) return text;
  const cut = text.slice(0, length), space = cut.lastIndexOf(" ");
  return (space > length * 0.6 ? cut.slice(0, space) : cut).trimEnd() + "…";
}
