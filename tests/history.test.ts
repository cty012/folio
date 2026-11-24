import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { mutateContent, workspaceNovel, readNovel, deleteNovel, chapterHistory, readVersion, deletedChapters, historyUsage, cleanHistory,
  listTrash, restoreNovel, purgeTrash, readNotes, saveNotes } from '../src/lib/content-store.ts';
import { entriesToKeep, DAY } from '../src/lib/history.ts';
import { searchPattern, replaceAll, countMatches } from '../src/lib/search.ts';
import { getNovelById } from '../src/lib/data.ts';
import type { WorkspaceNovel, Volume } from '../src/lib/definitions.ts';

let directory: string;
beforeEach(() => { directory = fs.mkdtempSync(path.join(os.tmpdir(), 'folio-history-')); process.env.FOLIO_DATA_DIR = directory; });
afterEach(() => { delete process.env.FOLIO_DATA_DIR; fs.rmSync(directory, { recursive: true, force: true }); });
const create = (title = 'History manuscript') => mutateContent({ action: 'createNovel', title, author: 'Writer' });
const mutate = (novel: WorkspaceNovel, action: string, extra: object = {}) => mutateContent({ id: novel.id, revision: novel.revision, action, ...extra });
const save = (novel: WorkspaceNovel, number: number, markdown: string, title = `Chapter ${number}`) => mutate(novel, 'saveChapter', { number, title, markdown });
const historyDirectory = (novel: WorkspaceNovel) => path.join(directory, 'novels', novel.id, 'history');
const historyFiles = (novel: WorkspaceNovel) => fs.existsSync(historyDirectory(novel)) ? fs.readdirSync(historyDirectory(novel)).sort() : [];
/** Moves every history entry `ms` into the past, as if the edits had happened earlier. */
function age(novel: WorkspaceNovel, ms: number) {
  for (const file of historyFiles(novel)) {
    const [, time, rest] = /^(\d+)-(.*)$/.exec(file)!;
    fs.renameSync(path.join(historyDirectory(novel), file), path.join(historyDirectory(novel), `${Number(time) - ms}-${rest}`));
  }
}

test('chapter history lists saved versions newest first and merges quick repeated saves', () => {
  let novel = mutate(create(), 'createChapter', { title: 'Chapter 1' });
  novel = save(novel, 1, 'one');
  novel = save(novel, 1, 'two');
  const texts = () => chapterHistory(novel.id, 1).map(version => readVersion(novel.id, 1, version.file));
  // The second save came moments after the first, so the text in between is not kept.
  assert.deepEqual(texts(), ['two', '']);
  age(novel, 20 * 60_000);
  novel = save(novel, 1, 'three', 'Renamed');
  assert.deepEqual(texts(), ['three', 'two', '']);
  const versions = chapterHistory(novel.id, 1);
  assert.equal(versions[0].current, true);
  assert.equal(versions[0].title, 'Renamed');
  assert.equal(versions[1].title, 'Chapter 1');
  assert.ok(versions.slice(1).every(version => !version.current && version.savedAt! <= Date.now()));
  novel = mutate(novel, 'publishChapter', { number: 1 });
  assert.equal(chapterHistory(novel.id, 1)[0].published, true);
  // A save straight after publishing is a new run of saves: the published text gets its own entry.
  novel = save(novel, 1, 'four', 'Renamed');
  const after = chapterHistory(novel.id, 1);
  assert.deepEqual(after.map(version => version.published), [false, true, false, false]);
  assert.throws(() => readVersion(novel.id, 1, '../index.json'), /Invalid version/);
});

test('publishing records the first publication date and keeps it for revisions', () => {
  let novel = mutate(create(), 'createChapter', { title: 'Dated' });
  novel = save(novel, 1, 'Text', 'Dated');
  novel = mutate(novel, 'publishChapter', { number: 1 });
  const date = novel.chapters[0].published!.date!;
  assert.match(date, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/);
  assert.ok(Math.abs(Date.parse(date) - Date.now()) < 60_000);
  novel = save(novel, 1, 'Revised', 'Dated');
  novel = mutate(novel, 'publishChapter', { number: 1 });
  assert.equal(novel.chapters[0].published!.date, date);
  assert.equal(getNovelById(novel.id)!.chapters[0].date, date);
  const index = path.join(directory, 'novels', novel.id, 'index.json');
  const raw = JSON.parse(fs.readFileSync(index, 'utf8'));
  // A chapter published before dates were recorded is not announced as new when revised.
  delete raw.chapters[0].published.date;
  fs.writeFileSync(index, JSON.stringify(raw));
  novel = mutate(workspaceNovel(novel.id), 'publishChapter', { number: 1 });
  assert.equal(novel.chapters[0].published!.date, undefined);
  raw.chapters[0].published.date = 'yesterday-ish';
  fs.writeFileSync(index, JSON.stringify(raw));
  assert.throws(() => readNovel(novel.id), /Invalid publication date/);
});

test('deleted chapters are listed and restored as drafts in their old place', () => {
  let novel = create();
  for (let i = 1; i <= 4; i++) novel = mutate(novel, 'createChapter', { title: `Chapter ${i}` });
  const part: Volume = { type: 'volume', id: 'part', title: 'Part', description: '', chapters: [1, 2, 3].map(number => ({ type: 'chapter' as const, number })) };
  novel = mutate(novel, 'updateContents', { contents: [part, { type: 'chapter', number: 4 }] });
  novel = save(novel, 2, 'Middle chapter text', 'Middle');
  novel = mutate(novel, 'publishChapter', { number: 2 });
  novel = mutate(novel, 'deleteChapter', { number: 2 });
  novel = mutate(novel, 'deleteChapter', { number: 4 });
  const deleted = deletedChapters(novel.id);
  assert.deepEqual(deleted.map(chapter => [chapter.number, chapter.title]), [[4, 'Chapter 4'], [2, 'Middle']]);
  assert.equal(deleted[1].wordCount, 3);
  novel = mutate(novel, 'restoreChapter', { number: 2 });
  assert.deepEqual((novel.contents![0] as Volume).chapters.map(chapter => chapter.number), [1, 2, 3]);
  const restored = novel.chapters.find(chapter => chapter.number === 2)!;
  assert.equal(restored.markdown, 'Middle chapter text');
  assert.equal(restored.published, null);
  assert.equal(novel.publication, 'draft');
  novel = mutate(novel, 'restoreChapter', { number: 4 });
  assert.deepEqual(novel.chapters.map(chapter => chapter.number), [1, 2, 3, 4]);
  assert.deepEqual(deletedChapters(novel.id), []);
  assert.throws(() => mutate(novel, 'restoreChapter', { number: 2 }), /already in the novel/);
  assert.throws(() => mutate(novel, 'restoreChapter', { number: 9 }), /No retained copy/);
  // Without volumes, the chapter returns after the one that preceded it.
  let flat = create('Flat');
  for (let i = 1; i <= 3; i++) flat = mutate(flat, 'createChapter', { title: `Flat ${i}` });
  flat = mutate(flat, 'deleteChapter', { number: 2 });
  flat = mutate(flat, 'restoreChapter', { number: 2 });
  assert.deepEqual(flat.chapters.map(chapter => chapter.number), [1, 2, 3]);
});

test('cleanup policy keeps recent entries, one per day, one per month, and protected entries', () => {
  const now = new Date(2026, 10, 24, 12).getTime();
  const at = (days: number, hours = 0) => ({ file: `${days}d${hours}h`, time: now - days * DAY - hours * 3_600_000 });
  const entries = [at(230, 5), at(230, 1), at(190), at(40, 3), at(40, 1), at(30), at(6, 2), at(6, 1), at(1)];
  const keep = entriesToKeep(entries, now, ['230d5h']);
  // 230 and 190 days ago fall in April and May: 230d1h is April's newest, 230d5h is protected.
  assert.deepEqual([...keep].sort(), ['190d0h', '1d0h', '230d1h', '230d5h', '30d0h', '40d1h', '6d1h', '6d2h'].sort());
});

test('history cleanup frees old versions but keeps published text, current drafts and deleted chapters', () => {
  let novel = mutate(create(), 'createChapter', { title: 'Chapter 1' });
  novel = mutate(novel, 'createChapter', { title: 'Doomed' });
  novel = save(novel, 2, 'Doomed text', 'Doomed');
  novel = mutate(novel, 'deleteChapter', { number: 2 });
  for (let i = 1; i <= 10; i++) { age(novel, 20 * 60_000); novel = save(novel, 1, `Draft ${i}`); }
  novel = mutate(novel, 'publishChapter', { number: 1 });
  age(novel, 20 * 60_000);
  novel = save(novel, 1, 'Working draft');
  // Spread the edits over the last few months.
  historyFiles(novel).forEach((file, index, all) => {
    const rest = file.replace(/^\d+-/, '');
    fs.renameSync(path.join(historyDirectory(novel), file), path.join(historyDirectory(novel), `${Date.now() - (all.length - index) * 9 * DAY}-${rest}`));
  });
  const before = historyUsage(novel.id);
  assert.equal(before.entries, historyFiles(novel).length);
  assert.ok(before.removableEntries > 0 && before.removableFiles > 0 && before.freedBytes > 0);
  const revision = novel.revision;
  const after = cleanHistory({ id: novel.id });
  assert.equal(after.entries, before.entries - before.removableEntries);
  assert.equal(after.removableEntries, 0);
  assert.equal(after.removableFiles, 0);
  // Open editors keep working: cleanup changes no text.
  assert.equal(workspaceNovel(novel.id).revision, revision);
  assert.equal(workspaceNovel(novel.id).chapters[0].markdown, 'Working draft');
  assert.ok(chapterHistory(novel.id, 1).some(version => version.published));
  assert.deepEqual(deletedChapters(novel.id).map(chapter => chapter.number), [2]);
  // Every file a remaining entry or the index refers to still exists.
  const novelDirectory = path.join(directory, 'novels', novel.id);
  for (const file of historyFiles(novel)) {
    const entry = JSON.parse(fs.readFileSync(path.join(historyDirectory(novel), file), 'utf8'));
    for (const chapter of entry.chapters) {
      assert.ok(fs.existsSync(path.join(novelDirectory, chapter.contentFile)), chapter.contentFile);
      if (chapter.published) assert.ok(fs.existsSync(path.join(novelDirectory, chapter.published.contentFile)));
    }
  }
  assert.ok(fs.existsSync(path.join(novelDirectory, readNovel(novel.id)!.chapters[0].published!.contentFile)));
  novel = mutate(novel, 'restoreChapter', { number: 2 });
  assert.equal(novel.chapters[1].markdown, 'Doomed text');
});

test('cleanup keeps every snapshot while a history file cannot be read', () => {
  let novel = mutate(create(), 'createChapter', { title: 'Chapter 1' });
  for (let i = 1; i <= 3; i++) { age(novel, 200 * DAY); novel = save(novel, 1, `Old ${i}`); }
  fs.writeFileSync(path.join(historyDirectory(novel), '1-unreadable.json'), '{not json');
  assert.equal(historyUsage(novel.id).removableFiles, 0);
});

test('deleted novels can be restored or deleted permanently', () => {
  const first = create('First'), second = create('Second');
  deleteNovel({ id: first.id, revision: first.revision });
  deleteNovel({ id: second.id, revision: second.revision });
  const trash = listTrash();
  assert.deepEqual(trash.map(item => item.title).sort(), ['First', 'Second']);
  assert.ok(trash.every(item => item.bytes > 0 && item.deletedAt > Date.now() - 60_000));
  const firstEntry = trash.find(item => item.id === first.id)!;
  restoreNovel({ trashId: firstEntry.trashId });
  assert.equal(readNovel(first.id)!.title, 'First');
  // A novel with the same ID in the library blocks the restore.
  const again = workspaceNovel(first.id);
  deleteNovel({ id: first.id, revision: again.revision });
  fs.cpSync(path.join(directory, '.trash', 'novels', listTrash().find(item => item.id === first.id)!.trashId), path.join(directory, 'novels', first.id), { recursive: true });
  assert.throws(() => restoreNovel({ trashId: listTrash().find(item => item.id === first.id)!.trashId }), /already has a novel/);
  assert.throws(() => restoreNovel({ trashId: '../novels' }), /Invalid trash entry/);
  assert.throws(() => purgeTrash({ trashIds: ['../../novels'] }), /Invalid trash entry/);
  const remaining = purgeTrash({ trashIds: listTrash().map(item => item.trashId) });
  assert.deepEqual(remaining, []);
  assert.equal(readNovel(first.id)!.title, 'First');
});

test('notes are saved apart from the manuscript and refuse stale edits', () => {
  let novel = mutate(create(), 'createChapter', { title: 'Chapter 1' });
  const revision = novel.revision;
  let notes = saveNotes({ id: novel.id, notes: 'Novel plan', base: { notes: '' } });
  assert.equal(notes.novel, 'Novel plan');
  notes = saveNotes({ id: novel.id, chapter: 1, summary: 'They meet', notes: 'Foreshadow the map', base: { summary: '', notes: '' } });
  assert.deepEqual(readNotes(novel.id).chapters['1'], { summary: 'They meet', notes: 'Foreshadow the map' });
  assert.throws(() => saveNotes({ id: novel.id, notes: 'Overwrite', base: { notes: '' } }), /changed in another tab/);
  assert.throws(() => saveNotes({ id: novel.id, chapter: 1, summary: '', notes: '', base: { summary: '', notes: '' } }), /changed in another tab/);
  assert.throws(() => saveNotes({ id: novel.id, chapter: 7, summary: '', notes: '', base: { summary: '', notes: '' } }), /Chapter not found/);
  // Notes are not part of the manuscript, so an open chapter editor can still save.
  assert.equal(workspaceNovel(novel.id).revision, revision);
  novel = save(novel, 1, 'Text');
  saveNotes({ id: novel.id, chapter: 1, summary: '', notes: '', base: { summary: 'They meet', notes: 'Foreshadow the map' } });
  assert.deepEqual(readNotes(novel.id).chapters, {});
});

test('replace text changes the chosen drafts in one history entry and leaves published text alone', () => {
  let novel = create();
  novel = mutate(novel, 'createChapter', { title: 'Mara arrives' });
  novel = mutate(novel, 'createChapter', { title: 'Second' });
  novel = mutate(novel, 'createChapter', { title: 'Third' });
  novel = save(novel, 1, 'Mara met MARA. Maras are plural.', 'Mara arrives');
  novel = mutate(novel, 'publishChapter', { number: 1 });
  age(novel, 20 * 60_000);
  novel = save(novel, 2, 'mara waits.', 'Second');
  novel = save(novel, 3, 'Mara is elsewhere.', 'Third');
  const entries = historyFiles(novel).length;
  novel = mutate(novel, 'replaceText', { find: 'mara', replace: 'Lin $&', wholeWord: true, chapters: [1, 2] });
  assert.equal(historyFiles(novel).length, entries + 1);
  assert.equal(novel.chapters[0].title, 'Lin $& arrives');
  assert.equal(novel.chapters[0].markdown, 'Lin $& met Lin $&. Maras are plural.');
  assert.equal(novel.chapters[1].markdown, 'Lin $& waits.');
  assert.equal(novel.chapters[2].markdown, 'Mara is elsewhere.');
  assert.equal(novel.chapters[0].unpublishedChanges, true);
  assert.equal(getNovelById(novel.id)!.chapters[0].title, 'Mara arrives');
  assert.throws(() => mutate(novel, 'replaceText', { find: 'nowhere', replace: 'x', chapters: [1] }), /Nothing matched/);
  assert.throws(() => mutate(novel, 'replaceText', { find: 'Lin $& arrives', replace: '', chapters: [1] }), /Chapter title/);
});

test('search patterns are literal, optionally case-sensitive and whole-word', () => {
  assert.equal(countMatches('a.b a.b axb', searchPattern('a.b')!), 2);
  assert.equal(countMatches('Mara mara MARA', searchPattern('mara', { matchCase: true })!), 1);
  assert.equal(countMatches('Mara Maras 林舟林舟子', searchPattern('Mara', { wholeWord: true })!), 1);
  assert.equal(countMatches('林舟走了，林舟子', searchPattern('林舟')!), 2);
  assert.equal(replaceAll('cost $5', searchPattern('$5')!, '$$6'), 'cost $$6');
  assert.equal(searchPattern(''), null);
});
