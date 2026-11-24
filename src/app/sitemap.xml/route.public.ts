import { getAllNovels } from "@/lib/data";
import { siteUrl } from "@/lib/feed";
export const dynamic = "force-static";
const xml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** Every published page, for search engines. Sitemaps need full addresses, so this needs FOLIO_SITE_URL. */
export function GET() {
  const site = siteUrl();
  const pages = site ? [{ path: "/", modified: "" }, ...getAllNovels().flatMap(novel => {
    const latest = novel.chapters.map(chapter => chapter.date ?? "").sort().at(-1) || novel.date;
    return [{ path: `/novels/${novel.id}/`, modified: latest }, ...novel.chapters.map(chapter => ({ path: `/novels/${novel.id}/chapter-${chapter.number}/`, modified: chapter.date ?? "" }))];
  })] : [];
  const body = pages.map(page => `  <url><loc>${xml(site + page.path)}</loc>${page.modified ? `<lastmod>${xml(page.modified)}</lastmod>` : ""}</url>`).join("\n");
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n${site ? "" : "<!-- Set FOLIO_SITE_URL when building to list the site's pages. -->\n"}<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}${body ? "\n" : ""}</urlset>\n`,
    { headers: { "Content-Type": "application/xml; charset=utf-8" } });
}
