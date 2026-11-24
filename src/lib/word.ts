// Writes chapters as a Word document (.docx): WordprocessingML built from the Markdown syntax tree.
import { remark } from "remark";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { zip } from "./zip.ts";

type Node = { type: string; value?: string; depth?: number; ordered?: boolean; start?: number | null; alt?: string; label?: string; identifier?: string; children?: Node[] };
type Marks = { bold?: boolean; italic?: boolean; strike?: boolean; code?: boolean; superscript?: boolean };
export type WordBook = {
  title: string; author: string; description: string; language: string;
  parts: { volume?: { title: string; description: string }; chapters: { title: string; markdown: string }[] }[];
};

const parser = remark().use(remarkGfm).use(remarkMath);
const xml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "");

function run(text: string, marks: Marks = {}) {
  if (!text) return "";
  const properties = [marks.bold && "<w:b/><w:bCs/>", marks.italic && "<w:i/><w:iCs/>", marks.strike && "<w:strike/>",
    marks.code && '<w:rStyle w:val="CodeChar"/>', marks.superscript && '<w:vertAlign w:val="superscript"/>'].filter(Boolean).join("");
  return `<w:r>${properties ? `<w:rPr>${properties}</w:rPr>` : ""}<w:t xml:space="preserve">${xml(text)}</w:t></w:r>`;
}

function inline(nodes: Node[] = [], marks: Marks = {}): string {
  return nodes.map(node => {
    switch (node.type) {
      // A soft line break inside a paragraph reads as a space.
      case "text": return run((node.value ?? "").replace(/\n/g, " "), marks);
      case "strong": return inline(node.children, { ...marks, bold: true });
      case "emphasis": return inline(node.children, { ...marks, italic: true });
      case "delete": return inline(node.children, { ...marks, strike: true });
      case "inlineCode": return run(node.value ?? "", { ...marks, code: true });
      case "inlineMath": return run(node.value ?? "", { ...marks, italic: true });
      case "link": case "linkReference": return inline(node.children, marks);
      case "image": case "imageReference": return run(`[${node.alt ?? ""}]`, { ...marks, italic: true });
      case "break": return "<w:r><w:br/></w:r>";
      case "footnoteReference": return run(`[${node.label ?? node.identifier ?? ""}]`, { ...marks, superscript: true });
      default: return node.children ? inline(node.children, marks) : "";
    }
  }).join("");
}

const paragraph = (style: string, content: string) => `<w:p><w:pPr><w:pStyle w:val="${style}"/></w:pPr>${content}</w:p>`;

/** Heading levels used by chapter titles; headings inside a chapter sit below them. */
let chapterLevel = 1;

function blocks(nodes: Node[] = [], style = "BodyText"): string {
  return nodes.map(node => {
    switch (node.type) {
      case "paragraph": return paragraph(style, inline(node.children));
      // Headings inside a chapter start one level below its title.
      case "heading": return paragraph(`Heading${Math.min((node.depth ?? 1) + chapterLevel, 4)}`, inline(node.children));
      case "blockquote": return blocks(node.children, "Quote");
      case "list": return (node.children ?? []).map((item, index) => {
        const marker = node.ordered ? `${(node.start ?? 1) + index}. ` : "• ";
        const [first, ...rest] = item.children ?? [];
        return (first?.type === "paragraph" ? paragraph("ListParagraph", run(marker) + inline(first.children)) : paragraph("ListParagraph", run(marker)) + blocks(first ? [first] : [], "ListParagraph"))
          + blocks(rest, "ListParagraph");
      }).join("");
      case "code": case "math": return paragraph(node.type === "math" ? "Equation" : "Code",
        (node.value ?? "").split("\n").map((line, index) => (index ? "<w:r><w:br/></w:r>" : "") + run(line)).join(""));
      case "thematicBreak": return paragraph("Separator", run("*   *   *"));
      case "table": return `<w:tbl><w:tblPr><w:tblStyle w:val="Table"/><w:tblW w:w="5000" w:type="pct"/></w:tblPr>${(node.children ?? []).map((row, index) =>
        `<w:tr>${(row.children ?? []).map(cell => `<w:tc><w:p><w:pPr><w:pStyle w:val="TableText"/></w:pPr>${inline(cell.children, { bold: index === 0 })}</w:p></w:tc>`).join("")}</w:tr>`).join("")}</w:tbl>`
        + paragraph("BodyText", "");
      case "footnoteDefinition": return blocks(node.children, "Footnote").replace("<w:pStyle w:val=\"Footnote\"/></w:pPr>", `<w:pStyle w:val="Footnote"/></w:pPr>${run(`[${node.label ?? node.identifier ?? ""}] `)}`);
      default: return "";
    }
  }).join("");
}

/** The body of one chapter's Markdown, as WordprocessingML paragraphs. */
export function wordParagraphsFor(markdown: string, level = 1) {
  chapterLevel = level;
  return blocks((parser.parse(markdown) as Node).children);
}

function styles(chinese: boolean) {
  const style = (id: string, name: string, paragraph: string, character = "", extra = "") =>
    `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/>${extra}<w:qFormat/><w:pPr>${paragraph}</w:pPr><w:rPr>${character}</w:rPr></w:style>`;
  const heading = (level: number, size: number) => style(`Heading${level}`, `heading ${level}`,
    `<w:keepNext/><w:spacing w:before="${level === 1 ? 480 : 360}" w:after="240"/><w:outlineLvl w:val="${level - 1}"/>`,
    `<w:b/><w:bCs/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/>`, '<w:next w:val="BodyText"/>');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia" w:eastAsia="${chinese ? "宋体" : "Georgia"}" w:cs="Times New Roman"/><w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="${chinese ? "zh-CN" : "en-US"}" w:eastAsia="zh-CN"/></w:rPr></w:rPrDefault>
<w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="360" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
${style("BodyText", "Body Text", chinese ? '<w:ind w:firstLineChars="200" w:firstLine="480"/>' : '<w:spacing w:after="0"/><w:ind w:firstLine="360"/>', "", '<w:next w:val="BodyText"/>')}
${style("Title", "Title", '<w:spacing w:before="2400" w:after="480"/><w:jc w:val="center"/>', '<w:b/><w:sz w:val="56"/><w:szCs w:val="56"/>')}
${style("Subtitle", "Subtitle", '<w:spacing w:after="720"/><w:jc w:val="center"/>', '<w:sz w:val="28"/><w:szCs w:val="28"/>')}
${style("Description", "Description", '<w:spacing w:after="160"/><w:ind w:left="720" w:right="720"/>', '<w:i/><w:iCs/>')}
${heading(1, 36)}${heading(2, 32)}${heading(3, 26)}${heading(4, 24)}
${style("Quote", "Quote", '<w:spacing w:after="120"/><w:ind w:left="720" w:right="720"/>', '<w:i/><w:iCs/>')}
${style("ListParagraph", "List Paragraph", '<w:spacing w:after="60"/><w:ind w:left="720" w:hanging="360"/>')}
${style("Code", "Code", '<w:spacing w:after="120" w:line="240" w:lineRule="auto"/><w:ind w:left="360"/>', '<w:rFonts w:ascii="Courier New" w:hAnsi="Courier New"/><w:sz w:val="20"/>')}
${style("Equation", "Equation", '<w:spacing w:before="120" w:after="120"/><w:jc w:val="center"/>', '<w:i/><w:iCs/>')}
${style("Separator", "Scene Break", '<w:spacing w:before="240" w:after="240"/><w:jc w:val="center"/>')}
${style("TableText", "Table Text", '<w:spacing w:line="240" w:lineRule="auto"/>', '<w:sz w:val="21"/>')}
${style("Footnote", "Note", '<w:spacing w:after="80"/>', '<w:sz w:val="20"/>')}
<w:style w:type="character" w:styleId="CodeChar"><w:name w:val="Code Char"/><w:rPr><w:rFonts w:ascii="Courier New" w:hAnsi="Courier New"/><w:sz w:val="20"/></w:rPr></w:style>
<w:style w:type="table" w:styleId="Table"><w:name w:val="Table"/><w:tblPr><w:tblBorders>${["top", "left", "bottom", "right", "insideH", "insideV"].map(side => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/>`).join("")}</w:tblBorders><w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>
</w:styles>`;
}

/**
 * A complete .docx: a title page, then each volume and chapter starting on a new page. As usual in Word,
 * volumes are Heading 1 and chapters Heading 2 when the book has volumes, and chapters Heading 1 otherwise.
 */
export function wordDocument(book: WordBook, modified = new Date()): Buffer {
  const chinese = book.language.toLowerCase().startsWith("zh");
  const level = book.parts.some(part => part.volume) ? 2 : 1;
  const text = (value: string, style: string) => value.split(/\n+/).filter(line => line.trim()).map(line => paragraph(style, run(line))).join("");
  const opening = (style: string, title: string, extra = "") => `<w:p><w:pPr><w:pStyle w:val="${style}"/><w:pageBreakBefore/>${extra}</w:pPr>${run(title)}</w:p>`;
  const body = [
    paragraph("Title", run(book.title)), paragraph("Subtitle", run(book.author)), text(book.description, "Description"),
    ...book.parts.flatMap(part => [
      part.volume ? opening("Heading1", part.volume.title, '<w:spacing w:before="2400" w:after="480"/><w:jc w:val="center"/>') + text(part.volume.description, "Description") : "",
      ...part.chapters.map(chapter => opening(`Heading${level}`, chapter.title, '<w:jc w:val="center"/>') + wordParagraphsFor(chapter.markdown, level)),
    ]),
  ].join("");
  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const created = modified.toISOString().replace(/\.\d+Z$/, "Z");
  return zip([
    { name: "[Content_Types].xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>` },
    { name: "_rels/.rels", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>` },
    { name: "word/_rels/document.xml.rels", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { name: "word/document.xml", data: document },
    { name: "word/styles.xml", data: styles(chinese) },
    { name: "docProps/core.xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xml(book.title)}</dc:title><dc:creator>${xml(book.author)}</dc:creator><dc:language>${xml(book.language)}</dc:language><dcterms:created xsi:type="dcterms:W3CDTF">${created}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${created}</dcterms:modified></cp:coreProperties>` },
  ], modified);
}
