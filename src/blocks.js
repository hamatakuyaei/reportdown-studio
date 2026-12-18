import { rewriteMathUnits } from './math-units.js';

export const kinds = { fig: '図', tbl: '表', eq: '式' };
export const aliases = { f: 'fig', t: 'tbl', e: 'eq', c: 'cite', 図: 'fig', 表: 'tbl', 式: 'eq' };
export const canonicalKind = (kind) => aliases[kind] ?? kind;

const imagePattern = /^!\[((?:\\.|\[(?:\\.|[^\[\]\\])*\]|[^\[\]\\])*)\]\(\s*(<[^<>\n]+>|(?:\\.|[^\s()\\]|\([^()]*\))+)(?:\s+"[^"]*")?\s*\)$/u;
const captionPattern = /^(fig|図題|図|tbl|表)\s*[:：]\s*(.*)$/u;
const identifierPattern = /\s*\{(fig|tbl|eq|f|t|e)\s*[:：]\s*([^{}\s]+)\}\s*$/u;
const citationDefinition = /^[-*+]\s+\(\s*@(?:cite|c)\s*[:：]\s*([^\s,)]+)\s*\)\s+(.+)$/u;
const pageBreak = /^<bp\s*\/?>\s*$/iu;
const listReset = /^<reset\s*\/?>\s*$/iu;
export const mathRelation = /[=≈≃≅≠≤≥<>]|\\(?:approx|simeq|sim|equiv|ne|neq|le|leq|ge|geq|lt|gt)\b/u;

function isBareEquation(text) {
  if (/\]\s*\(/u.test(text)) return false;
  let hasUnit = false;
  const math = rewriteMathUnits(text, () => {
    hasUnit = true;
    return ' ';
  }).replace(/\\(?:text|textrm|operatorname)\{[^{}]*\}/gu, 'x').trim();
  if (!/^[\p{Script=Latin}\p{Script=Greek}\d\s\\{}()[\],.!'+*/=<>^_&≈≃≅≠≤≥±×÷−-]+$/u.test(math)) return false;
  if (!/[\p{L}\d]/u.test(math) || /^(?:[>*_]|[-+]\s|\d+[.)]\s)|<[a-z][^>]*>|\]\s*\(|\/\/|\b[\w-]+\.[a-z]{2,}\b|==/iu.test(math)) return false;
  return mathRelation.test(math)
    || (hasUnit && /^(?:\p{L}|[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?)$/iu.test(math))
    || /[\p{L}\d})\]]\s*(?:\^|_\{)|\\[a-z]+\b|[±×÷−]/iu.test(math)
    || /(?:^|[\s(])(?:\d+(?:\.\d+)?|\p{L})\s*[+*/-]\s*(?:\d+(?:\.\d+)?|\p{L})(?=$|[\s)])/u.test(math);
}

function withIdentifier(text, kind) {
  const match = identifierPattern.exec(text);
  if (match && canonicalKind(match[1]) === kind) {
    return { text: text.slice(0, match.index).trim(), id: match[2] };
  }
  return { text: text.trim() };
}

function normalizeCssLengths(value) {
  const parts = String(value ?? '').trim().split(/\s+/u).filter(Boolean);
  if (!parts.length || parts.length > 4) return null;
  const normalized = [];
  for (const part of parts) {
    if (/^\d+(?:\.\d+)?$/u.test(part)) normalized.push(part === '0' ? '0' : `${part}px`);
    else if (/^\d+(?:\.\d+)?(?:px|pt|em|rem|mm|cm|%)$/iu.test(part)) normalized.push(part.toLowerCase());
    else return null;
  }
  return normalized.join(' ');
}

const tableBorderStyles = {
  none: 'none',
  normal: 'normal',
  solid: 'normal',
  double: 'double',
  bold: 'bold',
  thick: 'bold',
};

function normalizeTableBorder(value) {
  return tableBorderStyles[String(value ?? '').trim().toLowerCase()] ?? null;
}

function isCellAttrBody(body) {
  const parts = body.trim().split(/\s+/u).filter(Boolean);
  return parts.length > 0 && parts.every((part) => /^(?:[rc]=\d+|b[tblr]?=[a-z]+)$/iu.test(part));
}

function parseTableMeta(text, warn, { isPipeRow = false } = {}) {
  let rest = String(text ?? '').trim();
  const result = { text: rest, id: undefined, padding: undefined, margin: undefined, borders: undefined };
  while (true) {
    const block = /\s*\{([^{}]+)\}\s*$/u.exec(rest);
    if (!block) break;
    const body = block[1].trim();
    if (isPipeRow && isCellAttrBody(body)) break;
    let matched = false;
    const nextAttrs = {};
    const nextBorders = {};
    const idOnly = /^(tbl|t)\s*[:：]\s*([^\s]+)$/u.exec(body);
    if (idOnly) {
      result.id ??= idOnly[2];
      matched = true;
    } else {
      const tokens = body.replace(/(?:^|\s)(tbl|t)\s*[:：]\s*([^\s]+)/gu, (_, _k, id) => {
        result.id ??= id;
        matched = true;
        return '';
      });
      const attrPattern = /\b(pad|padding|margin|border|b|vborder|v|hborder|h|top|bottom|bot|header|head)\s*=\s*([^}]+?)(?=\s+(?:pad|padding|margin|border|b|vborder|v|hborder|h|top|bottom|bot|header|head|tbl|t)\s*[:=]|$)/giu;
      const leftover = tokens.replace(attrPattern, '').trim();
      if (leftover) break;
      for (const attr of tokens.matchAll(attrPattern)) {
        matched = true;
        const rawKey = attr[1].toLowerCase();
        const rawVal = attr[2].trim();
        if (rawKey === 'pad' || rawKey === 'padding' || rawKey === 'margin') {
          const key = rawKey === 'margin' ? 'margin' : 'padding';
          const valid = normalizeCssLengths(rawVal);
          if (valid) nextAttrs[key] = valid;
          else warn?.(`表の余白指定「${rawVal}」の形式が正しくありません。`);
        } else {
          const style = normalizeTableBorder(rawVal);
          if (!style) {
            warn?.(`表の罫線指定「${rawVal}」は none / normal / double / bold のいずれかを指定してください。`);
          } else if (rawKey === 'border' || rawKey === 'b') {
            nextBorders.all = style;
          } else if (rawKey === 'v' || rawKey === 'vborder') {
            nextBorders.v = style;
          } else if (rawKey === 'h' || rawKey === 'hborder') {
            nextBorders.h = style;
          } else if (rawKey === 'top') {
            nextBorders.top = style;
          } else if (rawKey === 'bottom' || rawKey === 'bot') {
            nextBorders.bottom = style;
          } else if (rawKey === 'head' || rawKey === 'header') {
            nextBorders.head = style;
          }
        }
      }
    }
    if (!matched) break;
    Object.assign(result, nextAttrs);
    if (Object.keys(nextBorders).length) {
      result.borders = { ...nextBorders, ...(result.borders ?? {}) };
    }
    rest = rest.slice(0, block.index).trim();
  }
  result.text = rest;
  return result;
}

function parseFigureMeta(text) {
  let rest = String(text ?? '').trim();
  const result = { text: rest, id: undefined, invert: false };
  while (true) {
    const block = /\s*\{([^{}]+)\}\s*$/u.exec(rest);
    if (!block) break;
    const body = block[1].trim();
    let matched = false;
    let nextId = result.id;
    let nextInvert = result.invert;
    const tokens = body.replace(/(fig|f)\s*[:：]\s*([^\s]+)/gu, (_, _k, id) => {
      nextId ??= id;
      matched = true;
      return '';
    });
    const parts = tokens.trim().split(/\s+/u).filter(Boolean);
    if (parts.length && parts.every((part) => /^invert$/iu.test(part))) {
      nextInvert = true;
      matched = true;
    } else if (parts.length) {
      matched = false;
    }
    if (!matched) break;
    result.id = nextId;
    result.invert = nextInvert;
    rest = rest.slice(0, block.index).trim();
  }
  result.text = rest;
  return result;
}

function image(text, md) {
  const { text: body, id, invert } = parseFigureMeta(text);
  const match = imagePattern.exec(body);
  if (!match) return null;
  const path = md.utils.unescapeAll(match[2].replace(/^<|>$/g, ''));
  const alt = md.utils.unescapeAll(match[1]);
  return { alt, path, id, invert };
}

export function pipeCells(line) {
  const cells = [''];
  let code = 0;
  let separators = 0;
  for (let index = 0; index < line.length; index++) {
    const character = line[index];
    if (character === '\\' && index + 1 < line.length) {
      cells[cells.length - 1] += character + line[++index];
    } else if (character === '`' || character === '$') {
      let end = index + 1;
      while (line[end] === character) end++;
      const marker = character === '`' ? end - index : -(end - index);
      if (code === marker) code = 0;
      else if (!code && line.indexOf(line.slice(index, end), end) !== -1) code = marker;
      cells[cells.length - 1] += line.slice(index, end);
      index = end - 1;
    } else if (character === '|' && !code) {
      cells.push('');
      separators++;
    } else {
      cells[cells.length - 1] += character;
    }
  }
  if (!separators) return null;
  if (!cells[0].trim() && line.trimStart().startsWith('|')) cells.shift();
  if (!cells.at(-1)?.trim() && line.trimEnd().endsWith('|')) cells.pop();
  return cells.length ? cells.map((cell) => cell.trim()) : null;
}

export function delimitedRows(source, delimiter) {
  const rows = [];
  let row = [];
  let value = '';
  let quoted = false;
  for (let index = 0; index < source.length; index++) {
    const character = source[index];
    if (quoted && character === '"') {
      if (source[index + 1] === '"') {
        value += '"';
        index++;
      } else {
        quoted = false;
      }
    } else if (!quoted && character === '"' && !value.trim()) {
      value = '';
      quoted = true;
    } else if (!quoted && (character === delimiter || character === '\n')) {
      row.push(value.trim());
      value = '';
      if (character === '\n') {
        rows.push(row);
        row = [];
      }
    } else {
      value += character;
    }
  }
  if (row.length || value || !rows.length) rows.push([...row, value.trim()]);
  return { rows, quoted };
}

function parseCellAttrs(raw, warn) {
  const match = /\s*\{([^{}]+)\}\s*$/u.exec(raw);
  if (!match) return { text: raw, rowspan: 1, colspan: 1, borders: null };
  const parts = match[1].trim().split(/\s+/u).filter(Boolean);
  if (!parts.length) return { text: raw, rowspan: 1, colspan: 1, borders: null };
  let rowspan = 1;
  let colspan = 1;
  let borders = null;
  for (const part of parts) {
    const span = /^([rc])=(\d+)$/iu.exec(part);
    if (span) {
      if (span[1].toLowerCase() === 'r') rowspan = Number(span[2]);
      else colspan = Number(span[2]);
      continue;
    }
    const border = /^(b[tblr]?)=([a-z]+)$/iu.exec(part);
    if (border) {
      const style = normalizeTableBorder(border[2]);
      if (!style) {
        warn?.(`セルの罫線指定「${border[2]}」は none / normal / double / bold のいずれかを指定してください。`);
        return { text: raw, rowspan: 1, colspan: 1, borders: null };
      }
      borders ??= {};
      const key = border[1].toLowerCase();
      if (key === 'b') {
        borders.t = style;
        borders.b = style;
        borders.l = style;
        borders.r = style;
      } else {
        borders[key[1]] = style;
      }
      continue;
    }
    return { text: raw, rowspan: 1, colspan: 1, borders: null };
  }
  return { text: raw.slice(0, match.index), rowspan, colspan, borders };
}

function layoutTable(rows, alignment, warn) {
  const occupied = rows.map(() => new Set());
  const result = rows.map((row, rowIndex) => {
    let column = 0;
    return row.map((raw) => {
      const parsed = parseCellAttrs(raw, warn);
      const rowspan = Math.max(1, Math.min(parsed.rowspan, rows.length - rowIndex));
      const colspan = Math.max(1, Math.min(parsed.colspan, 100));
      if (rowspan !== parsed.rowspan || colspan !== parsed.colspan) warn('セルの結合範囲を表の境界に合わせました。');
      while (Array.from({ length: colspan }, (_, offset) => column + offset).some((position) => occupied[rowIndex].has(position))) column++;
      for (let r = rowIndex; r < rowIndex + rowspan; r++) {
        for (let c = column; c < column + colspan; c++) occupied[r].add(c);
      }
      const cell = { text: parsed.text, rowspan, colspan, column, alignment: alignment[column], borders: parsed.borders };
      column += colspan;
      return cell;
    });
  });
  const width = Math.max(0, ...occupied.map((row) => row.size ? Math.max(...row) + 1 : 0));
  return result.map((row, index) => {
    for (let column = 0; column < width; column++) {
      if (!occupied[index].has(column)) row.push({ text: '', rowspan: 1, colspan: 1, column, alignment: alignment[column], borders: null });
    }
    return row.sort((left, right) => left.column - right.column);
  });
}

export function blocks(md) {
  md.disable('table');

  function reportBlock(state, start, end, silent) {
    const line = (index) => state.src.slice(state.bMarks[index] + state.tShift[index], state.eMarks[index]).trimEnd();
    const first = line(start);
    const warn = (message) => state.env.diagnostics.push({ line: start + 1, message });
    const emit = (type, next, meta = {}) => {
      if (silent) return true;
      const token = state.push(type, '', 0);
      token.block = true;
      token.map = [start, next];
      token.meta = meta;
      state.line = next;
      return true;
    };
    const table = (next, rows, alignment, caption, idLine, format = 'pipe') => {
      if (silent) return true;
      return emit('rd_table', next, {
        ...caption,
        caption: caption.text,
        padding: caption.padding ?? null,
        margin: caption.margin ?? null,
        borders: caption.borders ?? null,
        kind: 'tbl',
        idLine,
        format,
        alignment,
        rawRows: rows,
        rows: layoutTable(rows, alignment, warn),
      });
    };
    const skipBlank = (index) => {
      while (index < end && state.isEmpty(index)) index++;
      return index;
    };

    if (first.startsWith('<!--')) {
      let next = start;
      const firstClose = first.indexOf('-->', 4);
      if (firstClose !== -1) {
        if (/\S/.test(first.slice(firstClose + 3))) return false;
        return emit('rd_comment', start + 1);
      }
      next++;
      while (next < end && !line(next).includes('-->')) next++;
      if (next < end && /-->\s*\S/.test(line(next))) return false;
      if (!silent && next === end) warn('コメントの閉じ記号 --> がありません。');
      return emit('rd_comment', Math.min(next + 1, end));
    }
    if (/^==cover==\s*$/u.test(first)) {
      const atHead = state.tokens.every((token) => token.type === 'rd_comment');
      if (!atHead) {
        if (!silent) warn('表紙ブロック ==cover== は文書の先頭に記述してください。');
        return false;
      }
      let next = start + 1;
      while (next < end && !/^===\s*$/u.test(line(next))) next++;
      if (!silent && next === end) warn('表紙ブロックの閉じ記号 === がありません。');
      if (silent) return true;
      const fields = [];
      const data = {};
      for (let index = start + 1; index < next; index++) {
        const text = line(index).trim();
        if (!text || /^<!--[\s\S]*-->$/.test(text)) continue;
        const match = /^([^:：\n]+?)\s*[:：]\s*(.*)$/u.exec(text);
        if (!match) {
          state.env.diagnostics.push({ line: index + 1, message: '表紙の項目は「項目名: 内容」の形式で記述してください。' });
          continue;
        }
        const key = match[1].trim();
        const value = match[2].trim();
        fields.push({ key, value, line: index + 1 });
        data[key] = value;
      }
      const cover = { fields, data, startLine: start + 1, endLine: Math.min(next + 1, end) };
      state.env.cover = cover;
      return emit('rd_cover', Math.min(next + 1, end), cover);
    }
    if (/^==center==\s*$/u.test(first)) {
      let next = start + 1;
      while (next < end && !/^===\s*$/u.test(line(next))) next++;
      if (!silent && next === end) warn('センタリングブロックの閉じ記号 === がありません。');
      if (silent) return true;
      const open = state.push('rd_center_open', 'div', 1);
      open.block = true;
      open.attrJoin('class', 'rd-center');
      open.map = [start, Math.min(next + 1, end)];
      const oldParent = state.parentType;
      const oldLineMax = state.lineMax;
      state.parentType = 'container';
      state.lineMax = next;
      state.md.block.tokenize(state, start + 1, next);
      state.parentType = oldParent;
      state.lineMax = oldLineMax;
      const close = state.push('rd_center_close', 'div', -1);
      close.block = true;
      state.line = Math.min(next + 1, end);
      return true;
    }
    const centerLine = /^->\s*(.+?)\s*<-\s*$/u.exec(first);
    if (centerLine) {
      if (silent) return true;
      const open = state.push('paragraph_open', 'p', 1);
      open.attrJoin('class', 'rd-center');
      open.map = [start, start + 1];
      const inlineToken = state.push('inline', '', 0);
      inlineToken.content = centerLine[1].trim();
      inlineToken.map = [start, start + 1];
      inlineToken.children = [];
      state.push('paragraph_close', 'p', -1);
      state.line = start + 1;
      return true;
    }
    if (/^==indent==\s*$/u.test(first)) {
      let next = start + 1;
      while (next < end && !/^===\s*$/u.test(line(next))) next++;
      if (!silent && next === end) warn('インデントブロックの閉じ記号 === がありません。');
      if (silent) return true;
      const open = state.push('rd_list_indent_open', 'div', 1);
      open.block = true;
      open.attrJoin('class', 'rd-list-indent');
      open.map = [start, Math.min(next + 1, end)];
      const oldParent = state.parentType;
      const oldLineMax = state.lineMax;
      state.parentType = 'container';
      state.lineMax = next;
      state.md.block.tokenize(state, start + 1, next);
      state.parentType = oldParent;
      state.lineMax = oldLineMax;
      const close = state.push('rd_list_indent_close', 'div', -1);
      close.block = true;
      state.line = Math.min(next + 1, end);
      return true;
    }
    const listIndentLine = /^--[ \t]+(.+)$/u.exec(first);
    if (listIndentLine) {
      if (silent) return true;
      const open = state.push('paragraph_open', 'p', 1);
      open.attrJoin('class', 'rd-list-indent');
      open.map = [start, start + 1];
      const inlineToken = state.push('inline', '', 0);
      inlineToken.content = listIndentLine[1].trim();
      inlineToken.map = [start, start + 1];
      inlineToken.children = [];
      state.push('paragraph_close', 'p', -1);
      state.line = start + 1;
      return true;
    }
    if (pageBreak.test(first)) return emit('rd_page_break', start + 1);
    if (listReset.test(first)) return emit('rd_list_reset', start + 1);

    const reference = citationDefinition.exec(first);
    if (reference) return emit('rd_citation_definition', start + 1, { id: reference[1], text: reference[2] });

    const fence = /^(`{3,}|~{3,})(csv|tsv|mermaid)(?:\s*[:：]\s*(.*))?\s*$/u.exec(first);
    if (fence) {
      const closing = new RegExp(`^${fence[1][0]}{${fence[1].length},}\\s*$`);
      let next = start + 1;
      while (next < end && !closing.test(line(next))) next++;
      if (silent) return true;
      if (next === end) warn('コードフェンスの閉じ記号がありません。');
      const content = state.getLines(start + 1, next, state.sCount[start], false).replace(/\n$/, '');
      const after = Math.min(next + 1, end);
      if (fence[2] === 'mermaid') {
        const { text: caption, id, invert } = parseFigureMeta(fence[3] ?? '');
        return emit('rd_mermaid', after, { kind: caption || id ? 'fig' : null, caption, id, invert, idLine: start, content });
      }
      const { rows, quoted } = delimitedRows(content, fence[2] === 'tsv' ? '\t' : ',');
      if (quoted) warn('区切り表の引用符が閉じられていません。');
      return table(after, rows, [], parseTableMeta(fence[3] ?? '', warn), start, fence[2]);
    }

    if (first === '$$' || /^\$\$.+\$\$(?:\s*\{.*\})?$/u.test(first)) {
      let next = start;
      let closing = first.slice(2);
      let content = '';
      if (first === '$$') {
        next++;
        while (next < end && !/^\$\$(?:\s*\{[^{}]*\})?\s*$/.test(line(next))) next++;
        if (!silent && next === end) warn('数式の閉じ記号 $$ がありません。');
        closing = next < end ? line(next).slice(2) : '';
        content = state.getLines(start + 1, next, state.sCount[start], false).trim();
      } else {
        const split = closing.lastIndexOf('$$');
        content = closing.slice(0, split).trim();
        closing = closing.slice(split + 2);
      }
      return emit('rd_equation', Math.min(next + 1, end), { kind: 'eq', id: withIdentifier(closing, 'eq').id, idLine: next < end ? next : null, content });
    }

    // An unmarked equation can occupy its own paragraph, but cannot interrupt prose.
    if (!silent) {
      const parts = [];
      let id;
      let next = start;
      while (next < end && !state.isEmpty(next) && state.sCount[next] >= state.blkIndent) {
        const row = withIdentifier(line(next), 'eq');
        if (id || !isBareEquation(row.text)) break;
        parts.push(row.text);
        id = row.id;
        next++;
      }
      if (parts.length && (next === end || state.isEmpty(next) || state.sCount[next] < state.blkIndent)) {
        return emit('rd_equation', next, { kind: 'eq', bare: true, id, idLine: next - 1, content: parts.join('\n') });
      }
    }

    const caption = captionPattern.exec(first);
    if (caption && ['fig', '図題', '図'].includes(caption[1])) {
      let next = skipBlank(start + 1);
      const images = [];
      while (next < end) {
        const subfigure = /^\(([a-z])\)\s+(.+)$/.exec(line(next));
        if (!subfigure) break;
        const entry = image(subfigure[2], md);
        if (!entry) break;
        const label = String.fromCharCode(97 + images.length);
        if (!silent && subfigure[1] !== label) warn(`小図の記号は (${label}) の順に記述してください。`);
        images.push({ ...entry, label: subfigure[1] });
        next++;
      }
      if (images.length) {
        const { text, id, invert } = parseFigureMeta(caption[2]);
        return emit('rd_figure', next, { kind: 'fig', caption: text, id, invert, idLine: start, images });
      }
    }

    const entry = image(first, md);
    if (entry) {
      return emit('rd_figure', start + 1, { kind: 'fig', caption: entry.alt, id: entry.id, invert: entry.invert, idLine: start, images: [entry] });
    }

    const rows = [];
    const tableCaption = (match) => match && ['tbl', '表'].includes(match[1]);
    let idLine = null;
    let tableLabel = { text: '' };
    let next = start;
    if (tableCaption(caption)) {
      idLine = start;
      tableLabel = parseTableMeta(caption[2], warn);
      next = skipBlank(start + 1);
    }
    const tableStart = next;
    while (next < end && !/^(?:#{1,6}\s|>|[-*+]\s|\d+[.)]\s|`{3,}|~{3,})/.test(line(next))) {
      const row = next === tableStart && idLine === null ? parseTableMeta(line(next), warn, { isPipeRow: true }) : { text: line(next) };
      const cells = pipeCells(row.text);
      if (!cells) break;
      if (row.id) tableLabel.id = row.id;
      if (row.padding) tableLabel.padding ??= row.padding;
      if (row.margin) tableLabel.margin ??= row.margin;
      if (row.borders) tableLabel.borders = { ...(tableLabel.borders ?? {}), ...row.borders };
      rows.push(cells);
      next++;
    }
    if (!rows.length || (rows.length === 1 && idLine === null)) return false;

    const delimiter = rows[1]?.every((cell) => /^:?-{3,}:?$/.test(cell));
    const alignment = delimiter ? rows.splice(1, 1)[0].map((cell) => {
      if (cell.endsWith(':')) return cell.startsWith(':') ? 'center' : 'right';
      return cell.startsWith(':') ? 'left' : null;
    }) : [];
    if (idLine === null) {
      const afterTable = skipBlank(next);
      const afterCaption = afterTable < end && captionPattern.exec(line(afterTable));
      if (tableCaption(afterCaption)) {
        idLine = afterTable;
        const parsedAfter = parseTableMeta(afterCaption[2], warn);
        tableLabel = {
          ...parsedAfter,
          id: parsedAfter.id ?? tableLabel.id,
          padding: parsedAfter.padding ?? tableLabel.padding,
          margin: parsedAfter.margin ?? tableLabel.margin,
          borders: parsedAfter.borders || tableLabel.borders
            ? { ...(tableLabel.borders ?? {}), ...(parsedAfter.borders ?? {}) }
            : undefined,
        };
        next = afterTable + 1;
      } else {
        idLine = tableStart;
      }
    }
    return table(next, rows, alignment, tableLabel, idLine);
  }

  md.block.ruler.before('fence', 'reportdown', reportBlock, { alt: ['paragraph', 'reference', 'blockquote', 'list'] });
}
