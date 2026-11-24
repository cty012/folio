import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diffSequences, diffText, tokens } from '../src/lib/diff.ts';

const rebuild = (runs: { type: string; items: string[] }[], side: 'before' | 'after') =>
  runs.filter(run => run.type === 'same' || run.type === (side === 'before' ? 'removed' : 'added')).flatMap(run => run.items).join('');

test('edit scripts reproduce both texts', () => {
  const cases = [['', ''], ['abc', ''], ['', 'abc'], ['abcabba', 'cbabac'], ['kitten', 'sitting'], ['same', 'same'], ['abcdef', 'abXdeYf']];
  for (const [a, b] of cases) {
    const runs = diffSequences([...a], [...b]);
    assert.equal(rebuild(runs, 'before'), a);
    assert.equal(rebuild(runs, 'after'), b);
  }
  const same = diffSequences([...'abcabba'], [...'cbabac']).filter(run => run.type === 'same').flatMap(run => run.items);
  assert.equal(same.length, 4, 'finds a longest common subsequence');
});

test('paragraph comparison pairs edited lines and marks changed words', () => {
  const result = diffText('第一段。\n\n林舟走进灯塔。\n\nThe old road.\n\nGone.', '第一段。\n\n林舟走出灯塔。\n\nThe new road.\n\nAdded.\n\nMore.');
  assert.deepEqual(result.map(paragraph => paragraph.type), ['same', 'same', 'changed', 'same', 'changed', 'same', 'changed', 'added', 'added']);
  assert.deepEqual(result[2].parts, [{ type: 'same', text: '林舟走' }, { type: 'removed', text: '进' }, { type: 'added', text: '出' }, { type: 'same', text: '灯塔。' }]);
  assert.deepEqual(result[4].parts.filter(part => part.type !== 'same').map(part => part.text), ['old', 'new']);
  assert.deepEqual(tokens('Mara’s map, 林舟A计划'), ['Mara’s', ' ', 'map', ',', ' ', '林', '舟', 'A', '计', '划']);
});

test('long chapters compare quickly', () => {
  const paragraphs = Array.from({ length: 2000 }, (_, i) => `Paragraph ${i} ${'words '.repeat(30)}`);
  const edited = paragraphs.map((line, i) => i % 97 === 0 ? line.replace('words', 'changed') : line);
  const start = performance.now();
  const result = diffText(paragraphs.join('\n'), edited.join('\n'));
  assert.equal(result.filter(paragraph => paragraph.type === 'changed').length, 21);
  assert.ok(performance.now() - start < 1000);
});
