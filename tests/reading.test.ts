import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { mutateContent } from '../src/lib/content-store.ts';
import { searchDocument, chapterExcerpt } from '../src/lib/data.ts';
import { shareMetadata } from '../src/lib/share.ts';
import { serviceWorker } from '../src/lib/offline.ts';
import { appearanceScript, READING_OPTIONS } from '../src/lib/appearance.ts';
import type { WorkspaceNovel } from '../src/lib/definitions.ts';

let directory: string;
beforeEach(() => { directory = fs.mkdtempSync(path.join(os.tmpdir(), 'folio-reading-')); process.env.FOLIO_DATA_DIR = directory; });
afterEach(() => { delete process.env.FOLIO_DATA_DIR; delete process.env.FOLIO_SITE_URL; fs.rmSync(directory, { recursive: true, force: true }); });
const mutate = (novel: WorkspaceNovel, action: string, extra: object = {}) => mutateContent({ id: novel.id, revision: novel.revision, action, ...extra });

test('the search index holds published text only, as readable text', () => {
  let novel = mutateContent({ action: 'createNovel', title: 'Searchable', author: 'Writer' });
  novel = mutate(novel, 'createChapter', { title: 'Draft title' });
  novel = mutate(novel, 'createChapter', { title: 'Private' });
  novel = mutate(novel, 'saveChapter', { number: 1, title: 'Published title', markdown: '# Heading\n\n**Bold** text with $x^2$ and [a link](https://example.com).' });
  novel = mutate(novel, 'publishChapter', { number: 1 });
  novel = mutate(novel, 'saveChapter', { number: 1, title: 'Later draft', markdown: 'PRIVATE_LATER_DRAFT' });
  novel = mutate(novel, 'saveChapter', { number: 2, title: 'Private', markdown: 'PRIVATE_DRAFT' });
  assert.deepEqual(searchDocument(novel.id), { chapters: [{ number: 1, title: 'Published title', text: 'Heading Bold text with and a link.' }] });
  assert.equal(chapterExcerpt(novel.id, 1), 'Heading Bold text with and a link.');
  assert.equal(chapterExcerpt(novel.id, 2), '');
  assert.deepEqual(searchDocument('missing-novel'), { chapters: [] });
});

test('link previews include full addresses only when the site address is known', () => {
  const local = shareMetadata({ title: 'A Book', description: '  A   story\nabout maps. ', path: '/novels/a/', type: 'book' });
  assert.equal(local.description, 'A story about maps.');
  assert.equal((local.openGraph as { url?: string }).url, undefined);
  assert.equal((local.openGraph as { images?: unknown }).images, undefined);
  process.env.FOLIO_SITE_URL = 'https://stories.example/';
  const shared = shareMetadata({ title: 'A Book', description: 'x'.repeat(300), path: '/novels/a/', type: 'book' });
  assert.equal((shared.openGraph as { url?: string }).url, '/novels/a/');
  assert.equal((shared.openGraph as { type?: string }).type, 'book');
  assert.equal(shared.description!.length, 200);
  process.env.FOLIO_SITE_URL = 'ftp://stories.example';
  assert.throws(() => shareMetadata({ title: 'A', description: '', path: '/' }), /http or https/);
});

test('the service worker and the appearance script are valid JavaScript', () => {
  const worker = serviceWorker('test-build');
  assert.doesNotThrow(() => new Function('self', 'caches', 'fetch', worker));
  assert.match(worker, /test-build/);
  assert.match(worker, /\/_next\/static\//);
  assert.doesNotThrow(() => new Function(appearanceScript));
  // Each stored reading choice is applied before the page first paints.
  const data: Record<string, string> = {}, storage: Record<string, string> = { 'folio:reading-font': 'sans', 'folio:line-spacing': 'loose', 'folio:page-width': 'bogus' };
  new Function('document', 'localStorage', appearanceScript)({ documentElement: { dataset: data } }, { getItem: (key: string) => storage[key] ?? null });
  assert.deepEqual(data, { readingFont: 'sans', lineSpacing: 'loose' });
  assert.deepEqual(Object.values(READING_OPTIONS).map(option => option.values[0]), ['serif', 'normal', 'normal']);
});
