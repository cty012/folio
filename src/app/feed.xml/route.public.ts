import { feedDocument } from "@/lib/data";
export const dynamic = "force-static";
export function GET() {
  return new Response(feedDocument(), { headers: { "Content-Type": "application/atom+xml; charset=utf-8" } });
}
