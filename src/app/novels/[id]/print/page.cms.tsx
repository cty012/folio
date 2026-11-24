import { notFound } from "next/navigation";
import { requireLocalPage } from "@/lib/local-page";
import { readNovel } from "@/lib/content-store";
import { exportBook } from "@/lib/export";
import { renderMarkdown } from "@/lib/markdown";
import { proseClass } from "@/lib/prose";
import PrintToolbar from "@/components/cms/PrintToolbar";
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  await requireLocalPage();
  const novel = readNovel((await params).id);
  return { title: novel ? novel.title : "Folio" };
}

/** The whole novel on one page, laid out for printing or saving as a PDF. */
export default async function PrintPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ source?: string }> }) {
  await requireLocalPage();
  const { id } = await params;
  if (!readNovel(id)) notFound();
  const source = (await searchParams).source === "published" ? "published" : "draft";
  let book;
  try { book = exportBook(id, source); } catch { notFound(); }
  const parts = await Promise.all(book.parts.map(async part => ({ ...part,
    chapters: await Promise.all(part.chapters.map(async chapter => ({ title: chapter.title, html: await renderMarkdown(chapter.markdown) }))) })));
  return <main className="print-book">
    <PrintToolbar novelId={id} />
    <section className="print-title-page">
      <h1>{book.title}</h1>
      <p className="print-author">{book.author}</p>
      {book.description && <p className="print-description">{book.description}</p>}
    </section>
    {parts.map((part, index) => <div key={index}>
      {part.volume && <section className="print-volume"><h1>{part.volume.title}</h1>{part.volume.description && <p className="print-description">{part.volume.description}</p>}</section>}
      {part.chapters.map((chapter, at) => <article key={at} className="print-chapter">
        <h2>{chapter.title}</h2>
        <div className={proseClass(chapter.html)} dangerouslySetInnerHTML={{ __html: chapter.html }} />
      </article>)}
    </div>)}
  </main>;
}
