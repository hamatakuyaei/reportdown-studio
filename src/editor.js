import { basicSetup, EditorView } from 'codemirror';
import { ChangeSet, EditorState, Prec, StateEffect, StateField, Transaction } from '@codemirror/state';
import { Decoration, WidgetType, keymap } from '@codemirror/view';
import { markdown } from '@codemirror/lang-markdown';
import 'katex/dist/katex.min.css';
import './studio.css';
import './paper.css';
import { parseReport, renderMathPreview, renderReport } from './reportdown.js';
import { bindNumbers, completeRelative, insertReference, renameReferences } from './references.js';
import { layOutReport } from './layout.js';
import { example } from './example.js';
import { connectGitHub } from './github.js';
import { readLocalFile, reportFileTypes, writeLocalFile } from './local-file.js';
import { connectScroll } from './scroll-sync.js';
import logoUrl from '../assets/Logo/Logo.svg';

const icons = {
  logo: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v5h4M9 12h6m-6 4h6"/>',
  new: '<path d="M12 5v14M5 12h14"/>',
  folder: '<path d="M3 6h7l2 2h9v10H3z"/>',
  save: '<path d="M12 3v12m-4-4 4 4 4-4M5 15v5h14v-5"/>',
  print: '<path d="M6 9V3h12v6M6 17H3V9h18v8h-3M6 14h12v7H6zm12-3h1"/>',
  outline: '<path d="M9 6h11M9 12h11M9 18h11M4 6h1m-1 6h1m-1 6h1"/>',
  code: '<path d="m9 6-6 6 6 6m6-12 6 6-6 6"/>',
  eye: '<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="2.5"/>',
  figure: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m3 16 5-5 4 4 3-3 6 6"/><circle cx="16" cy="9" r="1"/>',
  equation: '<path d="M18 5H7l6 7-6 7h11"/>',
  table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 10v10m6-10v10"/>',
  link: '<path d="M10 13a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-2 2m3 5a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l2-2"/>',
  git: '<circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="7" r="2"/><path d="M6 7v10m12-8c0 6-12 1-12 8"/>',
  check: '<path d="m5 12 4 4 10-10"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 7v6m0 3h.01"/>',
};
const icon = (name) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;

document.querySelector('#app').innerHTML = `
  <header class="app-header">
    <div class="brand"><img class="brand-logo" src="${logoUrl}" alt="ReportDown Studio"></div>
    <div class="file-actions" aria-label="ファイル操作">
      <button id="new-file" class="quiet" title="新規文書">${icon('new')}<span>新規</span></button>
      <button id="open-file" class="quiet" title="文書を開く">${icon('folder')}<span>開く</span></button>
      <button id="save-file" class="quiet" title="原稿を保存 (Ctrl+S)">${icon('save')}<span>原稿を保存</span></button>
      <button id="save-as" class="quiet" title="別名で保存 (Ctrl+Shift+S)"><span>別名で保存</span></button>
      <button id="github" class="quiet" title="GitHub で原稿を管理">${icon('git')}<span>GitHub</span></button>
      <button id="print" class="primary" title="印刷・PDF 保存 (Ctrl+P)">${icon('print')}<span>PDF 出力</span></button>
    </div>
  </header>
  <main class="workspace" data-mode="split">
    <aside class="sidebar" aria-label="文書ナビゲーション">
      <div class="side-tabs" role="tablist" aria-label="サイドバー切替">
        <button class="side-tab" role="tab" id="tab-outline" data-tab="outline" aria-selected="true" aria-controls="outline">${icon('outline')}<span>アウトライン</span></button>
        <button class="side-tab" role="tab" id="tab-figures" data-tab="figures" aria-selected="false" aria-controls="figures-list">${icon('figure')}<span>図</span></button>
        <button class="side-tab" role="tab" id="tab-equations" data-tab="equations" aria-selected="false" aria-controls="equations-list">${icon('equation')}<span>数式</span></button>
      </div>
      <div class="side-panels">
        <nav id="outline" class="side-panel" role="tabpanel" aria-labelledby="tab-outline" aria-label="見出し一覧"></nav>
        <div id="figures-list" class="side-panel" role="tabpanel" aria-labelledby="tab-figures" hidden></div>
        <div id="equations-list" class="side-panel" role="tabpanel" aria-labelledby="tab-equations" hidden></div>
      </div>
      <div class="side-bottom">
        <div class="side-label">素材</div>
        <div id="asset-status" class="muted">ヘッダーの「開く」からフォルダーを読み込み</div>
        <button id="load-example" class="quiet">${icon('logo')} サンプルを開く</button>
      </div>
    </aside>
    <div class="resizer" data-resize="sidebar" role="separator" aria-orientation="vertical" aria-label="サイドバーの幅を変更"></div>
    <section class="source-panel panel" aria-label="原稿エディタ">
      <div class="panel-heading"><div class="panel-title">${icon('code')}<span>原稿</span></div><span id="filename" class="file-label"></span></div>
      <div class="editor-toolbar" aria-label="構文を挿入">
        <button class="tool" data-insert="heading" title="見出しを挿入">H<span class="sr-only">見出し</span></button>
        <button class="tool" data-insert="image" title="画像を挿入">${icon('figure')}<span class="sr-only">画像</span></button>
        <button class="tool" data-insert="table" title="表を挿入">${icon('table')}<span class="sr-only">表</span></button>
        <button class="tool" data-insert="equation" title="数式を挿入">∑<span class="sr-only">数式</span></button>
        <button class="tool" data-insert="page" title="改ページを挿入">↧<span class="sr-only">改ページ</span></button>
        <span class="toolbar-divider"></span>
        <button class="tool" id="references" title="相互参照を挿入" aria-expanded="false">${icon('link')}<span>参照</span></button>
        <div id="reference-menu" class="reference-menu" hidden></div>
      </div>
      <div id="editor"></div>
    </section>
    <div class="resizer" data-resize="preview" role="separator" aria-orientation="vertical" aria-label="エディタとプレビューの幅を変更"></div>
    <section class="preview-panel panel" aria-label="組版プレビュー">
      <div class="panel-heading"><div class="panel-title">${icon('eye')}<span>組版プレビュー</span></div><div class="page-meta"><span class="paper-size">A4</span><span id="page-count"></span></div></div>
      <div id="preview" tabindex="0" aria-label="A4 プレビュー"></div>
    </section>
    <div class="mobile-modes" aria-label="表示切替"><button data-mode="source" aria-pressed="true">${icon('code')} 原稿</button><button data-mode="preview" aria-pressed="false">${icon('eye')} プレビュー</button></div>
  </main>
  <footer class="statusbar">
    <button id="diagnostic-button" aria-expanded="false"></button>
    <div id="diagnostics" class="diagnostics" hidden></div>
    <span id="save-status" class="muted" aria-live="polite"></span>
    <span id="caret" class="muted"></span>
  </footer>
  <dialog id="github-dialog" aria-labelledby="github-title">
    <div class="github-heading"><h2 id="github-title">GitHub で原稿を管理</h2><button id="github-close" class="quiet">閉じる</button></div>
    <p>指定した非公開リポジトリの既定ブランチに、原稿をコミットします。</p>
    <label>リポジトリ<input id="github-repo" placeholder="所有者/リポジトリ名" spellcheck="false" autocapitalize="off"></label>
    <label>原稿パス<input id="github-path" placeholder="reports/実験レポート.rd" spellcheck="false" autocapitalize="off"></label>
    <label>Fine-grained personal access token<input id="github-token" type="password" autocomplete="off" spellcheck="false"></label>
    <p class="github-hint">対象リポジトリの <strong>Contents: Read and write</strong> が必要です。トークンはこのタブを閉じると消えます。</p>
    <div class="github-help"><a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener noreferrer">トークンを作成</a><button id="github-clear" class="quiet">トークンを消去</button></div>
    <div class="github-actions"><button id="github-open" class="quiet">GitHub から開く</button><button id="github-save" class="primary">GitHub に保存</button></div>
    <p id="github-status" role="status" aria-live="polite"></p><a id="github-commit" hidden target="_blank" rel="noopener noreferrer">GitHub でコミットを見る</a>
  </dialog>
  <dialog id="image-lightbox" aria-labelledby="lightbox-title">
    <div class="lightbox-header"><span id="lightbox-title" class="lightbox-title"></span><button id="lightbox-close" class="quiet">閉じる</button></div>
    <div class="lightbox-body"><img id="lightbox-img" alt=""></div>
    <p id="lightbox-caption" class="lightbox-caption"></p>
  </dialog>
  <div id="asset-context-menu" class="context-menu" hidden><button id="asset-insert-new">図を新規挿入</button></div>
  <dialog id="rd-picker-dialog" aria-labelledby="rd-picker-title">
    <div class="github-heading"><h2 id="rd-picker-title">編集する原稿を選択</h2><button id="rd-picker-close" class="quiet">閉じる</button></div>
    <p class="muted">フォルダー内に複数の原稿ファイルがあります。開くファイルを選んでください。</p>
    <div id="rd-picker-list" class="rd-picker-list"></div>
  </dialog>
  <input type="file" id="document-input" accept=".rd,.md,.reportdown,.txt,text/plain" hidden>
  <input type="file" id="folder-input" webkitdirectory multiple hidden>
  <input type="file" id="image-input" accept="image/*" hidden>
  <div class="staging" id="staging" aria-hidden="true" inert></div>`;

const byId = (id) => document.getElementById(id);
const preview = byId('preview');
const staging = byId('staging');
const workspace = document.querySelector('.workspace');
const storageKey = 'reportdown.studio.draft.v1';
const assets = new Map();
const collapsedFolders = new Set();
let currentDir = '';
let fileName = '実験レポート.rd';
let initial = example;
let githubBinding = null;
let localBinding = null;
let fileBusy = false;
let documentRevision = 0;
try {
  const draft = JSON.parse(localStorage.getItem(storageKey));
  if (typeof draft?.source === 'string' && typeof draft?.fileName === 'string') {
    initial = draft.source;
    fileName = draft.fileName;
    if (typeof draft.github?.repository === 'string' && typeof draft.github?.path === 'string') githubBinding = draft.github;
  }
} catch { /* A fresh session can start without local storage. */ }

class ReferenceWidget extends WidgetType {
  constructor(label, raw) {
    super();
    this.label = label;
    this.raw = raw;
  }
  eq(other) { return this.label === other.label && this.raw === other.raw; }
  toDOM() {
    const span = document.createElement('span');
    span.className = 'reference-widget';
    span.textContent = this.label;
    span.title = this.raw;
    return span;
  }
}

const setReferences = StateEffect.define();
const referenceField = StateField.define({
  create: () => Decoration.none,
  update(decorations, transaction) {
    return transaction.effects.find((effect) => effect.is(setReferences))?.value ?? decorations.map(transaction.changes);
  },
  provide: (field) => [EditorView.decorations.from(field), EditorView.atomicRanges.of((view) => view.state.field(field))],
});

let model = parseReport(initial);
let pending = ChangeSet.empty(model.source.length);
let internal = false;
let skipAutomation = false;
let timer;
let generation = 0;
let activeLayout = Promise.resolve();
let previewModel;
let widgetModel;
const editorExtensions = [
  basicSetup, markdown(), EditorView.lineWrapping, referenceField,
  EditorView.contentAttributes.of({ 'aria-label': 'ReportDown 原稿', spellcheck: 'false' }),
  Prec.highest(keymap.of([
    { key: 'Tab', run: completeAtCursor },
    { key: 'Enter', run: completeAtCursor },
    { key: 'Mod-s', run: () => { saveFile(); return true; } },
    { key: 'Mod-Shift-s', run: () => { saveFile(true); return true; } },
  ])),
  EditorView.domEventHandlers({
    blur: () => { if (!view.composing) queueRefresh(true); },
    compositionstart: () => { clearTimeout(timer); },
    compositionend: () => { queueRefresh(); },
    dragover: (event) => {
      if (event.dataTransfer?.types.includes('application/x-reportdown-asset')) {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
      }
    },
    drop: (event) => {
      const key = event.dataTransfer?.getData('application/x-reportdown-asset');
      if (!key) return;
      event.preventDefault();
      event.stopPropagation();
      const pos = view.posAtCoords({ x: event.clientX, y: event.clientY }) ?? view.state.selection.main.head;
      const doc = parseReport(view.state.doc.toString());
      const existing = findFigureForAsset(doc, key);
      if (existing) {
        const edit = insertReference(doc, existing, pos, pos);
        if (edit) {
          view.dispatch(edit);
          view.focus();
          return;
        }
      }
      insertBlock(figureMarkdownForAsset(key), { from: pos, to: pos });
    },
  }),
  EditorView.updateListener.of((update) => {
    if (update.selectionSet || update.docChanged) {
      showCaret(update.state);
      scrollSync.cursor();
    }
    if (internal || (!update.docChanged && !update.selectionSet)) return;
    if (update.docChanged) {
      pending = pending.compose(update.changes);
      skipAutomation = update.transactions.some((transaction) => transaction.isUserEvent('undo') || transaction.isUserEvent('redo'));
      saveDraft();
    }
    const needsBinding = update.state.selection.main.empty && model.references.some(({ type }) => type === 'rd_number');
    if (!update.view.composing && (update.docChanged || !pending.empty || needsBinding)) queueRefresh();
  }),
];
const view = new EditorView({
  state: EditorState.create({ doc: model.source, extensions: editorExtensions }),
  parent: byId('editor'),
});
const scrollSync = connectScroll(view, preview, () => previewModel === model && pending.empty);

function showCaret(state) {
  const position = state.selection.main.head;
  const line = state.doc.lineAt(position);
  byId('caret').textContent = `行 ${line.number} · 列 ${position - line.from + 1}`;
}

function saveDraft() {
  byId('filename').textContent = fileName;
  try {
    localStorage.setItem(storageKey, JSON.stringify({ fileName, source: view.state.doc.toString(), github: githubBinding }));
    byId('save-status').textContent = '下書きをこのブラウザーに保存済み';
  } catch {
    byId('save-status').textContent = '下書きの自動保存が利用できません';
  }
}

function applyChanges(changes) {
  if (!changes.length) return;
  view.dispatch({ changes });
}

function syncModel(force = false) {
  const previous = model;
  const changed = !pending.empty;
  let latest = changed ? parseReport(view.state.doc.toString()) : model;
  internal = true;
  try {
    if (!skipAutomation && !view.composing && view.state.selection.ranges.every((range) => range.empty)) {
      const renamed = renameReferences(previous, latest, pending);
      applyChanges(renamed);
      if (renamed.length) latest = parseReport(view.state.doc.toString());
      const bound = bindNumbers(latest, force || !view.hasFocus ? null : view.state.selection.main.head);
      applyChanges(bound);
      if (bound.length) latest = parseReport(view.state.doc.toString());
      if (bound.length || renamed.length) saveDraft();
    }
    pending = ChangeSet.empty(view.state.doc.length);
    model = latest;
    if (widgetModel !== latest) {
      const widgets = latest.references.filter(({ meta }) => meta.target && meta.target.id === meta.key).map(({ from, to, meta }) =>
        Decoration.replace({ widget: new ReferenceWidget(meta.target.label, meta.raw) }).range(from, to));
      view.dispatch({ effects: setReferences.of(Decoration.set(widgets, true)), annotations: Transaction.addToHistory.of(false) });
      widgetModel = latest;
    }
  } finally {
    internal = false;
  }
  return previous !== model;
}

function normalizeAssetPath(path) {
  let normalized = path.replaceAll('\\', '/').replace(/^(?:\.\/)+/, '');
  try { normalized = decodeURIComponent(normalized); } catch { /* A literal percent is a valid filename. */ }
  return normalized;
}

function resolveImage(path) {
  if (/^(?:https?:|data:|blob:)/i.test(path)) return path;
  const normalized = normalizeAssetPath(path);
  return assets.get(normalized) ?? (currentDir ? assets.get(currentDir + normalized) : undefined) ?? path;
}

function findFigureForAsset(doc, key) {
  return doc.targets.find((target) => target.kind === 'fig' && target.images?.some((image) => {
    const normalized = normalizeAssetPath(image.path);
    return normalized === key || (currentDir && currentDir + normalized === key);
  })) ?? null;
}

function figureMarkdownForAsset(key) {
  const rel = currentDir && key.startsWith(currentDir) ? key.slice(currentDir.length) : key;
  const file = rel.split('/').at(-1) || rel;
  const alt = file.replace(/\.[^.]+$/, '').replace(/[\\\[\]]/g, '\\$&');
  const path = rel.split('/').map((segment) => encodeURIComponent(segment)).join('/');
  return `![${alt}](${path})`;
}

function showOutline(doc) {
  const outline = byId('outline');
  outline.replaceChildren();
  for (let index = 0; index < doc.tokens.length; index++) {
    const heading = doc.tokens[index];
    if (heading.type !== 'heading_open') continue;
    const button = document.createElement('button');
    button.className = 'outline-item';
    button.style.setProperty('--level', heading.tag[1] - 1);
    const number = document.createElement('span');
    number.className = 'outline-number';
    number.textContent = heading.meta.number;
    const title = document.createElement('span');
    title.textContent = doc.tokens[index + 1]?.content || '見出し';
    button.append(number, title);
    button.addEventListener('click', () => {
      jumpToLine(heading.map[0] + 1);
    });
    outline.append(button);
  }
  if (!outline.childElementCount) {
    const label = document.createElement('p');
    label.textContent = '# で見出しを追加';
    label.className = 'muted outline-empty';
    outline.append(label);
  }
}

function showFigures(doc) {
  const container = byId('figures-list');
  container.replaceChildren();
  if (!assets.size) {
    const empty = document.createElement('p');
    empty.textContent = 'ヘッダーの「開く」からフォルダーを開くと、フォルダー内の画像が表示されます。';
    empty.className = 'muted outline-empty';
    container.append(empty);
    return;
  }

  const root = { folders: new Map(), files: [] };
  for (const [key, url] of assets) {
    const parts = key.split('/');
    let node = root;
    for (let i = 0; i < parts.length - 1; i++) {
      const folderName = parts[i];
      if (!node.folders.has(folderName)) {
        node.folders.set(folderName, { name: folderName, path: parts.slice(0, i + 1).join('/'), folders: new Map(), files: [] });
      }
      node = node.folders.get(folderName);
    }
    node.files.push({ key, url, name: parts.at(-1) });
  }

  function renderNode(node, parent, depth) {
    const folders = [...node.folders.values()].sort((a, b) => a.name.localeCompare(b.name, 'ja'));
    for (const folder of folders) {
      const collapsed = collapsedFolders.has(folder.path);
      const toggle = document.createElement('button');
      toggle.className = 'asset-folder-toggle';
      toggle.style.setProperty('--depth', depth);
      toggle.setAttribute('aria-expanded', String(!collapsed));
      const chevron = document.createElement('span');
      chevron.className = 'asset-chevron';
      chevron.textContent = collapsed ? '▸' : '▾';
      const label = document.createElement('span');
      label.textContent = folder.name;
      toggle.innerHTML = '';
      toggle.append(chevron);
      toggle.insertAdjacentHTML('beforeend', icon('folder'));
      toggle.append(label);
      const children = document.createElement('div');
      children.hidden = collapsed;
      toggle.addEventListener('click', () => {
        if (collapsedFolders.has(folder.path)) collapsedFolders.delete(folder.path);
        else collapsedFolders.add(folder.path);
        const isCollapsed = collapsedFolders.has(folder.path);
        children.hidden = isCollapsed;
        chevron.textContent = isCollapsed ? '▸' : '▾';
        toggle.setAttribute('aria-expanded', String(!isCollapsed));
      });
      parent.append(toggle, children);
      renderNode(folder, children, depth + 1);
    }

    const files = [...node.files].sort((a, b) => a.name.localeCompare(b.name, 'ja'));
    for (const file of files) {
      const figure = findFigureForAsset(doc, file.key);
      const captionText = figure ? [figure.label, figure.caption].filter(Boolean).join(' ') : '';
      const button = document.createElement('button');
      button.className = 'asset-item';
      button.style.setProperty('--depth', depth);
      button.draggable = true;
      button.title = captionText ? `${file.key}\n${captionText}` : file.key;

      const thumb = document.createElement('img');
      thumb.className = 'asset-thumb';
      thumb.src = file.url;
      thumb.alt = file.name;

      const meta = document.createElement('div');
      meta.className = 'asset-meta';
      const nameEl = document.createElement('div');
      nameEl.className = 'asset-name';
      nameEl.textContent = file.name;
      meta.append(nameEl);
      if (captionText) {
        const capEl = document.createElement('div');
        capEl.className = 'asset-caption';
        capEl.textContent = captionText;
        meta.append(capEl);
      }
      button.append(thumb, meta);

      button.addEventListener('dragstart', (event) => {
        event.dataTransfer.setData('application/x-reportdown-asset', file.key);
        event.dataTransfer.setData('text/plain', file.key);
        event.dataTransfer.effectAllowed = 'copy';
      });
      button.addEventListener('click', () => {
        openLightbox(file.url, file.key, captionText);
      });
      button.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        openAssetContextMenu(event.clientX, event.clientY, file.key);
      });
      parent.append(button);
    }
  }

  renderNode(root, container, 0);
}

function showEquations(doc) {
  const container = byId('equations-list');
  container.replaceChildren();
  const equations = doc.targets.filter((target) => target.kind === 'eq');
  if (!equations.length) {
    const empty = document.createElement('p');
    empty.textContent = '数式がありません。本文中に数式（例: E = mc^2）を追加してください。';
    empty.className = 'muted outline-empty';
    container.append(empty);
    return;
  }
  for (const eq of equations) {
    const button = document.createElement('button');
    button.className = 'equation-item';
    button.title = 'クリックしてカーソル位置に数式の参照を挿入';
    const label = document.createElement('div');
    label.className = 'equation-label';
    label.textContent = eq.id && !eq.id.startsWith('rd-') ? `${eq.label} (${eq.id})` : eq.label;
    const mathPreview = document.createElement('div');
    mathPreview.className = 'equation-preview';
    mathPreview.innerHTML = renderMathPreview(eq.content, eq.bare);
    button.append(label, mathPreview);
    button.addEventListener('click', () => {
      const latestDoc = parseReport(view.state.doc.toString());
      const latestTarget = latestDoc.targets.find((target) => target.kind === 'eq' && target.line === eq.line && target.content === eq.content) ?? eq;
      const { from, to } = view.state.selection.main;
      const edit = insertReference(latestDoc, latestTarget, from, to);
      if (edit) view.dispatch(edit);
      view.focus();
    });
    container.append(button);
  }
}

function jumpToLine(number) {
  const { from } = view.state.doc.line(Math.min(number, view.state.doc.lines));
  view.dispatch({ selection: { anchor: from }, effects: EditorView.scrollIntoView(from, { y: 'center' }) });
  view.focus();
}

function showDiagnostics(diagnostics, issues) {
  const list = byId('diagnostics');
  const button = byId('diagnostic-button');
  const entries = [...diagnostics, ...issues.map((message) => ({ message }))];
  button.innerHTML = entries.length ? `${icon('alert')} ${entries.length} 件の確認事項` : `${icon('check')} 確認事項なし`;
  button.classList.toggle('has-issues', entries.length > 0);
  button.disabled = !entries.length;
  if (!entries.length) {
    list.hidden = true;
    button.setAttribute('aria-expanded', 'false');
  }
  list.replaceChildren();
  for (const { line, message } of entries) {
    const entry = document.createElement(line ? 'button' : 'p');
    entry.textContent = line ? `${line} 行 · ${message}` : message;
    if (line) entry.addEventListener('click', () => jumpToLine(line));
    list.append(entry);
  }
}

function refresh(force = false, layoutChanged = false) {
  clearTimeout(timer);
  const changed = syncModel(force);
  if (!changed && !layoutChanged) return activeLayout;
  const revision = ++generation;
  const doc = model;
  showOutline(doc);
  showFigures(doc);
  showEquations(doc);
  const html = renderReport(doc, { resolveImage, sourceLines: true });
  activeLayout = layOutReport(html, staging, preview, () => revision === generation).then((result) => {
    if (!result || revision !== generation) return;
    previewModel = doc;
    scrollSync.layout();
    byId('page-count').textContent = `${result.pages} ページ`;
    showDiagnostics(doc.diagnostics, result.issues);
  }).catch((error) => {
    if (revision === generation) showDiagnostics(doc.diagnostics, ['プレビューの組版に失敗しました。']);
    console.error(error);
  });
  return activeLayout;
}

function queueRefresh(force = false) {
  clearTimeout(timer);
  timer = setTimeout(() => refresh(force), force ? 0 : 160);
}

function completeAtCursor() {
  if (view.composing) return false;
  const doc = parseReport(view.state.doc.toString());
  const edit = completeRelative(doc, view.state.selection.main.head);
  if (!edit) return false;
  view.dispatch(edit);
  return true;
}

function replaceDocument(source, name, binding = null, local = null, dir = '') {
  documentRevision++;
  internal = true;
  const doc = parseReport(source);
  view.setState(EditorState.create({ doc: doc.source, extensions: editorExtensions }));
  internal = false;
  model = doc;
  pending = ChangeSet.empty(doc.source.length);
  skipAutomation = false;
  fileName = name;
  currentDir = dir;
  githubBinding = binding;
  localBinding = local;
  saveDraft();
  showCaret(view.state);
  refresh(true, true);
}

function downloadFile(source) {
  const blob = new Blob([source], { type: 'text/plain;charset=utf-8' });
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const pickerAvailable = (method) => window.self === window.top && typeof window[method] === 'function';

async function saveFile(saveAs = false) {
  if (fileBusy) return;
  fileBusy = true;
  const revision = documentRevision;
  const binding = saveAs ? null : localBinding;
  try {
    let handle = binding?.handle;
    if (!handle && pickerAvailable('showSaveFilePicker')) {
      try {
        handle = await window.showSaveFilePicker({ suggestedName: fileName, types: reportFileTypes });
      } catch (error) {
        if (error.name !== 'SecurityError') throw error;
      }
    }
    if (binding && await handle.requestPermission({ mode: 'readwrite' }) !== 'granted') {
      throw new Error('ファイルへの書き込みが許可されませんでした。');
    }
    if (revision !== documentRevision) return;
    const layout = refresh(true);
    const source = view.state.doc.toString();
    if (!handle) {
      downloadFile(source);
      return;
    }
    const saved = await writeLocalFile(handle, source, binding?.original);
    if (revision !== documentRevision) return;
    localBinding = saved;
    fileName = handle.name;
    saveDraft();
    byId('save-status').textContent = view.state.doc.toString() === source ? 'ローカルファイルに保存しました' : 'ファイル保存後に原稿が変更されました';
    await layout;
  } catch (error) {
    if (error.name !== 'AbortError' && revision === documentRevision) {
      byId('save-status').textContent = error.name === 'Error' ? error.message : 'ファイルに保存できませんでした。別名で保存できます。';
    }
  } finally {
    fileBusy = false;
  }
}

async function printReport() {
  const button = byId('print');
  if (button.disabled) return;
  button.disabled = true;
  try {
    await refresh(true, true);
    let latest = activeLayout;
    await latest;
    while (latest !== activeLayout) {
      latest = activeLayout;
      await latest;
    }
    window.print();
  } finally {
    button.disabled = false;
  }
}

function insertBlock(block, range = view.state.selection.main) {
  const { from, to = from } = range;
  const doc = view.state.doc;
  const before = doc.sliceString(0, from);
  const after = doc.sliceString(to);
  const prefix = !before || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
  const suffix = !after || after.startsWith('\n\n') ? '\n' : after.startsWith('\n') ? '\n' : '\n\n';
  view.dispatch({ changes: { from, to, insert: prefix + block + suffix }, selection: { anchor: from + prefix.length + block.length } });
  view.focus();
}

const blockTemplates = {
  heading: '## 見出し',
  table: '項目 | 値\nA | 10\nB | 20\ntbl: 測定結果',
  equation: 'E = mc^2',
  page: '<bp />',
};
document.querySelector('.editor-toolbar').addEventListener('click', (event) => {
  const kind = event.target.closest('[data-insert]')?.dataset.insert;
  if (kind === 'image') byId('image-input').click();
  else if (blockTemplates[kind]) insertBlock(blockTemplates[kind]);
});

function loadAssets(files, folder = false) {
  if (folder) {
    for (const url of assets.values()) URL.revokeObjectURL(url);
    assets.clear();
  }
  for (const file of files) {
    if (!isImageFile(file, file.name)) continue;
    const key = folder ? file.webkitRelativePath.split('/').slice(1).join('/') : file.name;
    if (!key) continue;
    if (assets.has(key)) URL.revokeObjectURL(assets.get(key));
    assets.set(key, URL.createObjectURL(file));
  }
  byId('asset-status').textContent = `${assets.size} 件の画像を読み込み済み`;
  refresh(false, true);
}

function isImageFile(file, name) {
  return file?.type?.startsWith('image/') || /\.(png|jpe?g|svg|gif|webp|avif|bmp|ico)$/i.test(name);
}

const rdPickerDialog = byId('rd-picker-dialog');
const rdPickerList = byId('rd-picker-list');
byId('rd-picker-close').onclick = () => rdPickerDialog.close();

async function collectDirectoryEntries(dirHandle, prefix = '') {
  const entries = [];
  for await (const [name, handle] of dirHandle.entries()) {
    if (name === '.git' || name === 'node_modules') continue;
    const key = prefix ? `${prefix}/${name}` : name;
    if (handle.kind === 'directory') {
      entries.push(...await collectDirectoryEntries(handle, key));
    } else if (handle.kind === 'file') {
      entries.push({ key, handle, file: null });
    }
  }
  return entries;
}

async function openSelectedRdEntry(entry) {
  const dir = entry.key.includes('/') ? entry.key.slice(0, entry.key.lastIndexOf('/') + 1) : '';
  if (entry.handle) {
    const { source, name, binding } = await readLocalFile(entry.handle);
    replaceDocument(source, name, null, binding, dir);
  } else {
    const source = (await entry.file.text()).replace(/^\uFEFF/u, '');
    replaceDocument(source, entry.key.split('/').at(-1), null, null, dir);
  }
  byId('save-status').textContent = 'フォルダーから原稿を開きました';
}

async function openFolderEntries(entries) {
  for (const url of assets.values()) URL.revokeObjectURL(url);
  assets.clear();
  collapsedFolders.clear();

  for (const entry of entries) {
    const file = entry.file ?? (isImageFile(null, entry.key) ? await entry.handle.getFile() : null);
    if (file && isImageFile(file, entry.key)) {
      assets.set(entry.key, URL.createObjectURL(file));
    }
  }
  byId('asset-status').textContent = `${assets.size} 件の画像を読み込み済み`;

  const rdEntries = entries.filter((entry) => /\.rd$/iu.test(entry.key)).sort((a, b) => a.key.localeCompare(b.key, 'ja'));
  const candidates = rdEntries.length
    ? rdEntries
    : entries.filter((entry) => /\.(?:reportdown|md)$/iu.test(entry.key)).sort((a, b) => a.key.localeCompare(b.key, 'ja'));

  if (candidates.length === 1) {
    await openSelectedRdEntry(candidates[0]);
    return;
  }

  refresh(false, true);
  if (!candidates.length) {
    byId('save-status').textContent = 'フォルダー内の画像を読み込みました（.rd ファイルはありません）';
    return;
  }

  rdPickerList.replaceChildren();
  for (const entry of candidates) {
    const button = document.createElement('button');
    button.textContent = entry.key;
    button.addEventListener('click', async () => {
      rdPickerDialog.close();
      try {
        await openSelectedRdEntry(entry);
      } catch {
        byId('save-status').textContent = 'UTF-8 の原稿ファイルを開けませんでした';
      }
    });
    rdPickerList.append(button);
  }
  rdPickerDialog.showModal();
}

byId('new-file').onclick = () => replaceDocument('# タイトル\n\n', '新規レポート.rd');
byId('load-example').onclick = () => replaceDocument(example, '実験レポート.rd');
byId('open-file').onclick = async () => {
  if (fileBusy) return;
  if (!pickerAvailable('showDirectoryPicker')) return byId('folder-input').click();
  fileBusy = true;
  try {
    let dirHandle;
    try {
      dirHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
    } catch (error) {
      if (error.name === 'SecurityError' || error.name === 'AbortError') throw error;
      dirHandle = await window.showDirectoryPicker();
    }
    const entries = await collectDirectoryEntries(dirHandle);
    await openFolderEntries(entries);
  } catch (error) {
    if (error.name === 'SecurityError') byId('folder-input').click();
    else if (error.name !== 'AbortError') byId('save-status').textContent = 'フォルダーを開けませんでした';
  } finally {
    fileBusy = false;
  }
};
byId('document-input').onchange = async (event) => {
  const [file] = event.target.files;
  if (!file) return;
  try { replaceDocument((await file.text()).replace(/^\uFEFF/u, ''), file.name); }
  catch { byId('save-status').textContent = '原稿を開けませんでした'; }
  event.target.value = '';
};
byId('folder-input').onchange = async (event) => {
  const files = [...event.target.files];
  event.target.value = '';
  if (!files.length) return;
  const entries = files
    .map((file) => ({ key: file.webkitRelativePath.split('/').slice(1).join('/'), file, handle: null }))
    .filter((entry) => entry.key && !entry.key.split('/').some((part) => part === '.git' || part === 'node_modules'));
  try {
    await openFolderEntries(entries);
  } catch {
    byId('save-status').textContent = 'フォルダーを開けませんでした';
  }
};
byId('image-input').onchange = (event) => {
  const [file] = event.target.files;
  if (!file) return;
  loadAssets([file]);
  const path = encodeURIComponent(file.name);
  insertBlock(`![${file.name.replace(/\.[^.]+$/, '').replace(/[\\\[\]]/g, '\\$&')}](${path})`);
  event.target.value = '';
};
byId('save-file').onclick = () => saveFile();
byId('save-as').onclick = () => saveFile(true);
byId('print').onclick = printReport;

const githubDialog = byId('github-dialog');
const githubStatus = byId('github-status');
const githubTokenInput = byId('github-token');
const githubCommit = byId('github-commit');
let githubToken = '';
let githubBusy = false;

function showGitHubTokenState() {
  githubTokenInput.placeholder = githubToken ? 'このタブで入力済み' : 'github_pat_…';
  byId('github-clear').disabled = !githubToken && !githubTokenInput.value;
}

byId('github').onclick = () => {
  const reportName = /\.(rd|reportdown|md)$/iu.test(fileName) ? fileName : `${fileName}.rd`;
  byId('github-repo').value = githubBinding?.repository ?? 'hamatakuyaei/reportdown-reports';
  byId('github-path').value = githubBinding?.path ?? `reports/${reportName}`;
  githubStatus.textContent = '';
  githubCommit.hidden = true;
  showGitHubTokenState();
  githubDialog.showModal();
};
byId('github-close').onclick = () => githubDialog.close();
githubDialog.addEventListener('cancel', (event) => { if (githubBusy) event.preventDefault(); });
githubTokenInput.addEventListener('input', showGitHubTokenState);
byId('github-clear').onclick = () => {
  githubToken = '';
  githubTokenInput.value = '';
  showGitHubTokenState();
};

async function useGitHub(action) {
  if (githubBusy) return;
  githubBusy = true;
  const controls = [...githubDialog.querySelectorAll('input, button')];
  for (const control of controls) control.disabled = true;
  githubCommit.hidden = true;
  githubStatus.classList.remove('github-error');
  githubStatus.textContent = 'GitHub に接続しています…';
  githubToken = githubTokenInput.value.trim() || githubToken;
  githubTokenInput.value = '';
  try {
    const remote = await connectGitHub(byId('github-repo').value, byId('github-path').value, githubToken);
    if (action === 'open') {
      const { source, binding } = await remote.open();
      replaceDocument(source, binding.path.split('/').at(-1), binding);
      byId('save-status').textContent = 'GitHub から原稿を開きました';
      githubDialog.close();
      view.focus();
    } else {
      await refresh(true);
      const { binding, url } = await remote.save(view.state.doc.toString(), githubBinding);
      githubBinding = binding;
      fileName = binding.path.split('/').at(-1);
      saveDraft();
      byId('save-status').textContent = 'GitHub に原稿を保存しました';
      githubStatus.textContent = 'GitHub に保存しました。';
      if (url) {
        githubCommit.href = url;
        githubCommit.hidden = false;
      }
    }
  } catch (error) {
    if (error.status === 401) githubToken = '';
    githubStatus.classList.add('github-error');
    githubStatus.textContent = error.message;
  } finally {
    githubBusy = false;
    for (const control of controls) control.disabled = false;
    showGitHubTokenState();
  }
}

byId('github-open').onclick = () => useGitHub('open');
byId('github-save').onclick = () => useGitHub('save');

byId('diagnostic-button').onclick = (event) => {
  const list = byId('diagnostics');
  list.hidden = !list.hidden;
  event.currentTarget.setAttribute('aria-expanded', String(!list.hidden));
};

const referenceButton = byId('references');
const referenceMenu = byId('reference-menu');
function closeReferenceMenu() {
  referenceMenu.hidden = true;
  referenceButton.setAttribute('aria-expanded', 'false');
}
referenceButton.onclick = () => {
  if (!referenceMenu.hidden) return closeReferenceMenu();
  const doc = parseReport(view.state.doc.toString());
  referenceMenu.replaceChildren();
  for (const target of doc.targets) {
    const button = document.createElement('button');
    button.textContent = [target.label, target.caption || target.id].filter(Boolean).join('  ');
    button.onclick = () => {
      if (doc.source !== view.state.doc.toString()) return closeReferenceMenu();
      const { from, to } = view.state.selection.main;
      const edit = insertReference(doc, target, from, to);
      if (edit) view.dispatch(edit);
      closeReferenceMenu();
      view.focus();
    };
    referenceMenu.append(button);
  }
  if (!doc.targets.length) referenceMenu.textContent = '参照できる図・表・式がありません。';
  referenceMenu.hidden = false;
  referenceButton.setAttribute('aria-expanded', 'true');
  referenceMenu.querySelector('button')?.focus();
};
const lightbox = byId('image-lightbox');
function openLightbox(url, title, caption) {
  byId('lightbox-img').src = url;
  byId('lightbox-img').alt = title;
  byId('lightbox-title').textContent = title;
  byId('lightbox-caption').textContent = caption;
  byId('lightbox-caption').hidden = !caption;
  lightbox.showModal();
}
byId('lightbox-close').onclick = () => lightbox.close();
lightbox.addEventListener('click', (event) => {
  if (event.target === lightbox) lightbox.close();
});

const assetContextMenu = byId('asset-context-menu');
let contextAssetKey = null;
function openAssetContextMenu(x, y, key) {
  contextAssetKey = key;
  assetContextMenu.hidden = false;
  const maxX = window.innerWidth - assetContextMenu.offsetWidth - 8;
  const maxY = window.innerHeight - assetContextMenu.offsetHeight - 8;
  assetContextMenu.style.left = `${Math.max(8, Math.min(x, maxX))}px`;
  assetContextMenu.style.top = `${Math.max(8, Math.min(y, maxY))}px`;
}
function closeAssetContextMenu() {
  assetContextMenu.hidden = true;
  contextAssetKey = null;
}
byId('asset-insert-new').onclick = () => {
  const key = contextAssetKey;
  closeAssetContextMenu();
  if (key) insertBlock(figureMarkdownForAsset(key));
};

document.querySelector('.side-tabs').addEventListener('click', (event) => {
  const tab = event.target.closest('[data-tab]');
  if (!tab) return;
  for (const button of event.currentTarget.children) {
    const active = button === tab;
    button.setAttribute('aria-selected', String(active));
    byId(button.getAttribute('aria-controls')).hidden = !active;
  }
});

for (const resizer of document.querySelectorAll('.resizer')) {
  resizer.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    const kind = resizer.dataset.resize;
    resizer.setPointerCapture(event.pointerId);
    resizer.classList.add('active');
    document.body.classList.add('resizing');
    const onMove = (moveEvent) => {
      const rect = workspace.getBoundingClientRect();
      if (kind === 'sidebar') {
        const width = Math.max(150, Math.min(480, moveEvent.clientX - rect.left, rect.width - 490));
        workspace.style.setProperty('--sidebar-width', `${Math.round(width)}px`);
      } else {
        const sidebarEl = document.querySelector('.sidebar');
        const sidebarWidth = getComputedStyle(sidebarEl).display === 'none' ? 0 : sidebarEl.getBoundingClientRect().width + 5;
        const available = rect.width - sidebarWidth - 5;
        if (available < 480) return;
        const editorWidth = Math.max(240, Math.min(available - 240, moveEvent.clientX - rect.left - sidebarWidth));
        const previewWidth = available - editorWidth;
        workspace.style.setProperty('--editor-ratio', `${editorWidth}fr`);
        workspace.style.setProperty('--preview-ratio', `${previewWidth}fr`);
      }
    };
    const onUp = () => {
      resizer.classList.remove('active');
      document.body.classList.remove('resizing');
      resizer.removeEventListener('pointermove', onMove);
      resizer.removeEventListener('pointerup', onUp);
      resizer.removeEventListener('pointercancel', onUp);
    };
    resizer.addEventListener('pointermove', onMove);
    resizer.addEventListener('pointerup', onUp);
    resizer.addEventListener('pointercancel', onUp);
  });
}

document.addEventListener('pointerdown', (event) => {
  if (!referenceMenu.contains(event.target) && !referenceButton.contains(event.target)) closeReferenceMenu();
  if (!assetContextMenu.contains(event.target)) closeAssetContextMenu();
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    if (!referenceMenu.hidden) {
      closeReferenceMenu();
      referenceButton.focus();
    }
    if (!assetContextMenu.hidden) closeAssetContextMenu();
  }
  if (event.defaultPrevented || (!event.ctrlKey && !event.metaKey)) return;
  if (event.key.toLowerCase() === 'p') {
    event.preventDefault();
    printReport();
  }
  if (event.key.toLowerCase() === 's') {
    event.preventDefault();
    saveFile(event.shiftKey);
  }
});
document.querySelector('.mobile-modes').addEventListener('click', (event) => {
  const button = event.target.closest('[data-mode]');
  if (!button) return;
  workspace.dataset.mode = button.dataset.mode;
  if (button.dataset.mode === 'preview') scrollSync.cursor();
  for (const candidate of event.currentTarget.children) candidate.setAttribute('aria-pressed', String(candidate === button));
});

new ResizeObserver(([entry]) => {
  const zoom = Math.max(.28, Math.min(.86, (entry.contentRect.width - 2) / (210 * 96 / 25.4)));
  preview.style.setProperty('--paper-zoom', String(zoom));
}).observe(preview);

saveDraft();
showCaret(view.state);
refresh(false, true);
