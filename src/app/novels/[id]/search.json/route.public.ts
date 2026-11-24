import { getAllNovels, searchDocument, EMPTY_EXPORT_ID } from "@/lib/data";
export const dynamic = "force-static";
export async function generateStaticParams() {
  const novels = getAllNovels();
  return novels.length ? novels.map(novel => ({ id: novel.id })) : [{ id: EMPTY_EXPORT_ID }];
}
/** The novel's published text, fetched by the reader only when someone searches it. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return Response.json(id === EMPTY_EXPORT_ID ? { chapters: [] } : searchDocument(id));
}
