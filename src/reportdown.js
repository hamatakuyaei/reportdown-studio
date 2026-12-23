import MarkdownIt from 'markdown-it';
import katex from 'katex';
import { blocks, kinds, mathRelation } from './blocks.js';
import { inlines } from './inline.js';
import { rewriteMathUnits } from './math-units.js';
import { renderCoverHtml, resolveTemplate } from './templates.js';

const md = new MarkdownIt({ html: true, linkify: true }).use(blocks).use(inlines);
const escape = md.utils.escapeHtml;
const baseImage = md.renderer.rules.image;

function createSourceMap(source) {
  const lines = source.split('\n');
  const starts = [];
  let offset = 0;
  for (const line of lines) {
    starts.push(offset);
    offset += line.length + 1;
  }
  return { lines, starts };
}

function sourcePositions(token, sourceMap) {
  if (!token.map) return [];
  const positions = [];
  let line = token.map[0];
  let offset = 0;
  for (const segment of token.content.split('\n')) {
    while (line < token.map[1]) {
      const column = sourceMap.lines[line].indexOf(segment);
      if (column !== -1) {
        positions.push({ offset, start: sourceMap.starts[line] + column, length: segment.length, line: line + 1 });
        line++;
        break;
      }
      line++;
    }
    offset += segment.length + 1;
  }
  return positions;
}

function indexTargets(state) {
  const { env, tokens } = state;
  const heading = [0, 0, 0, 0, 0, 0];
  const counters = { fig: 0, tbl: 0, eq: 0 };
  let listNumber = 0;
  const listStack = [];
  let bibliography;
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.type === 'heading_open') {
      const level = Number(token.tag[1]) - 1;
      if (level === 0) {
        for (const kind of Object.keys(counters)) counters[kind] = 0;
      }
      listNumber = 0;
      for (let index = 0; index < level; index++) heading[index] ||= 1;
      heading[level]++;
      heading.fill(0, level + 1);
      token.meta = { number: heading.slice(0, level + 1).join('.') };
      token.attrSet('id', `rd-section-${token.meta.number}`);
      if (level === 0) token.attrJoin('class', 'rd-chapter');
    }
    if (token.type === 'rd_list_reset') listNumber = 0;
    if (token.type === 'rd_citation_definition') {
      const entry = { ...token.meta, line: token.map[0] + 1, anchor: `rd-cite-${env.citations.size + 1}` };
      if (env.citations.has(entry.id)) {
        env.diagnostics.push({ line: entry.line, message: `参考文献 ID「${entry.id}」が重複しています。` });
      } else {
        env.citations.set(entry.id, entry);
      }
      bibliography ??= token;
    }

    if (token.type === 'bullet_list_open' || token.type === 'ordered_list_open') {
      const numbered = token.type === 'bullet_list_open' && token.markup === '-';
      listStack.push(numbered ? token : null);
      if (numbered) {
        token.tag = 'ol';
        token.attrSet('class', 'rd-numbered-list');
        token.attrSet('start', String(listNumber + 1));
      }
    }
    if (token.type === 'list_item_open' && listStack.at(-1)) {
      for (let j = i + 1; j < tokens.length; j++) {
        const inner = tokens[j];
        if (inner.type === 'list_item_close' || inner.type === 'bullet_list_open' || inner.type === 'ordered_list_open') break;
        if (inner.type === 'inline') {
          if (/^\{reset\}(?:\s+|$)/u.test(inner.content)) {
            inner.content = inner.content.replace(/^\{reset\}\s*/u, '');
            listNumber = 0;
            if (tokens[i - 1] === listStack.at(-1)) listStack.at(-1).attrSet('start', '1');
          }
          break;
        }
      }
      token.attrSet('value', String(++listNumber));
    }
    if (token.type === 'bullet_list_close' || token.type === 'ordered_list_close') {
      if (listStack.pop()) token.tag = 'ol';
    }

    if (token.meta?.kind && Object.hasOwn(kinds, token.meta.kind)) {
      const target = token.meta;
      target.number = `${heading[0]}.${++counters[target.kind]}`;
      target.label = kinds[target.kind] + target.number;
      target.anchor = `rd-${target.kind}-${env.targets.length + 1}`;
      target.line = token.map[0] + 1;
      target.map = token.map;
      if (target.idLine != null) {
        target.idOffset = env.sourceMap.starts[target.idLine] + env.sourceMap.lines[target.idLine].trimEnd().length;
      }
      const index = env.index[target.kind];
      for (const key of new Set([target.id, target.caption].filter(Boolean))) {
        if (!index.has(key)) index.set(key, []);
        index.get(key).push(target);
      }
      if (target.id && env.targets.some((previous) => previous.kind === target.kind && previous.id === target.id)) {
        env.diagnostics.push({ line: target.line, message: `ID「${target.id}」が重複しています。` });
      }
      env.targets.push(target);
    }
  }
  if (bibliography) bibliography.type = 'rd_bibliography';
  env.keys = Object.fromEntries(Object.entries(env.index).map(([kind, index]) => [kind, [...index.keys()].sort((a, b) => b.length - a.length)]));
  env.keys.cite = [...env.citations.keys()].sort((a, b) => b.length - a.length);
}

function resolveReferences(state) {
  const { env } = state;
  const bibliography = [];
  const parseInline = (text) => md.parseInline(text, env)[0].children;

  function resolve(tokens, fallbackLine, positions = []) {
    for (const token of tokens) {
      const meta = token.meta;
      if (token.children) resolve(token.children, fallbackLine, positions);
      if (token.type === 'rd_unclosed_math') {
        const segment = positions.find(({ offset, length }) => meta.from >= offset && meta.to <= offset + length);
        const line = segment?.line ?? fallbackLine;
        env.diagnostics.push({ line, message: `閉じられていないインライン数式記号「${meta.delimiter}」があります。` });
        continue;
      }
      if (!['rd_reference', 'rd_cite', 'rd_number'].includes(token.type)) continue;
      const segment = positions.find(({ offset, length }) => meta.from >= offset && meta.to <= offset + length);
      const line = segment?.line ?? fallbackLine;
      const warn = (message) => env.diagnostics.push({ line, message });
      if (segment && token.type === 'rd_cite') {
        const from = segment.start + meta.from - segment.offset;
        env.citationRefs.push({ type: token.type, from, to: from + meta.raw.length, line, meta });
      }
      if (segment && token.type !== 'rd_cite') {
        const from = segment.start + meta.from - segment.offset;
        env.references.push({ type: token.type, from, to: from + meta.raw.length, line, meta });
      }
      if (token.type === 'rd_reference') {
        const matches = env.index[meta.kind].get(meta.key) ?? [];
        const explicit = matches.filter((target) => target.id === meta.key);
        const candidates = explicit.length ? explicit : matches;
        if (candidates.length === 1) meta.target = candidates[0];
        else if (candidates.length) warn(`参照先「${meta.key}」が複数あります。明示 ID を指定してください。`);
        else warn(`参照先「${meta.key}」が見つかりません。`);
      }
      if (token.type === 'rd_cite') {
        meta.entries = [...new Set(meta.keys)].map((key) => {
          const entry = env.citations.get(key);
          if (!entry) warn(`参考文献「${key}」が定義されていません。`);
          else if (!entry.number) {
            entry.number = bibliography.length + 1;
            bibliography.push(entry);
          }
          return entry;
        });
      }
    }
  }

  for (const token of state.tokens) {
    const line = (token.map?.[0] ?? 0) + 1;
    if (token.type === 'inline') resolve(token.children, line, sourcePositions(token, env.sourceMap));
    if (token.meta?.caption) {
      token.meta.captionTokens = parseInline(token.meta.caption);
      resolve(token.meta.captionTokens, line);
    }
    if (token.type === 'rd_figure') {
      for (const image of token.meta.images) {
        if (image.label && image.alt) {
          image.altTokens = parseInline(image.alt);
          resolve(image.altTokens, line);
        }
      }
    }
    if (token.type === 'rd_table') {
      for (const row of token.meta.rows) {
        for (const cell of row) {
          cell.tokens = parseInline(cell.text);
          resolve(cell.tokens, line);
        }
      }
    }
  }
  for (const entry of env.citations.values()) {
    if (!entry.number) {
      entry.number = bibliography.length + 1;
      bibliography.push(entry);
    }
    entry.tokens = parseInline(entry.text);
  }
  env.bibliography = bibliography;
}

// parseInline re-enters the core pipeline when captions and table cells are parsed.
md.core.ruler.before('inline', 'rd_index', (state) => {
  if (!state.inlineMode) indexTargets(state);
});
md.core.ruler.after('inline', 'rd_resolve', (state) => {
  if (!state.inlineMode) resolveReferences(state);
});

export function parseReport(source) {
  const normalized = source.replace(/\r\n?/g, '\n').replace(/\0/g, '\uFFFD');
  const env = {
    sourceMap: createSourceMap(normalized),
    cover: null,
    targets: [],
    index: { fig: new Map(), tbl: new Map(), eq: new Map() },
    citations: new Map(),
    citationRefs: [],
    diagnostics: [],
    references: [],
  };
  const tokens = md.parse(normalized, env);
  return { source: normalized, tokens, ...env };
}

function alignMath(source, bare) {
  if (/\\begin\{/.test(source)) return source;
  const explicit = source.split(/\\\\(?:\[[^\]]*\])?\s*/u);
  const lines = explicit.length > 1 ? explicit : source.split('\n').map((line) => line.trim()).filter(Boolean);
  if (lines.length <= 1) return source;
  if (!bare) {
    if (explicit.length === 1 && !lines.every((line) => line.includes('='))) return source;
    return `\\begin{aligned}${lines.map((line) => line.includes('&') ? line : line.replace(/=/u, '&=')).join(' \\\\ ')}\\end{aligned}`;
  }
  let aligned = false;
  const rows = lines.map((line) => {
    let depth = 0;
    let relation = -1;
    for (const token of line.matchAll(/\\[a-z]+|\\.|[{}&=≈≃≅≠≤≥<>]/giu)) {
      const [value] = token;
      if (value === '{') depth++;
      else if (value === '}') depth--;
      else if (!depth && value === '&') {
        aligned = true;
        return line;
      } else if (!depth && relation === -1 && mathRelation.test(value)) relation = token.index;
    }
    if (relation === -1) return line;
    aligned = true;
    return `${line.slice(0, relation)}&${line.slice(relation)}`;
  });
  const environment = aligned ? 'aligned' : 'gathered';
  return `\\begin{${environment}}${rows.join(' \\\\ ')}\\end{${environment}}`;
}

function math(source, displayMode, bare = false) {
  const tex = rewriteMathUnits(source);
  return katex.renderToString(displayMode ? alignMath(tex, bare) : tex, {
    displayMode,
    throwOnError: false,
    strict: 'ignore',
    trust: false,
    maxExpand: 500,
    maxSize: 30,
  });
}

export function renderMathPreview(source, bare = false) {
  return math(source, true, bare);
}

function safeImage(path, env) {
  const source = env.resolveImage?.(path) ?? path;
  return md.validateLink(source) || /^data:image\/(?:avif|webp|bmp|x-icon|svg\+xml);base64,/i.test(source) ? source : '';
}

function renderImage({ path, alt, invert }, env) {
  const cls = invert ? ' class="rd-invert"' : '';
  return `<img src="${escape(safeImage(path, env))}" alt="${escape(alt)}"${cls} decoding="async">`;
}

md.renderer.rules.image = (tokens, index, options, env, renderer) => {
  const token = tokens[index];
  const src = token.attrGet('src');
  token.attrSet('src', safeImage(src, env));
  try { return baseImage(tokens, index, options, env, renderer); }
  finally { token.attrSet('src', src); }
};

const inline = (tokens, env) => md.renderer.renderInline(tokens ?? [], md.options, env);
const sourceRange = (start, end, env) => env.sourceLines ? ` data-source-start="${start}" data-source-end="${end}"` : '';
const tokenRange = (token, env) => sourceRange(token.map[0] + 1, token.map[1], env);
const blank = () => '';
md.renderer.rules.rd_comment = blank;
md.renderer.rules.rd_inline_comment = blank;
md.renderer.rules.rd_cover = blank;
md.renderer.rules.rd_citation_definition = blank;
md.renderer.rules.rd_list_reset = blank;
md.renderer.rules.rd_page_break = () => '<div class="rd-page-break" aria-label="改ページ"></div>\n';
md.renderer.rules.rd_inline_break = () => '<span class="rd-page-break" aria-label="改ページ"></span>';
md.renderer.rules.rd_math = (tokens, index) => ` ${math(tokens[index].content, false)} `;
md.renderer.rules.rd_unclosed_math = (tokens, index) => escape(tokens[index].content);
md.renderer.rules.rd_number = (tokens, index) => escape(tokens[index].content);
md.renderer.rules.rd_reference = (tokens, index) => {
  const { target, raw, insideLink } = tokens[index].meta;
  if (target && insideLink) return target.label;
  return target ? `<a class="rd-ref" href="#${target.anchor}">${target.label}</a>` : `<span class="rd-unresolved">${escape(raw)}</span>`;
};
md.renderer.rules.rd_cite = (tokens, index) => {
  const { entries, keys, insideLink } = tokens[index].meta;
  if (!entries) return escape(tokens[index].meta.raw);
  const links = entries.map((entry, entryIndex) => {
    if (!entry) return `<span class="rd-unresolved">${escape(keys[entryIndex])}?</span>`;
    return insideLink ? entry.number : `<a class="rd-ref" href="#${entry.anchor}">${entry.number}</a>`;
  });
  return `<sup class="rd-citation">(${links.join(', ')})</sup>`;
};
md.renderer.rules.rd_bibliography = (_tokens, _index, _options, env) => `<ol class="rd-bibliography">${env.bibliography.map((entry) => `<li id="${entry.anchor}"${sourceRange(entry.line, entry.line, env)}>${inline(entry.tokens, env)}</li>`).join('')}</ol>\n`;
md.renderer.rules.heading_open = (tokens, index, options, _env, renderer) => {
  const token = tokens[index];
  return renderer.renderToken(tokens, index, options).trimEnd() + `<span class="rd-heading-number">${token.meta.number}</span>`;
};

function caption(tag, target, env, className = '') {
  const cls = className ? ` class="${className}"` : '';
  return `<${tag}${cls}><strong>${target.label}</strong>${target.caption ? ` <span>${inline(target.captionTokens, env)}</span>` : ''}</${tag}>`;
}

md.renderer.rules.rd_figure = (tokens, index, _options, env) => {
  const target = tokens[index].meta;
  const images = target.images.map((image) => {
    const entry = target.invert ? { ...image, invert: false } : image;
    return image.label
      ? `<div class="rd-subfigure">${renderImage(entry, env)}<div>(${image.label}) ${image.altTokens ? inline(image.altTokens, env) : escape(image.alt)}</div></div>`
      : renderImage(entry, env);
  });
  const cls = target.invert ? 'rd-figure rd-invert' : 'rd-figure';
  return `<figure class="${cls}" id="${target.anchor}"${tokenRange(tokens[index], env)}><div class="rd-images">${images.join('')}</div>${caption('figcaption', target, env)}</figure>\n`;
};

md.renderer.rules.rd_mermaid = (tokens, index, _options, env) => {
  const target = tokens[index].meta;
  const id = target.anchor ? ` id="${target.anchor}"` : '';
  const cls = target.invert ? 'rd-figure rd-invert' : 'rd-figure';
  return `<figure class="${cls}"${id}${tokenRange(tokens[index], env)}><pre class="rd-mermaid">${escape(target.content)}</pre>${target.anchor ? caption('figcaption', target, env) : ''}</figure>\n`;
};

md.renderer.rules.rd_table = (tokens, index, _options, env) => {
  const target = tokens[index].meta;
  const rows = target.rows.map((row, rowIndex) => `<tr>${row.map((cell) => {
    const tag = rowIndex ? 'td' : 'th';
    const span = `${cell.rowspan > 1 ? ` rowspan="${cell.rowspan}"` : ''}${cell.colspan > 1 ? ` colspan="${cell.colspan}"` : ''}`;
    const align = cell.alignment ? ` class="rd-align-${cell.alignment}"` : '';
    const cb = cell.borders
      ? ['t', 'b', 'l', 'r'].map((side) => (cell.borders[side] ? ` data-b${side}="${escape(cell.borders[side])}"` : '')).join('')
      : '';
    return `<${tag}${span}${align}${cb}>${inline(cell.tokens, env)}</${tag}>`;
  }).join('')}</tr>`);
  const styleText = [
    target.padding ? `--rd-table-pad:${escape(target.padding)}` : '',
    target.margin ? `--rd-table-margin:${escape(target.margin)}` : '',
  ].filter(Boolean).join(';');
  const styleAttr = styleText ? ` style="${styleText}"` : '';
  const borderAttrs = [];
  if (target.borders) {
    const { all, v, h, top, bottom, head } = target.borders;
    const resolved = {
      v: v ?? all,
      h: h ?? all,
      top: top ?? all,
      bottom: bottom ?? all,
      head: head ?? all,
    };
    for (const [key, val] of Object.entries(resolved)) {
      if (val) borderAttrs.push(` data-tbl-${key}="${escape(val)}"`);
    }
  }
  return `<div class="rd-table" id="${target.anchor}"${borderAttrs.join('')}${styleAttr}${tokenRange(tokens[index], env)}>${caption('div', target, env, 'rd-table-caption')}<table><tbody>${rows.join('')}</tbody></table></div>\n`;
};

md.renderer.rules.rd_equation = (tokens, index, _options, env) => {
  const target = tokens[index].meta;
  return `<div class="rd-equation" id="${target.anchor}"${tokenRange(tokens[index], env)}><div class="rd-equation-math">${math(target.content, true, target.bare)}</div><span class="rd-equation-number">(${target.number})</span></div>\n`;
};

export function renderReport(document, options = {}) {
  const env = { ...document, ...options };
  const template = resolveTemplate(options.template, options.customTemplates);
  const tokens = env.sourceLines ? document.tokens.map((token) => {
    if (!token.tag || !token.map || token.hidden || token.nesting < 0) return token;
    return Object.assign(Object.create(token), { attrs: [
      ...(token.attrs ?? []), ['data-source-start', String(token.map[0] + 1)], ['data-source-end', String(token.map[1])],
    ] });
  }) : document.tokens;
  const replaceAttr = template.replaceDefaultCss ? ' data-replace-css="true"' : '';
  const style = options.includeStyle !== false && (template.css || template.replaceDefaultCss)
    ? `<style class="rd-template-style"${replaceAttr}>${template.css.replace(/<\/style/gi, '<\\/style')}</style>\n`
    : '';
  const coverAttrs = document.cover ? sourceRange(document.cover.startLine, document.cover.endLine, env) : '';
  const cover = renderCoverHtml(document.cover, template, escape, coverAttrs);
  return style + cover + md.renderer.render(tokens, md.options, env);
}
