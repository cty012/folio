import { siteUrl } from "@/lib/feed";
export const dynamic = "force-static";
export function GET() {
  const site = siteUrl();
  return new Response(`User-agent: *\nAllow: /\n${site ? `\nSitemap: ${site}/sitemap.xml\n` : ""}`, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
