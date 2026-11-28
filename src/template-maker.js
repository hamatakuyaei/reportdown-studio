import 'katex/dist/katex.min.css';
import './studio.css';
import './paper.css';
import './template-maker.css';
import { basicSetup, EditorView } from 'codemirror';
import { EditorState } from '@codemirror/state';
import { keymap } from '@codemirror/view';
import { indentWithTab } from '@codemirror/commands';
import { css as cssLang } from '@codemirror/lang-css';
import { html as htmlLang } from '@codemirror/lang-html';
import { oneDark } from '@codemirror/theme-one-dark';
import { parseReport, renderReport } from './reportdown.js';
import { layOutReport } from './layout.js';
import { builtinTemplates, defaultPaperCss, parseTemplateDefinition } from './templates.js';
import logoUrl from '../assets/Logo/Studio.svg';

const templateStorageKey = 'reportdown.studio.templates.v1';

const blankPreset = {
  id: 'my-template',
  name: 'カスタムテンプレート',
  description: 'カスタム書式と表紙を定義したテンプレートです。',
  replaceDefaultCss: false,
  css: [
    '.rd-layout .rd-content {',
    '  font-size: 10.5pt;',
    '}',
    '.rd-layout .rd-content h1 {',
    '  border-bottom: 1pt solid #1f2937;',
    '  padding-bottom: 0.2em;',
    '}',
  ].join('\n'),
  cover: {
    fields: [
      { key: 'タイトル', defaultValue: '' },
      { key: '所属', defaultValue: '' },
      { key: '氏名', defaultValue: '' },
      { key: '日付', defaultValue: '' },
    ],
    template: [
      '<div class="rd-cover-inner">',
      '  <div class="rd-cover-header">',
      '    <h1 class="rd-cover-title">{{タイトル}}</h1>',
      '  </div>',
      '  <table class="rd-cover-meta"><tbody>',
      '    <tr><th>所属</th><td>{{所属}}</td></tr>',
      '    <tr><th>氏名</th><td>{{氏名}}</td></tr>',
      '    <tr><th>日付</th><td>{{日付}}</td></tr>',
      '  </tbody></table>',
      '</div>',
    ].join('\n'),
  },
};

const sampleBody = [
  '# 目的',
  '',
  '本実験では、オームの法則および直並列回路の基本特性を測定により確認する。測定値は @tbl:sample に示す。',
  '',
  '抵抗値 $R$ は式 (@eq:ohm) から算出する。',
  '',
  'R = \\frac{V}{I} {eq:ohm}',
  '',
  '## 測定結果',
  '',
  '電圧 (V) | 電流 (mA) | 抵抗 (Ω)',
  '1.0 | 10.0 | 100',
  '2.0 | 19.8 | 101',
  'tbl: 測定データ例 {tbl:sample}',
  '',
  '- 測定環境は室温 23 ℃ で一定に保った。',
  '- 各条件につき 3 回測定して平均値を採用した。',
].join('\n');

const cssSnippets = [
  {
    label: '本文フォント・サイズ',
    code: '\n.rd-layout .rd-content {\n  font-family: "Yu Mincho", "Hiragino Mincho ProN", serif;\n  font-size: 10.5pt;\n  line-height: 1.65;\n}\n',
  },
  {
    label: 'ページ余白',
    code: '\n.rd-layout {\n  --paper-x: 20mm;\n  --paper-y: 20mm;\n}\n',
  },
  {
    label: '大見出し下線',
    code: '\n.rd-layout .rd-content h1 {\n  border-bottom: 1.5pt solid #1e3a8a;\n  padding-bottom: 0.2em;\n}\n',
  },
  {
    label: '中見出し左線',
    code: '\n.rd-layout .rd-content h2 {\n  border-left: 3.5pt solid #294fc7;\n  padding-left: 0.45em;\n}\n',
  },
  {
    label: '表紙タイトル装飾',
    code: '\n.rd-layout .rd-cover-title {\n  font-size: 24pt;\n  font-weight: 700;\n  border-bottom: 1.5pt solid #111827;\n  padding-bottom: 5mm;\n}\n',
  },
  {
    label: 'カスタム HTML 枠 (.note)',
    code: '\n.rd-layout .note {\n  margin: 0.8em 0;\n  padding: 0.7em 1em;\n  border-left: 3pt solid #294fc7;\n  background: #f3f6ff;\n}\n',
  },
];

document.querySelector('#template-maker-app').innerHTML = `
  <header class="tm-header">
    <div class="tm-brand">
      <img class="tm-brand-logo" src="${logoUrl}" alt="ReportDown Studio">
      <span class="tm-badge">テンプレートメーカー</span>
    </div>
    <div class="tm-actions">
      <span id="tm-status" class="tm-status" aria-live="polite"></span>
      <button id="tm-import-btn" class="quiet">JSON を読込</button>
      <button id="tm-register-btn" class="quiet" title="ブラウザー内のエディタにテンプレートを登録します">エディタに登録</button>
      <button id="tm-download-btn" class="primary">JSON をダウンロード</button>
      <a class="quiet tm-link-btn" href="./index.html">エディタを開く</a>
    </div>
  </header>
  <main class="tm-workspace">
    <section class="tm-editor-pane" aria-label="テンプレート設定">
      <div class="tm-section">
        <div class="tm-section-header">
          <h2 class="tm-section-title">基本情報・ベース選択</h2>
          <div class="tm-preset-bar">
            <select id="tm-preset" class="tm-select" aria-label="プリセットから読み込む">
              <option value="blank">カスタム雛形</option>
              <option value="default-full">規定（フル CSS 編集）</option>
              <option value="experiment">実験レポート（組み込み）</option>
              <option value="technical">技術報告書（組み込み）</option>
            </select>
            <button id="tm-apply-preset" class="quiet">雛形を読込</button>
          </div>
        </div>
        <div class="tm-grid-2">
          <label class="tm-field">テンプレート ID（英数字推奨）
            <input id="tm-id" class="tm-input" type="text" spellcheck="false" placeholder="my-lab-report">
          </label>
          <label class="tm-field">表示名
            <input id="tm-name" class="tm-input" type="text" placeholder="研究室実験レポート">
          </label>
          <label class="tm-field tm-field-full">説明
            <input id="tm-desc" class="tm-input" type="text" placeholder="テンプレートの説明">
          </label>
        </div>
      </div>

      <div class="tm-section">
        <div class="tm-section-header">
          <h2 class="tm-section-title">表紙項目（==cover== で自動指定される項目）</h2>
          <button id="tm-add-field" class="quiet">+ 項目を追加</button>
        </div>
        <div id="tm-fields" class="tm-fields-list"></div>
        <p class="tm-hint">左が項目名（例: <code>実験題目</code>）、右が初期値またはプレビュー用の値です。テンプレート読込時に原稿先頭の <code>==cover==</code> へ自動追加されます。</p>
      </div>

      <div class="tm-section">
        <div class="tm-tabs" role="tablist">
          <button class="tm-tab" role="tab" id="tm-tab-cover" data-tab="cover" aria-selected="true">表紙 HTML</button>
          <button class="tm-tab" role="tab" id="tm-tab-css" data-tab="css" aria-selected="false">カスタム書式 CSS</button>
          <button class="tm-tab" role="tab" id="tm-tab-json" data-tab="json" aria-selected="false">出力 JSON</button>
        </div>
        <div id="tm-panel-cover">
          <div id="tm-field-chips" class="tm-chips"></div>
          <div id="tm-cover-editor" class="tm-cm-editor"></div>
          <p class="tm-hint">上の項目チップをクリックすると <code>{{項目名}}</code> をカーソル位置に挿入できます。空欄にすると自動表紙レイアウトが使われます。</p>
        </div>
        <div id="tm-panel-css" hidden>
          <div class="tm-preset-bar" style="margin-bottom: 8px; justify-content: space-between;">
            <label style="display: inline-flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 600; cursor: pointer;">
              <input id="tm-replace-css" type="checkbox">
              規定の CSS を置き換えて適用（規定ルールの削除・変更をそのまま反映）
            </label>
            <button id="tm-load-default-css" type="button" class="quiet">規定の CSS を読込</button>
          </div>
          <div id="tm-css-chips" class="tm-chips"></div>
          <div id="tm-css-editor" class="tm-cm-editor"></div>
          <p class="tm-hint"><code>.rd-layout</code> や <code>.rd-content</code>、<code>.rd-cover</code> 配下にスタイルを記述してください。新しいクラス（例: <code>.rd-layout .note</code>）を定義して本文の HTML タグから使うこともできます。</p>
        </div>
        <div id="tm-panel-json" hidden>
          <textarea id="tm-json-out" class="tm-textarea" readonly spellcheck="false"></textarea>
          <p class="tm-hint">この JSON ファイルを保存し、エディタ側の「読込」ボタンから読み込めます。</p>
        </div>
      </div>
    </section>

    <section class="tm-preview-pane" aria-label="組版プレビュー">
      <div class="panel-heading">
        <div class="panel-title"><span>A4 リアルタイムプレビュー</span></div>
        <div class="page-meta"><span class="paper-size">A4</span><span id="page-count"></span></div>
      </div>
      <div id="preview" tabindex="0" aria-label="A4 プレビュー"></div>
    </section>
  </main>
  <input type="file" id="tm-import-input" accept=".json,application/json" hidden>
  <div class="staging" id="staging" aria-hidden="true" inert></div>
`;

const byId = (id) => document.getElementById(id);
const preview = byId('preview');
const staging = byId('staging');

let state = structuredClone(blankPreset);
let renderGeneration = 0;
let renderTimer = null;
let suppressEditorChange = false;

const vsCodeTheme = EditorView.theme({
  '&': {
    backgroundColor: '#1e1e1e',
    color: '#d4d4d4',
    fontSize: '13px',
    fontFamily: '"Cascadia Code", "Fira Code", Consolas, ui-monospace, monospace',
  },
  '.cm-content': {
    caretColor: '#aeafad',
    padding: '8px 0',
  },
  '.cm-gutters': {
    backgroundColor: '#1e1e1e',
    color: '#858585',
    borderRight: '1px solid #2d2d2d',
  },
  '.cm-activeLineGutter': {
    backgroundColor: '#2a2d2e',
    color: '#c6c6c6',
  },
  '.cm-activeLine': {
    backgroundColor: '#2a2d2e80',
  },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': {
    backgroundColor: '#264f78',
  },
  '.cm-scroller': {
    overflow: 'auto',
    minHeight: '260px',
    maxHeight: '440px',
  },
}, { dark: true });

function createCodeEditor(parent, languageExtension) {
  return new EditorView({
    parent,
    state: EditorState.create({
      doc: '',
      extensions: [
        basicSetup,
        keymap.of([indentWithTab]),
        languageExtension,
        oneDark,
        vsCodeTheme,
        EditorView.updateListener.of((update) => {
          if (!suppressEditorChange && update.docChanged) {
            schedulePreview();
          }
        }),
      ],
    }),
  });
}

const coverEditor = createCodeEditor(byId('tm-cover-editor'), htmlLang());
const cssEditor = createCodeEditor(byId('tm-css-editor'), cssLang());

function setEditorValue(editor, text) {
  const current = editor.state.doc.toString();
  if (current === text) return;
  suppressEditorChange = true;
  try {
    editor.dispatch({
      changes: { from: 0, to: current.length, insert: text },
    });
  } finally {
    suppressEditorChange = false;
  }
}

function insertAtEditorCursor(editor, text) {
  const { from, to } = editor.state.selection.main;
  editor.dispatch({
    changes: { from, to, insert: text },
    selection: { anchor: from + text.length },
  });
  editor.focus();
}

function setStatus(message) {
  byId('tm-status').textContent = message;
  if (message) {
    setTimeout(() => {
      if (byId('tm-status').textContent === message) byId('tm-status').textContent = '';
    }, 3500);
  }
}

function buildTemplateObject() {
  const id = byId('tm-id').value.trim() || 'custom-template';
  const name = byId('tm-name').value.trim() || id;
  const description = byId('tm-desc').value.trim();
  const css = cssEditor.state.doc.toString();
  const replaceDefaultCss = byId('tm-replace-css').checked;
  const coverHtml = coverEditor.state.doc.toString().trim();
  const fields = state.cover.fields
    .map((field) => ({ key: field.key.trim(), defaultValue: field.defaultValue }))
    .filter((field) => field.key);
  return {
    id,
    name,
    description,
    replaceDefaultCss,
    css,
    cover: {
      fields,
      ...(coverHtml ? { template: coverHtml } : {}),
    },
  };
}

function renderFieldChips() {
  const container = byId('tm-field-chips');
  const keys = state.cover.fields.map((f) => f.key.trim()).filter(Boolean);
  container.replaceChildren(...keys.map((key) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tm-chip';
    btn.textContent = `{{${key}}}`;
    btn.addEventListener('click', () => insertAtEditorCursor(coverEditor, `{{${key}}}`));
    return btn;
  }));
}

function renderFieldsList() {
  const container = byId('tm-fields');
  container.replaceChildren(...state.cover.fields.map((field, index) => {
    const row = document.createElement('div');
    row.className = 'tm-field-row';

    const keyInput = document.createElement('input');
    keyInput.className = 'tm-input';
    keyInput.placeholder = '項目名（例: 氏名）';
    keyInput.value = field.key;
    keyInput.addEventListener('input', () => {
      state.cover.fields[index].key = keyInput.value;
      renderFieldChips();
      schedulePreview();
    });

    const valInput = document.createElement('input');
    valInput.className = 'tm-input';
    valInput.placeholder = '初期値 / プレビュー値';
    valInput.value = field.defaultValue;
    valInput.addEventListener('input', () => {
      state.cover.fields[index].defaultValue = valInput.value;
      schedulePreview();
    });

    const actions = document.createElement('div');
    actions.className = 'tm-row-actions';

    const up = document.createElement('button');
    up.type = 'button';
    up.className = 'tm-icon-btn';
    up.textContent = '↑';
    up.title = '上へ移動';
    up.disabled = index === 0;
    up.addEventListener('click', () => {
      const target = state.cover.fields[index - 1];
      state.cover.fields[index - 1] = state.cover.fields[index];
      state.cover.fields[index] = target;
      renderFieldsList();
      renderFieldChips();
      schedulePreview();
    });

    const down = document.createElement('button');
    down.type = 'button';
    down.className = 'tm-icon-btn';
    down.textContent = '↓';
    down.title = '下へ移動';
    down.disabled = index === state.cover.fields.length - 1;
    down.addEventListener('click', () => {
      const target = state.cover.fields[index + 1];
      state.cover.fields[index + 1] = state.cover.fields[index];
      state.cover.fields[index] = target;
      renderFieldsList();
      renderFieldChips();
      schedulePreview();
    });

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'tm-icon-btn';
    del.textContent = '×';
    del.title = '削除';
    del.addEventListener('click', () => {
      state.cover.fields.splice(index, 1);
      renderFieldsList();
      renderFieldChips();
      schedulePreview();
    });

    actions.append(up, down, del);
    row.append(keyInput, valInput, actions);
    return row;
  }));
  renderFieldChips();
}

function loadTemplateIntoForm(tpl) {
  state = {
    id: tpl.id || 'custom-template',
    name: tpl.name || 'カスタムテンプレート',
    description: tpl.description || '',
    replaceDefaultCss: Boolean(tpl.replaceDefaultCss),
    css: tpl.css || '',
    cover: {
      fields: (tpl.cover?.fields ?? []).map((f) => ({ key: f.key, defaultValue: f.defaultValue ?? '' })),
      template: tpl.cover?.template ?? '',
    },
  };
  byId('tm-id').value = state.id;
  byId('tm-name').value = state.name;
  byId('tm-desc').value = state.description;
  byId('tm-replace-css').checked = state.replaceDefaultCss;
  setEditorValue(cssEditor, state.css);
  setEditorValue(coverEditor, state.cover.template);
  renderFieldsList();
  schedulePreview(true);
}

async function refreshPreview() {
  const revision = ++renderGeneration;
  const tplObj = buildTemplateObject();
  byId('tm-json-out').value = JSON.stringify(tplObj, null, 2);

  const coverLines = tplObj.cover.fields.map((f) => `${f.key}: ${f.defaultValue || `サンプル${f.key}`}`);
  const sampleSource = coverLines.length
    ? ['==cover==', ...coverLines, '===', '', sampleBody].join('\n')
    : sampleBody;

  const doc = parseReport(sampleSource);
  const html = renderReport(doc, { template: tplObj });
  const result = await layOutReport(html, staging, preview, () => revision === renderGeneration);
  if (result && revision === renderGeneration) {
    byId('page-count').textContent = `${result.pages} ページ`;
  }
}

function schedulePreview(immediate = false) {
  clearTimeout(renderTimer);
  renderTimer = setTimeout(() => void refreshPreview(), immediate ? 0 : 120);
}

byId('tm-css-chips').replaceChildren(...cssSnippets.map((snippet) => {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'tm-chip';
  btn.textContent = `+ ${snippet.label}`;
  btn.addEventListener('click', () => insertAtEditorCursor(cssEditor, snippet.code));
  return btn;
}));

for (const id of ['tm-id', 'tm-name', 'tm-desc']) {
  byId(id).addEventListener('input', () => schedulePreview());
}
byId('tm-replace-css').addEventListener('change', () => schedulePreview(true));
byId('tm-load-default-css').addEventListener('click', () => {
  setEditorValue(cssEditor, defaultPaperCss);
  byId('tm-replace-css').checked = true;
  schedulePreview(true);
  setStatus('規定の CSS を読み込みました（編集してそのまま反映できます）');
});

byId('tm-add-field').addEventListener('click', () => {
  state.cover.fields.push({ key: '', defaultValue: '' });
  renderFieldsList();
  schedulePreview();
});

for (const tab of document.querySelectorAll('.tm-tab')) {
  tab.addEventListener('click', () => {
    const target = tab.dataset.tab;
    for (const candidate of document.querySelectorAll('.tm-tab')) {
      candidate.setAttribute('aria-selected', String(candidate === tab));
    }
    byId('tm-panel-cover').hidden = target !== 'cover';
    byId('tm-panel-css').hidden = target !== 'css';
    byId('tm-panel-json').hidden = target !== 'json';
  });
}

byId('tm-apply-preset').addEventListener('click', () => {
  const key = byId('tm-preset').value;
  if (key === 'blank') {
    loadTemplateIntoForm(blankPreset);
    setStatus('カスタム雛形を読み込みました');
    return;
  }
  if (key === 'default-full') {
    const def = builtinTemplates[0];
    loadTemplateIntoForm({
      ...def,
      id: 'default-custom',
      name: '規定ベース（カスタム）',
      replaceDefaultCss: true,
      css: defaultPaperCss,
    });
    setStatus('規定の組版 CSS をすべて読み込みました');
    return;
  }
  const found = builtinTemplates.find((t) => t.id === key);
  if (found) {
    loadTemplateIntoForm({
      ...found,
      id: `${found.id}-custom`,
      name: `${found.name}（カスタム）`,
    });
    setStatus(`「${found.name}」をベースに読み込みました`);
  }
});

byId('tm-import-btn').addEventListener('click', () => {
  byId('tm-import-input').value = '';
  byId('tm-import-input').click();
});

byId('tm-import-input').addEventListener('change', async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const tpl = parseTemplateDefinition(await file.text(), file.name.replace(/\.json$/iu, ''));
    loadTemplateIntoForm(tpl);
    setStatus(`「${tpl.name}」を読み込みました`);
  } catch (error) {
    setStatus(`読込エラー: ${error.message}`);
  }
});

byId('tm-download-btn').addEventListener('click', () => {
  const tpl = buildTemplateObject();
  const blob = new Blob([JSON.stringify(tpl, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${tpl.id}.json`;
  anchor.click();
  URL.revokeObjectURL(url);
  setStatus(`${tpl.id}.json をダウンロードしました`);
});

byId('tm-register-btn').addEventListener('click', () => {
  const tpl = parseTemplateDefinition(buildTemplateObject());
  let saved = { activeTemplateId: tpl.id, customTemplates: [] };
  try {
    const existing = JSON.parse(localStorage.getItem(templateStorageKey) || 'null');
    if (existing && Array.isArray(existing.customTemplates)) saved = existing;
  } catch {}
  const list = saved.customTemplates.filter((item) => item.id !== tpl.id);
  list.push({
    id: tpl.id,
    name: tpl.name,
    description: tpl.description,
    replaceDefaultCss: tpl.replaceDefaultCss,
    css: tpl.css,
    cover: tpl.cover ? { fields: tpl.cover.fields, template: tpl.cover.template } : null,
  });
  localStorage.setItem(templateStorageKey, JSON.stringify({
    activeTemplateId: tpl.id,
    customTemplates: list,
  }));
  setStatus(`「${tpl.name}」をエディタに登録しました`);
});

new ResizeObserver(([entry]) => {
  const zoom = Math.max(.28, Math.min(.86, (entry.contentRect.width - 2) / (210 * 96 / 25.4)));
  preview.style.setProperty('--paper-zoom', String(zoom));
}).observe(preview);

loadTemplateIntoForm(blankPreset);
