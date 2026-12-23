import { canonicalKind } from './blocks.js';

const typedReference = /^@(fig|tbl|eq|cite|f|t|e|c|図|表|式)\s*[:：]\s*/u;
const citationGroup = /^[（(]\s*(@(?:cite|c)\s*[:：]\s*[^\s,，、)）]+(?:\s*[,，、]\s*@(?:cite|c)\s*[:：]\s*[^\s,，、)）]+)*)\s*[)）]/u;
const bareKey = /^[^\s@{}<>()\[\]「」『』（）、。，！？；：!?;,]+/u;
const keyContinuation = /^(?:[\p{L}\p{N}_-]|\.[\p{L}\p{N}_.-])/u;

export function referenceText(kind, key) {
  return `@${kind}:${/\s|[「」『』()（）\[\]、。，！？；：!?;,]/u.test(key) ? `{${key}}` : key}`;
}

export function inlines(md) {
  function reportInline(state, silent) {
    const start = state.pos;
    const char = state.src[start];
    if (!'@{$`(（<\\/図表式'.includes(char)) return false;
    const rest = state.src.slice(start, state.posMax);
    const env = state.env;
    const emit = (type, length, meta = {}, content = '') => {
      if (!silent) {
        const token = state.push(type, '', 0);
        token.meta = { ...meta, from: start, to: start + length, raw: rest.slice(0, length), insideLink: state.linkLevel > 0 };
        token.content = content;
      }
      state.pos += length;
      return true;
    };

    if (char === '<') {
      const comment = /^<!--[\s\S]*?-->/.exec(rest);
      if (comment) return emit('rd_inline_comment', comment[0].length);
      const bp = /^<bp\s*\/?>/i.exec(rest);
      if (bp) return emit('rd_inline_break', bp[0].length);
    }

    if (char === '(' || char === '（') {
      const group = citationGroup.exec(rest);
      if (group) {
        const keys = [...group[1].matchAll(/@(?:cite|c)\s*[:：]\s*([^\s,，、)）]+)/gu)].map((match) => match[1]);
        return emit('rd_cite', group[0].length, { keys });
      }
    }

    if (char === '@') {
      const prefix = typedReference.exec(rest);
      if (prefix) {
        const kind = canonicalKind(prefix[1]);
        const tail = rest.slice(prefix[0].length);
        const explicit = /^\{([^{}\n]+)\}/u.exec(tail);
        const known = env.keys?.[kind]?.find((key) => tail.startsWith(key) && !keyContinuation.test(tail.slice(key.length)));
        const bare = bareKey.exec(tail)?.[0].replace(/\.+$/u, '');
        const key = explicit?.[1] ?? known ?? bare;
        if (key) {
          return emit(kind === 'cite' ? 'rd_cite' : 'rd_reference', prefix[0].length + (explicit?.[0].length ?? key.length), { kind, key, keys: [key] });
        }
      }
    }

    if (char === '{') {
      const match = /^\{(e|eq)\s*[:：]\s*([^{}\s]+)\}/u.exec(rest);
      if (match) return emit('rd_reference', match[0].length, { kind: 'eq', key: match[2] });
    }

    if (char === '図' || char === '表' || char === '式') {
      const number = /^[図表式][ \t]*\d+\.\d+(?!\d|\.\d)/u.exec(rest);
      if (number) return emit('rd_number', number[0].length, { label: number[0].replace(/\s/g, '') }, number[0]);
    }

    if ((char === '$' || char === '`') && rest[1] !== char && state.src[start - 1] !== char) {
      let end = 1;
      while (end < rest.length && rest[end] !== '\n' && rest[end] !== char) {
        end += rest[end] === '\\' && rest[end + 1] !== '\n' ? 2 : 1;
      }
      const body = rest[end] === char && rest[end + 1] !== char ? rest.slice(1, end).trim() : '';
      let singlesOnLine = 0;
      for (let i = 0; i < rest.length && rest[i] !== '\n';) {
        if (rest[i] === '\\' && rest[i + 1] !== '\n') { i += 2; continue; }
        if (rest[i] === char) {
          let run = 1;
          while (rest[i + run] === char) run++;
          if (run === 1) singlesOnLine++;
          i += run;
          continue;
        }
        i++;
      }
      const hasProseOrRef = /@(?:fig|tbl|eq|cite|f|t|e|c|図|表|式)\s*[:：]/u.test(body)
        || (!body.includes('\\text') && body.includes('、'));
      const invalidBody = body.includes('。') || (singlesOnLine % 2 === 1 && hasProseOrRef);
      if (body && !invalidBody) {
        return emit('rd_math', end + 1, {}, body);
      }
      if (char === '`') {
        return emit('rd_unclosed_math', 1, { delimiter: char }, char);
      }
    }

    if (rest.startsWith('\\\\')) return emit('hardbreak', 2);
    if (rest.startsWith('//')) {
      const word = state.src.slice(0, start).match(/[^\s<>]+$/u)?.[0] ?? '';
      const inUrl = /(?:[a-z][a-z\d+.-]*:|(?:https?|ftp):\/\/\S*|(?:^|[（(])[\w.-]+\.[a-z]{2,}(?:[/:?#]\S*)?)$/iu.test(word);
      if (!inUrl && !/^\/\/[\w.-]+\.[a-z]{2,}(?:[/:?#]|$)/iu.test(rest)) {
        return emit('hardbreak', 2);
      }
    }
    return false;
  }

  // Markdown-it's fast text rule would consume these characters inside prose.
  md.inline.ruler.at('text', (state, silent) => {
    const match = /[\n!"#$%&'*+,\-./:<=>?@[\\\]^_`{}~(（図表式]/u.exec(state.src.slice(state.pos, state.posMax));
    const end = match ? state.pos + match.index : state.posMax;
    if (end === state.pos) return false;
    if (!silent) state.pending += state.src.slice(state.pos, end);
    state.pos = end;
    return true;
  });
  md.inline.ruler.before('escape', 'reportdown', reportInline);
}
