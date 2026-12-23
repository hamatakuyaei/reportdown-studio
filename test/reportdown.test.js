import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ChangeSet } from '@codemirror/state';
import { parseReport, renderReport } from '../src/reportdown.js';
import { applyCoverFieldsToSource, parseTemplateDefinition } from '../src/templates.js';
import { bindNumbers, collectReferenceTargets, completeRelative, filterReferenceTargets, findReferenceQuery, insertReference, parseReferenceQuery, renameReferences } from '../src/references.js';

const apply = (source, changes) => [...changes].sort((a, b) => b.from - a.from).reduce((text, { from, to = from, insert }) =>
  text.slice(0, from) + insert + text.slice(to), source);

test('targets use chapter counters and resolve forward references by title and ID', () => {
  const doc = parseReport(`# 手法
@fig:装置 と @t： {測定 値} および {e:sum}。@f:{測定画像} も参照する。

## 測定
![装置](img/setup.png)

項目 | 値
A | 3
表：測定 値

$$ x = 1 $$ {e:sum}

# 結果
図題：測定画像

(a) ![左](left.png)
(b) ![右](right.png)`);
  assert.deepEqual(doc.diagnostics, []);
  assert.deepEqual(doc.targets.map((target) => target.label), ['図1.1', '表1.1', '式1.1', '図2.1']);
  assert.deepEqual(doc.references.map((entry) => entry.meta.target?.label), ['図1.1', '表1.1', '式1.1', '図2.1']);
  assert.match(renderReport(doc), /<strong>図2\.1<\/strong> <span>測定画像/);
});

test('figure insertion and completion prefer titles and image filenames are not aliases', () => {
  const source = '# 装置\n\n![実験 装置](img/setup.png) {fig:setup}\n\n@setup.png と @fig:setup.png と @fig:setup。\n\n@fig:prev';
  const doc = parseReport(source);
  assert.deepEqual(doc.references.map(({ meta }) => [meta.key, meta.target?.label]), [
    ['setup.png', undefined], ['setup', '図1.1'], ['prev', undefined],
  ]);
  const completed = completeRelative(doc, source.length);
  assert.match(apply(source, completed.changes), /@fig:\{実験 装置\}$/u);
  const inserted = insertReference(doc, doc.targets[0], source.length);
  assert.equal(inserted.changes[0].insert, '@fig:{実験 装置}');
});

test('CSV quotes and merged table cells survive typesetting', () => {
  const doc = parseReport('# 表\n\n```csv: 測定値\n項目,場所,値\nA{r=2},"東京都, 千代田区",10\n"行\nをまたぐ",20\n```');
  const table = doc.targets[0];
  assert.equal(table.rows[1][0].rowspan, 2);
  assert.equal(table.rows[1][1].text, '東京都, 千代田区');
  assert.equal(table.rows[2][0].column, 1);
  assert.equal(table.rows[2][0].text, '行\nをまたぐ');
  assert.match(renderReport(doc), /<div class="rd-table-caption"><strong>表1\.1/);
});

test('citations are ordered by first mention and hyphen lists reset on heading change or explicit reset', () => {
  const doc = parseReport(`# 概要

研究 (@c:b, @cite:a)。

- 一つ目

説明

- 二つ目

## 詳細

- サブ項目一
- サブ項目二

<reset/>

- リセット一

段落

- {reset} インラインリセット一
- インラインリセット二

# 文献

- (@c:a) A
- (@c:b) B

- 先頭`);
  const html = renderReport(doc);
  assert.deepEqual(doc.bibliography.map((entry) => entry.id), ['b', 'a']);
  assert.match(html, /rd-citation[^\n]*>1<\/a>, [^\n]*>2<\/a>/);
  assert.deepEqual([...html.matchAll(/class="rd-numbered-list" start="(\d+)"/g)].map((match) => match[1]), ['1', '2', '1', '1', '1', '1']);
  assert.doesNotMatch(html, /\{reset\}|<reset/);
  assert.match(html, /<li[^>]*value="1"[^>]*>インラインリセット一/);
  assert.match(html, /<li[^>]*value="2"[^>]*>インラインリセット二/);
});

test('math, URLs, comments, code and page breaks coexist', () => {
  const doc = parseReport('# 実験\n\n<!-- @eq:invalid -->\n\n`x` と $y$。改行//次\\\\次 https://example.org/a//b\n\n```text\n図1.1\n```\n\n<bp/>\n\n最後');
  const html = renderReport(doc);
  assert.deepEqual(doc.diagnostics, []);
  assert.deepEqual(doc.references, []);
  assert.equal((html.match(/class="katex"/g) ?? []).length, 2);
  assert.equal((html.match(/<br>/g) ?? []).length, 2);
  assert.match(html, /href="https:\/\/example\.org\/a\/\/b"/);
  assert.match(html, /class="rd-page-break"/);
});

test('standalone equations need no delimiters, including aligned lines and references', () => {
  const doc = parseReport(String.raw`# 測定

E = mc^2

R = \frac{V}{I}
  \approx 100\,\Omega {eq:resistance}

\frac{a}{b}

@eq:resistance を参照する。`);
  const html = renderReport(doc);
  assert.deepEqual(doc.targets.map((target) => target.label), ['式1.1', '式1.2', '式1.3']);
  assert.equal(doc.references[0].meta.target.label, '式1.2');
  assert.deepEqual(doc.diagnostics, []);
  assert.doesNotMatch(html, /katex-error/);
  assert.match(html, /\\begin\{aligned\}R &amp;= \s*\\frac\{V\}\{I\}/);
  assert.equal((html.match(/class="rd-equation-number"/g) ?? []).length, 3);
});

test('unit notation renders upright with a space in inline and block equations', () => {
  const source = [
    '# 測定', '', '電圧 `12 [V]` と速度 $v = 1 [m/s^2]$。', '', '20 [°C]', '', '$$',
    'p = 50 [%]', '$$', '', '[注記](details.md)',
  ].join('\n');
  const doc = parseReport(source);
  const html = renderReport(doc);
  assert.equal(doc.source, source);
  assert.equal(doc.targets.length, 2);
  assert.match(html, /12 \\mathrm\{\\space\{\[V\}\]\}/);
  assert.match(html, /v = 1 \\mathrm\{\\space\{\[m\/s\^2\}\]\}/);
  assert.match(html, /20 \\mathrm\{\\space\{\[°C\}\]\}/);
  assert.match(html, /p = 50 \\mathrm\{\\space\{\[\\%\}\]\}/);
  assert.match(html, /<mtext>\u00a0<\/mtext>.*?<mi mathvariant="normal">V<\/mi>/u);
  assert.doesNotMatch(html, /katex-error/);
});

test('escaped brackets and TeX optional arguments are preserved in equations', () => {
  const formula = String.raw`A\[i\] = \sqrt[3]{8} + \left[2\right]`;
  const html = renderReport(parseReport('`' + formula + '`'));
  assert.match(html, /A\\lbrack i\\rbrack/);
  assert.match(html, /\\sqrt\[3\]\{8\}/);
  assert.match(html, /\\left\[2\\right\]/);
  assert.doesNotMatch(html, /\\mathrm|katex-error/);

  const text = renderReport(parseReport('`' + String.raw`\text{測定 [V]}` + '`'));
  assert.match(text, /<mi mathvariant="normal">V<\/mi>/);
  assert.doesNotMatch(text, /katex-error/);
});

test('ordinary prose, code, Markdown links and tables retain their block types', () => {
  const doc = parseReport(`# 測定

この段落では
E = mc^2
を使う。

[設定](config=value)

項目 | 値
A | 10

    x = 3

![2+3](image)

setup_device.png

Results - discussion
`);
  assert.deepEqual(doc.targets.map((target) => target.kind), ['tbl', 'fig']);
  assert.match(renderReport(doc), /<p>この段落では\nE = mc\^2\nを使う。<\/p>/);
});

test('automatic binding can attach a persistent ID to a bare equation', () => {
  const source = '# 章\n\n式1.1 を参照する。\n\nF = ma';
  const doc = parseReport(apply(source, bindNumbers(parseReport(source))));
  assert.match(doc.source, /F = ma \{eq:rd-[^}]+\}$/);
  assert.equal(doc.references[0].meta.target.label, '式1.1');
});

test('caption edits update only references that resolved to the renamed target', () => {
  const source = '# 章\n\n@f:装置 と `@f:装置`。\n\n![装置](a.png)\n\n![別の装置](b.png)';
  const from = source.indexOf('![装置]') + 2;
  const edit = { from, to: from + 2, insert: '装置 A' };
  const next = apply(source, [edit]);
  const renamed = renameReferences(parseReport(source), parseReport(next), ChangeSet.of([edit], source.length));
  assert.equal(renamed.length, 1);
  assert.match(apply(next, renamed), /^# 章\n\n@fig:\{装置 A\} と `@f:装置`。/);
});

test('direct numbers follow a moved target and relative completion writes a real ID', () => {
  const source = '# 章\n\n図1.1 と表1.1。\n\n![装置](a.png)\n\n列 | 値\nA | 1';
  const bound = apply(source, bindNumbers(parseReport(source)));
  const moved = bound.replace('![装置]', '![別の画像](b.png)\n\n![装置]');
  const doc = parseReport(moved);
  assert.deepEqual(doc.references.map((entry) => entry.meta.target?.label), ['図1.2', '表1.1']);

  const relative = '# 章\n\n$$ x = 1 $$\n\n@eq:prev';
  const completion = completeRelative(parseReport(relative), relative.length);
  const completed = parseReport(apply(relative, completion.changes));
  assert.equal(completed.references[0].meta.target.label, '式1.1');
});

test('HTML outside code blocks is rendered, code blocks stay escaped, and ambiguous targets stay unresolved', () => {
  const doc = parseReport('# 章\n\n<div class="custom-box">注記</div>\n\n```html\n<span class="in-code">code</span>\n```\n\n@fig:装置\n\n![装置](a.png)\n\n![装置](b.png)');
  const html = renderReport(doc);
  assert.match(doc.diagnostics[0].message, /複数/);
  assert.match(html, /<div class="custom-box">注記<\/div>/);
  assert.match(html, /&lt;span class=&quot;in-code&quot;&gt;code&lt;\/span&gt;/);
  assert.match(html, /rd-unresolved/);
});

test('preview source ranges cover paragraphs, list items, figures, tables and equations', () => {
  const doc = parseReport('# 章\n\n本文\n続き\n\n* 項目\n\n![図題](image.svg)\n\n項目 | 値\nA | 3\n\nx = 1');
  const html = renderReport(doc, { sourceLines: true });
  assert.match(html, /<p data-source-start="3" data-source-end="4">/);
  assert.match(html, /<li data-source-start="6" data-source-end="7">/);
  assert.match(html, /<figure[^>]+data-source-start="8" data-source-end="8">/);
  assert.match(html, /<div class="rd-table"[^>]+data-source-start="10" data-source-end="11">/);
  assert.match(html, /<div class="rd-equation"[^>]+data-source-start="13" data-source-end="13">/);
  assert.doesNotMatch(renderReport(doc), /data-source-start/);
});

test('reference autocomplete parses @ queries and filters targets by kind and number', () => {
  assert.deepEqual(parseReferenceQuery(''), { kind: null, rest: '' });
  assert.deepEqual(parseReferenceQuery('f'), { kind: 'fig', rest: '' });
  assert.deepEqual(parseReferenceQuery('fig'), { kind: 'fig', rest: '' });
  assert.deepEqual(parseReferenceQuery('f1'), { kind: 'fig', rest: '1' });
  assert.deepEqual(parseReferenceQuery('fig:1.2'), { kind: 'fig', rest: '1.2' });
  assert.deepEqual(parseReferenceQuery('e'), { kind: 'eq', rest: '' });
  assert.deepEqual(parseReferenceQuery('eq2'), { kind: 'eq', rest: '2' });
  assert.deepEqual(parseReferenceQuery('t'), { kind: 'tbl', rest: '' });
  assert.deepEqual(parseReferenceQuery('tbl:1'), { kind: 'tbl', rest: '1' });

  assert.equal(findReferenceQuery('user@example'), null);
  assert.deepEqual(findReferenceQuery('図は@f1', 10), { from: 12, raw: 'f1', kind: 'fig', rest: '1' });

  const doc = parseReport([
    '# 章1',
    '![装置の図](a.png)',
    '![回路の図](b.png)',
    'A | B',
    '1 | 2',
    'tbl: 測定表 {tbl:meas}',
    '',
    'x = y {eq:xy}',
    '',
    '# 章2',
    '![結果の図](c.png)',
  ].join('\n'));

  assert.deepEqual(filterReferenceTargets(doc.targets, parseReferenceQuery('f')).map((t) => t.label), ['図1.1', '図1.2', '図2.1']);
  assert.deepEqual(filterReferenceTargets(doc.targets, parseReferenceQuery('f1')).map((t) => t.label), ['図1.1', '図1.2', '図2.1']);
  assert.deepEqual(filterReferenceTargets(doc.targets, parseReferenceQuery('f1.2')).map((t) => t.label), ['図1.2']);
  assert.deepEqual(filterReferenceTargets(doc.targets, parseReferenceQuery('e')).map((t) => t.label), ['式1.1']);
  assert.deepEqual(filterReferenceTargets(doc.targets, parseReferenceQuery('t')).map((t) => t.label), ['表1.1']);
});

test('citation references record source spans and support @c/@cite autocomplete', () => {
  const doc = parseReport([
    '本文中で (@c:alpha) と @c:beta を参照します。',
    '',
    '- (@c:alpha) 文献A',
    '- (@c:beta) 文献B',
  ].join('\n'));

  assert.equal(doc.citationRefs.length, 2);
  assert.deepEqual(doc.citationRefs.map((ref) => [doc.source.slice(ref.from, ref.to), ref.meta.entries.map((e) => e.number)]), [
    ['(@c:alpha)', [1]],
    ['@c:beta', [2]],
  ]);

  assert.deepEqual(parseReferenceQuery('c'), { kind: 'cite', rest: '' });
  assert.deepEqual(parseReferenceQuery('cite:1'), { kind: 'cite', rest: '1' });
  const allTargets = collectReferenceTargets(doc);
  assert.deepEqual(filterReferenceTargets(allTargets, parseReferenceQuery('c')).map((t) => t.label), ['(1)', '(2)']);
  assert.deepEqual(filterReferenceTargets(allTargets, parseReferenceQuery('c2')).map((t) => t.label), ['(2)']);
});

test('HTML comments are stripped in both block and inline contexts without triggering diagnostics', () => {
  const doc = parseReport([
    '<!-- ブロックコメント @fig:missing -->',
    '',
    '# 章',
    '',
    '本文 <!-- インライン @eq:missing --> 続き。',
    '',
    '<!--',
    '複数行コメント',
    '-->',
  ].join('\n'));
  const html = renderReport(doc);
  assert.deepEqual(doc.diagnostics, []);
  assert.doesNotMatch(html, /ブロックコメント|インライン|複数行コメント|<!--/);
  assert.match(html, /本文\s+続き。/);
});

test('==cover== block parses metadata and renders with default or custom templates', () => {
  const doc = parseReport([
    '==cover==',
    'タイトル: 回路実験',
    '所属: 工学部',
    '氏名: 山田 太郎',
    '===',
    '',
    '# 目的',
    '',
    '実験の目的を述べる。',
  ].join('\n'));
  assert.deepEqual(doc.diagnostics, []);
  assert.equal(doc.cover.data['タイトル'], '回路実験');
  assert.equal(doc.cover.data['氏名'], '山田 太郎');

  const defaultHtml = renderReport(doc);
  assert.match(defaultHtml, /<div class="rd-cover">/);
  assert.match(defaultHtml, /<h1 class="rd-cover-title">回路実験<\/h1>/);
  assert.doesNotMatch(defaultHtml, /==cover==/);

  const customTemplate = parseTemplateDefinition({
    id: 'lab',
    name: '研究室',
    replaceDefaultCss: true,
    css: '.rd-layout .rd-content { font-size: 10pt; }',
    cover: {
      fields: ['タイトル', '氏名'],
      template: '<section class="custom-cover"><h1>{{タイトル}}</h1><p>{{氏名}}</p></section>',
    },
  });
  const customHtml = renderReport(doc, { template: customTemplate });
  assert.match(customHtml, /<style class="rd-template-style" data-replace-css="true">\.rd-layout \.rd-content \{ font-size: 10pt; \}<\/style>/);
  assert.match(customHtml, /<section class="custom-cover"><h1>回路実験<\/h1><p>山田 太郎<\/p><\/section>/);
});

test('applyCoverFieldsToSource inserts cover block and appends only missing template fields', () => {
  const inserted = applyCoverFieldsToSource('# 目的\n\n本文', [
    { key: '実験題目', defaultValue: '' },
    { key: '氏名', defaultValue: '未設定' },
  ]);
  assert.equal(inserted.changed, true);
  assert.match(inserted.source, /^==cover==\n実験題目: \n氏名: 未設定\n===\n\n# 目的/);

  const updated = applyCoverFieldsToSource(inserted.source.replace('実験題目: ', '実験題目: 増幅回路'), [
    { key: '実験題目', defaultValue: '' },
    { key: '氏名', defaultValue: '' },
    { key: '実験日', defaultValue: '2026-11-27' },
  ]);
  assert.equal(updated.changed, true);
  assert.match(updated.source, /実験題目: 増幅回路/);
  assert.match(updated.source, /氏名: 未設定/);
  assert.match(updated.source, /実験日: 2026-11-27\n===/);
});

test('table padding and margin attributes render as CSS variables and reject invalid values', () => {
  const doc = parseReport([
    '# 表',
    '',
    '項目 | 値',
    'A | 1',
    'tbl: 測定表 {tbl:meas pad=0.15em 0.5em margin=4mm 0}',
    '',
    '```csv: コンパクト {pad=4 8}',
    'X,Y',
    '1,2',
    '```',
    '',
    '項目 | 値',
    'B | 2',
    'tbl: 不正 {pad=10px;color:red}',
  ].join('\n'));
  const html = renderReport(doc);
  assert.match(html, /id="rd-tbl-1" style="--rd-table-pad:0\.15em 0\.5em;--rd-table-margin:4mm 0"/);
  assert.match(html, /id="rd-tbl-2" style="--rd-table-pad:4px 8px"/);
  assert.doesNotMatch(html, /color:red/);
  assert.match(doc.diagnostics[0].message, /表の余白指定/);
});

test('inline math renders with leading and trailing half-width spaces', () => {
  const html = renderReport(parseReport('抵抗`R`と電流$I$の関係。'));
  assert.match(html, /抵抗 <span class="katex">[\s\S]*?<\/span> と電流 <span class="katex">[\s\S]*?<\/span> の関係。/);
});

test('figures and mermaid diagrams support {invert} color inversion attribute', () => {
  const doc = parseReport([
    '# 図',
    '',
    '![波形](wave.png) {fig:wave invert}',
    '',
    'fig: 比較',
    '',
    '(a) ![反転](a.png) {invert}',
    '(b) ![通常](b.png)',
    '',
    '```mermaid: 構成 {invert}',
    'flowchart LR',
    '  A --> B',
    '```',
  ].join('\n'));
  const html = renderReport(doc);
  assert.deepEqual(doc.diagnostics, []);
  assert.match(html, /<figure class="rd-figure rd-invert" id="rd-fig-1"><div class="rd-images"><img src="wave\.png" alt="波形" decoding="async">/);
  assert.match(html, /<figure class="rd-figure" id="rd-fig-2">[\s\S]*?<img src="a\.png" alt="反転" class="rd-invert" decoding="async">[\s\S]*?<img src="b\.png" alt="通常" decoding="async">/);
  assert.match(html, /<figure class="rd-figure rd-invert" id="rd-fig-3"><pre class="rd-mermaid">/);
});

test('single-line and block centering render with rd-center class and keep inline parsing', () => {
  const doc = parseReport([
    '# 章',
    '',
    '-> **中央見出し** `x` <-',
    '',
    '通常の段落 A -> B はそのまま。',
    '',
    '==center==',
    '1行目',
    '',
    '2行目',
    '===',
  ].join('\n'));
  const html = renderReport(doc);
  assert.deepEqual(doc.diagnostics, []);
  assert.match(html, /<p class="rd-center"><strong>中央見出し<\/strong>\s+<span class="katex">/);
  assert.match(html, /<p>通常の段落 A -&gt; B はそのまま。<\/p>/);
  assert.match(html, /<div class="rd-center">\s*<p>1行目<\/p>\s*<p>2行目<\/p>\s*<\/div>/);
});

test('subfigure captions parse inline math and ReportDown inline syntax', () => {
  const doc = parseReport([
    '# 実験',
    '',
    'fig: 波形比較',
    '',
    '(a) ![`V_{in} = 5 [V]` のとき](a.png)',
    '(b) ![出力 $V_{out}$](b.png)',
  ].join('\n'));
  const html = renderReport(doc);
  assert.deepEqual(doc.diagnostics, []);
  assert.equal((html.match(/class="katex"/g) ?? []).length, 2);
  assert.match(html, /<div>\(a\)\s+<span class="katex">[\s\S]*?<\/span>\s+のとき<\/div>/);
  assert.match(html, /<div>\(b\) 出力\s+<span class="katex">[\s\S]*?<\/span>\s+<\/div>/);
});

test('list-indented paragraphs (-- and ==indent==) preserve list numbering and parse inline math', () => {
  const doc = parseReport([
    '# 実験方法',
    '',
    '- 回路を組む。',
    '',
    '-- ※ `R_1 = 10.0 [k\\Omega]` とする。',
    '',
    '- 波形を測定する。',
    '',
    '==indent==',
    '補足1',
    '',
    '補足2',
    '===',
    '',
    '---',
  ].join('\n'));
  const html = renderReport(doc);
  assert.deepEqual(doc.diagnostics, []);
  assert.match(html, /<li value="1">回路を組む。<\/li>/);
  assert.match(html, /<p class="rd-list-indent">※\s+<span class="katex">[\s\S]*?<\/span>\s+とする。<\/p>/);
  assert.match(html, /<li value="2">波形を測定する。<\/li>/);
  assert.match(html, /<div class="rd-list-indent">\s*<p>補足1<\/p>\s*<p>補足2<\/p>\s*<\/div>/);
  assert.match(html, /<hr>/);
});

test('table border attributes render CSS variables and validate line styles', () => {
  const doc = parseReport([
    '# 表',
    '',
    'A | B',
    '1 | 2',
    'tbl: 格子 {tbl:g border=normal top=bold bottom=bold head=double}',
    '',
    '```csv: 縦線あり {v=normal h=none}',
    'X,Y',
    '3,4',
    '```',
    '',
    'A | B',
    '5 | 6',
    'tbl: 不正 {v=dashed}',
  ].join('\n'));
  const html = renderReport(doc);
  assert.match(html, /id="rd-tbl-1" data-tbl-v="normal" data-tbl-h="normal" data-tbl-top="bold" data-tbl-bottom="bold" data-tbl-head="double"/);
  assert.match(html, /id="rd-tbl-2" data-tbl-v="normal" data-tbl-h="none"/);
  assert.match(doc.diagnostics[0].message, /表の罫線指定/);
});

test('per-cell table border attributes override individual cell edges independently', () => {
  const doc = parseReport([
    '# セル個別罫線',
    '',
    '列1 {bb=double} | 列2 {bb=normal br=bold}',
    'A {r=2 bb=bold} | B {bb=double}',
    '| C {b=normal} |',
    'D {unknown=1} | E {bt=dashed}',
    'tbl: 個別罫線',
  ].join('\n'));
  const html = renderReport(doc);
  assert.match(html, /<th data-bb="double">列1<\/th>/);
  assert.match(html, /<th data-bb="normal" data-br="bold">列2<\/th>/);
  assert.match(html, /<td rowspan="2" data-bb="bold">A<\/td>/);
  assert.match(html, /<td data-bb="double">B<\/td>/);
  assert.match(html, /<td data-bt="normal" data-bb="normal" data-bl="normal" data-br="normal">C<\/td>/);
  assert.match(html, /<td>D \{unknown=1\}<\/td>/);
  assert.equal(doc.diagnostics.length, 1);
  assert.match(doc.diagnostics[0].message, /セルの罫線指定/);
});

test('stray single backtick does not swallow subsequent references or inline math', () => {
  const doc = parseReport([
    '# 考察',
    '',
    '項目 | 値',
    'A | 1',
    'tbl: 直流反転増幅回路における入出力特性',
    '',
    'V_{out} = -V_{in} {eq:rd-da632163-e9f}',
    '',
    '次に`R_2` = 20[kΩ]`のときについて考察する。@tbl:直流反転増幅回路における入出力特性 及び飽和領域に関する考察から、理論では@eq:rd-da632163-e9f より、入力電圧`V_{in}`',
  ].join('\n'));
  const html = renderReport(doc);
  assert.match(html, /class="rd-ref" href="#rd-tbl-1">表1\.1<\/a>/);
  assert.match(html, /class="rd-ref" href="#rd-eq-2">式1\.1<\/a>/);
  assert.match(html, /入力電圧 <span class="katex">[\s\S]*?V_\{in\}/);
  assert.equal(doc.diagnostics.length, 1);
  assert.match(doc.diagnostics[0].message, /閉じられていないインライン数式記号/);
});


