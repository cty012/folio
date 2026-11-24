import { notFound } from "next/navigation";
import { getNovelById, getAllNovels, EMPTY_EXPORT_ID } from "@/lib/data";
import BookDetails from "@/components/BookDetails";
import { shareMetadata } from "@/lib/share";
export async function generateStaticParams() {
  const novels = getAllNovels();
  return novels.length ? novels.map(novel => ({ id: novel.id })) : [{ id: EMPTY_EXPORT_ID }];
}
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const novel = id === EMPTY_EXPORT_ID ? undefined : getNovelById(id);
  if (!novel) return { title: "Folio" };
  return shareMetadata({ title: `${novel.title} · Folio`, description: novel.description || `${novel.author}`, path: `/novels/${novel.id}/`, type: "book" });
}
export default async function NovelPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (id === EMPTY_EXPORT_ID) notFound();
  const novel = getNovelById(id);
  if (!novel) notFound();
  return <BookDetails novel={novel} feedHref={`/novels/${novel.id}/feed.xml`} searchIndex={`/novels/${novel.id}/search.json`} offline />;
}
