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
      if (!fits()) {
        const tableWrapper = findTableElement(block.element);
        const canSplitTable = Boolean(tableWrapper && tableWrapper.querySelector('tbody')?.rows.length >= 3);
        const tallerThanPage = block.element.getBoundingClientRect().height > page.content.clientHeight + 1;
        if (page.content.childElementCount > 1 && (!canSplitTable || !tallerThanPage)) {
          nextPage();
          page.content.append(block.element);
        }
        if (!fits()) {
          const splitResult = canSplitTable
            ? splitTableAcrossPages(block.element, tableWrapper, () => page, nextPage, fits)
            : null;
          if (splitResult) {
            oversized += splitResult.oversized;
          } else {
            oversized++;
            page.sheet.classList.add('rd-oversized');
          }
        }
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

export function groupTableRows(rows) {
  const groups = [];
  let index = 0;
  while (index < rows.length) {
    let end = index;
    for (let r = index; r <= end && r < rows.length; r++) {
      for (const cell of rows[r].cells) {
        const span = Math.max(1, Number(cell.getAttribute?.('rowspan') ?? cell.rowSpan) || 1);
        end = Math.max(end, Math.min(rows.length - 1, r + span - 1));
      }
    }
    groups.push(rows.slice(index, end + 1));
    index = end + 1;
  }
  return groups;
}

function findTableElement(blockElement) {
  if (blockElement.classList.contains('rd-table')) return blockElement;
  if (blockElement.classList.contains('rd-keep-heading') && blockElement.lastElementChild?.classList.contains('rd-table')) {
    return blockElement.lastElementChild;
  }
  return null;
}

function measureColumnWidths(tableEl) {
  const occupied = [];
  const widths = [];
  let maxCols = 0;
  for (let r = 0; r < tableEl.rows.length; r++) {
    occupied[r] ??= new Set();
    let col = 0;
    for (const cell of tableEl.rows[r].cells) {
      while (occupied[r].has(col)) col++;
      const rowspan = Math.max(1, Number(cell.getAttribute('rowspan')) || 1);
      const colspan = Math.max(1, Number(cell.getAttribute('colspan')) || 1);
      for (let rr = r; rr < r + rowspan; rr++) {
        occupied[rr] ??= new Set();
        for (let cc = col; cc < col + colspan; cc++) occupied[rr].add(cc);
      }
      if (colspan === 1 && widths[col] == null) {
        const width = cell.getBoundingClientRect().width;
        if (width > 0) widths[col] = width;
      }
      col += colspan;
      maxCols = Math.max(maxCols, col);
    }
  }
  if (!maxCols) return null;
  for (let c = 0; c < maxCols; c++) {
    if (widths[c] == null) return null;
  }
  return widths;
}

function applyColumnWidths(tableEl, colWidths) {
  if (!colWidths?.length) return;
  tableEl.querySelector(':scope > colgroup')?.remove();
  const colgroup = document.createElement('colgroup');
  for (const width of colWidths) {
    const col = document.createElement('col');
    col.style.width = `${width.toFixed(2)}px`;
    colgroup.append(col);
  }
  tableEl.prepend(colgroup);
}

function cloneHeaderRow(row) {
  const clone = row.cloneNode(true);
  for (const el of clone.querySelectorAll('[id]')) el.removeAttribute('id');
  return clone;
}

function appendGroupsToBody(tbody, bodyGroups, start, count) {
  for (let i = 0; i < count; i++) {
    for (const tr of bodyGroups[start + i]) tbody.append(tr);
  }
}

function removeGroupFromBody(group) {
  for (const tr of group) tr.remove();
}

function fillTableChunk(tbody, bodyGroups, groupHeights, cursor, getPage, fits) {
  // Always keep at least 1 body group per page to guarantee forward progress.
  appendGroupsToBody(tbody, bodyGroups, cursor, 1);
  let count = 1;
  if (fits() && cursor + count < bodyGroups.length) {
    const page = getPage();
    let remaining = Math.max(0, page.content.clientHeight - page.content.scrollHeight);
    let extra = 0;
    while (cursor + count + extra < bodyGroups.length) {
      const h = groupHeights[cursor + count + extra];
      if (h > remaining) break;
      remaining -= h;
      extra++;
    }
    if (extra > 0) {
      appendGroupsToBody(tbody, bodyGroups, cursor + count, extra);
      count += extra;
    }
    while (!fits() && count > 1) {
      count--;
      removeGroupFromBody(bodyGroups[cursor + count]);
    }
    while (fits() && cursor + count < bodyGroups.length) {
      appendGroupsToBody(tbody, bodyGroups, cursor + count, 1);
      if (!fits()) {
        removeGroupFromBody(bodyGroups[cursor + count]);
        break;
      }
      count++;
    }
  }
  return count;
}

export function formatTablePartSuffix(index) {
  let n = index;
  let letters = '';
  do {
    letters = String.fromCharCode(97 + (n % 26)) + letters;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return `(${letters})`;
}

export function appendTablePartSuffix(captionEl, index) {
  if (!captionEl) return;
  const suffix = formatTablePartSuffix(index);
  const strong = captionEl.querySelector?.(':scope > strong');
  if (strong) {
    strong.append(` ${suffix}`);
  } else {
    captionEl.prepend(`${suffix} `);
  }
}

export function collectBottomEdgeCells(rows) {
  const occupied = [];
  const totalRows = rows.length;
  const bottomCells = [];
  for (let r = 0; r < totalRows; r++) {
    occupied[r] ??= new Set();
    let col = 0;
    for (const cell of rows[r].cells) {
      while (occupied[r].has(col)) col++;
      const rowspan = Math.max(1, Number(cell.getAttribute?.('rowspan') ?? cell.rowSpan) || 1);
      const colspan = Math.max(1, Number(cell.getAttribute?.('colspan') ?? cell.colSpan) || 1);
      for (let rr = r; rr < Math.min(totalRows, r + rowspan); rr++) {
        occupied[rr] ??= new Set();
        for (let cc = col; cc < col + colspan; cc++) occupied[rr].add(cc);
      }
      if (r + rowspan >= totalRows) {
        bottomCells.push({ cell, colStart: col, colEnd: col + colspan - 1, isLastRow: r === totalRows - 1 });
      }
      col += colspan;
    }
  }
  return bottomCells;
}

export function collectTopEdgeCells(row) {
  if (!row) return [];
  const topCells = [];
  let col = 0;
  for (const cell of row.cells) {
    const colspan = Math.max(1, Number(cell.getAttribute?.('colspan') ?? cell.colSpan) || 1);
    topCells.push({ cell, colStart: col, colEnd: col + colspan - 1 });
    col += colspan;
  }
  return topCells;
}

function applySplitHeaderBoundaryBorders(firstBodyRow, origFirstBodyBtByCol) {
  if (!firstBodyRow || !origFirstBodyBtByCol) return;
  for (const item of collectTopEdgeCells(firstBodyRow)) {
    const origBt = origFirstBodyBtByCol.get(item.colStart) ?? null;
    if (origBt) {
      item.cell.dataset.bt = origBt;
    } else {
      delete item.cell.dataset.bt;
    }
  }
}

function applySplitBottomBorders(chunkWrapper, origBottomByCol) {
  const tbody = chunkWrapper.querySelector('tbody');
  if (!tbody) return;
  for (const item of collectBottomEdgeCells([...tbody.rows])) {
    const origBb = origBottomByCol.get(item.colStart) ?? null;
    if (origBb) {
      item.cell.dataset.bb = origBb;
    } else {
      delete item.cell.dataset.bb;
      if (!item.isLastRow) item.cell.dataset.rdChunkBottom = 'true';
    }
  }
}

function splitTableAcrossPages(blockElement, tableWrapper, getPage, nextPage, fits) {
  const tableEl = tableWrapper.querySelector('table');
  const tbody = tableEl?.querySelector('tbody');
  if (!tableEl || !tbody) return null;

  const allRows = [...tbody.rows];
  const groups = groupTableRows(allRows);
  if (groups.length < 3) {
    if (getPage().content.childElementCount > 1) {
      nextPage();
      getPage().content.append(blockElement);
    }
    return fits() ? { oversized: 0 } : null;
  }

  const origBottomByCol = new Map();
  for (const item of collectBottomEdgeCells(allRows)) {
    const bb = item.cell.dataset?.bb ?? item.cell.getAttribute?.('data-bb') ?? null;
    for (let c = item.colStart; c <= item.colEnd; c++) origBottomByCol.set(c, bb);
  }

  const headerGroup = groups[0];
  const bodyGroups = groups.slice(1);
  const origFirstBodyBtByCol = new Map();
  if (bodyGroups[0]?.[0]) {
    for (const item of collectTopEdgeCells(bodyGroups[0][0])) {
      const bt = item.cell.dataset?.bt ?? item.cell.getAttribute?.('data-bt') ?? null;
      for (let c = item.colStart; c <= item.colEnd; c++) origFirstBodyBtByCol.set(c, bt);
    }
  }
  const colWidths = measureColumnWidths(tableEl);
  const groupHeights = bodyGroups.map((group) => (
    group.reduce((sum, tr) => sum + tr.getBoundingClientRect().height, 0)
  ));
  const origCaption = tableWrapper.querySelector(':scope > .rd-table-caption');
  const origStart = tableWrapper.dataset.sourceStart ? Number(tableWrapper.dataset.sourceStart) : null;
  const origEnd = tableWrapper.dataset.sourceEnd ? Number(tableWrapper.dataset.sourceEnd) : null;

  applyColumnWidths(tableEl, colWidths);
  tbody.replaceChildren(...headerGroup);
  appendGroupsToBody(tbody, bodyGroups, 0, 1);

  if (!fits() && getPage().content.childElementCount > 1) {
    nextPage();
    getPage().content.append(blockElement);
  }

  let chunkOversized = 0;
  const chunks = [];

  // Re-evaluate first chunk from header + first body group (remove bodyGroups[0] first so fillTableChunk manages it uniformly).
  removeGroupFromBody(bodyGroups[0]);
  const firstCount = fillTableChunk(tbody, bodyGroups, groupHeights, 0, getPage, fits);
  if (!fits()) {
    chunkOversized++;
    getPage().sheet.classList.add('rd-oversized');
  }
  chunks.push({ wrapper: tableWrapper, start: 0, end: firstCount });

  let cursor = firstCount;
  while (cursor < bodyGroups.length) {
    nextPage();
    const cont = tableWrapper.cloneNode(false);
    cont.removeAttribute('id');
    cont.dataset.continued = 'true';
    if (origCaption) {
      const cap = origCaption.cloneNode(true);
      appendTablePartSuffix(cap, chunks.length);
      cont.append(cap);
    }
    const contTable = document.createElement('table');
    applyColumnWidths(contTable, colWidths);
    const contTbody = document.createElement('tbody');
    contTbody.append(...headerGroup.map(cloneHeaderRow));
    contTable.append(contTbody);
    cont.append(contTable);
    getPage().content.append(cont);

    applySplitHeaderBoundaryBorders(bodyGroups[cursor]?.[0], origFirstBodyBtByCol);
    const count = fillTableChunk(contTbody, bodyGroups, groupHeights, cursor, getPage, fits);
    if (!fits()) {
      chunkOversized++;
      getPage().sheet.classList.add('rd-oversized');
    }
    chunks.push({ wrapper: cont, start: cursor, end: cursor + count });
    cursor += count;
  }

  if (chunks.length > 1) {
    if (origCaption) appendTablePartSuffix(origCaption, 0);
    for (let i = 0; i < chunks.length - 1; i++) {
      applySplitBottomBorders(chunks[i].wrapper, origBottomByCol);
    }
  }

  if (origStart != null && origEnd != null && origEnd >= origStart) {
    const span = origEnd - origStart + 1;
    const total = bodyGroups.length;
    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      const startLine = origStart + Math.floor((chunk.start / total) * span);
      const endLine = i === chunks.length - 1
        ? origEnd
        : Math.max(startLine, origStart + Math.floor((chunk.end / total) * span) - 1);
      chunk.wrapper.dataset.sourceStart = String(Math.min(startLine, origEnd));
      chunk.wrapper.dataset.sourceEnd = String(Math.min(endLine, origEnd));
    }
  }

  return { oversized: chunkOversized };
}
