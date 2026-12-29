// Run with Node 22.12+ from the project root. No third-party test dependencies.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { clean, processText, pronounce, defaultDictionary } from '../js/cleaner.js';

const words = (raw, prefs) =>
  clean(raw, prefs)
    .map((s) => s.text)
    .join(' ');

test('removes repeated page edges without losing prose', () => {
  const raw =
    'Journal of Acoustics\nA repeated sentence.\nPage 1 of 2\fJournal of Acoustics\nA repeated sentence.\nPage 2 of 2';
  assert.equal(words(raw), 'A repeated sentence. A repeated sentence.');
  assert.match(words(raw, { pages: false, headers: false }), /Page 2 of 2/);
});
test('retains source data when filtering is disabled', () => {
  const raw =
    '# Findings\nThe result [1, 2] (Smith et al., 2024) was p < 0.001.\n# References\nSource material.';
  assert.equal(words(raw), 'Findings The result was p less than 0.001.');
  assert.match(
    words(raw, { citations: false, references: false, math: false }),
    /\[1, 2\].*p < 0.001.*Source material/
  );
  assert.equal(words('x != y and \\frac{a}{b}.'), 'x not equal to y and a divided by b.');
});
test('short and full readings for tables and code', () => {
  const raw = '| Letter | Number |\n|---|---|\n| Alpha | 27 |\n~~~js\nconsole.log(42)\n~~~';
  assert.match(words(raw), /Table with 2 rows covering Letter, Number.*Code example/);
  assert.match(words(raw, { code: false, tables: false }), /Alpha, 27.*console.log/);
});
test('dictionary rules use literal, whole terms', () => {
  assert.equal(pronounce('API GPU APIS i.e. SQL', defaultDictionary), 'A P I G P U APIS that is sequel');
  assert.equal(pronounce('A+B, a+b and BA+B', [['A+B', 'sum']]), 'sum, sum and BA+B');
});
test('summaries are proportional, extractive and in source order', () => {
  const input = Array.from(
    { length: 40 },
    (_, i) => 'A chapter about sound and recording number ' + i + '.'
  ).join('\n');
  const { full, quick, long } = processText('# Echoes\n' + input);
  assert.equal(quick.length, 4);
  assert.equal(long.length, 12);
  for (const rows of [quick, long])
    rows.forEach((s, i) => {
      assert.equal(s, full[s.source]);
      if (i) assert.ok(s.source > rows[i - 1].source);
    });
});
test('one long sentence produces multiple bounded chunks in one paragraph', () => {
  const list = clean('intro ' + 'waves over a lake, '.repeat(70) + 'the end.');
  assert.ok(list.length > 4);
  assert.ok(list.every((c) => c.text.length <= 230 && c.para === 0));
});
test('the included reading samples all contain speakable text', async () => {
  const items = JSON.parse(await readFile(new URL('../assets/samples.json', import.meta.url)));
  assert.equal(items.length, 8);
  assert.equal(items[4].title, 'The Shape of Silence');
  for (const item of items) {
    assert.ok(item.title && clean(item.raw).length >= 2);
  }
});
