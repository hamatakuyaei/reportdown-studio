import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupTableRows, formatTablePartSuffix, appendTablePartSuffix, collectBottomEdgeCells, collectTopEdgeCells } from '../src/layout.js';

const makeRow = (id, spans = [1]) => ({
  id,
  cells: spans.map((rowSpan, idx) => ({ id: `${id}-c${idx}`, rowSpan })),
});

test('groupTableRows keeps individual rows separate when no rowspan crosses boundaries', () => {
  const rows = [makeRow('h'), makeRow('r1'), makeRow('r2'), makeRow('r3')];
  const groups = groupTableRows(rows);
  assert.deepEqual(groups.map((g) => g.map((r) => r.id)), [['h'], ['r1'], ['r2'], ['r3']]);
});

test('groupTableRows keeps rowspan-linked rows together in atomic groups', () => {
  const rows = [
    makeRow('h', [1, 1]),
    makeRow('r1', [2, 1]),
    makeRow('r2', [1]),
    makeRow('r3', [1, 2]),
    makeRow('r4', [2]),
    makeRow('r5', [1]),
    makeRow('r6', [1, 1]),
  ];
  const groups = groupTableRows(rows);
  assert.deepEqual(groups.map((g) => g.map((r) => r.id)), [
    ['h'],
    ['r1', 'r2'],
    ['r3', 'r4', 'r5'],
    ['r6'],
  ]);
});

test('groupTableRows clamps out-of-bounds rowspan safely to table end', () => {
  const rows = [makeRow('h'), makeRow('r1', [10]), makeRow('r2')];
  const groups = groupTableRows(rows);
  assert.deepEqual(groups.map((g) => g.map((r) => r.id)), [['h'], ['r1', 'r2']]);
});

test('formatTablePartSuffix formats split table captions as (a), (b), ..., (aa)', () => {
  assert.equal(formatTablePartSuffix(0), '(a)');
  assert.equal(formatTablePartSuffix(1), '(b)');
  assert.equal(formatTablePartSuffix(2), '(c)');
  assert.equal(formatTablePartSuffix(25), '(z)');
  assert.equal(formatTablePartSuffix(26), '(aa)');
});

test('appendTablePartSuffix places (a)/(b) right after the table number before the caption title', () => {
  const strong = { text: '表1.1', append(v) { this.text += v; } };
  const caption = { querySelector: (sel) => (sel === ':scope > strong' ? strong : null) };
  appendTablePartSuffix(caption, 0);
  assert.equal(strong.text, '表1.1 (a)');
});

test('collectBottomEdgeCells identifies all cells touching the bottom edge including rowspan cells', () => {
  const rows = [
    makeRow('h', [1, 1, 1]),
    makeRow('r1', [2, 1, 1]),
    makeRow('r2', [1, 1]),
  ];
  const bottom = collectBottomEdgeCells(rows);
  assert.deepEqual(
    bottom.map(({ cell, colStart, colEnd, isLastRow }) => ({ id: cell.id, colStart, colEnd, isLastRow })),
    [
      { id: 'r1-c0', colStart: 0, colEnd: 0, isLastRow: false },
      { id: 'r2-c0', colStart: 1, colEnd: 1, isLastRow: true },
      { id: 'r2-c1', colStart: 2, colEnd: 2, isLastRow: true },
    ],
  );
});

test('collectTopEdgeCells maps column spans for the first body row', () => {
  const row = { cells: [{ id: 'c0', colSpan: 1 }, { id: 'c1', colSpan: 2 }] };
  const top = collectTopEdgeCells(row);
  assert.deepEqual(
    top.map(({ cell, colStart, colEnd }) => ({ id: cell.id, colStart, colEnd })),
    [
      { id: 'c0', colStart: 0, colEnd: 0 },
      { id: 'c1', colStart: 1, colEnd: 2 },
    ],
  );
});
