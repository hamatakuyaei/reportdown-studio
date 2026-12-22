import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Text } from '@codemirror/state';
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
