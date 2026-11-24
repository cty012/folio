// Splits an imported manuscript (plain text, Markdown or a Word document) into volumes and chapters.
// Runs in the browser; the server only receives the finished chapters.
import { unzip } from "./unzip.ts";

export type ImportEntry = { type: "volume"; title: string; description: string } | { type: "chapter"; title: string; markdown: string };
/** One paragraph or line of the source. `level` is a heading level (1 = top) when the source marks one. */
export type Block = { plain: string; markdown: string; level: number | null };

const NUMBER = "[\\d０-９零〇一二三四五六七八九十百千万两壹贰叁肆伍陆柒捌玖拾佰仟]+";
const ENGLISH_NUMBER = "(?:\\d+|[ivxlcdm]+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|[a-z]+-[a-z]+)";
const VOLUME = new RegExp(`^(?:第${NUMBER}[卷部集篇]|(?:part|book|volume)\\s+${ENGLISH_NUMBER}\\b)`, "i");
const CHAPTER = new RegExp(`^(?:第${NUMBER}(?:[章回]|节(?=$|[\\s:：、]))|(?:chapter|ch\\.)\\s*${ENGLISH_NUMBER}\\b|序章|序言|楔子|引子|尾声|后记|番外|(?:prologue|epilogue|interlude)\\b)`, "i");

/** Whether a short line reads like a chapter or volume heading, such as 第三章 or Chapter 3. */
export function headingKind(line: string): "volume" | "chapter" | null {
  const text = line.trim();
  // Headings are short and don't end like a sentence (第二节课很无聊。 is not a heading).
  if (!text || text.length > 60 || (text.length > 12 && /[。！？!?.…”"」]$/.test(text))) return null;
  return VOLUME.test(text) ? "volume" : CHAPTER.test(text) ? "chapter" : null;
}

/** Escapes characters that would otherwise turn plain text into Markdown formatting or math. */
export function escapeMarkdown(text: string) {
  return text.replace(/[\\`*_[\]<$]/g, "\\$&").replace(/^(\s*)([#>+-]|\d+[.)])(?=\s)/, "$1\\$2");
}

const shorten = (title: string) => title.trim().replace(/\s+/g, " ").slice(0, 200) || "—";

/**
 * Groups blocks into volumes and chapters, by whichever finds more chapters: the source's own heading
 * levels (a rarer top level above a more common one becomes volumes), or lines that read like chapter
 * headings (第一章, Chapter 1). Heading levels win a tie.
 * Text between a volume heading and its first chapter describes the volume; other text before the
 * first chapter becomes a chapter titled `untitled`.
 */
export function splitBlocks(blocks: Block[], untitled: string, { joiner = "\n\n", markHeadings = false } = {}): ImportEntry[] {
  const byPattern = blocks.map(block => headingKind(block.plain));
  const levels = [...new Set(blocks.map(block => block.level).filter((level): level is number => level !== null))].sort((a, b) => a - b);
  const count = (level: number) => blocks.filter(block => block.level === level).length;
  const [top, next] = levels;
  const volumes = next !== undefined && count(next) > count(top) ? top : null, chapters = volumes === null ? top : next;
  const byLevel = blocks.map(block => block.level === null ? null : block.level === volumes ? "volume" : block.level === chapters ? "chapter" : null);
  const chapterCount = (roles: typeof byLevel) => roles.filter(role => role === "chapter").length;
  const role = chapterCount(byLevel) >= chapterCount(byPattern) && chapterCount(byLevel) > 0 ? byLevel : byPattern;
  const entries: ImportEntry[] = [];
  let chapter: { title: string; body: string[] } | null = null;
  // The volume whose heading came last, while no chapter has started inside it.
  let volume: Extract<ImportEntry, { type: "volume" }> | null = null;
  const finish = () => {
    if (chapter) entries.push({ type: "chapter", title: shorten(chapter.title), markdown: chapter.body.join(joiner).replace(/^\n+|\n+$/g, "") });
    chapter = null;
  };
  blocks.forEach((block, index) => {
    if (role[index] === "volume") {
      finish();
      volume = { type: "volume", title: shorten(block.plain), description: "" };
      entries.push(volume);
      return;
    }
    if (role[index] === "chapter") { finish(); volume = null; chapter = { title: block.plain, body: [] }; return; }
    if (!chapter) {
      if (!block.plain.trim()) return;
      if (volume) {
        volume.description = [volume.description, block.plain.trim()].filter(Boolean).join("\n").slice(0, 10000);
        return;
      }
      chapter = { title: untitled, body: [] };
    }
    // Smaller headings stay headings inside the chapter.
    chapter.body.push(markHeadings && block.level !== null ? `### ${block.markdown}` : block.markdown);
  });
  finish();
  return entries;
}

/** Plain text: every non-empty line is a paragraph. Markdown: lines are kept, and # headings can split chapters. */
export function splitText(source: string, { markdown, untitled }: { markdown: boolean; untitled: string }): ImportEntry[] {
  const lines = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n");
  if (markdown) {
    let fenced = false;
    const blocks = lines.map(line => {
      if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
      const heading = fenced ? null : /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
      return heading ? { plain: heading[2], markdown: line, level: heading[1].length } : { plain: fenced ? "" : line, markdown: line, level: null };
    });
    return splitBlocks(blocks, untitled, { joiner: "\n" });
  }
  // Chinese text files often indent paragraphs with full-width spaces.
  const blocks = lines.map(line => line.replace(/^[\s\u3000]+|[\s\u3000]+$/g, "")).filter(Boolean)
    .map(line => ({ plain: line, markdown: escapeMarkdown(line), level: null }));
  return splitBlocks(blocks, untitled);
}

const XML_ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'" };
const unescapeXml = (text: string) => text.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (match, name: string) =>
  name[0] === "#" ? String.fromCodePoint(name[1] === "x" || name[1] === "X" ? parseInt(name.slice(2), 16) : Number(name.slice(1))) : XML_ENTITIES[name] ?? match);
const attribute = (tag: string, name: string) => new RegExp(`${name}="([^"]*)"`).exec(tag)?.[1];
const enabled = (tag: string) => !/w:val="(0|false|off|none)"/.test(tag);

/** Heading level of each paragraph style: "heading N" styles, or styles with an outline level. */
export function headingStyles(stylesXml: string): Map<string, number> {
  const levels = new Map<string, number>();
  for (const [, tag, body] of stylesXml.matchAll(/<w:style\b([^>]*)>([\s\S]*?)<\/w:style>/g)) {
    const id = attribute(tag, "w:styleId");
    if (!id) continue;
    const name = /<w:name w:val="([^"]*)"/.exec(body)?.[1].toLowerCase() ?? "";
    const outline = /<w:outlineLvl w:val="(\d)"/.exec(body)?.[1];
    // The Title style names the book itself, not a part of it.
    if (name === "title" || name === "subtitle") continue;
    const level = /^heading (\d)$/.exec(name)?.[1] ?? (outline !== undefined && outline !== "9" ? String(Number(outline) + 1) : undefined);
    if (level !== undefined) levels.set(id, Number(level));
  }
  return levels;
}

/** The paragraphs of word/document.xml, with bold and italic kept as Markdown. */
export function wordParagraphs(documentXml: string, styles: Map<string, number>): Block[] {
  const blocks: Block[] = [];
  type Paragraph = { level: number | null; plain: string; markdown: string };
  const stack: Paragraph[] = [];
  let run: { bold: boolean; italic: boolean; text: string } | null = null, inText = false, inProperties = false;
  const flushRun = () => {
    const paragraph = stack.at(-1);
    if (!run || !paragraph || !run.text) { run = null; return; }
    const escaped = escapeMarkdown(run.text), padded = /^(\s*)([\s\S]*?)(\s*)$/.exec(escaped)!;
    const mark = run.bold && run.italic ? "***" : run.bold ? "**" : run.italic ? "*" : "";
    paragraph.plain += run.text;
    paragraph.markdown += mark && padded[2] ? `${padded[1]}${mark}${padded[2]}${mark}${padded[3]}` : escaped;
    run = null;
  };
  for (const [, close, name, rest, text] of documentXml.matchAll(/<(\/?)([\w:]+)([^>]*)>|([^<]+)/g)) {
    if (text !== undefined) { if (inText && run) run.text += unescapeXml(text); continue; }
    const tag = rest ?? "", selfClosing = tag.endsWith("/");
    if (name === "w:p") {
      if (!close) { stack.push({ level: null, plain: "", markdown: "" }); if (selfClosing) { const empty = stack.pop()!; blocks.push(empty); } continue; }
      flushRun();
      const paragraph = stack.pop();
      if (paragraph) blocks.push({ ...paragraph, plain: paragraph.plain.trim(), markdown: paragraph.markdown.trim() });
    } else if (name === "w:pStyle" && stack.length) {
      const level = styles.get(attribute(tag, "w:val") ?? "");
      if (level !== undefined) stack.at(-1)!.level = level;
    } else if (name === "w:outlineLvl" && stack.length && inProperties === false) {
      stack.at(-1)!.level ??= Number(attribute(tag, "w:val")) + 1;
    } else if (name === "w:r") {
      if (close) flushRun(); else if (!selfClosing) run = { bold: false, italic: false, text: "" };
    } else if (name === "w:rPr") inProperties = !close && !selfClosing;
    else if ((name === "w:b" || name === "w:bCs") && run && inProperties) run.bold = enabled(tag);
    else if ((name === "w:i" || name === "w:iCs") && run && inProperties) run.italic = enabled(tag);
    else if (name === "w:t") inText = !close && !selfClosing;
    else if (name === "w:tab" && run) run.text += "\t";
    else if ((name === "w:br" || name === "w:cr") && run) { flushRun(); const paragraph = stack.at(-1); if (paragraph) { paragraph.plain += " "; paragraph.markdown += "  \n"; } run = { bold: false, italic: false, text: "" }; }
  }
  // Empty paragraphs only separate others; headings keep their level even when bolded.
  return blocks.filter(block => block.plain);
}

/** Splits an uploaded file by its extension: .docx, .md/.markdown, or plain text in UTF-8 or GB18030. */
export async function readManuscript(name: string, bytes: Uint8Array, { markdown }: { markdown?: boolean } = {}): Promise<ImportEntry[]> {
  const untitled = name.replace(/\.[^.]+$/, "") || "—";
  if (/\.docx$/i.test(name)) {
    const files = await unzip(bytes, file => file === "word/document.xml" || file === "word/styles.xml");
    const document = files.get("word/document.xml");
    if (!document) throw new Error("This file is not a Word document (.docx).");
    const decode = (data?: Uint8Array) => data ? new TextDecoder().decode(data) : "";
    const blocks = wordParagraphs(decode(document), headingStyles(decode(files.get("word/styles.xml"))));
    return splitBlocks(blocks, untitled, { markHeadings: true });
  }
  let text: string;
  try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { text = new TextDecoder("gb18030").decode(bytes); }
  return splitText(text, { markdown: markdown ?? /\.(md|markdown)$/i.test(name), untitled });
}
