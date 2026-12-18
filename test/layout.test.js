import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupTableRows } from '../src/layout.js';

const makeRow = (id, spans = [1]) => ({
  id,
  cells: spans.map((rowSpan) => ({ rowSpan })),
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
