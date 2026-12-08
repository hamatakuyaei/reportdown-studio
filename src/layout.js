let diagramCounter = 0;
let mermaidModule;
const diagrams = new Map();

async function drawMermaid(root, isCurrent) {
  const elements = [...root.querySelectorAll('.rd-mermaid')];
  if (!elements.length) return;
  mermaidModule ??= import('mermaid').then(({ default: mermaid }) => {
    mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', suppressErrorRendering: true, theme: 'neutral' });
    return mermaid;
  });
  for (const [index, element] of elements.entries()) {
    if (!isCurrent()) return;
    try {
      const key = `${index}:${element.textContent}`;
      let svg = diagrams.get(key);
      if (!svg) {
        const mermaid = await mermaidModule;
        ({ svg } = await mermaid.render(`rd-diagram-${++diagramCounter}`, element.textContent));
        if (diagrams.size >= 24) diagrams.delete(diagrams.keys().next().value);
        diagrams.set(key, svg);
      }
      const figure = document.createElement('div');
      figure.className = 'rd-diagram';
      figure.innerHTML = svg;
      element.replaceWith(figure);
    } catch {
      element.classList.add('rd-diagram-error');
      element.setAttribute('aria-label', 'Mermaid の構文を確認してください');
    }
  }
}

function splitPageBreaks(content) {
  for (const paragraph of content.querySelectorAll(':scope > p:has(span.rd-page-break)')) {
    const replacement = document.createDocumentFragment();
    const range = document.createRange();
    range.setStart(paragraph, 0);
    const addText = () => {
      const part = range.cloneContents();
      if (!part.textContent.trim() && !part.querySelector('img, br')) return;
      const block = paragraph.cloneNode(false);
      block.append(part);
      replacement.append(block);
    };
    for (const marker of paragraph.querySelectorAll('span.rd-page-break')) {
      range.setEndBefore(marker);
      addText();
      const pageBreak = document.createElement('div');
      pageBreak.className = 'rd-page-break';
      replacement.append(pageBreak);
      range.setStartAfter(marker);
    }
    range.setEnd(paragraph, paragraph.childNodes.length);
    addText();
    paragraph.replaceWith(replacement);
  }
}

function makePage(number) {
  const sheet = document.createElement('section');
  sheet.className = 'rd-sheet';
  const label = document.createElement('span');
  label.className = 'rd-page-number';
  label.textContent = String(number);
  label.setAttribute('aria-hidden', 'true');
  const content = document.createElement('div');
  content.className = 'rd-content';
  sheet.append(label, content);
  return { sheet, content };
}

function groupBlocks(content) {
  const blocks = [];
  let headings = [];
  const flush = (element) => {
    if (!headings.length) {
      if (element) blocks.push({ element });
      return;
    }
    const group = document.createElement('div');
    group.className = 'rd-keep-heading';
    const chapter = headings.some((heading) => heading.classList.contains('rd-chapter'));
    group.append(...headings);
    if (element) group.append(element);
    blocks.push({ element: group, chapter });
    headings = [];
  };
  for (const element of [...content.children]) {
    if (element.classList.contains('rd-page-break')) {
      flush();
      blocks.push({ pageBreak: true });
    } else if (element.matches('h1, h2, h3, h4, h5, h6')) {
      if (element.classList.contains('rd-chapter') && headings.length) flush();
      headings.push(element);
    } else {
      flush(element);
    }
  }
  flush();
  return blocks;
}

export async function layOutReport(html, staging, preview, isCurrent) {
  const layout = document.createElement('div');
  layout.className = 'rd-layout';
  const initial = makePage(1);
  initial.content.innerHTML = html;
  const templateStyles = [...initial.content.querySelectorAll(':scope > style.rd-template-style')];
  if (templateStyles.some((style) => style.dataset.replaceCss === 'true')) {
    layout.dataset.replaceCss = 'true';
  }
  layout.prepend(...templateStyles);
  const cover = initial.content.querySelector(':scope > .rd-cover');
  if (cover) cover.remove();
  layout.append(initial.sheet);
  staging.append(layout);
  try {
    await drawMermaid(initial.content, isCurrent);
    if (!isCurrent()) return null;
    await Promise.race([
      Promise.allSettled([...initial.content.querySelectorAll('img')].map((image) => image.decode())),
      new Promise((resolve) => setTimeout(resolve, 2500)),
    ]);
    await document.fonts.ready;
    if (!isCurrent()) return null;
    alignEquationNumbers(initial.content);
    splitPageBreaks(initial.content);
    const blocks = groupBlocks(initial.content);
    initial.content.replaceChildren();

    let count = 1;
    let page = initial;
    if (cover) {
      initial.sheet.classList.add('rd-cover-sheet');
      initial.content.append(cover);
      if (blocks.length) {
        page = makePage(++count);
        layout.append(page.sheet);
      }
    }
    let oversized = 0;
    const nextPage = () => {
      page = makePage(++count);
      layout.append(page.sheet);
    };
    const fits = () => page.content.scrollHeight <= page.content.clientHeight + 1;
    for (const block of blocks) {
      if ((block.chapter || block.pageBreak || page.sheet.classList.contains('rd-oversized')) && page.content.childElementCount) nextPage();
      if (block.pageBreak) continue;
      page.content.append(block.element);
      if (!fits() && page.content.childElementCount > 1) {
        nextPage();
        page.content.append(block.element);
      }
      if (!fits()) {
        oversized++;
        page.sheet.classList.add('rd-oversized');
      }
    }
    const issues = [...layout.querySelectorAll('.rd-diagram-error')].map(() => 'Mermaid の図を描画できませんでした。');
    for (const equation of layout.querySelectorAll('.katex-error')) {
      issues.push(`数式「${equation.textContent.slice(0, 40)}」の構文を確認してください。`);
    }
    for (const image of layout.querySelectorAll('img')) {
      if (image.complete && !image.naturalWidth) issues.push(`画像「${image.alt || image.getAttribute('src')}」を読み込めませんでした。`);
    }
    if (oversized) issues.push('1ページを超える要素は、PDFでページをまたぎます。');
    if (count > 1 && !page.content.childElementCount) {
      page.sheet.remove();
      count--;
    }
    syncPrintPageStyle(layout);
    preview.replaceChildren(layout);
    return { pages: count, issues };
  } finally {
    if (layout.parentNode === staging) layout.remove();
  }
}

function syncPrintPageStyle(layout) {
  if (typeof document === 'undefined' || !document.head) return;
  const coverSheet = layout.querySelector('.rd-cover-sheet');
  const bodySheet = [...layout.querySelectorAll('.rd-sheet')].find((sheet) => !sheet.classList.contains('rd-cover-sheet')) ?? coverSheet;
  if (!bodySheet) return;
  const layoutStyle = getComputedStyle(layout);
  const paperWidth = layoutStyle.getPropertyValue('--paper-width').trim() || '210mm';
  const paperHeight = layoutStyle.getPropertyValue('--paper-height').trim() || '297mm';
  const bodyStyle = getComputedStyle(bodySheet);
  const bodyMargin = `${bodyStyle.paddingTop} ${bodyStyle.paddingRight} ${bodyStyle.paddingBottom} ${bodyStyle.paddingLeft}`;
  const rules = [
    `@page { size: ${paperWidth} ${paperHeight}; margin: ${bodyMargin}; @top-right { content: counter(page); font: 9pt serif; } }`,
  ];
  if (coverSheet) {
    const coverStyle = getComputedStyle(coverSheet);
    const coverMargin = `${coverStyle.paddingTop} ${coverStyle.paddingRight} ${coverStyle.paddingBottom} ${coverStyle.paddingLeft}`;
    rules.push(`@page :first { margin: ${coverMargin}; @top-right { content: none; } }`);
  }
  let styleEl = document.getElementById('rd-print-page-style');
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'rd-print-page-style';
    document.head.append(styleEl);
  }
  styleEl.textContent = rules.join('\n');
}

function alignEquationNumbers(root) {
  for (const eq of root.querySelectorAll('.rd-equation')) {
    const num = eq.querySelector('.rd-equation-number');
    const katexHtml = eq.querySelector('.rd-equation-math .katex-html');
    if (!num || !katexHtml) continue;
    const bases = [...katexHtml.querySelectorAll(':scope > .katex-base')];
    if (bases.length !== 1) continue;
    const contentNodes = [...bases[0].children].filter((el) => !el.classList.contains('katex-strut'));
    if (contentNodes.length !== 1) continue;
    const sole = contentNodes[0];
    const mtable = sole.classList.contains('mtable')
      ? sole
      : sole.classList.contains('mord') && sole.children.length === 1 && sole.firstElementChild?.classList.contains('mtable')
        ? sole.firstElementChild
        : null;
    if (!mtable) continue;

    const columnRows = [...mtable.children]
      .map((col) => [...col.querySelectorAll(':scope > .vlist-t > .vlist-r:first-child > .vlist > span')])
      .filter((rows) => rows.length > 1);
    if (!columnRows.length) continue;

    const rowCount = Math.max(...columnRows.map((rows) => rows.length));
    const rects = [];
    for (const rows of columnRows) {
      const lastRow = rows[rowCount - 1];
      if (!lastRow) continue;
      for (const child of lastRow.children) {
        if (child.classList.contains('pstrut')) continue;
        const rect = child.getBoundingClientRect();
        if (rect.height > 0) rects.push(rect);
      }
    }
    if (!rects.length) continue;

    const minTop = Math.min(...rects.map((r) => r.top));
    const maxBottom = Math.max(...rects.map((r) => r.bottom));
    const lastRowCenter = (minTop + maxBottom) / 2;
    const eqRect = eq.getBoundingClientRect();
    const numRect = num.getBoundingClientRect();
    const offsetY = Math.max(0, lastRowCenter - eqRect.top - numRect.height / 2);
    eq.dataset.eqMultiline = 'true';
    num.style.setProperty('--rd-eq-num-y', `${offsetY.toFixed(2)}px`);
  }
}
