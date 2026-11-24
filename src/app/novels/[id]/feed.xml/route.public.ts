import { feedDocument, getAllNovels, EMPTY_EXPORT_ID } from "@/lib/data";
export const dynamic = "force-static";
export async function generateStaticParams() {
  const novels = getAllNovels();
  return novels.length ? novels.map(novel => ({ id: novel.id })) : [{ id: EMPTY_EXPORT_ID }];
}
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return new Response(id === EMPTY_EXPORT_ID ? "" : feedDocument(id), { headers: { "Content-Type": "application/atom+xml; charset=utf-8" } });
}
