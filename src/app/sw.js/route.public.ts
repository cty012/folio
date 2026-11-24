import { serviceWorker } from "@/lib/offline";
export const dynamic = "force-static";
// The build time changes the script, so browsers pick up a new version after each deployment.
export function GET() {
  return new Response(serviceWorker(new Date().toISOString()), { headers: { "Content-Type": "text/javascript; charset=utf-8" } });
}
