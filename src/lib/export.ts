// Exports a novel as an EPUB e-book or a Word document, from its working drafts or its published chapters.
import fs from "node:fs";
import path from "node:path";
import { ContentError, readMarkdown, readNovel } from "./content-store.ts";
import { contentsOf } from "./contents.ts";
import { renderForEpub } from "./markdown.ts";
import { wordDocument, type WordBook } from "./word.ts";
import { zip, type ZipFile } from "./zip.ts";

export type ExportSource = "draft" | "published";
export type ExportBook = WordBook & { id: string };

/** The interface language, which is also the book's language. */
function language() {
  try {
    const settings = JSON.parse(fs.readFileSync(path.join(process.cwd(), "data/settings.json"), "utf8"));
    return typeof settings.language === "string" && /^[a-z]{2}(-[a-z]{2})?$/.test(settings.language) ? settings.language : "en";
  } catch { return "en"; }
}

function label(key: string, fallback: string) {
  try { return JSON.parse(fs.readFileSync(path.join(process.cwd(), "data/locales", `${language()}.json`), "utf8"))[key] ?? fallback; }
  catch { return fallback; }
}

/** The novel's volumes and chapters in reading order. Published exports use published titles and text only. */
export function exportBook(id: string, source: ExportSource): ExportBook {
  const novel = readNovel(id);
  if (!novel) throw new ContentError("Novel not found.", 404);
  const chapter = (number: number) => {
    const stored = novel.chapters.find(item => item.number === number)!;
    if (source === "published") return stored.published ? { title: stored.published.title, markdown: readMarkdown(id, stored.published.contentFile) } : null;
    return { title: stored.title, markdown: readMarkdown(id, stored.contentFile) };
  };
  const parts: ExportBook["parts"] = [];
  for (const entry of contentsOf(novel)) {
    if (entry.type === "volume") {
      const chapters = entry.chapters.map(item => chapter(item.number)).filter(item => !!item);
      if (chapters.length) parts.push({ volume: { title: entry.title, description: entry.description }, chapters });
      continue;
    }
    const item = chapter(entry.number);
    if (!item) continue;
    // Consecutive standalone chapters share one part.
    const last = parts.at(-1);
    if (last && !last.volume) last.chapters.push(item); else parts.push({ chapters: [item] });
  }
  if (!parts.length) throw new ContentError(source === "published" ? "This novel has no published chapters to export." : "This novel has no chapters to export.");
  return { id, title: novel.title, author: novel.author, description: novel.description, language: language(), parts };
}

const xml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "");
const IMAGE_TYPES: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".svg": "image/svg+xml", ".webp": "image/webp" };

const STYLE = `body { margin: 0 5%; font-family: serif; line-height: 1.75; }
h1 { margin: 2.5em 0 1.5em; font-size: 1.5em; text-align: center; line-height: 1.3; }
h2, h3, h4 { margin: 1.6em 0 .8em; line-height: 1.35; }
p { margin: 0; text-indent: 2em; }
p + p { margin-top: .35em; }
.title-page { margin-top: 30%; text-align: center; }
.title-page h1 { margin-bottom: .6em; font-size: 2em; }
.title-page p, .volume p { text-indent: 0; }
.author { font-size: 1.15em; }
.description { margin: 2em 8% 0; font-style: italic; text-align: left; white-space: pre-line; }
.volume { margin-top: 30%; text-align: center; }
.volume h1 { font-size: 1.8em; }
blockquote { margin: 1em 1.5em; font-style: italic; }
blockquote p, li p, td p { text-indent: 0; }
hr { margin: 1.5em 30%; border: 0; border-top: 1px solid currentColor; }
pre, code { font-family: monospace; font-size: .9em; }
pre { white-space: pre-wrap; }
img { max-width: 100%; }
table { margin: 1em 0; border-collapse: collapse; }
th, td { padding: .3em .6em; border: 1px solid #999; }
.katex math[display="block"] { display: block; margin: 1em 0; text-align: center; }
`;

/** An EPUB 3 book: a title page, a page for each volume, and one file per chapter, with a navigable contents. */
export async function epub(book: ExportBook, modified = new Date()): Promise<Buffer> {
  const lang = xml(book.language), images = new Map<string, string>();
  const embed = (src: string) => {
    // Images from the app's public/images folder travel with the book; remote images can't be read offline.
    if (!src.startsWith("/images/")) return null;
    const file = path.join(process.cwd(), "public", path.normalize(src).replace(/^[/\\]+/, ""));
    if (!file.startsWith(path.join(process.cwd(), "public", "images") + path.sep) || !IMAGE_TYPES[path.extname(file).toLowerCase()] || !fs.existsSync(file)) return null;
    const name = `images/${images.size}${path.extname(file).toLowerCase()}`;
    if (![...images.values()].includes(file)) images.set(name, file);
    return [...images].find(([, value]) => value === file)![0];
  };
  const page = (title: string, body: string) => `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${lang}" xml:lang="${lang}">
<head><meta charset="utf-8"/><title>${xml(title)}</title><link rel="stylesheet" type="text/css" href="style.css"/></head>
<body>${body}</body>
</html>`;
  type Item = { file: string; title: string; body: string; math?: boolean };
  const items: Item[] = [{ file: "title.xhtml", title: book.title, body: `<section class="title-page" epub:type="titlepage"><h1>${xml(book.title)}</h1><p class="author">${xml(book.author)}</p>${book.description ? `<p class="description">${xml(book.description)}</p>` : ""}</section>` }];
  const nav: string[] = [];
  let count = 0;
  for (const [partIndex, part] of book.parts.entries()) {
    const chapters: string[] = [];
    for (const chapter of part.chapters) {
      const html = await renderForEpub(chapter.markdown, embed), file = `chapter-${++count}.xhtml`;
      items.push({ file, title: chapter.title, math: html.includes("<math"), body: `<section epub:type="chapter"><h1>${xml(chapter.title)}</h1>${html}</section>` });
      chapters.push(`<li><a href="${file}">${xml(chapter.title)}</a></li>`);
    }
    if (part.volume) {
      const file = `volume-${partIndex + 1}.xhtml`;
      items.splice(items.length - part.chapters.length, 0, { file, title: part.volume.title, body: `<section class="volume" epub:type="part"><h1>${xml(part.volume.title)}</h1>${part.volume.description ? `<p class="description">${xml(part.volume.description)}</p>` : ""}</section>` });
      nav.push(`<li><a href="${file}">${xml(part.volume.title)}</a><ol>${chapters.join("")}</ol></li>`);
    } else nav.push(...chapters);
  }
  const contents = label("contents", "Contents");
  const stamp = modified.toISOString().replace(/\.\d+Z$/, "Z");
  const files: ZipFile[] = [
    { name: "mimetype", data: "application/epub+zip", store: true },
    { name: "META-INF/container.xml", data: `<?xml version="1.0" encoding="utf-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>` },
    { name: "OEBPS/style.css", data: STYLE },
    { name: "OEBPS/nav.xhtml", data: page(contents, `<nav epub:type="toc" id="toc"><h1>${xml(contents)}</h1><ol>${nav.join("")}</ol></nav>`) },
    ...items.map(item => ({ name: `OEBPS/${item.file}`, data: page(item.title, item.body) })),
    ...[...images].map(([name, file]) => ({ name: `OEBPS/${name}`, data: fs.readFileSync(file) })),
  ];
  files.push({ name: "OEBPS/content.opf", data: `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book-id" xml:lang="${lang}">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="book-id">urn:folio:${xml(book.id)}</dc:identifier>
<dc:title>${xml(book.title)}</dc:title>
<dc:creator>${xml(book.author)}</dc:creator>
<dc:language>${lang}</dc:language>
${book.description ? `<dc:description>${xml(book.description)}</dc:description>` : ""}
<meta property="dcterms:modified">${stamp}</meta>
</metadata>
<manifest>
<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
<item id="style" href="style.css" media-type="text/css"/>
${items.map((item, index) => `<item id="page-${index}" href="${item.file}" media-type="application/xhtml+xml"${item.math ? ' properties="mathml"' : ""}/>`).join("\n")}
${[...images.keys()].map((name, index) => `<item id="image-${index}" href="${name}" media-type="${IMAGE_TYPES[path.extname(name)]}"/>`).join("\n")}
</manifest>
<spine>
${items.map((_, index) => `<itemref idref="page-${index}"/>`).join("\n")}
</spine>
</package>` });
  return zip(files, modified);
}

/** The file for a download: an EPUB or Word document named after the novel. */
export async function exportNovel(id: string, format: string, source: ExportSource): Promise<{ name: string; type: string; data: Buffer }> {
  const book = exportBook(id, source);
  const name = book.title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ").trim() || id;
  if (format === "epub") return { name: `${name}.epub`, type: "application/epub+zip", data: await epub(book) };
  if (format === "docx") return { name: `${name}.docx`, type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", data: wordDocument(book) };
  throw new ContentError("Choose EPUB or Word.");
}
