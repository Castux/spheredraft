import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseBlocks, parseInline } from '../../src/core/markdown.js';

test('parseBlocks reads headings, paragraphs, lists and tables', () => {
  const md = [
    '# Title',
    '',
    'One line',
    'and the next.',
    '',
    '- first',
    '  continued',
    '- second',
    '',
    '| Key | Does |',
    '| --- | ---- |',
    '| A | a |',
    '| B | b |',
    '## Part',
  ].join('\n');
  assert.deepEqual(parseBlocks(md), [
    { t: 'h', level: 1, text: 'Title' },
    { t: 'p', text: 'One line and the next.' },
    { t: 'ul', items: ['first continued', 'second'] },
    {
      t: 'table',
      head: ['Key', 'Does'],
      rows: [
        ['A', 'a'],
        ['B', 'b'],
      ],
    },
    { t: 'h', level: 2, text: 'Part' },
  ]);
});

test('parseInline reads bold, code and links', () => {
  assert.deepEqual(parseInline('a **b** `c` [d](https://e) f'), [
    { t: 'text', text: 'a ' },
    { t: 'b', text: 'b' },
    { t: 'text', text: ' ' },
    { t: 'code', text: 'c' },
    { t: 'text', text: ' ' },
    { t: 'a', text: 'd', href: 'https://e' },
    { t: 'text', text: ' f' },
  ]);
});

test('the guide uses only the Markdown the Help dialog can show', () => {
  const md = readFileSync(new URL('../../docs/guide.md', import.meta.url), 'utf8');
  const blocks = parseBlocks(md);
  assert.equal(blocks.filter((b) => b.t === 'h' && b.level === 1).length, 1);
  assert.ok(blocks.filter((b) => b.t === 'h' && b.level === 2).length >= 5);
  const texts = [];
  for (const b of blocks) {
    if (b.t === 'table') {
      for (const r of b.rows) assert.equal(r.length, b.head.length, 'table row width: ' + r.join(' | '));
      texts.push(...b.head, ...b.rows.flat());
    } else texts.push(...(b.items || [b.text]));
  }
  for (const s of texts) {
    const plain = parseInline(s)
      .filter((n) => n.t === 'text' || n.t === 'b' || n.t === 'a')
      .map((n) => n.text)
      .join('');
    assert.doesNotMatch(plain, /\*|`|\]\(|^#|^>|^\d+\. /, 'unsupported Markdown in: ' + s);
  }
});
