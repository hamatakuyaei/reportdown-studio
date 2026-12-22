import { basicSetup, EditorView } from 'codemirror';
import { ChangeSet, EditorState, Prec, StateEffect, StateField, Transaction } from '@codemirror/state';
import { Decoration, WidgetType, keymap } from '@codemirror/view';
import { codeFolding, foldEffect, foldService } from '@codemirror/language';
import { markdown } from '@codemirror/lang-markdown';
import jspreadsheet from 'jspreadsheet-ce';
import 'jsuites/dist/jsuites.css';
import 'jspreadsheet-ce/dist/jspreadsheet.css';
import 'katex/dist/katex.min.css';
import './studio.css';
import './paper.css';
import { parseReport, renderMathPreview, renderReport } from './reportdown.js';
import { applyCoverFieldsToSource, builtinTemplates, parseTemplateDefinition, resolveTemplate } from './templates.js';
import { bindNumbers, collectReferenceTargets, completeRelative, filterReferenceTargets, findReferenceQuery, insertReference, renameReferences } from './references.js';
import { layOutReport } from './layout.js';
import { example } from './example.js';
import { connectGitHub } from './github.js';
import { readLocalFile, reportFileTypes, writeLocalFile } from './local-file.js';
import { connectScroll } from './scroll-sync.js';
import { formatTableFoldLabel, getTableFoldRanges } from './table-fold.js';
import logoUrl from '../assets/Logo/Studio.svg';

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
  alignLeft: '<path d="M4 6h16M4 12h10M4 18h14"/>',
  alignCenter: '<path d="M4 6h16M7 12h10M5 18h14"/>',
  alignRight: '<path d="M4 6h16M10 12h10M6 18h14"/>',
  circuit: '<path d="M2 12h5l2-5 3 10 2-5h8"/><circle cx="19" cy="12" r="2"/>',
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
      <button id="auto-save-toggle" class="quiet auto-save-btn" aria-pressed="false" title="編集時にローカルファイルへ自動保存"><span class="auto-save-dot" aria-hidden="true"></span><span>自動保存: OFF</span></button>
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
      <div class="panel-heading">
        <div class="editor-tabs" role="tablist" aria-label="エディタ切替">
          <button class="editor-tab" role="tab" id="etab-source" data-editor-tab="source" aria-selected="true" aria-controls="source-view">${icon('code')}<span>原稿</span></button>
          <button class="editor-tab" role="tab" id="etab-table" data-editor-tab="table" aria-selected="false" aria-controls="table-view">${icon('table')}<span>表エディタ</span></button>
          <button class="editor-tab" role="tab" id="etab-circuit" data-editor-tab="circuit" aria-selected="false" aria-controls="circuit-view">${icon('circuit')}<span>回路図エディタ</span></button>
        </div>
        <span id="filename" class="file-label"></span>
      </div>
      <div id="source-view" class="editor-view" role="tabpanel" aria-labelledby="etab-source">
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
      </div>
      <div id="table-view" class="editor-view" role="tabpanel" aria-labelledby="etab-table" hidden>
        <div class="table-header-bar">
          <div class="table-header-left">
            <select id="table-selector" aria-label="編集する表を選択"></select>
            <button id="table-new" class="quiet" title="新しい表を挿入">+ 新規表</button>
          </div>
          <button id="table-jump" class="quiet" title="原稿の該当行へ移動">原稿へ移動</button>
        </div>
        <div class="table-meta-bar">
          <span id="table-selection-badge" class="sheet-badge" title="選択中のセル範囲">A1</span>
          <label class="table-meta-caption">表題<input id="table-caption-input" type="text" placeholder="例: 測定結果" spellcheck="false"></label>
          <label class="table-meta-padding">余白<input id="table-padding-input" type="text" placeholder="既定 (.22em .85em)" spellcheck="false"></label>
          <label>形式<select id="table-format-select"><option value="pipe">パイプ表</option><option value="csv">CSV</option><option value="tsv">TSV</option></select></label>
        </div>
        <div class="table-toolbar">
          <div class="tool-group" role="group" aria-label="行の操作">
            <button id="table-add-row" class="quiet" title="行を追加">+ 行</button>
            <button id="table-del-row" class="quiet" title="選択行を削除">- 行</button>
          </div>
          <div class="tool-group" role="group" aria-label="列の操作">
            <button id="table-add-col" class="quiet" title="列を追加">+ 列</button>
            <button id="table-del-col" class="quiet" title="選択列を削除">- 列</button>
          </div>
          <div class="tool-group" role="group" aria-label="セル結合">
            <button id="table-merge" class="quiet" title="選択範囲のセルを結合">結合</button>
            <button id="table-unmerge" class="quiet" title="選択セルの結合を解除">結合解除</button>
          </div>
          <div id="table-align-group" class="tool-group" role="group" aria-label="列の配置">
            <button class="quiet" data-align="left" aria-pressed="false" title="左揃え">${icon('alignLeft')}</button>
            <button class="quiet" data-align="center" aria-pressed="false" title="中央揃え">${icon('alignCenter')}</button>
            <button class="quiet" data-align="right" aria-pressed="false" title="右揃え">${icon('alignRight')}</button>
          </div>
          <div class="tool-group table-border-wrap">
            <button id="table-border-menu-btn" class="quiet" aria-expanded="false" title="選択セル・表全体の罫線を設定">罫線 ▾</button>
            <div id="table-border-popover" class="border-popover" hidden>
              <div class="bp-section">
                <div class="bp-label">線種</div>
                <div class="bp-styles" role="radiogroup" aria-label="罫線の線種">
                  <button type="button" class="bp-style" data-bstyle="none" aria-pressed="false"><span class="bp-line bp-line-none">×</span><span>なし</span></button>
                  <button type="button" class="bp-style" data-bstyle="normal" aria-pressed="true"><span class="bp-line bp-line-normal"></span><span>通常</span></button>
                  <button type="button" class="bp-style" data-bstyle="double" aria-pressed="false"><span class="bp-line bp-line-double"></span><span>二重線</span></button>
                  <button type="button" class="bp-style" data-bstyle="bold" aria-pressed="false"><span class="bp-line bp-line-bold"></span><span>太線</span></button>
                </div>
              </div>
              <div class="bp-section">
                <div class="bp-label">選択範囲に適用 <span id="table-border-target-label" class="bp-range">A1</span></div>
                <div class="bp-edges">
                  <button type="button" class="bp-edge" data-bedge="top" title="上罫線"><svg viewBox="0 0 20 20"><rect x="3" y="3" width="14" height="14" fill="none" stroke="#cbd5e1" stroke-dasharray="2 2"/><path d="M3 3h14" stroke="currentColor" stroke-width="2.2"/></svg><span>上</span></button>
                  <button type="button" class="bp-edge" data-bedge="bottom" title="下罫線"><svg viewBox="0 0 20 20"><rect x="3" y="3" width="14" height="14" fill="none" stroke="#cbd5e1" stroke-dasharray="2 2"/><path d="M3 17h14" stroke="currentColor" stroke-width="2.2"/></svg><span>下</span></button>
                  <button type="button" class="bp-edge" data-bedge="left" title="左罫線"><svg viewBox="0 0 20 20"><rect x="3" y="3" width="14" height="14" fill="none" stroke="#cbd5e1" stroke-dasharray="2 2"/><path d="M3 3v14" stroke="currentColor" stroke-width="2.2"/></svg><span>左</span></button>
                  <button type="button" class="bp-edge" data-bedge="right" title="右罫線"><svg viewBox="0 0 20 20"><rect x="3" y="3" width="14" height="14" fill="none" stroke="#cbd5e1" stroke-dasharray="2 2"/><path d="M17 3v14" stroke="currentColor" stroke-width="2.2"/></svg><span>右</span></button>
                  <button type="button" class="bp-edge" data-bedge="outer" title="外枠"><svg viewBox="0 0 20 20"><rect x="3" y="3" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"/></svg><span>外枠</span></button>
                  <button type="button" class="bp-edge" data-bedge="all" title="格子（すべて）"><svg viewBox="0 0 20 20"><rect x="3" y="3" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M10 3v14M3 10h14" stroke="currentColor" stroke-width="1.5"/></svg><span>格子</span></button>
                  <button type="button" class="bp-edge bp-edge-clear" data-bedge="clear" title="選択セルの個別罫線をリセット"><span>リセット</span></button>
                </div>
              </div>
              <div class="bp-section">
                <div class="bp-label">表全体プリセット</div>
                <div class="bp-presets">
                  <button type="button" class="bp-preset" data-bpreset="academic">論文標準</button>
                  <button type="button" class="bp-preset" data-bpreset="grid">格子表</button>
                  <button type="button" class="bp-preset" data-bpreset="none">罫線なし</button>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div id="table-sheet-wrap" class="sheet-wrap"></div>
        <div class="sheet-hint">ダブルクリックや直接入力で編集 · ドラッグや Shift+クリックで範囲選択 · 右クリックメニュー / Ctrl+C・V（TSV/表貼り付け）・Z（元に戻す）対応</div>
      </div>
      <div id="circuit-view" class="editor-view" role="tabpanel" aria-labelledby="etab-circuit" hidden>
        <div class="circuit-header-bar">
          <div class="circuit-header-left">
            <span id="circuit-filename" class="circuit-filename">未保存の回路図</span>
            <button id="circuit-new" class="quiet" title="新しい回路図を作成">+ 新規回路</button>
          </div>
          <div class="circuit-header-actions">
            <button id="circuit-save" class="primary" title=".ctkz ファイルとして保存">保存 (.ctkz)</button>
            <button id="circuit-insert" class="quiet" title="原稿のカーソル位置に挿入">本文に挿入</button>
          </div>
        </div>
        <iframe id="circuit-frame" class="circuit-frame" src="./circuit-designer.html" title="回路図エディタ"></iframe>
      </div>
    </section>
    <div class="resizer" data-resize="preview" role="separator" aria-orientation="vertical" aria-label="エディタとプレビューの幅を変更"></div>
    <section class="preview-panel panel" aria-label="組版プレビュー">
      <div class="panel-heading">
        <div class="panel-title">${icon('eye')}<span>組版プレビュー</span></div>
        <div class="template-controls">
          <select id="template-select" class="template-select" aria-label="テンプレートを選択"></select>
          <button id="load-template" class="quiet" title="テンプレート (.json) を読み込む">読込</button>
          <a class="quiet" href="./template-maker.html" target="_blank" rel="noopener noreferrer" title="テンプレートメーカーを別ページで開く">作成</a>
        </div>
        <button id="scroll-sync-toggle" class="quiet sync-toggle-btn" aria-pressed="true" title="エディタとプレビューのスクロール同期を切替"><span class="sync-dot" aria-hidden="true"></span><span>同期: ON</span></button>
        <div class="page-meta"><span class="paper-size">A4</span><span id="page-count"></span></div>
      </div>
      <div id="preview" tabindex="0" aria-label="A4 プレビュー"></div>
    </section>
    <div class="mobile-modes" aria-label="表示切替"><button data-mode="source" aria-pressed="true">${icon('code')} 原稿</button><button data-mode="preview" aria-pressed="false">${icon('eye')} プレビュー</button></div>
    <div id="welcome-overlay" class="welcome-overlay" role="region" aria-label="開始画面">
      <div class="welcome-card">
        <img class="welcome-logo" src="${logoUrl}" alt="ReportDown Studio">
        <p class="welcome-desc">作業するフォルダーを開いて、原稿の作成や編集を始めましょう。<br>フォルダー内に <code>.rd</code> ファイルがない場合は <code>Report.rd</code> を自動作成します。</p>
        <div class="welcome-actions">
          <button id="welcome-open-folder" class="primary">${icon('folder')}<span>フォルダーを開く…</span></button>
          <button id="welcome-load-example" class="quiet">${icon('logo')}<span>サンプルを開く</span></button>
        </div>
      </div>
    </div>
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
  <div id="asset-context-menu" class="context-menu" hidden>
    <button id="asset-insert-new">図を新規挿入</button>
    <button id="asset-insert-inverted">色を反転して挿入</button>
    <button id="asset-duplicate" hidden>複製</button>
    <button id="asset-rename">名前を変更</button>
  </div>
  <dialog id="rd-picker-dialog" aria-labelledby="rd-picker-title">
    <div class="github-heading"><h2 id="rd-picker-title">編集する原稿を選択</h2><button id="rd-picker-close" class="quiet">閉じる</button></div>
    <p class="muted">フォルダー内に複数の原稿ファイルがあります。開くファイルを選んでください。</p>
    <div id="rd-picker-list" class="rd-picker-list"></div>
  </dialog>
  <input type="file" id="document-input" accept=".rd,.md,.reportdown,.txt,text/plain" hidden>
  <input type="file" id="folder-input" webkitdirectory multiple hidden>
  <input type="file" id="image-input" accept="image/*" hidden>
  <input type="file" id="template-input" accept=".json,application/json" hidden>
  <div class="staging" id="staging" aria-hidden="true" inert></div>`;

const byId = (id) => document.getElementById(id);
const preview = byId('preview');
const staging = byId('staging');
const workspace = document.querySelector('.workspace');
const storageKey = 'reportdown.studio.draft.v1';
const templateStorageKey = 'reportdown.studio.templates.v1';
let activeTemplateId = 'default';
let customTemplates = [];
try {
  const savedTemplates = JSON.parse(localStorage.getItem(templateStorageKey) || 'null');
  if (savedTemplates && typeof savedTemplates === 'object') {
    if (Array.isArray(savedTemplates.customTemplates)) {
      customTemplates = savedTemplates.customTemplates.map((item) => parseTemplateDefinition(item));
    }
    if (typeof savedTemplates.activeTemplateId === 'string') {
      activeTemplateId = savedTemplates.activeTemplateId;
    }
  }
} catch {}
const saveTemplateState = () => {
  try {
    localStorage.setItem(templateStorageKey, JSON.stringify({
      activeTemplateId,
      customTemplates: customTemplates.map(({ id, name, description, css, replaceDefaultCss, cover }) => ({
        id,
        name,
        description,
        css,
        replaceDefaultCss: Boolean(replaceDefaultCss),
        cover: cover ? { fields: cover.fields, template: cover.template } : null,
      })),
    }));
  } catch {}
};
const assets = new Map();
const assetHandles = new Map();
const assetSignatures = new Map();
const circuitTexts = new Map();
const circuitHandles = new Map();
const circuitSvgCache = new Map();
const collapsedFolders = new Set();
let activeCircuitKey = null;
let circuitWorkerFrame = null;
let circuitRenderQueue = Promise.resolve();
let currentDir = '';
let activeDirHandle = null;
let folderObserver = null;
let folderSyncTimer = null;
let syncingFolder = false;

const isCircuitFile = (name) => /\.ctkz$/iu.test(name ?? '');
const circuitPlaceholderSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 90" width="160" height="90"><rect width="160" height="90" fill="#f7f9fc" rx="6"/><path d="M16 45h30l8-18 14 36 14-36 14 36 8-18h40" fill="none" stroke="#294fc7" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function makeSvgBlobUrl(svg) {
  return URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
}

async function waitCircuitBridge(frame) {
  if (!frame) return null;
  if (!frame.contentWindow?.circuitBridge) {
    await new Promise((resolve) => {
      const onLoad = () => {
        frame.removeEventListener('load', onLoad);
        resolve();
      };
      frame.addEventListener('load', onLoad);
      if (frame.contentDocument?.readyState === 'complete' && frame.contentWindow?.circuitBridge) {
        frame.removeEventListener('load', onLoad);
        resolve();
      }
    });
  }
  const bridge = frame.contentWindow?.circuitBridge;
  if (bridge) await bridge.whenReady();
  return bridge ?? null;
}

function getCircuitWorkerFrame() {
  if (circuitWorkerFrame) return circuitWorkerFrame;
  const frame = document.createElement('iframe');
  frame.id = 'circuit-worker-frame';
  frame.src = './circuit-designer.html';
  frame.title = '回路図 SVG 変換ワーカー';
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.style.cssText = 'position:fixed;left:-9999px;top:-9999px;width:640px;height:480px;opacity:0;pointer-events:none;border:0;';
  document.body.append(frame);
  circuitWorkerFrame = frame;
  return frame;
}

function renderCircuitSvg(jsonText) {
  if (circuitSvgCache.has(jsonText)) return Promise.resolve(circuitSvgCache.get(jsonText));
  const task = circuitRenderQueue.then(async () => {
    if (circuitSvgCache.has(jsonText)) return circuitSvgCache.get(jsonText);
    try {
      const bridge = await waitCircuitBridge(getCircuitWorkerFrame());
      if (!bridge) return circuitPlaceholderSvg;
      bridge.loadJson(jsonText);
      const svg = bridge.exportSvg() || circuitPlaceholderSvg;
      circuitSvgCache.set(jsonText, svg);
      return svg;
    } catch {
      return circuitPlaceholderSvg;
    }
  });
  circuitRenderQueue = task.then(() => {}, () => {});
  return task;
}

function registerCircuitAsset(key, jsonText, handle = null, precomputedSvg = null) {
  circuitTexts.set(key, jsonText);
  if (handle) circuitHandles.set(key, handle);
  const initialSvg = precomputedSvg ?? circuitSvgCache.get(jsonText) ?? circuitPlaceholderSvg;
  if (precomputedSvg) circuitSvgCache.set(jsonText, precomputedSvg);
  if (assets.has(key)) URL.revokeObjectURL(assets.get(key));
  assets.set(key, makeSvgBlobUrl(initialSvg));
  if (!precomputedSvg && !circuitSvgCache.has(jsonText)) {
    void renderCircuitSvg(jsonText).then((svg) => {
      if (circuitTexts.get(key) !== jsonText) return;
      if (assets.has(key)) URL.revokeObjectURL(assets.get(key));
      assets.set(key, makeSvgBlobUrl(svg));
      refresh(false, true);
    });
  }
}
let fileName = '';
let initial = '';
let githubBinding = null;
let localBinding = null;
let fileBusy = false;
let documentRevision = 0;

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
let tableFoldCache = { source: null, ranges: [] };
function getTableRangesForState(state) {
  const source = state.doc.toString();
  if (tableFoldCache.source === source) return tableFoldCache.ranges;
  const doc = model && model.source === source ? model : parseReport(source);
  const ranges = getTableFoldRanges(doc, state.doc);
  tableFoldCache = { source, ranges };
  return ranges;
}

const tableFoldService = foldService.of((state, _lineStart, lineEnd) => {
  const found = getTableRangesForState(state).find((r) => r.from === lineEnd);
  return found ? { from: found.from, to: found.to } : null;
});

const tableFoldConfig = Prec.high(codeFolding({
  preparePlaceholder(state, range) {
    const found = getTableRangesForState(state).find((r) => r.from === range.from && r.to === range.to);
    return found ? formatTableFoldLabel(found) : null;
  },
  placeholderDOM(_cmView, onclick, prepared) {
    const el = document.createElement('span');
    if (typeof prepared === 'string' && prepared) {
      el.className = 'cm-foldPlaceholder rd-table-fold-pill';
      el.textContent = prepared;
      el.title = 'クリックで表を展開';
    } else {
      el.className = 'cm-foldPlaceholder';
      el.textContent = '…';
      el.title = 'クリックで展開';
    }
    el.addEventListener('click', onclick);
    return el;
  },
}));

const editorExtensions = [
  tableFoldConfig, basicSetup, markdown(), tableFoldService, EditorView.lineWrapping, referenceField,
  EditorView.contentAttributes.of({ 'aria-label': 'ReportDown 原稿', spellcheck: 'false' }),
  Prec.highest(keymap.of([
    { key: 'ArrowDown', run: () => moveReferenceSuggest(1) },
    { key: 'ArrowUp', run: () => moveReferenceSuggest(-1) },
    { key: 'Escape', run: () => closeReferenceSuggest() },
    { key: 'Tab', run: () => acceptReferenceSuggest() || completeAtCursor() },
    { key: 'Enter', run: () => acceptReferenceSuggest() || completeAtCursor() },
    { key: 'Mod-s', run: () => { saveFile(); return true; } },
    { key: 'Mod-Shift-s', run: () => { saveFile(true); return true; } },
  ])),
  EditorView.domEventHandlers({
    blur: () => {
      closeReferenceSuggest();
      if (!view.composing) queueRefresh(true);
    },
    compositionstart: () => { clearTimeout(timer); },
    compositionend: () => {
      queueRefresh();
      updateReferenceSuggest();
    },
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
    paste: (event) => {
      const items = [...(event.clipboardData?.items ?? [])];
      const files = items
        .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
        .map((item) => item.getAsFile())
        .filter(Boolean);
      if (!files.length) return;
      event.preventDefault();
      event.stopPropagation();
      void handlePastedImages(files);
    },
  }),
  EditorView.updateListener.of((update) => {
    if (update.selectionSet || update.docChanged) {
      showCaret(update.state);
      scrollSync.cursor();
      if (!update.view.composing) updateReferenceSuggest();
    }
    if (internal || (!update.docChanged && !update.selectionSet)) return;
    if (update.docChanged) {
      pending = pending.compose(update.changes);
      skipAutomation = update.transactions.some((transaction) => transaction.isUserEvent('undo') || transaction.isUserEvent('redo'));
      saveDraft();
      scheduleAutoSave();
    }
    const needsBinding = update.state.selection.main.empty && model.references.some(({ type }) => type === 'rd_number');
    if (!update.view.composing && (update.docChanged || !pending.empty || needsBinding)) queueRefresh();
  }),
];
const view = new EditorView({
  state: EditorState.create({ doc: model.source, extensions: editorExtensions }),
  parent: byId('editor'),
});

function foldAllTables(doc = model) {
  const ranges = getTableFoldRanges(doc, view.state.doc);
  if (!ranges.length) return;
  tableFoldCache = { source: view.state.doc.toString(), ranges };
  view.dispatch({ effects: ranges.map((r) => foldEffect.of({ from: r.from, to: r.to })) });
}

const scrollSyncStorageKey = 'reportdown.scrollSync';
let scrollSyncEnabled = (() => {
  try { return localStorage.getItem(scrollSyncStorageKey) !== 'false'; } catch { return true; }
})();

function updateScrollSyncButton() {
  const button = byId('scroll-sync-toggle');
  if (!button) return;
  button.setAttribute('aria-pressed', String(scrollSyncEnabled));
  const label = button.querySelector('span:last-child');
  if (label) label.textContent = scrollSyncEnabled ? '同期: ON' : '同期: OFF';
}

const scrollSync = connectScroll(view, preview, () => previewModel === model && pending.empty, () => scrollSyncEnabled);

function showCaret(state) {
  const position = state.selection.main.head;
  const line = state.doc.lineAt(position);
  byId('caret').textContent = `行 ${line.number} · 列 ${position - line.from + 1}`;
}

const autoSaveStorageKey = 'reportdown.autoSave';
let autoSaveEnabled = (() => {
  try { return localStorage.getItem(autoSaveStorageKey) === 'true'; } catch { return false; }
})();
let autoSaveTimer = 0;
let lastSavedLocalSource = null;

function formatSaveTime(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function updateAutoSaveButton() {
  const button = byId('auto-save-toggle');
  if (!button) return;
  button.setAttribute('aria-pressed', String(autoSaveEnabled));
  const label = button.querySelector('span:last-child');
  if (label) label.textContent = autoSaveEnabled ? '自動保存: ON' : '自動保存: OFF';
}

function scheduleAutoSave(delay = 1500) {
  clearTimeout(autoSaveTimer);
  if (!autoSaveEnabled || !localBinding) return;
  autoSaveTimer = window.setTimeout(() => { void runAutoSave(); }, delay);
}

async function runAutoSave() {
  clearTimeout(autoSaveTimer);
  if (!autoSaveEnabled || !localBinding) return;
  if (fileBusy || view.composing) {
    scheduleAutoSave(800);
    return;
  }
  const source = view.state.doc.toString();
  if (source === lastSavedLocalSource) return;
  fileBusy = true;
  const revision = documentRevision;
  const binding = localBinding;
  try {
    const perm = typeof binding.handle?.queryPermission === 'function'
      ? await binding.handle.queryPermission({ mode: 'readwrite' })
      : 'granted';
    if (perm !== 'granted') {
      if (revision === documentRevision) {
        byId('save-status').textContent = '自動保存には一度 Ctrl+S で保存を許可してください';
      }
      return;
    }
    if (revision !== documentRevision) return;
    const saved = await writeLocalFile(binding.handle, source, binding.original);
    if (revision !== documentRevision) return;
    localBinding = saved;
    lastSavedLocalSource = source;
    fileName = binding.handle.name;
    saveDraft(true);
    const upToDate = view.state.doc.toString() === source;
    byId('save-status').textContent = upToDate
      ? `自動保存済み (${formatSaveTime()})`
      : '自動保存後に原稿が変更されました';
    if (!upToDate) scheduleAutoSave(1000);
  } catch (error) {
    if (error.name !== 'AbortError' && revision === documentRevision) {
      byId('save-status').textContent = error.name === 'Error'
        ? `自動保存を中断: ${error.message}`
        : '自動保存に失敗しました';
    }
  } finally {
    fileBusy = false;
  }
}

function saveDraft(silent = false) {
  byId('filename').textContent = fileName;
  try {
    localStorage.setItem(storageKey, JSON.stringify({ fileName, source: view.state.doc.toString(), github: githubBinding }));
    if (!silent) {
      byId('save-status').textContent = autoSaveEnabled && localBinding
        ? '自動保存待機中…（下書き保存済み）'
        : '下書きをこのブラウザーに保存済み';
    }
  } catch {
    if (!silent) byId('save-status').textContent = '下書きの自動保存が利用できません';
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
      const refWidgets = latest.references.filter(({ meta }) => meta.target).map(({ from, to, meta }) => ({
        from,
        end: latest.source[to] === ' ' ? to + 1 : to,
        label: meta.target.label,
        raw: meta.raw,
      }));
      const citeWidgets = (latest.citationRefs ?? [])
        .filter(({ meta }) => meta.entries?.length && meta.entries.every(Boolean))
        .map(({ from, to, meta }) => ({
          from,
          end: latest.source[to] === ' ' ? to + 1 : to,
          label: `(${meta.entries.map((entry) => entry.number).join(', ')})`,
          raw: meta.raw,
        }));
      const widgets = [...refWidgets, ...citeWidgets]
        .sort((a, b) => a.from - b.from)
        .map(({ from, end, label, raw }) => Decoration.replace({ widget: new ReferenceWidget(label, raw) }).range(from, end));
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

function imageExtension(file) {
  const fromName = /\.([a-z0-9]+)$/iu.exec(file.name ?? '')?.[1]?.toLowerCase();
  if (fromName && ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'bmp', 'avif'].includes(fromName)) return fromName;
  const map = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg', 'image/bmp': 'bmp', 'image/avif': 'avif' };
  return map[file.type] ?? 'png';
}

function uniqueAssetName(file) {
  const ext = imageExtension(file);
  const rawBase = file.name && !/^(?:image|blob)(?:\.[a-z0-9]+)?$/iu.test(file.name)
    ? file.name.replace(/\.[^.]+$/, '')
    : (() => {
      const now = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      return `pasted-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    })();
  let candidate = `${rawBase}.${ext}`;
  let suffix = 2;
  while (assets.has(currentDir + candidate)) {
    candidate = `${rawBase}-${suffix++}.${ext}`;
  }
  return candidate;
}

async function resolveCurrentDirHandle() {
  if (!activeDirHandle) return null;
  let dir = activeDirHandle;
  for (const part of currentDir.split('/').filter(Boolean)) {
    dir = await dir.getDirectoryHandle(part, { create: true });
  }
  return dir;
}

async function handlePastedImages(files) {
  const blocks = [];
  let savedToFolder = false;
  let targetDir = null;
  if (activeDirHandle) {
    try { targetDir = await resolveCurrentDirHandle(); }
    catch { targetDir = null; }
  }
  for (const file of files) {
    const name = uniqueAssetName(file);
    const key = currentDir + name;
    let savedSig = `${file.size}:${file.lastModified}`;
    if (targetDir) {
      try {
        const handle = await targetDir.getFileHandle(name, { create: true });
        const writable = await handle.createWritable();
        await writable.write(file);
        await writable.close();
        const savedFile = await handle.getFile();
        savedSig = `${savedFile.size}:${savedFile.lastModified}`;
        savedToFolder = true;
      } catch { /* Fall back to in-memory object URL if folder is read-only. */ }
    }
    if (assets.has(key)) URL.revokeObjectURL(assets.get(key));
    assets.set(key, URL.createObjectURL(file));
    assetSignatures.set(key, savedSig);
    blocks.push(figureMarkdownForAsset(key));
  }
  byId('asset-status').textContent = `${assets.size} 件の画像を読み込み済み`;
  insertBlock(blocks.join('\n\n'));
  refresh(false, true);
  if (savedToFolder) {
    byId('save-status').textContent = `画像をフォルダーに保存して挿入しました（${files.length} 件）`;
  }
}

window.addEventListener('dragover', (event) => {
  const types = event.dataTransfer?.types;
  if (!types || !types.includes('Files') || types.includes('application/x-reportdown-asset')) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'copy';
}, true);

window.addEventListener('drop', (event) => {
  const types = event.dataTransfer?.types;
  if (types?.includes('application/x-reportdown-asset')) return;
  const files = [...(event.dataTransfer?.files ?? [])].filter((file) => isImageFile(file, file.name));
  if (!files.length) return;
  event.preventDefault();
  event.stopPropagation();
  void handlePastedImages(files);
}, true);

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

  const toolbar = document.createElement('div');
  toolbar.className = 'figures-toolbar';
  const newCircuitBtn = document.createElement('button');
  newCircuitBtn.type = 'button';
  newCircuitBtn.textContent = '+ 新規回路図 (.ctkz)';
  newCircuitBtn.addEventListener('click', () => {
    void createNewCircuitAsset();
  });
  toolbar.append(newCircuitBtn);
  container.append(toolbar);

  if (!assets.size) {
    const empty = document.createElement('p');
    empty.textContent = 'ヘッダーの「開く」からフォルダーを開くと、フォルダー内の画像や .ctkz が表示されます。';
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
      const isCircuit = isCircuitFile(file.name);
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
      const nameRow = document.createElement('div');
      nameRow.className = 'asset-name-row';
      const nameEl = document.createElement('div');
      nameEl.className = 'asset-name';
      nameEl.textContent = file.name;
      nameRow.append(nameEl);
      if (isCircuit) {
        const badge = document.createElement('span');
        badge.className = 'asset-badge';
        badge.textContent = 'CTKZ';
        nameRow.append(badge);
      }
      meta.append(nameRow);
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
        if (isCircuit) {
          void openCircuitAsset(file.key);
        } else {
          openLightbox(file.url, file.key, captionText);
        }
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
  refreshTableList(doc);
  const html = renderReport(doc, { resolveImage, sourceLines: true, template: activeTemplateId, customTemplates });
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

const refSuggestEl = document.createElement('div');
refSuggestEl.id = 'ref-suggest';
refSuggestEl.className = 'ref-suggest';
refSuggestEl.setAttribute('role', 'listbox');
refSuggestEl.hidden = true;
document.body.append(refSuggestEl);

let refSuggest = null;

function describeTargetTitle(target) {
  if (target.caption) return target.caption;
  if (target.kind === 'eq' && target.content) {
    return target.content.replace(/\s+/g, ' ').trim();
  }
  return target.id || target.label;
}

function positionReferenceSuggest(pos) {
  const coords = view.coordsAtPos(pos);
  if (!coords) {
    closeReferenceSuggest();
    return;
  }
  const margin = 8;
  refSuggestEl.style.left = `${margin}px`;
  refSuggestEl.style.top = `${coords.bottom + 4}px`;
  refSuggestEl.style.bottom = 'auto';
  const rect = refSuggestEl.getBoundingClientRect();
  const maxLeft = Math.max(margin, window.innerWidth - rect.width - margin);
  const left = Math.min(Math.max(margin, coords.left), maxLeft);
  refSuggestEl.style.left = `${left}px`;
  if (coords.bottom + 4 + rect.height > window.innerHeight - margin && coords.top - 4 - rect.height >= margin) {
    refSuggestEl.style.top = `${coords.top - 4 - rect.height}px`;
  }
}

function renderReferenceSuggest() {
  if (!refSuggest) {
    refSuggestEl.hidden = true;
    refSuggestEl.replaceChildren();
    return;
  }
  const { items, activeIndex, from } = refSuggest;
  if (!items.length) {
    const empty = document.createElement('div');
    empty.className = 'ref-suggest-empty';
    empty.textContent = '一致する参照候補がありません';
    refSuggestEl.replaceChildren(empty);
  } else {
    const buttons = items.map((target, index) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `ref-suggest-item${index === activeIndex ? ' is-active' : ''}`;
      btn.setAttribute('role', 'option');
      btn.setAttribute('aria-selected', String(index === activeIndex));

      const badge = document.createElement('span');
      badge.className = 'ref-suggest-badge';
      badge.textContent = target.label;

      const title = document.createElement('span');
      title.className = 'ref-suggest-title';
      title.textContent = describeTargetTitle(target);

      const meta = document.createElement('span');
      meta.className = 'ref-suggest-meta';
      meta.textContent = target.id ? `#${target.id}` : `行 ${target.line}`;

      btn.append(badge, title, meta);
      btn.addEventListener('mousedown', (event) => {
        event.preventDefault();
        if (!refSuggest) return;
        refSuggest.activeIndex = index;
        acceptReferenceSuggest();
      });
      return btn;
    });
    refSuggestEl.replaceChildren(...buttons);
    const activeEl = buttons[activeIndex];
    if (activeEl) activeEl.scrollIntoView({ block: 'nearest' });
  }
  refSuggestEl.hidden = false;
  positionReferenceSuggest(from);
}

function closeReferenceSuggest() {
  if (!refSuggest && refSuggestEl.hidden) return false;
  refSuggest = null;
  refSuggestEl.hidden = true;
  refSuggestEl.replaceChildren();
  return true;
}

function moveReferenceSuggest(delta) {
  if (!refSuggest || !refSuggest.items.length) return false;
  const len = refSuggest.items.length;
  refSuggest.activeIndex = (refSuggest.activeIndex + delta + len) % len;
  renderReferenceSuggest();
  return true;
}

function acceptReferenceSuggest() {
  if (!refSuggest || !refSuggest.items.length) return false;
  const target = refSuggest.items[refSuggest.activeIndex];
  const { from, to } = refSuggest;
  const doc = parseReport(view.state.doc.toString());
  const allTargets = collectReferenceTargets(doc);
  const resolvedTarget = allTargets.find((t) =>
    t.kind === target.kind && t.number === target.number && t.line === target.line
  ) ?? target;
  const edit = insertReference(doc, resolvedTarget, from, to);
  closeReferenceSuggest();
  if (!edit) return false;
  if (doc.source[to] !== ' ') {
    const refChange = edit.changes[edit.changes.length - 1];
    refChange.insert += ' ';
    edit.selection.anchor += 1;
  }
  view.dispatch(edit);
  view.focus();
  return true;
}

function updateReferenceSuggest() {
  const sel = view.state.selection.main;
  if (!sel.empty || !view.hasFocus) {
    closeReferenceSuggest();
    return;
  }
  const head = sel.head;
  const line = view.state.doc.lineAt(head);
  const before = line.text.slice(0, head - line.from);
  const query = findReferenceQuery(before, line.from);
  if (!query) {
    closeReferenceSuggest();
    return;
  }
  const doc = parseReport(view.state.doc.toString());
  if (
    doc.references.some((ref) => ref.to === head && ref.meta.target)
    || (doc.citationRefs ?? []).some((ref) => ref.to === head && ref.meta.entries?.length && ref.meta.entries.every(Boolean))
  ) {
    closeReferenceSuggest();
    return;
  }
  const allTargets = collectReferenceTargets(doc);
  const items = filterReferenceTargets(allTargets, query);
  if (!items.length && !allTargets.length) {
    closeReferenceSuggest();
    return;
  }
  const prevTarget = refSuggest?.items?.[refSuggest.activeIndex];
  const prevIndex = prevTarget ? items.findIndex((t) => t.kind === prevTarget.kind && t.number === prevTarget.number && t.line === prevTarget.line) : -1;
  refSuggest = {
    from: query.from,
    to: head,
    items,
    activeIndex: prevIndex >= 0 ? prevIndex : 0,
  };
  renderReferenceSuggest();
}

function replaceDocument(source, name, binding = null, local = null, dir = '') {
  byId('welcome-overlay').hidden = true;
  documentRevision++;
  internal = true;
  const doc = parseReport(source);
  view.setState(EditorState.create({ doc: doc.source, extensions: editorExtensions }));
  internal = false;
  model = doc;
  foldAllTables(doc);
  pending = ChangeSet.empty(doc.source.length);
  skipAutomation = false;
  fileName = name;
  currentDir = dir;
  githubBinding = binding;
  localBinding = local;
  clearTimeout(autoSaveTimer);
  lastSavedLocalSource = local ? doc.source : null;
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
  clearTimeout(autoSaveTimer);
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
    lastSavedLocalSource = source;
    fileName = handle.name;
    saveDraft(true);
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

async function syncFolderImages() {
  if (!activeDirHandle || syncingFolder) return;
  syncingFolder = true;
  try {
    const entries = await collectDirectoryEntries(activeDirHandle);
    const seen = new Set();
    let changed = false;
    for (const entry of entries) {
      const isCircuit = isCircuitFile(entry.key);
      if (!isImageFile(null, entry.key) && !isCircuit) continue;
      seen.add(entry.key);
      const file = await entry.handle.getFile();
      const sig = `${file.size}:${file.lastModified}`;
      if (assetSignatures.get(entry.key) !== sig) {
        if (isCircuit) {
          const text = await file.text();
          registerCircuitAsset(entry.key, text, entry.handle);
        } else {
          if (assets.has(entry.key)) URL.revokeObjectURL(assets.get(entry.key));
          assets.set(entry.key, URL.createObjectURL(file));
          assetHandles.set(entry.key, entry.handle);
        }
        assetSignatures.set(entry.key, sig);
        changed = true;
      }
    }
    for (const key of [...assets.keys()]) {
      if (!seen.has(key)) {
        URL.revokeObjectURL(assets.get(key));
        assets.delete(key);
        assetHandles.delete(key);
        assetSignatures.delete(key);
        circuitTexts.delete(key);
        circuitHandles.delete(key);
        changed = true;
      }
    }
    if (changed) {
      byId('asset-status').textContent = `${assets.size} 件の素材を読み込み済み`;
      refresh(false, true);
    }
  } catch { /* Folder may have been moved or permission revoked. */ }
  finally {
    syncingFolder = false;
  }
}

function startFolderWatch(dirHandle) {
  if (folderObserver) {
    try { folderObserver.disconnect(); } catch { /* Ignore observer cleanup errors. */ }
    folderObserver = null;
  }
  clearInterval(folderSyncTimer);
  folderSyncTimer = null;
  if (!dirHandle) return;
  if (typeof window.FileSystemObserver === 'function') {
    try {
      folderObserver = new window.FileSystemObserver(() => void syncFolderImages());
      void folderObserver.observe(dirHandle, { recursive: true }).catch(() => {});
    } catch { folderObserver = null; }
  }
  folderSyncTimer = setInterval(() => {
    if (!document.hidden) void syncFolderImages();
  }, 3000);
}

window.addEventListener('focus', () => void syncFolderImages());
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) void syncFolderImages();
});

async function openFolderEntries(entries, dirHandle = null) {
  activeDirHandle = dirHandle;
  for (const url of assets.values()) URL.revokeObjectURL(url);
  assets.clear();
  assetHandles.clear();
  assetSignatures.clear();
  circuitTexts.clear();
  circuitHandles.clear();
  activeCircuitKey = null;
  updateCircuitHeader();
  collapsedFolders.clear();

  for (const entry of entries) {
    const isCircuit = isCircuitFile(entry.key);
    const file = entry.file ?? (isImageFile(null, entry.key) || isCircuit ? await entry.handle.getFile() : null);
    if (!file) continue;
    if (isCircuit) {
      const text = await file.text();
      registerCircuitAsset(entry.key, text, entry.handle ?? null);
      assetSignatures.set(entry.key, `${file.size}:${file.lastModified}`);
    } else if (isImageFile(file, entry.key)) {
      assets.set(entry.key, URL.createObjectURL(file));
      if (entry.handle) assetHandles.set(entry.key, entry.handle);
      assetSignatures.set(entry.key, `${file.size}:${file.lastModified}`);
    }
  }
  byId('asset-status').textContent = `${assets.size} 件の素材を読み込み済み`;
  startFolderWatch(dirHandle);

  const rdEntries = entries.filter((entry) => /\.rd$/iu.test(entry.key)).sort((a, b) => a.key.localeCompare(b.key, 'ja'));

  if (!rdEntries.length) {
    const template = '# タイトル\n\n';
    let binding = null;
    if (dirHandle) {
      try {
        const newHandle = await dirHandle.getFileHandle('Report.rd', { create: true });
        binding = await writeLocalFile(newHandle, template);
      } catch { /* Fall back to unsaved buffer if folder is read-only. */ }
    }
    replaceDocument(template, 'Report.rd', null, binding, '');
    byId('save-status').textContent = binding ? 'Report.rd を新規作成しました' : 'Report.rd を新規作成しました（フォルダー内の画像を読み込み済み）';
    return;
  }

  if (rdEntries.length === 1) {
    await openSelectedRdEntry(rdEntries[0]);
    return;
  }

  refresh(false, true);
  rdPickerList.replaceChildren();
  for (const entry of rdEntries) {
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

async function pickAndOpenFolder() {
  if (fileBusy) return;
  if (!pickerAvailable('showDirectoryPicker')) {
    byId('folder-input').click();
    return;
  }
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
    await openFolderEntries(entries, dirHandle);
  } catch (error) {
    if (error.name === 'SecurityError') byId('folder-input').click();
    else if (error.name !== 'AbortError') byId('save-status').textContent = 'フォルダーを開けませんでした';
  } finally {
    fileBusy = false;
  }
}

byId('new-file').onclick = async () => {
  if (fileBusy) return;
  if (byId('welcome-overlay').hidden) {
    await saveFile();
  }
  await pickAndOpenFolder();
};
byId('load-example').onclick = () => replaceDocument(example, '実験レポート.rd');
byId('welcome-open-folder').onclick = () => pickAndOpenFolder();
byId('welcome-load-example').onclick = () => replaceDocument(example, '実験レポート.rd');
byId('open-file').onclick = () => pickAndOpenFolder();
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
const assetDuplicateButton = byId('asset-duplicate');
let contextAssetKey = null;
function openAssetContextMenu(x, y, key) {
  contextAssetKey = key;
  assetDuplicateButton.hidden = !isCircuitFile(key);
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
byId('asset-insert-inverted').onclick = () => {
  const key = contextAssetKey;
  closeAssetContextMenu();
  if (key) insertBlock(`${figureMarkdownForAsset(key)} {invert}`);
};

function splitAssetKey(key) {
  const slash = key.lastIndexOf('/');
  return {
    dir: slash === -1 ? '' : key.slice(0, slash + 1),
    base: slash === -1 ? key : key.slice(slash + 1),
  };
}

async function resolveDirHandleForPath(dirPath) {
  if (!activeDirHandle) return null;
  let dir = activeDirHandle;
  for (const part of dirPath.split('/').filter(Boolean)) {
    dir = await dir.getDirectoryHandle(part);
  }
  return dir;
}

function replaceAssetReferencesInDoc(oldKey, newKey) {
  const text = view.state.doc.toString();
  const escaped = oldKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`(!\\[[^\\]]*\\]\\()(\\.\\/)?${escaped}(\\))`, 'g');
  const updated = text.replace(pattern, (_, prefix, _dotSlash, suffix) => `${prefix}${newKey}${suffix}`);
  if (updated !== text) {
    view.dispatch({ changes: { from: 0, to: text.length, insert: updated } });
  }
}

async function duplicateCircuitAsset(key) {
  if (!isCircuitFile(key)) return;
  const { dir, base } = splitAssetKey(key);
  const stem = base.replace(/\.ctkz$/iu, '');
  let index = 1;
  let candidate = `${dir}${stem}-copy.ctkz`;
  while (assets.has(candidate) || circuitTexts.has(candidate)) {
    index += 1;
    candidate = `${dir}${stem}-copy-${index}.ctkz`;
  }
  const jsonText = circuitTexts.get(key) ?? '';
  const svgText = circuitSvgCache.get(jsonText) ?? await renderCircuitSvg(jsonText);
  let handle = null;
  if (activeDirHandle) {
    try {
      const targetDir = await resolveDirHandleForPath(dir);
      const newBase = splitAssetKey(candidate).base;
      handle = await targetDir.getFileHandle(newBase, { create: true });
      const saved = await writeLocalFile(handle, jsonText);
      const file = await saved.handle.getFile();
      assetSignatures.set(candidate, `${file.size}:${file.lastModified}`);
      handle = saved.handle;
    } catch {
      handle = null;
    }
  }
  registerCircuitAsset(candidate, jsonText, handle, svgText);
  byId('asset-status').textContent = `${assets.size} 件の素材を読み込み済み`;
  byId('save-status').textContent = `${candidate} に複製しました`;
  refresh(false, true);
}

async function renameAsset(oldKey) {
  if (!assets.has(oldKey)) return;
  const { dir, base } = splitAssetKey(oldKey);
  const isCircuit = isCircuitFile(oldKey);
  const input = window.prompt('新しいファイル名を入力してください', base);
  if (input === null) return;
  let nextBase = input.trim().replace(/[\\/]/g, '');
  if (!nextBase || nextBase === '.' || nextBase === '..') return;
  if (isCircuit && !/\.ctkz$/iu.test(nextBase)) nextBase += '.ctkz';
  const newKey = `${dir}${nextBase}`;
  if (newKey === oldKey) return;
  if (assets.has(newKey) || circuitTexts.has(newKey)) {
    window.alert(`「${newKey}」はすでに存在します。別の名前を指定してください。`);
    return;
  }

  let newHandle = null;
  if (activeDirHandle) {
    try {
      const targetDir = await resolveDirHandleForPath(dir);
      if (isCircuit) {
        const jsonText = circuitTexts.get(oldKey) ?? '';
        newHandle = await targetDir.getFileHandle(nextBase, { create: true });
        const saved = await writeLocalFile(newHandle, jsonText);
        newHandle = saved.handle;
        const file = await newHandle.getFile();
        assetSignatures.set(newKey, `${file.size}:${file.lastModified}`);
      } else {
        const oldHandle = assetHandles.get(oldKey);
        const blob = oldHandle ? await oldHandle.getFile() : await (await fetch(assets.get(oldKey))).blob();
        newHandle = await targetDir.getFileHandle(nextBase, { create: true });
        const saved = await writeLocalFile(newHandle, blob);
        newHandle = saved.handle;
        const file = await newHandle.getFile();
        assetSignatures.set(newKey, `${file.size}:${file.lastModified}`);
      }
      await targetDir.removeEntry(base).catch(() => {});
    } catch {
      newHandle = null;
    }
  }

  const oldUrl = assets.get(oldKey);
  assets.delete(oldKey);
  assets.set(newKey, oldUrl);

  if (assetSignatures.has(oldKey)) {
    if (!assetSignatures.has(newKey)) assetSignatures.set(newKey, assetSignatures.get(oldKey));
    assetSignatures.delete(oldKey);
  }
  if (assetHandles.has(oldKey) || newHandle) {
    assetHandles.delete(oldKey);
    if (newHandle) assetHandles.set(newKey, newHandle);
  }
  if (isCircuit) {
    const jsonText = circuitTexts.get(oldKey) ?? '';
    circuitTexts.delete(oldKey);
    circuitTexts.set(newKey, jsonText);
    circuitHandles.delete(oldKey);
    if (newHandle) circuitHandles.set(newKey, newHandle);
    if (activeCircuitKey === oldKey) {
      activeCircuitKey = newKey;
      updateCircuitHeader();
    }
  }

  replaceAssetReferencesInDoc(oldKey, newKey);
  byId('save-status').textContent = `${oldKey} を ${newKey} に変更しました`;
  refresh(false, true);
}

assetDuplicateButton.onclick = () => {
  const key = contextAssetKey;
  closeAssetContextMenu();
  if (key) void duplicateCircuitAsset(key);
};
byId('asset-rename').onclick = () => {
  const key = contextAssetKey;
  closeAssetContextMenu();
  if (key) void renameAsset(key);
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

let selectedTableIndex = 0;
let activeRow = 0;
let activeCol = 0;
let selStartR = 0;
let selStartC = 0;
let selEndR = 0;
let selEndC = 0;
let tableEditLock = false;
let activeSpreadsheetEl = null;
let activeWorksheet = null;
let suppressJssSync = false;
let tableColumnAlignment = [];

function getTableTokens(doc = model) {
  return doc.tokens.filter((token) => token.type === 'rd_table' && Array.isArray(token.map));
}

function colLabel(index) {
  let n = index;
  let label = '';
  do {
    label = String.fromCharCode(65 + (n % 26)) + label;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return label;
}

function escapePipeCell(value) {
  return String(value ?? '').replace(/\r?\n/g, ' ').replace(/(?<!\\)\|/g, '\\|').trim();
}

function escapeDelimitedCell(value, delimiter) {
  const text = String(value ?? '');
  const needsQuote = delimiter === '\t' ? /[\t"\r\n]/.test(text) : /[,"\r\n]/.test(text);
  return needsQuote ? `"${text.replace(/"/g, '""')}"` : text;
}

function buildGridFromToken(token) {
  const layoutRows = token.meta.rows || [];
  const numRows = Math.max(1, layoutRows.length);
  const numCols = Math.max(1, ...layoutRows.flatMap((row) => row.map((cell) => cell.column + cell.colspan)));
  const grid = Array.from({ length: numRows }, (_, r) => (
    Array.from({ length: numCols }, (_, c) => ({ anchor: true, r, c, text: '', rowspan: 1, colspan: 1, borders: null }))
  ));
  for (let r = 0; r < layoutRows.length; r++) {
    for (const cell of layoutRows[r]) {
      const c = cell.column;
      const rowspan = Math.max(1, Math.min(cell.rowspan ?? 1, numRows - r));
      const colspan = Math.max(1, Math.min(cell.colspan ?? 1, numCols - c));
      const borders = cell.borders ? { ...cell.borders } : null;
      grid[r][c] = { anchor: true, r, c, text: cell.text ?? '', rowspan, colspan, borders };
      for (let rr = r; rr < r + rowspan; rr++) {
        for (let cc = c; cc < c + colspan; cc++) {
          if (rr === r && cc === c) continue;
          grid[rr][cc] = { anchor: false, anchorR: r, anchorC: c };
        }
      }
    }
  }
  return grid;
}

function gridToRawRows(grid) {
  return grid.map((row) => {
    const cells = [];
    for (let c = 0; c < row.length; c++) {
      const cell = row[c];
      if (!cell.anchor) continue;
      const attrs = [];
      if (cell.rowspan > 1) attrs.push(`r=${cell.rowspan}`);
      if (cell.colspan > 1) attrs.push(`c=${cell.colspan}`);
      if (cell.borders) {
        const { t, b, l, r } = cell.borders;
        if (t && t === b && t === l && t === r) {
          attrs.push(`b=${t}`);
        } else {
          if (t) attrs.push(`bt=${t}`);
          if (b) attrs.push(`bb=${b}`);
          if (l) attrs.push(`bl=${l}`);
          if (r) attrs.push(`br=${r}`);
        }
      }
      const text = cell.text ?? '';
      cells.push(attrs.length ? (text ? `${text} {${attrs.join(' ')}}` : `{${attrs.join(' ')}}`) : text);
    }
    return cells;
  });
}

function cloneTableData(token) {
  const meta = token.meta;
  const grid = buildGridFromToken(token);
  const cols = grid[0].length;
  const alignment = Array.from({ length: cols }, (_, c) => meta.alignment?.[c] ?? null);
  return {
    format: meta.format || 'pipe',
    caption: meta.caption || '',
    id: meta.id && !meta.id.startsWith('rd-') ? meta.id : '',
    padding: meta.padding || '',
    margin: meta.margin || '',
    borders: meta.borders ? { ...meta.borders } : {},
    alignment,
    grid,
  };
}

function serializeTable({ format, caption, id, padding, margin, borders, alignment, grid }) {
  const rawRows = gridToRawRows(grid);
  const cols = grid[0].length;
  const b = borders || {};
  const attrs = [
    id ? `tbl:${id}` : '',
    padding?.trim() ? `pad=${padding.trim()}` : '',
    margin?.trim() ? `margin=${margin.trim()}` : '',
    b.all ? `border=${b.all}` : '',
    b.v ? `v=${b.v}` : '',
    b.h ? `h=${b.h}` : '',
    b.top ? `top=${b.top}` : '',
    b.bottom ? `bottom=${b.bottom}` : '',
    b.head ? `head=${b.head}` : '',
  ].filter(Boolean).join(' ');
  const captionPart = [caption.trim(), attrs ? `{${attrs}}` : ''].filter(Boolean).join(' ');
  if (format === 'csv' || format === 'tsv') {
    const delimiter = format === 'tsv' ? '\t' : ',';
    const header = `\`\`\`${format}${captionPart ? `: ${captionPart}` : ''}`;
    const body = rawRows.map((row) => row.map((cell) => escapeDelimitedCell(cell, delimiter)).join(delimiter)).join('\n');
    return `${header}\n${body}\n\`\`\``;
  }
  const formatPipeRow = (cells) => (cells.length === 1 ? `| ${cells[0]} |` : cells.join(' | '));
  const lines = [formatPipeRow(rawRows[0].map(escapePipeCell))];
  if (alignment.some(Boolean)) {
    lines.push(formatPipeRow(Array.from({ length: cols }, (_, c) => (
      alignment[c] === 'left' ? ':---' : alignment[c] === 'center' ? ':---:' : alignment[c] === 'right' ? '---:' : '---'
    ))));
  }
  for (let r = 1; r < rawRows.length; r++) {
    lines.push(formatPipeRow(rawRows[r].map(escapePipeCell)));
  }
  if (captionPart) lines.push(`tbl: ${captionPart}`);
  return lines.join('\n');
}

function applyTableEdit(token, data, rebuildGrid = false) {
  const [startLine, endLine] = token.map;
  const from = view.state.doc.line(startLine + 1).from;
  const to = view.state.doc.line(endLine).to;
  const insert = serializeTable(data);
  tableEditLock = !rebuildGrid;
  view.dispatch({ changes: { from, to, insert } });
  refresh(true);
  tableEditLock = false;
}

function getCellAnchor(grid, r, c) {
  const cell = grid[r]?.[c];
  if (!cell) return { r: 0, c: 0 };
  return cell.anchor ? { r, c } : { r: cell.anchorR, c: cell.anchorC };
}

function getSelectionBounds(grid) {
  const rows = grid.length;
  const cols = grid[0].length;
  let minR = Math.max(0, Math.min(selStartR, selEndR, rows - 1));
  let maxR = Math.min(rows - 1, Math.max(selStartR, selEndR));
  let minC = Math.max(0, Math.min(selStartC, selEndC, cols - 1));
  let maxC = Math.min(cols - 1, Math.max(selStartC, selEndC));
  let changed = true;
  while (changed) {
    changed = false;
    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        const anchor = getCellAnchor(grid, r, c);
        const cell = grid[anchor.r][anchor.c];
        const endR = anchor.r + cell.rowspan - 1;
        const endC = anchor.c + cell.colspan - 1;
        if (anchor.r < minR) { minR = anchor.r; changed = true; }
        if (endR > maxR) { maxR = endR; changed = true; }
        if (anchor.c < minC) { minC = anchor.c; changed = true; }
        if (endC > maxC) { maxC = endC; changed = true; }
      }
    }
  }
  return { minR, maxR, minC, maxC };
}

function canMergeBounds(grid, bounds) {
  const { minR, maxR, minC, maxC } = bounds;
  if (minR === maxR && minC === maxC) return false;
  const rows = grid.length;
  const cols = grid[0].length;
  // Ensure merging does not leave any row with 0 anchor cells.
  if (minC === 0 && maxC === cols - 1 && maxR > minR) return false;
  for (let r = minR + 1; r <= maxR; r++) {
    let hasAnchorOutside = false;
    for (let c = 0; c < cols; c++) {
      if (c >= minC && c <= maxC) continue;
      if (grid[r][c].anchor) { hasAnchorOutside = true; break; }
    }
    if (!hasAnchorOutside && r < rows) return false;
  }
  return true;
}

function hasMergedInBounds(grid, bounds) {
  for (let r = bounds.minR; r <= bounds.maxR; r++) {
    for (let c = bounds.minC; c <= bounds.maxC; c++) {
      const cell = grid[r][c];
      if (cell.anchor && (cell.rowspan > 1 || cell.colspan > 1)) return true;
    }
  }
  return false;
}

function cellName(col, row) {
  return `${colLabel(col)}${row + 1}`;
}

function parseCellName(name) {
  const match = /^([A-Z]+)(\d+)$/i.exec(String(name ?? '').trim());
  if (!match) return null;
  let col = 0;
  for (const ch of match[1].toUpperCase()) {
    col = col * 26 + (ch.charCodeAt(0) - 64);
  }
  return { r: Math.max(0, Number(match[2]) - 1), c: Math.max(0, col - 1) };
}

function destroyTableSheet() {
  if (activeSpreadsheetEl) {
    try {
      jspreadsheet.destroy(activeSpreadsheetEl);
    } catch {
      /* Ignore cleanup errors. */
    }
  }
  activeSpreadsheetEl = null;
  activeWorksheet = null;
}

function refreshJssHeaders(ws) {
  if (!ws) return;
  const cols = ws.getData(false)?.[0]?.length ?? 0;
  for (let c = 0; c < cols; c++) {
    try {
      ws.setHeader(c, colLabel(c));
    } catch {
      /* Ignore out-of-range header updates. */
    }
  }
}

function readGridFromWorksheet(ws, previousGrid = null) {
  const raw = ws.getData(false) || [['']];
  const rows = Math.max(1, raw.length);
  const cols = Math.max(1, ...raw.map((row) => row.length));
  const getPrevBorders = (r, c) => {
    const prev = previousGrid?.[r]?.[c];
    return prev?.anchor && prev.borders ? { ...prev.borders } : null;
  };
  const grid = Array.from({ length: rows }, (_, r) => (
    Array.from({ length: cols }, (_, c) => ({
      anchor: true,
      r,
      c,
      text: String(raw[r]?.[c] ?? ''),
      rowspan: 1,
      colspan: 1,
      borders: getPrevBorders(r, c),
    }))
  ));

  const merges = ws.getMerge() || {};
  for (const [name, span] of Object.entries(merges)) {
    const pos = parseCellName(name);
    if (!pos || pos.r >= rows || pos.c >= cols) continue;
    const [colspanRaw, rowspanRaw] = Array.isArray(span) ? span : [1, 1];
    const rowspan = Math.max(1, Math.min(Number(rowspanRaw) || 1, rows - pos.r));
    const colspan = Math.max(1, Math.min(Number(colspanRaw) || 1, cols - pos.c));
    if (rowspan === 1 && colspan === 1) continue;
    grid[pos.r][pos.c] = {
      anchor: true,
      r: pos.r,
      c: pos.c,
      text: String(raw[pos.r]?.[pos.c] ?? ''),
      rowspan,
      colspan,
      borders: getPrevBorders(pos.r, pos.c),
    };
    for (let rr = pos.r; rr < pos.r + rowspan; rr++) {
      for (let cc = pos.c; cc < pos.c + colspan; cc++) {
        if (rr === pos.r && cc === pos.c) continue;
        grid[rr][cc] = { anchor: false, anchorR: pos.r, anchorC: pos.c };
      }
    }
  }
  return grid;
}

function focusSheetCell(row = activeRow, col = activeCol) {
  if (!activeWorksheet) return;
  try {
    activeWorksheet.updateSelectionFromCoords(col, row, col, row);
  } catch {
    /* Ignore selection errors when coordinates are out of bounds. */
  }
}

function updateAlignButtons(format, alignmentValue) {
  const isPipe = format === 'pipe';
  for (const button of byId('table-align-group').querySelectorAll('[data-align]')) {
    button.disabled = !isPipe;
    button.setAttribute('aria-pressed', String(isPipe && button.dataset.align === (alignmentValue || '')));
  }
}

function applyBorderPreviewToSheet(grid, data) {
  if (!activeSpreadsheetEl || !grid?.length) return;
  const rows = grid.length;
  const cols = grid[0].length;
  const b = data?.borders || {};
  const vStyle = b.v ?? b.all ?? 'none';
  const hStyle = b.h ?? b.all ?? 'normal';
  const topStyle = b.top ?? b.all ?? 'bold';
  const bottomStyle = b.bottom ?? b.all ?? 'bold';
  const headStyle = b.head ?? b.all ?? 'double';

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cell = grid[r][c];
      if (!cell.anchor) continue;
      const td = activeSpreadsheetEl.querySelector(`td[data-x="${c}"][data-y="${r}"]`);
      if (!td) continue;
      const rEnd = r + (cell.rowspan || 1) - 1;
      const defT = r === 0 ? topStyle : 'none';
      const defB = rEnd === rows - 1 ? bottomStyle : (r === 0 ? headStyle : hStyle);
      const defL = c === 0 ? vStyle : 'none';
      const defR = vStyle;
      td.dataset.pbt = cell.borders?.t ?? defT;
      td.dataset.pbb = cell.borders?.b ?? defB;
      td.dataset.pbl = cell.borders?.l ?? defL;
      td.dataset.pbr = cell.borders?.r ?? defR;
    }
  }
}

function updateSelectionHighlight(gridOverride = null, dataOverride = null) {
  const badge = byId('table-selection-badge');
  const borderTarget = byId('table-border-target-label');
  const token = getTableTokens()[selectedTableIndex];
  if (!token) {
    badge.textContent = '-';
    if (borderTarget) borderTarget.textContent = '-';
    updateAlignButtons('', '');
    return;
  }

  const data = dataOverride || cloneTableData(token);
  const grid = gridOverride || (activeWorksheet ? readGridFromWorksheet(activeWorksheet, data.grid) : data.grid);
  const rows = grid.length;
  const cols = grid[0].length;
  const bounds = getSelectionBounds(grid);
  const isRange = bounds.maxR > bounds.minR || bounds.maxC > bounds.minC;
  const labelText = isRange
    ? `${colLabel(bounds.minC)}${bounds.minR + 1}:${colLabel(bounds.maxC)}${bounds.maxR + 1}`
    : `${colLabel(activeCol)}${activeRow + 1}`;
  badge.textContent = labelText;
  if (borderTarget) borderTarget.textContent = labelText;
  byId('table-merge').disabled = !canMergeBounds(grid, bounds);
  byId('table-unmerge').disabled = !hasMergedInBounds(grid, bounds);
  const minRows = data.format === 'pipe' && !data.caption.trim() && !data.id ? 2 : 1;
  byId('table-del-row').disabled = rows <= minRows;
  byId('table-del-col').disabled = cols <= 1;
  updateAlignButtons(data.format, tableColumnAlignment[activeCol] ?? data.alignment[activeCol]);
}

function syncSpreadsheetToDoc() {
  if (suppressJssSync || !activeWorksheet) return;
  const token = getTableTokens()[selectedTableIndex];
  if (!token) return;
  const current = cloneTableData(token);
  const grid = readGridFromWorksheet(activeWorksheet, current.grid);
  const cols = grid[0].length;
  const alignment = Array.from({ length: cols }, (_, c) => tableColumnAlignment[c] ?? current.alignment[c] ?? null);
  tableColumnAlignment = alignment;
  const nextData = {
    format: byId('table-format-select').value || current.format,
    caption: byId('table-caption-input').value,
    id: current.id,
    padding: current.padding,
    margin: current.margin,
    borders: current.borders,
    alignment,
    grid,
  };
  applyTableEdit(token, nextData, false);
  applyBorderPreviewToSheet(grid, nextData);
  updateSelectionHighlight(grid, nextData);
}

function renderTableEditor(doc = model) {
  const tables = getTableTokens(doc);
  const selector = byId('table-selector');
  const wrap = byId('table-sheet-wrap');
  const captionInput = byId('table-caption-input');
  const paddingInput = byId('table-padding-input');
  const formatSelect = byId('table-format-select');
  const borderMenuBtn = byId('table-border-menu-btn');
  const hasTable = tables.length > 0;

  for (const id of ['table-add-row', 'table-del-row', 'table-add-col', 'table-del-col', 'table-merge', 'table-unmerge', 'table-jump']) {
    byId(id).disabled = !hasTable;
  }
  selector.disabled = !hasTable;
  captionInput.disabled = !hasTable;
  paddingInput.disabled = !hasTable;
  formatSelect.disabled = !hasTable;
  borderMenuBtn.disabled = !hasTable;

  if (!hasTable) {
    destroyTableSheet();
    tableColumnAlignment = [];
    captionInput.value = '';
    paddingInput.value = '';
    byId('table-border-popover').hidden = true;
    borderMenuBtn.setAttribute('aria-expanded', 'false');
    byId('table-selection-badge').textContent = '-';
    const borderTarget = byId('table-border-target-label');
    if (borderTarget) borderTarget.textContent = '-';
    updateAlignButtons('', '');
    wrap.replaceChildren();
    const empty = document.createElement('p');
    empty.className = 'sheet-empty';
    empty.textContent = '原稿に表がありません。「+ 新規表」から表を作成できます。';
    wrap.append(empty);
    return;
  }

  selectedTableIndex = Math.max(0, Math.min(selectedTableIndex, tables.length - 1));
  selector.value = String(selectedTableIndex);
  const token = tables[selectedTableIndex];
  const data = cloneTableData(token);
  const { grid } = data;
  const rows = grid.length;
  const cols = grid[0].length;
  tableColumnAlignment = [...data.alignment];

  const clamped = getCellAnchor(grid, Math.max(0, Math.min(activeRow, rows - 1)), Math.max(0, Math.min(activeCol, cols - 1)));
  activeRow = clamped.r;
  activeCol = clamped.c;
  selStartR = Math.max(0, Math.min(selStartR, rows - 1));
  selStartC = Math.max(0, Math.min(selStartC, cols - 1));
  selEndR = Math.max(0, Math.min(selEndR, rows - 1));
  selEndC = Math.max(0, Math.min(selEndC, cols - 1));

  captionInput.value = data.caption;
  if (document.activeElement !== paddingInput) paddingInput.value = data.padding;
  formatSelect.value = data.format;

  const mergeCells = {};
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cell = grid[r][c];
      if (cell.anchor && (cell.rowspan > 1 || cell.colspan > 1)) {
        mergeCells[cellName(c, r)] = [cell.colspan, cell.rowspan];
      }
    }
  }

  destroyTableSheet();
  const host = document.createElement('div');
  host.className = 'jss-host';
  wrap.replaceChildren(host);

  suppressJssSync = true;
  try {
    const worksheets = jspreadsheet(host, {
      worksheets: [{
        data: grid.map((row) => row.map((cell) => (cell.anchor ? cell.text : ''))),
        columns: Array.from({ length: cols }, (_, c) => ({
          type: 'text',
          title: colLabel(c),
          width: 128,
          align: data.alignment[c] || 'left',
          wordWrap: true,
        })),
        mergeCells,
        minDimensions: [1, 1],
        allowInsertRow: true,
        allowManualInsertRow: true,
        allowInsertColumn: true,
        allowManualInsertColumn: true,
        allowDeleteRow: true,
        allowDeleteColumn: true,
        allowRenameColumn: false,
        allowExport: false,
        columnSorting: false,
        columnResize: true,
        rowResize: true,
        tableOverflow: false,
      }],
      onafterchanges: () => syncSpreadsheetToDoc(),
      onpaste: () => syncSpreadsheetToDoc(),
      onmerge: (ws, cellNameStr) => {
        if (suppressJssSync) return;
        const nextGrid = readGridFromWorksheet(ws);
        const hasEmptyAnchorRow = nextGrid.some((row) => row.every((cell) => !cell.anchor));
        if (hasEmptyAnchorRow) {
          suppressJssSync = true;
          try {
            if (cellNameStr) ws.removeMerge(cellNameStr);
          } finally {
            suppressJssSync = false;
          }
          byId('save-status').textContent = '行全体の縦結合はできません';
          updateSelectionHighlight();
          return;
        }
        syncSpreadsheetToDoc();
      },
      onundo: () => syncSpreadsheetToDoc(),
      onredo: () => syncSpreadsheetToDoc(),
      onbeforedeleterow: (ws, rowNumber, numOfRows) => {
        const latest = getTableTokens()[selectedTableIndex];
        const latestData = latest ? cloneTableData(latest) : data;
        const minRows = latestData.format === 'pipe' && !latestData.caption.trim() && !latestData.id ? 2 : 1;
        const curRows = ws.getData(false)?.length ?? rows;
        if (curRows - (numOfRows || 1) < minRows) return false;
      },
      onbeforedeletecolumn: (ws, colNumber, numOfCols) => {
        const curCols = ws.getData(false)?.[0]?.length ?? cols;
        if (curCols - (numOfCols || 1) < 1) return false;
      },
      oninsertrow: () => syncSpreadsheetToDoc(),
      ondeleterow: () => syncSpreadsheetToDoc(),
      oninsertcolumn: (_ws, colIndex, numCols) => {
        const idx = typeof colIndex === 'number' ? colIndex : 0;
        const count = typeof numCols === 'number' ? numCols : 1;
        tableColumnAlignment.splice(idx, 0, ...Array(count).fill(null));
        refreshJssHeaders(activeWorksheet);
        syncSpreadsheetToDoc();
      },
      ondeletecolumn: (_ws, colIndex, numCols) => {
        const idx = typeof colIndex === 'number' ? colIndex : 0;
        const count = typeof numCols === 'number' ? numCols : 1;
        tableColumnAlignment.splice(idx, count);
        refreshJssHeaders(activeWorksheet);
        syncSpreadsheetToDoc();
      },
      onselection: (_ws, x1, y1, x2, y2) => {
        selStartC = Math.min(x1, x2);
        selStartR = Math.min(y1, y2);
        selEndC = Math.max(x1, x2);
        selEndR = Math.max(y1, y2);
        activeCol = selStartC;
        activeRow = selStartR;
        updateSelectionHighlight();
      },
    });
    activeSpreadsheetEl = host;
    activeWorksheet = worksheets?.[0] ?? null;
    if (activeWorksheet) {
      activeWorksheet.updateSelectionFromCoords(selStartC, selStartR, selEndC, selEndR);
    }
  } finally {
    suppressJssSync = false;
  }

  applyBorderPreviewToSheet(grid, data);
  updateSelectionHighlight(grid, data);
}

function refreshTableList(doc = model) {
  const tables = getTableTokens(doc);
  const selector = byId('table-selector');
  selector.replaceChildren();
  tables.forEach((token, index) => {
    const option = document.createElement('option');
    option.value = String(index);
    const label = token.meta.label || `表 ${index + 1}`;
    const caption = token.meta.caption ? ` ${token.meta.caption}` : ` (${token.map[0] + 1}行)`;
    option.textContent = `${label}${caption}`;
    selector.append(option);
  });
  if (tables.length) {
    selectedTableIndex = Math.max(0, Math.min(selectedTableIndex, tables.length - 1));
    selector.value = String(selectedTableIndex);
  } else {
    selectedTableIndex = 0;
  }
  if (!byId('table-view').hidden && !tableEditLock) {
    renderTableEditor(doc);
  }
}

function resetCellSelection(r = 0, c = 0) {
  activeRow = r;
  activeCol = c;
  selStartR = r;
  selStartC = c;
  selEndR = r;
  selEndC = c;
}

function updateCircuitHeader() {
  const label = byId('circuit-filename');
  if (label) label.textContent = activeCircuitKey || '未保存の回路図';
}

function uniqueCircuitName() {
  let index = 1;
  let candidate = `${currentDir}circuit-${index}.ctkz`;
  while (assets.has(candidate) || circuitTexts.has(candidate)) {
    index += 1;
    candidate = `${currentDir}circuit-${index}.ctkz`;
  }
  return candidate;
}

async function ensureCircuitEditorBridge() {
  const bridge = await waitCircuitBridge(byId('circuit-frame'));
  if (bridge && !bridge.onSaveRequest) {
    bridge.onSaveRequest = () => void saveCurrentCircuit();
  }
  return bridge;
}

async function openCircuitAsset(key) {
  switchEditorTab('circuit');
  const bridge = await ensureCircuitEditorBridge();
  if (!bridge) return;
  const text = circuitTexts.get(key) ?? '';
  bridge.loadJson(text);
  activeCircuitKey = key;
  updateCircuitHeader();
  byId('save-status').textContent = `${key} を回路図エディタで開きました`;
}

async function createNewCircuitAsset() {
  switchEditorTab('circuit');
  const bridge = await ensureCircuitEditorBridge();
  if (!bridge) return;
  bridge.newCircuit();
  activeCircuitKey = uniqueCircuitName();
  const emptyJson = bridge.getJson();
  const emptySvg = bridge.exportSvg();
  await saveCircuitData(activeCircuitKey, emptyJson, emptySvg);
  updateCircuitHeader();
  byId('save-status').textContent = `${activeCircuitKey} を新規作成しました`;
}

async function saveCircuitData(key, jsonText, svgText) {
  let handle = circuitHandles.get(key) ?? null;
  if (activeDirHandle && !handle) {
    try {
      const targetDir = await resolveCurrentDirHandle();
      const baseName = key.split('/').at(-1);
      handle = await targetDir.getFileHandle(baseName, { create: true });
    } catch {
      handle = null;
    }
  }
  if (handle) {
    try {
      const saved = await writeLocalFile(handle, jsonText);
      const file = await handle.getFile();
      assetSignatures.set(key, `${file.size}:${file.lastModified}`);
      handle = saved.handle;
    } catch {
      /* Fall back to in-memory circuit asset when folder is read-only. */
    }
  }
  registerCircuitAsset(key, jsonText, handle, svgText);
  byId('asset-status').textContent = `${assets.size} 件の素材を読み込み済み`;
  refresh(false, true);
}

async function saveCurrentCircuit() {
  const bridge = await ensureCircuitEditorBridge();
  if (!bridge) return null;
  if (!activeCircuitKey) activeCircuitKey = uniqueCircuitName();
  const jsonText = bridge.getJson();
  const svgText = bridge.exportSvg();
  await saveCircuitData(activeCircuitKey, jsonText, svgText);
  updateCircuitHeader();
  byId('save-status').textContent = `${activeCircuitKey} を保存しました`;
  return activeCircuitKey;
}

async function insertCurrentCircuit() {
  const key = await saveCurrentCircuit();
  if (!key) return;
  switchEditorTab('source');
  const doc = parseReport(view.state.doc.toString());
  const existing = findFigureForAsset(doc, key);
  const pos = view.state.selection.main.head;
  if (existing) {
    const edit = insertReference(doc, existing, pos, pos);
    if (edit) {
      view.dispatch(edit);
      view.focus();
      return;
    }
  }
  insertBlock(figureMarkdownForAsset(key), { from: pos, to: pos });
}

function switchEditorTab(mode) {
  const isSource = mode === 'source';
  const isTable = mode === 'table';
  const isCircuit = mode === 'circuit';
  byId('etab-source').setAttribute('aria-selected', String(isSource));
  byId('etab-table').setAttribute('aria-selected', String(isTable));
  byId('etab-circuit').setAttribute('aria-selected', String(isCircuit));
  byId('source-view').hidden = !isSource;
  byId('table-view').hidden = !isTable;
  byId('circuit-view').hidden = !isCircuit;
  if (isTable) {
    const cursorLine = view.state.doc.lineAt(view.state.selection.main.head).number - 1;
    const tables = getTableTokens();
    const matchIndex = tables.findIndex((t) => cursorLine >= t.map[0] && cursorLine < t.map[1]);
    if (matchIndex !== -1) selectedTableIndex = matchIndex;
    else if (tables.length) {
      let closest = 0;
      let bestDist = Infinity;
      tables.forEach((t, i) => {
        const dist = Math.abs(t.map[0] - cursorLine);
        if (dist < bestDist) { bestDist = dist; closest = i; }
      });
      selectedTableIndex = closest;
    }
    resetCellSelection(0, 0);
    refreshTableList();
    renderTableEditor();
  } else if (isCircuit) {
    updateCircuitHeader();
    void ensureCircuitEditorBridge();
  } else {
    view.focus();
  }
}

byId('circuit-new').addEventListener('click', () => {
  void createNewCircuitAsset();
});
byId('circuit-save').addEventListener('click', () => {
  void saveCurrentCircuit();
});
byId('circuit-insert').addEventListener('click', () => {
  void insertCurrentCircuit();
});

document.querySelector('.editor-tabs').addEventListener('click', (event) => {
  const tab = event.target.closest('[data-editor-tab]');
  if (tab) switchEditorTab(tab.dataset.editorTab);
});

byId('table-selector').addEventListener('change', (event) => {
  selectedTableIndex = Number(event.target.value) || 0;
  resetCellSelection(0, 0);
  renderTableEditor();
});

byId('table-new').addEventListener('click', () => {
  const template = '項目 | 値 | 備考\nA | 10 | \nB | 20 | \ntbl: 新しい表';
  insertBlock(template);
  refresh(true);
  const tables = getTableTokens();
  const cursorLine = view.state.doc.lineAt(view.state.selection.main.head).number - 1;
  const idx = tables.findIndex((t) => cursorLine >= t.map[0] && cursorLine <= t.map[1]);
  selectedTableIndex = idx !== -1 ? idx : Math.max(0, tables.length - 1);
  resetCellSelection(0, 0);
  refreshTableList();
  renderTableEditor();
  focusSheetCell(0, 0);
});

byId('table-add-row').addEventListener('click', () => {
  if (!activeWorksheet) return;
  const grid = readGridFromWorksheet(activeWorksheet);
  const anchor = getCellAnchor(grid, activeRow, activeCol);
  const anchorCell = grid[anchor.r]?.[anchor.c];
  const insertAt = Math.min(grid.length, anchor.r + (anchorCell?.rowspan ?? 1));
  activeWorksheet.insertRow(1, insertAt - 1, false);
  resetCellSelection(insertAt, activeCol);
  focusSheetCell(activeRow, activeCol);
});

byId('table-del-row').addEventListener('click', () => {
  if (!activeWorksheet) return;
  const token = getTableTokens()[selectedTableIndex];
  if (!token) return;
  const data = cloneTableData(token);
  const grid = readGridFromWorksheet(activeWorksheet);
  const minRows = data.format === 'pipe' && !data.caption.trim() && !data.id ? 2 : 1;
  if (grid.length <= minRows) return;
  const delAt = Math.max(0, Math.min(activeRow, grid.length - 1));

  const merges = [];
  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < grid[r].length; c++) {
      const cell = grid[r][c];
      if (cell.anchor && (cell.rowspan > 1 || cell.colspan > 1)) {
        merges.push({ r, c, rowspan: cell.rowspan, colspan: cell.colspan, text: cell.text });
      }
    }
  }

  suppressJssSync = true;
  try {
    for (const m of merges) {
      activeWorksheet.removeMerge(cellName(m.c, m.r));
    }
    const nextMerges = [];
    for (const m of merges) {
      if (m.r === delAt && m.rowspan > 1) {
        activeWorksheet.setValueFromCoords(m.c, delAt + 1, m.text);
        nextMerges.push({ r: delAt, c: m.c, rowspan: m.rowspan - 1, colspan: m.colspan });
      } else if (m.r < delAt && m.r + m.rowspan - 1 >= delAt) {
        nextMerges.push({ r: m.r, c: m.c, rowspan: m.rowspan - 1, colspan: m.colspan });
      } else if (m.r > delAt) {
        nextMerges.push({ r: m.r - 1, c: m.c, rowspan: m.rowspan, colspan: m.colspan });
      } else if (m.r !== delAt) {
        nextMerges.push({ r: m.r, c: m.c, rowspan: m.rowspan, colspan: m.colspan });
      }
    }
    activeWorksheet.deleteRow(delAt, 1);
    for (const m of nextMerges) {
      if (m.rowspan > 1 || m.colspan > 1) {
        activeWorksheet.setMerge(cellName(m.c, m.r), m.colspan, m.rowspan);
      }
    }
  } finally {
    suppressJssSync = false;
  }

  syncSpreadsheetToDoc();
  const nextGrid = readGridFromWorksheet(activeWorksheet);
  const nextR = Math.max(0, Math.min(delAt, nextGrid.length - 1));
  const clamped = getCellAnchor(nextGrid, nextR, Math.min(activeCol, nextGrid[0].length - 1));
  resetCellSelection(clamped.r, clamped.c);
  focusSheetCell(activeRow, activeCol);
});

byId('table-add-col').addEventListener('click', () => {
  if (!activeWorksheet) return;
  const grid = readGridFromWorksheet(activeWorksheet);
  const anchor = getCellAnchor(grid, activeRow, activeCol);
  const anchorCell = grid[anchor.r]?.[anchor.c];
  const insertAt = Math.min(grid[0].length, anchor.c + (anchorCell?.colspan ?? 1));
  activeWorksheet.insertColumn(1, insertAt - 1, false, { type: 'text', width: 128, align: 'left', wordWrap: true });
  resetCellSelection(activeRow, insertAt);
  focusSheetCell(activeRow, activeCol);
});

byId('table-del-col').addEventListener('click', () => {
  if (!activeWorksheet) return;
  const grid = readGridFromWorksheet(activeWorksheet);
  if (grid[0].length <= 1) return;
  const delAt = Math.max(0, Math.min(activeCol, grid[0].length - 1));

  const merges = [];
  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < grid[r].length; c++) {
      const cell = grid[r][c];
      if (cell.anchor && (cell.rowspan > 1 || cell.colspan > 1)) {
        merges.push({ r, c, rowspan: cell.rowspan, colspan: cell.colspan, text: cell.text });
      }
    }
  }

  suppressJssSync = true;
  try {
    for (const m of merges) {
      activeWorksheet.removeMerge(cellName(m.c, m.r));
    }
    const nextMerges = [];
    for (const m of merges) {
      if (m.c === delAt && m.colspan > 1) {
        activeWorksheet.setValueFromCoords(delAt + 1, m.r, m.text);
        nextMerges.push({ r: m.r, c: delAt, rowspan: m.rowspan, colspan: m.colspan - 1 });
      } else if (m.c < delAt && m.c + m.colspan - 1 >= delAt) {
        nextMerges.push({ r: m.r, c: m.c, rowspan: m.rowspan, colspan: m.colspan - 1 });
      } else if (m.c > delAt) {
        nextMerges.push({ r: m.r, c: m.c - 1, rowspan: m.rowspan, colspan: m.colspan });
      } else if (m.c !== delAt) {
        nextMerges.push({ r: m.r, c: m.c, rowspan: m.rowspan, colspan: m.colspan });
      }
    }
    activeWorksheet.deleteColumn(delAt, 1);
    for (const m of nextMerges) {
      if (m.rowspan > 1 || m.colspan > 1) {
        activeWorksheet.setMerge(cellName(m.c, m.r), m.colspan, m.rowspan);
      }
    }
  } finally {
    suppressJssSync = false;
  }

  syncSpreadsheetToDoc();
  const nextGrid = readGridFromWorksheet(activeWorksheet);
  const nextC = Math.max(0, Math.min(delAt, nextGrid[0].length - 1));
  const clamped = getCellAnchor(nextGrid, Math.min(activeRow, nextGrid.length - 1), nextC);
  resetCellSelection(clamped.r, clamped.c);
  focusSheetCell(activeRow, activeCol);
});

byId('table-merge').addEventListener('click', () => {
  if (!activeWorksheet) return;
  const grid = readGridFromWorksheet(activeWorksheet);
  const bounds = getSelectionBounds(grid);
  if (!canMergeBounds(grid, bounds)) return;
  const { minR, maxR, minC, maxC } = bounds;
  const parts = [];
  suppressJssSync = true;
  try {
    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        const cell = grid[r][c];
        if (cell.anchor && cell.text.trim()) parts.push(cell.text.trim());
        if (cell.anchor && (cell.rowspan > 1 || cell.colspan > 1)) {
          activeWorksheet.removeMerge(cellName(c, r));
        }
      }
    }
    activeWorksheet.setValueFromCoords(minC, minR, parts.join(' '));
    activeWorksheet.setMerge(cellName(minC, minR), maxC - minC + 1, maxR - minR + 1);
  } finally {
    suppressJssSync = false;
  }
  resetCellSelection(minR, minC);
  syncSpreadsheetToDoc();
  focusSheetCell(minR, minC);
});

byId('table-unmerge').addEventListener('click', () => {
  if (!activeWorksheet) return;
  const grid = readGridFromWorksheet(activeWorksheet);
  const bounds = getSelectionBounds(grid);
  if (!hasMergedInBounds(grid, bounds)) return;
  suppressJssSync = true;
  try {
    for (let r = bounds.minR; r <= bounds.maxR; r++) {
      for (let c = bounds.minC; c <= bounds.maxC; c++) {
        const cell = grid[r][c];
        if (cell.anchor && (cell.rowspan > 1 || cell.colspan > 1)) {
          activeWorksheet.removeMerge(cellName(c, r));
        }
      }
    }
  } finally {
    suppressJssSync = false;
  }
  syncSpreadsheetToDoc();
  focusSheetCell(activeRow, activeCol);
});

byId('table-jump').addEventListener('click', () => {
  const token = getTableTokens()[selectedTableIndex];
  if (!token) return;
  switchEditorTab('source');
  jumpToLine(token.map[0] + 1);
});

byId('table-caption-input').addEventListener('input', (event) => {
  const token = getTableTokens()[selectedTableIndex];
  if (!token) return;
  const data = cloneTableData(token);
  data.caption = event.target.value;
  applyTableEdit(token, data, false);
  const minRows = data.format === 'pipe' && !data.caption.trim() && !data.id && !data.padding && !data.margin ? 2 : 1;
  byId('table-del-row').disabled = data.grid.length <= minRows;
});

byId('table-padding-input').addEventListener('input', (event) => {
  const token = getTableTokens()[selectedTableIndex];
  if (!token) return;
  const raw = event.target.value.trim();
  if (raw && !/^\d+(?:\.\d+)?(?:px|pt|em|rem|mm|cm|%)?(?:\s+\d+(?:\.\d+)?(?:px|pt|em|rem|mm|cm|%)?){0,3}$/iu.test(raw)) return;
  const data = cloneTableData(token);
  data.padding = raw;
  applyTableEdit(token, data, false);
});

byId('table-format-select').addEventListener('change', (event) => {
  const token = getTableTokens()[selectedTableIndex];
  if (!token) return;
  const data = cloneTableData(token);
  data.format = event.target.value;
  applyTableEdit(token, data, true);
});

const borderMenuBtn = byId('table-border-menu-btn');
const borderPopover = byId('table-border-popover');
let activeBorderStyle = 'normal';

const closeBorderPopover = () => {
  borderPopover.hidden = true;
  borderMenuBtn.setAttribute('aria-expanded', 'false');
};

borderMenuBtn.addEventListener('click', (event) => {
  event.stopPropagation();
  if (borderMenuBtn.disabled) return;
  const nextHidden = !borderPopover.hidden;
  borderPopover.hidden = nextHidden;
  borderMenuBtn.setAttribute('aria-expanded', String(!nextHidden));
});

const setCellBorderSide = (grid, r, c, side, style) => {
  const anchor = getCellAnchor(grid, r, c);
  const cell = grid[anchor.r]?.[anchor.c];
  if (!cell) return;
  if (!cell.borders) cell.borders = {};
  cell.borders[side] = style;
};

const applyCellBorderToSelection = (edge, style) => {
  const token = getTableTokens()[selectedTableIndex];
  if (!token) return;
  const data = cloneTableData(token);
  const { grid } = data;
  const rows = grid.length;
  const cols = grid[0].length;
  const bounds = getSelectionBounds(grid);
  const seen = new Set();

  for (let r = bounds.minR; r <= bounds.maxR; r++) {
    for (let c = bounds.minC; c <= bounds.maxC; c++) {
      const anchor = getCellAnchor(grid, r, c);
      const key = `${anchor.r}:${anchor.c}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const cell = grid[anchor.r][anchor.c];
      const r0 = anchor.r;
      const r1 = anchor.r + (cell.rowspan || 1) - 1;
      const c0 = anchor.c;
      const c1 = anchor.c + (cell.colspan || 1) - 1;

      if (edge === 'clear') {
        cell.borders = null;
        continue;
      }

      const doTop = edge === 'all' || ((edge === 'top' || edge === 'outer') && r0 === bounds.minR);
      const doBottom = edge === 'all' || ((edge === 'bottom' || edge === 'outer') && r1 === bounds.maxR);
      const doLeft = edge === 'all' || ((edge === 'left' || edge === 'outer') && c0 === bounds.minC);
      const doRight = edge === 'all' || ((edge === 'right' || edge === 'outer') && c1 === bounds.maxC);

      if (doTop) {
        setCellBorderSide(grid, r0, c0, 't', style);
        if (style === 'none' && r0 > 0) {
          for (let cc = c0; cc <= c1; cc++) setCellBorderSide(grid, r0 - 1, cc, 'b', 'none');
        }
      }
      if (doBottom) {
        setCellBorderSide(grid, r0, c0, 'b', style);
        if (style === 'none' && r1 + 1 < rows) {
          for (let cc = c0; cc <= c1; cc++) {
            const below = getCellAnchor(grid, r1 + 1, cc);
            if (grid[below.r]?.[below.c]?.borders?.t) setCellBorderSide(grid, below.r, below.c, 't', 'none');
          }
        }
      }
      if (doLeft) {
        setCellBorderSide(grid, r0, c0, 'l', style);
        if (style === 'none' && c0 > 0) {
          for (let rr = r0; rr <= r1; rr++) setCellBorderSide(grid, rr, c0 - 1, 'r', 'none');
        }
      }
      if (doRight) {
        setCellBorderSide(grid, r0, c0, 'r', style);
        if (style === 'none' && c1 + 1 < cols) {
          for (let rr = r0; rr <= r1; rr++) {
            const right = getCellAnchor(grid, rr, c1 + 1);
            if (grid[right.r]?.[right.c]?.borders?.l) setCellBorderSide(grid, right.r, right.c, 'l', 'none');
          }
        }
      }
    }
  }

  applyTableEdit(token, data, false);
  applyBorderPreviewToSheet(grid, data);
};

borderPopover.addEventListener('click', (event) => {
  const styleBtn = event.target.closest('.bp-style[data-bstyle]');
  if (styleBtn) {
    activeBorderStyle = styleBtn.dataset.bstyle;
    for (const btn of borderPopover.querySelectorAll('.bp-style[data-bstyle]')) {
      btn.setAttribute('aria-pressed', String(btn === styleBtn));
    }
    return;
  }

  const edgeBtn = event.target.closest('.bp-edge[data-bedge]');
  if (edgeBtn) {
    applyCellBorderToSelection(edgeBtn.dataset.bedge, activeBorderStyle);
    return;
  }

  const presetBtn = event.target.closest('.bp-preset[data-bpreset]');
  if (presetBtn) {
    const token = getTableTokens()[selectedTableIndex];
    if (!token) return;
    const data = cloneTableData(token);
    for (const row of data.grid) {
      for (const cell of row) cell.borders = null;
    }
    const preset = presetBtn.dataset.bpreset;
    if (preset === 'academic') data.borders = {};
    else if (preset === 'grid') data.borders = { all: 'normal' };
    else if (preset === 'none') data.borders = { all: 'none' };
    applyTableEdit(token, data, false);
    applyBorderPreviewToSheet(data.grid, data);
  }
});

byId('table-align-group').addEventListener('click', (event) => {
  const button = event.target.closest('[data-align]');
  if (!button || button.disabled) return;
  const token = getTableTokens()[selectedTableIndex];
  if (!token) return;
  const data = cloneTableData(token);
  const nextAlign = data.alignment[activeCol] === button.dataset.align ? null : button.dataset.align;
  data.alignment[activeCol] = nextAlign;
  tableColumnAlignment[activeCol] = nextAlign;
  applyTableEdit(token, data, true);
  focusSheetCell(activeRow, activeCol);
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
  if (!borderPopover.hidden && !borderPopover.contains(event.target) && !borderMenuBtn.contains(event.target)) closeBorderPopover();
});
document.addEventListener('keydown', (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!byId('circuit-view').hidden && !event.shiftKey) {
      void saveCurrentCircuit();
    } else {
      void saveFile(event.shiftKey);
    }
  }
}, true);

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    if (!referenceMenu.hidden) {
      closeReferenceMenu();
      referenceButton.focus();
    }
    if (!assetContextMenu.hidden) closeAssetContextMenu();
    if (!borderPopover.hidden) {
      closeBorderPopover();
      borderMenuBtn.focus();
    }
  }
  if (event.defaultPrevented || (!event.ctrlKey && !event.metaKey)) return;
  if (event.key.toLowerCase() === 'p') {
    event.preventDefault();
    printReport();
  }
});

byId('auto-save-toggle').addEventListener('click', async () => {
  if (autoSaveEnabled) {
    autoSaveEnabled = false;
    clearTimeout(autoSaveTimer);
    try { localStorage.setItem(autoSaveStorageKey, 'false'); } catch { /* ignore */ }
    updateAutoSaveButton();
    byId('save-status').textContent = '自動保存をオフにしました';
    return;
  }
  if (!localBinding && pickerAvailable('showSaveFilePicker')) {
    await saveFile(false);
    if (!localBinding) return;
  }
  autoSaveEnabled = true;
  try { localStorage.setItem(autoSaveStorageKey, 'true'); } catch { /* ignore */ }
  updateAutoSaveButton();
  if (localBinding) {
    if (view.state.doc.toString() !== lastSavedLocalSource) {
      void runAutoSave();
    } else {
      byId('save-status').textContent = '自動保存が有効です';
    }
  } else {
    byId('save-status').textContent = 'ローカルファイルを開くと自動保存します（下書きは自動保存中）';
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && autoSaveEnabled && localBinding) {
    void runAutoSave();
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

const templateSelect = byId('template-select');
const renderTemplateOptions = () => {
  const all = [...builtinTemplates, ...customTemplates];
  templateSelect.replaceChildren(...all.map((tpl) => {
    const option = document.createElement('option');
    option.value = tpl.id;
    option.textContent = tpl.name;
    if (tpl.description) option.title = tpl.description;
    return option;
  }));
  const resolved = resolveTemplate(activeTemplateId, customTemplates);
  activeTemplateId = resolved.id;
  templateSelect.value = activeTemplateId;
};
const applyTemplate = (template, autoFillCover = true) => {
  activeTemplateId = template.id;
  saveTemplateState();
  renderTemplateOptions();
  if (autoFillCover && template.cover?.fields?.length) {
    const applied = applyCoverFieldsToSource(view.state.doc.toString(), template.cover.fields);
    if (applied.changed && applied.changes) {
      view.dispatch({ changes: applied.changes });
    }
  }
  refresh(true, true);
};

templateSelect.addEventListener('change', () => {
  const tpl = resolveTemplate(templateSelect.value, customTemplates);
  applyTemplate(tpl, tpl.id !== 'default');
});
byId('load-template').addEventListener('click', () => {
  byId('template-input').value = '';
  byId('template-input').click();
});
byId('template-input').addEventListener('change', async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const fallbackId = `custom-${file.name.replace(/\.json$/iu, '') || Date.now()}`;
    const tpl = parseTemplateDefinition(text, fallbackId);
    const index = customTemplates.findIndex((item) => item.id === tpl.id);
    if (index >= 0) customTemplates[index] = tpl;
    else customTemplates.push(tpl);
    applyTemplate(tpl, true);
  } catch (error) {
    showDiagnostics(model.diagnostics, [`テンプレートの読み込みに失敗しました: ${error.message}`]);
  }
});
byId('scroll-sync-toggle').addEventListener('click', () => {
  scrollSyncEnabled = !scrollSyncEnabled;
  try { localStorage.setItem(scrollSyncStorageKey, String(scrollSyncEnabled)); } catch { /* ignore */ }
  updateScrollSyncButton();
  if (scrollSyncEnabled) scrollSync.cursor();
});

renderTemplateOptions();
updateAutoSaveButton();
updateScrollSyncButton();

foldAllTables(model);
saveDraft();
showCaret(view.state);
refresh(false, true);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
