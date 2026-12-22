import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EditorState, Text } from '@codemirror/state';
import { codeFolding, foldEffect, foldedRanges } from '@codemirror/language';
import { parseReport } from '../src/reportdown.js';
import { formatTableFoldLabel, getTableFoldRanges } from '../src/table-fold.js';

test('getTableFoldRanges returns fold ranges for pipe and CSV tables with 2+ lines', () => {
  const source = [
    '# 測定結果',
    '',
    '項目 | 値',
    'A | 1',
    'B | 2',
    'tbl: 実験データ',
    '',
    '```csv: 生データ',
    't,v',
    '0,1.0',
    '1,2.0',
    '```',
  ].join('\n');
  const doc = parseReport(source);
  const cmDoc = Text.of(source.split('\n'));
  const ranges = getTableFoldRanges(doc, cmDoc);

  assert.equal(ranges.length, 2);
  assert.equal(ranges[0].startLine, 3);
  assert.equal(ranges[0].endLine, 6);
  assert.equal(ranges[0].hiddenLines, 3);
  assert.equal(ranges[0].from, cmDoc.line(3).to);
  assert.equal(ranges[0].to, cmDoc.line(6).to);
  assert.equal(formatTableFoldLabel(ranges[0]), '… 表1.1 実験データ（+3行）');

  assert.equal(ranges[1].startLine, 8);
  assert.equal(ranges[1].endLine, 12);
  assert.equal(ranges[1].hiddenLines, 4);
  assert.equal(formatTableFoldLabel(ranges[1]), '… 表1.2 生データ（+4行）');
});

test('codeFolding preparePlaceholder produces table fold labels cleanly without throwing', () => {
  const source = '# 章\n\nA | B\n1 | 2\n3 | 4\ntbl: 試験表';
  const doc = parseReport(source);
  const preparedLabels = [];
  const state = EditorState.create({
    doc: source,
    extensions: [
      codeFolding({
        preparePlaceholder(s, range) {
          const found = getTableFoldRanges(doc, s.doc).find((r) => r.from === range.from && r.to === range.to);
          const label = found ? formatTableFoldLabel(found) : null;
          preparedLabels.push(label);
          return label;
        },
      }),
    ],
  });
  const ranges = getTableFoldRanges(doc, state.doc);
  const next = state.update({ effects: ranges.map((r) => foldEffect.of({ from: r.from, to: r.to })) }).state;
  const active = [];
  foldedRanges(next).between(0, next.doc.length, (from, to) => { active.push({ from, to }); });
  assert.equal(active.length, 1);
  assert.deepEqual(preparedLabels, ['… 表1.1 試験表（+3行）']);
});
