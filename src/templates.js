export const defaultPaperCss = `
.rd-layout {
  --paper-width: 210mm;
  --paper-height: 297mm;
  --paper-x: 19mm;
  --paper-y: 18mm;
}
.rd-layout .rd-page-number { position: absolute; top: 6mm; right: var(--paper-x); color: #414141; font-size: 9pt; }
.rd-layout .rd-content {
  color: #171717;
  font: 11pt / 1.65 "Yu Mincho", "Hiragino Mincho ProN", "Noto Serif CJK JP", "MS PMincho", serif;
  line-break: strict;
  overflow-wrap: anywhere;
}
.rd-layout .rd-content :is(h1, h2, h3, h4, h5, h6) {
  font-family: "Yu Gothic UI", "Hiragino Kaku Gothic ProN", sans-serif;
  line-height: 1.35; font-weight: 700; margin: 1.15em 0 .52em;
}
.rd-layout .rd-content h1 { font-size: 19pt; }
.rd-layout .rd-content h2 { font-size: 14pt; }
.rd-layout .rd-content h3 { font-size: 12pt; }
.rd-layout .rd-content :is(h4, h5, h6) { font-size: 11pt; }
.rd-layout .rd-content > .rd-keep-heading:first-child > :first-child { margin-top: 0; }
.rd-layout .rd-heading-number { margin-inline-end: .6em; font-variant-numeric: tabular-nums; }
.rd-layout .rd-content p { margin: 0 0 .65em; text-indent: 1em; }
.rd-layout .rd-content li > p { text-indent: 0; }
.rd-layout .rd-content :is(.rd-center, center),
.rd-layout .rd-content :is(.rd-center, center) p { text-align: center; text-indent: 0; }
.rd-layout .rd-content .rd-list-indent { padding-left: 3em; text-indent: 0; }
.rd-layout .rd-content .rd-list-indent p { text-indent: 0; }
.rd-layout .rd-content a { color: #244395; text-underline-offset: 2px; }
.rd-layout .rd-content .rd-ref { text-decoration: none; }
.rd-layout .rd-content .rd-ref:hover { text-decoration: underline; }
.rd-layout .rd-content blockquote { margin: .8em 0; padding: 0 0 0 .9em; border-left: 2px solid #aaa; }
.rd-layout .rd-content pre { margin: 1em 0; padding: 8px; background: #f4f5f7; font-size: 9pt; white-space: pre-wrap; }
.rd-layout .rd-content img { max-width: 100%; height: auto; }
.rd-layout .rd-content :is(.rd-figure, .rd-table, .rd-equation) { text-align: center; margin: 1lh 0; }
.rd-layout .rd-content .rd-table { margin: var(--rd-table-margin, 1lh 0); }
.rd-layout .rd-content figcaption, .rd-layout .rd-content .rd-table-caption { text-align: center; font-size: 10pt; }
.rd-layout .rd-content figcaption { margin-top: .45em; }
.rd-layout .rd-content .rd-table-caption { margin-bottom: .45em; }
.rd-layout .rd-content table { border-collapse: collapse; margin: 0 auto; font-size: 10.5pt; max-width: 100%; }
.rd-layout .rd-content .rd-table table { border-top: var(--rd-tbl-top, var(--rd-border-bold)); border-bottom: var(--rd-tbl-bottom, var(--rd-border-bold)); border-left: var(--rd-tbl-v, none); border-right: var(--rd-tbl-v, none); }
.rd-layout .rd-content .rd-table :is(th, td) { border-top: none; border-bottom: var(--rd-tbl-h, var(--rd-border-normal)); border-left: var(--rd-tbl-v, none); border-right: var(--rd-tbl-v, none); padding: var(--rd-table-pad, .22em .85em); }
.rd-layout .rd-content .rd-table tbody > tr:first-child > :is(th, td) { border-top: var(--rd-tbl-top, var(--rd-border-bold)); border-bottom: var(--rd-tbl-head, var(--rd-border-double)); }
.rd-layout .rd-content .rd-table tbody > tr:last-child > :is(th, td) { border-bottom: var(--rd-tbl-bottom, var(--rd-border-bold)); }
.rd-layout .rd-content th { font-weight: 700; }
.rd-layout .rd-content ul, .rd-layout .rd-content ol { padding-left: 1.9em; }
.rd-layout .rd-content :is(.rd-numbered-list, .rd-bibliography) { padding-left: 3em; }
.rd-layout :is(.rd-numbered-list, .rd-bibliography) > li::marker { content: "(" counter(list-item) ")\\2002"; }
.rd-layout .rd-cover-inner { display: flex; flex-direction: column; justify-content: space-between; min-height: calc(var(--paper-height) - 2 * var(--paper-y) - 6mm); padding: 24mm 8mm 18mm; text-align: center; }
.rd-layout .rd-cover-title { font-size: 24pt; margin: 0 0 .45em; }
.rd-layout .rd-cover-subtitle { font-size: 13pt; color: #444; margin: 0; text-indent: 0; }
.rd-layout .rd-cover-meta { margin: 0 auto; border-collapse: collapse; font-size: 11pt; min-width: 100mm; }
.rd-layout .rd-cover-meta :is(th, td) { border: none; border-bottom: .4pt solid #aaa; padding: .55em .9em; text-align: left; }
.rd-layout .rd-cover-meta th { width: 32mm; color: #333; }
`.trim();

const defaultCoverTemplate = (cover, escapeHtml) => {
  const titleField = cover.fields.find((field) => /^(?:タイトル|題目|実験題目|title)$/iu.test(field.key));
  const subtitleField = cover.fields.find((field) => /^(?:サブタイトル|副題|subtitle)$/iu.test(field.key));
  const restFields = cover.fields.filter((field) => field !== titleField && field !== subtitleField);
  const titleHtml = titleField
    ? `<h1 class="rd-cover-title">${escapeHtml(titleField.value || '無題')}</h1>`
    : '';
  const subtitleHtml = subtitleField && subtitleField.value
    ? `<p class="rd-cover-subtitle">${escapeHtml(subtitleField.value)}</p>`
    : '';
  const rows = restFields.map((field) => `<tr><th>${escapeHtml(field.key)}</th><td>${escapeHtml(field.value)}</td></tr>`).join('');
  const metaHtml = rows ? `<table class="rd-cover-meta"><tbody>${rows}</tbody></table>` : '';
  return `<div class="rd-cover-inner"><div class="rd-cover-header">${titleHtml}${subtitleHtml}</div>${metaHtml}</div>`;
};

function normalizeFields(fields = []) {
  return fields.map((field) => typeof field === 'string'
    ? { key: field, defaultValue: '' }
    : { key: String(field.key ?? '').trim(), defaultValue: String(field.defaultValue ?? '') })
    .filter((field) => field.key);
}

export const builtinTemplates = [
  {
    id: 'default',
    name: '規定（標準）',
    description: '標準の A4 組版書式です。==cover== を記述すると標準表紙を出力します。',
    css: '',
    cover: {
      fields: [
        { key: 'タイトル', defaultValue: '' },
        { key: 'サブタイトル', defaultValue: '' },
        { key: '所属', defaultValue: '' },
        { key: '氏名', defaultValue: '' },
        { key: '日付', defaultValue: '' },
      ],
      render: defaultCoverTemplate,
    },
  },
  {
    id: 'experiment',
    name: '実験レポート',
    description: '理工系実験レポート向けの表紙と、明朝体・ゴシック体見出しの標準書式です。',
    css: `
.rd-layout .rd-cover {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  min-height: calc(var(--paper-height) - 2 * var(--paper-y) - 6mm);
  padding: 18mm 10mm 14mm;
  text-align: center;
}
.rd-layout .rd-cover-exp-label {
  font-family: "Yu Gothic UI", "Hiragino Kaku Gothic ProN", sans-serif;
  font-size: 12pt;
  letter-spacing: 0.25em;
  color: #444;
  margin-bottom: 14mm;
}
.rd-layout .rd-cover-title {
  font-family: "Yu Gothic UI", "Hiragino Kaku Gothic ProN", sans-serif;
  font-size: 24pt;
  font-weight: 700;
  line-height: 1.4;
  margin: 0 0 8mm;
  padding-bottom: 6mm;
  border-bottom: 1.5pt solid #1f2937;
}
.rd-layout .rd-cover-meta {
  margin: 0 auto;
  border-collapse: collapse;
  font-size: 11.5pt;
  min-width: 115mm;
}
.rd-layout .rd-cover-meta th,
.rd-layout .rd-cover-meta td {
  border: none;
  border-bottom: 0.6pt solid #9ca3af;
  padding: 3.2mm 4mm;
  text-align: left;
}
.rd-layout .rd-cover-meta th {
  width: 34mm;
  font-family: "Yu Gothic UI", "Hiragino Kaku Gothic ProN", sans-serif;
  font-weight: 600;
  color: #374151;
}
.rd-layout .rd-content h1 {
  border-bottom: 1pt solid #1f2937;
  padding-bottom: 0.2em;
}
`,
    cover: {
      fields: [
        { key: '実験題目', defaultValue: '' },
        { key: '実験日', defaultValue: '' },
        { key: '提出日', defaultValue: '' },
        { key: '所属', defaultValue: '' },
        { key: '学籍番号', defaultValue: '' },
        { key: '氏名', defaultValue: '' },
        { key: '共同実験者', defaultValue: '' },
      ],
      template: [
        '<div class="rd-cover-head">',
        '  <div class="rd-cover-exp-label">実験報告書</div>',
        '  <h1 class="rd-cover-title">{{実験題目}}</h1>',
        '</div>',
        '<table class="rd-cover-meta"><tbody>',
        '  <tr><th>実験日</th><td>{{実験日}}</td></tr>',
        '  <tr><th>提出日</th><td>{{提出日}}</td></tr>',
        '  <tr><th>所属</th><td>{{所属}}</td></tr>',
        '  <tr><th>学籍番号</th><td>{{学籍番号}}</td></tr>',
        '  <tr><th>氏名</th><td>{{氏名}}</td></tr>',
        '  <tr><th>共同実験者</th><td>{{共同実験者}}</td></tr>',
        '</tbody></table>',
      ].join('\n'),
    },
  },
  {
    id: 'technical',
    name: '技術報告書（ゴシック）',
    description: '本文ゴシック体・アクセントライン付き見出しの技術報告書テンプレートです。',
    css: `
.rd-layout .rd-content {
  font-family: "Yu Gothic UI", "Hiragino Kaku Gothic ProN", "Noto Sans CJK JP", sans-serif;
  font-size: 10.5pt;
  line-height: 1.7;
}
.rd-layout .rd-content h1 {
  color: #1e3a8a;
  border-left: 4pt solid #1e3a8a;
  padding-left: 0.45em;
}
.rd-layout .rd-content h2 {
  color: #1e40af;
  border-bottom: 0.75pt solid #bfdbfe;
  padding-bottom: 0.15em;
}
.rd-layout .rd-cover {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  min-height: calc(var(--paper-height) - 2 * var(--paper-y) - 6mm);
  padding: 22mm 12mm 16mm;
  border-top: 5pt solid #1e3a8a;
}
.rd-layout .rd-cover-docno {
  font-size: 10pt;
  color: #475569;
  letter-spacing: 0.08em;
  margin-bottom: 8mm;
}
.rd-layout .rd-cover-title {
  font-size: 25pt;
  font-weight: 700;
  color: #0f172a;
  line-height: 1.35;
  margin: 0;
}
.rd-layout .rd-cover-meta {
  border-collapse: collapse;
  font-size: 11pt;
  width: 100%;
  max-width: 120mm;
}
.rd-layout .rd-cover-meta th,
.rd-layout .rd-cover-meta td {
  border: none;
  border-top: 0.5pt solid #cbd5e1;
  padding: 2.8mm 3mm;
  text-align: left;
}
.rd-layout .rd-cover-meta th {
  width: 32mm;
  color: #334155;
}
`,
    cover: {
      fields: [
        { key: 'タイトル', defaultValue: '' },
        { key: '文書番号', defaultValue: '' },
        { key: '作成日', defaultValue: '' },
        { key: '所属', defaultValue: '' },
        { key: '作成者', defaultValue: '' },
      ],
      template: [
        '<div class="rd-cover-head">',
        '  <div class="rd-cover-docno">{{文書番号}}</div>',
        '  <h1 class="rd-cover-title">{{タイトル}}</h1>',
        '</div>',
        '<table class="rd-cover-meta"><tbody>',
        '  <tr><th>作成日</th><td>{{作成日}}</td></tr>',
        '  <tr><th>所属</th><td>{{所属}}</td></tr>',
        '  <tr><th>作成者</th><td>{{作成者}}</td></tr>',
        '</tbody></table>',
      ].join('\n'),
    },
  },
];

export const defaultTemplate = builtinTemplates[0];

export function parseTemplateDefinition(input, fallbackId = 'custom') {
  const raw = typeof input === 'string' ? JSON.parse(input) : input;
  if (!raw || typeof raw !== 'object') throw new Error('テンプレートの形式が正しくありません。');
  const id = String(raw.id || fallbackId).trim() || fallbackId;
  const name = String(raw.name || id).trim();
  const description = String(raw.description ?? '').trim();
  const css = typeof raw.css === 'string' ? raw.css : '';
  const replaceDefaultCss = Boolean(raw.replaceDefaultCss);
  const cover = raw.cover && typeof raw.cover === 'object'
    ? {
        fields: normalizeFields(raw.cover.fields),
        template: typeof raw.cover.template === 'string' ? raw.cover.template : null,
        render: typeof raw.cover.render === 'function' ? raw.cover.render : null,
      }
    : null;
  return { id, name, description, css, replaceDefaultCss, cover };
}

export function resolveTemplate(templateOrId, customTemplates = []) {
  if (!templateOrId) return defaultTemplate;
  if (typeof templateOrId === 'object') return parseTemplateDefinition(templateOrId);
  const id = String(templateOrId);
  return customTemplates.find((tpl) => tpl.id === id)
    ?? builtinTemplates.find((tpl) => tpl.id === id)
    ?? defaultTemplate;
}

export function renderCoverHtml(cover, template, escapeHtml, sourceAttrs = '') {
  if (!cover) return '';
  let inner = '';
  if (typeof template?.cover?.render === 'function') {
    inner = template.cover.render(cover, escapeHtml);
  } else if (typeof template?.cover?.template === 'string') {
    inner = template.cover.template.replace(/\{\{([^{}]+)\}\}/gu, (_, key) => {
      const trimmed = key.trim();
      return escapeHtml(cover.data[trimmed] ?? '');
    });
  } else {
    inner = defaultCoverTemplate(cover, escapeHtml);
  }
  return `<div class="rd-cover"${sourceAttrs}>${inner}</div>\n`;
}

export function applyCoverFieldsToSource(source, fields = []) {
  const normalizedFields = normalizeFields(fields);
  if (!normalizedFields.length) return { changed: false, source, changes: null };

  const normalizedSource = source.replace(/\r\n?/g, '\n');
  const lines = normalizedSource.split('\n');

  let index = 0;
  while (index < lines.length) {
    const trimmed = lines[index].trim();
    if (!trimmed) {
      index++;
      continue;
    }
    if (trimmed.startsWith('<!--')) {
      while (index < lines.length && !lines[index].includes('-->')) index++;
      index++;
      continue;
    }
    break;
  }

  if (index < lines.length && /^==cover==\s*$/u.test(lines[index])) {
    let end = index + 1;
    while (end < lines.length && !/^===\s*$/u.test(lines[end])) end++;

    const existingKeys = new Set();
    for (let i = index + 1; i < end; i++) {
      const match = /^([^:：\n]+?)\s*[:：]/u.exec(lines[i].trim());
      if (match) existingKeys.add(match[1].trim());
    }
    const missing = normalizedFields.filter((field) => !existingKeys.has(field.key));
    if (!missing.length && end < lines.length) {
      return { changed: false, source: normalizedSource, changes: null };
    }

    const addedLines = missing.map((field) => `${field.key}: ${field.defaultValue}`);
    const hasClosing = end < lines.length;
    const beforeEndOffset = lines.slice(0, end).join('\n').length;
    const insertPrefix = end > index + 1 ? '\n' : (lines[index].length ? '\n' : '');
    const insertText = (addedLines.length ? insertPrefix + addedLines.join('\n') : '')
      + (hasClosing ? '' : '\n===');

    if (!insertText) return { changed: false, source: normalizedSource, changes: null };
    const updated = normalizedSource.slice(0, beforeEndOffset) + insertText + normalizedSource.slice(beforeEndOffset);
    return {
      changed: true,
      source: updated,
      changes: { from: beforeEndOffset, to: beforeEndOffset, insert: insertText },
    };
  }

  const block = [
    '==cover==',
    ...normalizedFields.map((field) => `${field.key}: ${field.defaultValue}`),
    '===',
    '',
    '',
  ].join('\n');
  return {
    changed: true,
    source: block + normalizedSource,
    changes: { from: 0, to: 0, insert: block },
  };
}
