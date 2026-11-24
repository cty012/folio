import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { mutateContent, workspaceNovel, readNovel, setGoals, autosaveChapter, readAutosave, discardAutosave, localTimestamp } from '../src/lib/content-store.ts';
import { getNovelById } from '../src/lib/data.ts';
import { exportBook, epub, exportNovel } from '../src/lib/export.ts';
import { wordDocument } from '../src/lib/word.ts';
import { zip } from '../src/lib/zip.ts';
import { unzip } from '../src/lib/unzip.ts';
import { headingKind, readManuscript, splitText } from '../src/lib/manuscript-import.ts';
import { mentionIndex } from '../src/lib/mentions.ts';
import type { WorkspaceNovel, Volume } from '../src/lib/definitions.ts';

let directory: string;
beforeEach(() => { directory = fs.mkdtempSync(path.join(os.tmpdir(), 'folio-writing-')); process.env.FOLIO_DATA_DIR = directory; });
afterEach(() => { delete process.env.FOLIO_DATA_DIR; fs.rmSync(directory, { recursive: true, force: true }); });
const create = (title = 'Writing manuscript') => mutateContent({ action: 'createNovel', title, author: 'Writer' });
const mutate = (novel: WorkspaceNovel, action: string, extra: object = {}) => mutateContent({ id: novel.id, revision: novel.revision, action, ...extra });

/** Checks that XHTML tags are balanced and void elements are self-closed. */
function wellFormed(xhtml: string) {
  const stack: string[] = [];
  for (const [, close, name, rest] of xhtml.replace(/<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<!--[\s\S]*?-->/g, '').matchAll(/<(\/?)([\w:-]+)([^>]*)>/g)) {
    if (rest.endsWith('/')) continue;
    if (close) assert.equal(stack.pop(), name, `unbalanced </${name}>`);
    else stack.push(name);
  }
  assert.deepEqual(stack, []);
}

test('zip archives round-trip through the reader, stored or compressed', async () => {
  const archive = zip([{ name: 'mimetype', data: 'application/epub+zip', store: true }, { name: '章节/一.txt', data: '雾港'.repeat(500) }]);
  assert.equal(archive.subarray(30, 38).toString(), 'mimetype');
  const files = await unzip(new Uint8Array(archive), () => true);
  assert.equal(new TextDecoder().decode(files.get('mimetype')), 'application/epub+zip');
  assert.equal(new TextDecoder().decode(files.get('章节/一.txt')), '雾港'.repeat(500));
  await assert.rejects(unzip(new TextEncoder().encode('not a zip'), () => true), /not a Word document/);
});

test('plain text splits into volumes and chapters by their headings', () => {
  const text = '﻿书名\r\n前言一句。\r\n\r\n第一卷 雾港\r\n第一章 灯塔\r\n　　林舟走进灯塔。\r\n　　*星号* 和 $5 不是格式。\r\n第二章 旧城\r\n第二节课很无聊，他想。\r\n# 不是标题\r\n第二卷 远航\r\n第三章 风帆\r\n最后一段。';
  const entries = splitText(text, { markdown: false, untitled: '开头' });
  assert.deepEqual(entries.map(entry => entry.type === 'volume' ? `V:${entry.title}` : `C:${entry.title}`), ['C:开头', 'V:第一卷 雾港', 'C:第一章 灯塔', 'C:第二章 旧城', 'V:第二卷 远航', 'C:第三章 风帆']);
  const first = entries[2] as { markdown: string };
  assert.equal(first.markdown, '林舟走进灯塔。\n\n\\*星号\\* 和 \\$5 不是格式。');
  assert.equal((entries[3] as { markdown: string }).markdown, '第二节课很无聊，他想。\n\n\\# 不是标题');
  // One Markdown-style heading doesn't outvote the chapter headings around it.
  assert.deepEqual(splitText('# My Book\n\n第一章 起\n\n文。\n\n第二章 承\n\n文。', { markdown: true, untitled: 'x' }).map(entry => entry.title), ['x', '第一章 起', '第二章 承']);
  assert.equal(headingKind('Chapter Twelve: The Road'), 'chapter');
  assert.equal(headingKind('Chapter one was the hardest to write.'), null);
  assert.equal(headingKind('Part II'), 'volume');
});

test('Markdown splits by heading levels, ignoring headings in code', () => {
  const text = 'Intro\n\n# Book One\n\n## Arrival\n\nShe *arrived*.\n\n```\n# not a heading\n```\n\n### A scene\n\n## Departure\n\nGone.\n\n# Book Two\n\n## Return\n\nBack.';
  const entries = splitText(text, { markdown: true, untitled: 'Opening' });
  assert.deepEqual(entries.map(entry => entry.type === 'volume' ? `V:${entry.title}` : `C:${entry.title}`), ['C:Opening', 'V:Book One', 'C:Arrival', 'C:Departure', 'V:Book Two', 'C:Return']);
  assert.equal((entries[2] as { markdown: string }).markdown, 'She *arrived*.\n\n```\n# not a heading\n```\n\n### A scene');
  // Without any headings, the whole text is one chapter.
  assert.deepEqual(splitText('Just text.\n\nMore.', { markdown: true, untitled: 'notes' }), [{ type: 'chapter', title: 'notes', markdown: 'Just text.\n\nMore.' }]);
});

test('text files in GB18030 are decoded', async () => {
  // "第一章 开始\n你好" in GB18030.
  const bytes = new Uint8Array([0xb5, 0xda, 0xd2, 0xbb, 0xd5, 0xc2, 0x20, 0xbf, 0xaa, 0xca, 0xbc, 0x0a, 0xc4, 0xe3, 0xba, 0xc3]);
  assert.deepEqual(await readManuscript('old.txt', bytes), [{ type: 'chapter', title: '第一章 开始', markdown: '你好' }]);
});

test('a Word document written by the export reads back with its volumes, chapters and formatting', async () => {
  const docx = wordDocument({ title: 'Book', author: 'Writer', description: 'About it', language: 'en', parts: [
    { volume: { title: 'Part One', description: '' }, chapters: [{ title: 'Arrival', markdown: 'She **arrived** at *dawn*.\n\n## A scene\n\n> Quoted.' }, { title: 'Stay', markdown: 'Text with $x$ & 5 < 6.' }] },
    // Mixed titles: some read like chapter headings, others are only styled as headings.
    { volume: { title: 'Part Two', description: 'Later' }, chapters: [{ title: 'Departure', markdown: '- one\n- two\n\n| a | b |\n| - | - |\n| 1 | 2 |' }, { title: 'Chapter 9 Return', markdown: 'Home.' }] },
  ] });
  const files = await unzip(new Uint8Array(docx), () => true);
  for (const name of ['[Content_Types].xml', '_rels/.rels', 'word/document.xml', 'word/styles.xml', 'docProps/core.xml']) assert.ok(files.has(name), name);
  wellFormed(new TextDecoder().decode(files.get('word/document.xml')));
  const entries = await readManuscript('book.docx', new Uint8Array(docx));
  assert.deepEqual(entries.map(entry => entry.type === 'volume' ? `V:${entry.title}` : `C:${entry.title}`), ['C:book', 'V:Part One', 'C:Arrival', 'C:Stay', 'V:Part Two', 'C:Departure', 'C:Chapter 9 Return']);
  assert.equal((entries[2] as { markdown: string }).markdown, 'She **arrived** at *dawn*.\n\n### A scene\n\nQuoted.');
  assert.equal((entries[3] as { markdown: string }).markdown, 'Text with *x* & 5 \\< 6.');
  assert.deepEqual(entries[4], { type: 'volume', title: 'Part Two', description: 'Later' });
});

test('import adds chapters and volumes after the end of the novel', () => {
  let novel = mutate(create(), 'createChapter', { title: 'Existing' });
  novel = mutate(novel, 'importChapters', { entries: [
    { type: 'chapter', title: 'Loose', markdown: 'Loose text' },
    { type: 'volume', title: 'Imported part', description: 'From a file' },
    { type: 'chapter', title: 'One', markdown: 'First' },
    { type: 'chapter', title: 'Two', markdown: 'Second' },
    { type: 'volume', title: 'Empty part' },
  ] });
  assert.deepEqual(novel.chapters.map(chapter => [chapter.title, chapter.markdown, chapter.published]), [['Existing', '', null], ['Loose', 'Loose text', null], ['One', 'First', null], ['Two', 'Second', null]]);
  assert.deepEqual(novel.contents!.map(entry => entry.type === 'volume' ? entry.title : entry.number), [1, 2, 'Imported part']);
  assert.deepEqual((novel.contents![2] as Volume).chapters.map(chapter => chapter.number), [3, 4]);
  assert.equal((novel.contents![2] as Volume).description, 'From a file');
  assert.throws(() => mutate(novel, 'importChapters', { entries: [] }), /between 1 and 5,000/);
  assert.throws(() => mutate(novel, 'importChapters', { entries: [{ type: 'volume', title: 'Only a volume' }] }), /no chapters/);
});

test('several chapters publish together, keeping existing publication dates', () => {
  let novel = create();
  for (const title of ['One', 'Two', 'Three']) novel = mutate(novel, 'createChapter', { title });
  novel = mutate(novel, 'publishChapter', { number: 1 });
  const first = novel.chapters[0].published!.date;
  novel = mutate(novel, 'saveChapter', { number: 1, title: 'One', markdown: 'Revised' });
  novel = mutate(novel, 'publishChapters', { numbers: [1, 2] });
  assert.equal(novel.chapters[0].published!.date, first);
  assert.equal(novel.chapters[0].unpublishedChanges, false);
  assert.ok(novel.chapters[1].published!.date);
  assert.equal(novel.chapters[2].published, null);
  assert.throws(() => mutate(novel, 'publishChapters', { numbers: [9] }), /Choose chapters/);
});

test('world entries reach readers without the writer’s other names', () => {
  let novel = mutate(create(), 'createChapter', { title: 'One' });
  novel = mutate(novel, 'publishChapter', { number: 1 });
  novel = mutate(novel, 'updateCharacters', { characters: [{ id: 'lin', name: '林舟', aliases: ['阿舟', ' 阿舟 ', ''] }] });
  novel = mutate(novel, 'updateWorld', { world: [{ name: '雾港', kind: 'place', description: '海边小城', aliases: ['港口'] }, { id: 'guild', name: '灯塔会', kind: 'faction' }] });
  assert.deepEqual(novel.characters![0].aliases, ['阿舟']);
  assert.deepEqual(novel.world!.map(entry => [entry.id, entry.name, entry.kind]), [['entry-1', '雾港', 'place'], ['guild', '灯塔会', 'faction']]);
  const reader = getNovelById(novel.id)!;
  assert.equal(reader.characters![0].aliases, undefined);
  assert.deepEqual(reader.world!.map(entry => entry.aliases), [undefined, undefined]);
  assert.throws(() => mutate(novel, 'updateWorld', { world: [{ name: 'X', kind: 'planet' }] }), /place, faction, item or other/);
  novel = mutate(novel, 'updateWorld', { world: [] });
  assert.equal(readNovel(novel.id)!.world, undefined);
});

test('mentions count each name once, preferring the longest match', () => {
  const index = mentionIndex([
    { number: 1, title: '林舟', markdown: '林舟和阿舟是同一个人。Ivo met Ivory.' },
    { number: 2, title: 'Two', markdown: '舟上无人。ivo left.' },
    { number: 3, title: 'Three', markdown: 'Nobody.' },
  ], [{ id: 'lin', names: ['林舟', '阿舟', '舟'] }, { id: 'ivo', names: ['Ivo'] }, { id: 'none', names: ['Mara'] }]);
  assert.deepEqual(index.get('lin'), { count: 4, chapters: [1, 2] });
  assert.deepEqual(index.get('ivo'), { count: 2, chapters: [1, 2] });
  assert.deepEqual(index.get('none'), { count: 0, chapters: [] });
});

test('saving records words written today, and goals are kept apart from the manuscript', () => {
  let novel = mutate(create(), 'createChapter', { title: 'One' });
  novel = mutate(novel, 'saveChapter', { number: 1, title: 'One', markdown: 'one two three four' });
  novel = mutate(novel, 'saveChapter', { number: 1, title: 'One', markdown: 'one two three' });
  assert.equal(novel.progress.today, 3);
  assert.deepEqual(novel.progress.days, { [localTimestamp().slice(0, 10)]: 3 });
  const revision = novel.revision;
  const progress = setGoals({ id: novel.id, daily: 500, target: 80000 });
  assert.deepEqual([progress.daily, progress.target, progress.today], [500, 80000, 3]);
  assert.equal(workspaceNovel(novel.id).revision, revision);
  assert.equal(setGoals({ id: novel.id, daily: null, target: 80000 }).daily, null);
  assert.throws(() => setGoals({ id: novel.id, daily: 1.5 }), /whole number/);
});

test('autosave keeps editor text apart from the draft until the chapter is saved', () => {
  let novel = mutate(create(), 'createChapter', { title: 'One' });
  const revision = novel.revision;
  autosaveChapter({ id: novel.id, number: 1, title: 'One', markdown: 'Typed but not saved' });
  assert.equal(readAutosave(novel.id, 1)!.markdown, 'Typed but not saved');
  assert.equal(workspaceNovel(novel.id).revision, revision);
  assert.equal(workspaceNovel(novel.id).chapters[0].markdown, '');
  discardAutosave({ id: novel.id, number: 1 });
  assert.equal(readAutosave(novel.id, 1), null);
  autosaveChapter({ id: novel.id, number: 1, title: 'One', markdown: 'Again' });
  novel = mutate(novel, 'saveChapter', { number: 1, title: 'One', markdown: 'Saved' });
  assert.equal(readAutosave(novel.id, 1), null);
  assert.throws(() => autosaveChapter({ id: novel.id, number: 5, title: '', markdown: '' }), /Chapter not found/);
});

test('exports use drafts or only published chapters, as well-formed EPUB and Word files', async () => {
  let novel = create('Export 小说');
  novel = mutate(novel, 'createChapter', { title: 'Published', newVolumeTitle: 'Part' });
  novel = mutate(novel, 'createChapter', { title: 'Draft only' });
  novel = mutate(novel, 'saveChapter', { number: 1, title: 'Published', markdown: 'Math $x^2$ and ![logo](/images/folio-logo.svg) and ![remote](https://example.com/a.png).\n\n- [x] done' });
  novel = mutate(novel, 'publishChapter', { number: 1 });
  novel = mutate(novel, 'saveChapter', { number: 1, title: 'Renamed draft', markdown: 'Newer draft text' });
  novel = mutate(novel, 'saveChapter', { number: 2, title: 'Draft only', markdown: 'Unpublished' });
  const published = exportBook(novel.id, 'published');
  assert.deepEqual(published.parts.map(part => [part.volume?.title, part.chapters.map(chapter => chapter.title)]), [['Part', ['Published']]]);
  assert.deepEqual(exportBook(novel.id, 'draft').parts.map(part => part.chapters.map(chapter => chapter.title)), [['Renamed draft'], ['Draft only']]);
  const book = await unzip(new Uint8Array(await epub(published)), () => true);
  assert.equal(new TextDecoder().decode(book.get('mimetype')), 'application/epub+zip');
  const opf = new TextDecoder().decode(book.get('OEBPS/content.opf'));
  assert.match(opf, /properties="mathml"/);
  assert.match(opf, /images\/0\.svg/);
  for (const [name, data] of book) if (name.endsWith('.xhtml') || name.endsWith('.opf')) wellFormed(new TextDecoder().decode(data));
  const chapter = new TextDecoder().decode([...book].find(([name]) => name.startsWith('OEBPS/chapter-'))![1]);
  assert.match(chapter, /<math xmlns="http:\/\/www.w3.org\/1998\/Math\/MathML"/);
  assert.match(chapter, /\[remote\]/);
  assert.match(chapter, /☑ done/);
  assert.doesNotMatch(chapter, /Newer draft text|Unpublished/);
  const file = await exportNovel(novel.id, 'docx', 'draft');
  assert.equal(file.name, 'Export 小说.docx');
  const docx = await readManuscript(file.name, new Uint8Array(file.data));
  assert.deepEqual(docx.filter(entry => entry.type === 'chapter').map(entry => entry.title), ['Export 小说', 'Renamed draft', 'Draft only']);
  await assert.rejects(exportNovel(novel.id, 'pdf', 'draft'), /EPUB or Word/);
  let empty = create('Empty');
  empty = mutate(empty, 'createChapter', { title: 'Unpublished' });
  assert.throws(() => exportBook(empty.id, 'published'), /no published chapters/);
});
