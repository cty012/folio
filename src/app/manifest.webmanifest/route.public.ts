export const dynamic = "force-static";
/** Lets readers install the site as an app. */
export function GET() {
  return Response.json({
    name: "Folio", short_name: "Folio", description: "A personal library of stories",
    start_url: "/", scope: "/", display: "standalone", background_color: "#f5f2ea", theme_color: "#263d39",
    icons: [
      { src: "/images/folio-logo.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  }, { headers: { "Content-Type": "application/manifest+json" } });
}
