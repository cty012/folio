// Link previews for the exported site: what chat apps and social networks show for a shared link.
import type { Metadata } from "next";
import { siteUrl } from "./feed.ts";

/**
 * Open Graph and Twitter card details for a page. Previews need full addresses, so the page's
 * address and image are only included when FOLIO_SITE_URL is set.
 */
export function shareMetadata({ title, description, path, type = "website" }: { title: string; description: string; path: string; type?: "website" | "book" | "article" }): Metadata {
  const site = siteUrl(), text = description.replace(/\s+/g, " ").trim().slice(0, 200);
  return {
    title, description: text || undefined,
    openGraph: { title, description: text || undefined, type: type === "book" ? "book" : type === "article" ? "article" : "website", siteName: "Folio",
      ...(site ? { url: path, images: [{ url: "/apple-touch-icon.png", width: 180, height: 180, alt: "Folio" }] } : {}) },
    twitter: { card: "summary", title, description: text || undefined },
  };
}
