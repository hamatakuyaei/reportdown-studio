const bracketContents = String.raw`(?:\\[^\r\n]|[^\[\]\\\r\n])*`;
const optionalArgument = String.raw`\[${bracketContents}\]`;
const notation = new RegExp([
  String.raw`%[^\r\n]*`,
  // Preserve TeX optional arguments and commands that take a bracket as a delimiter.
  String.raw`\\(?:sqrt|smash|rule|includegraphics|x(?:[A-Za-z]*(?:arrow|arrows|harpoon(?:up|down)|harpoons|equilibrium)|mapsto|longequal|tofrom)|\\)[ \t]*${optionalArgument}`,
  String.raw`\\(?:newcommand|renewcommand|providecommand)\s*(?:\{\\[A-Za-z@]+\}|\\[A-Za-z@]+)(?:[ \t]*${optionalArgument}){1,2}`,
  String.raw`\\begin\{[pbBvV]?matrix\*\}[ \t]*${optionalArgument}`,
  String.raw`\\(?:left|right|middle|[bB]igg?[lmr]?)\s*[\[\]]`,
  String.raw`\\[^\r\n]`,
  String.raw`\[(${bracketContents})\]`,
].join('|'), 'gu');

function literalBracket(token) {
  if (token === '\\[') return '\\lbrack ';
  if (token === '\\]') return '\\rbrack ';
  return token;
}

function formatUnit(unit) {
  const contents = unit.replace(/\\[^\r\n]|%/gu, (token) => token === '%' ? '\\%' : literalBracket(token));
  return `\\mathrm{\\space{[${contents}}]}`;
}

export function rewriteMathUnits(source, renderUnit) {
  if (!source.includes('[') && !source.includes('\\]')) return source;
  const hasTextMode = /\\(?:text(?:rm|sf|tt|normal|up|it|bf|md)?|emph|mbox|hbox)\b/u.test(source);
  return source.replace(notation, (token, unit) => {
    if (!unit?.trim()) return literalBracket(token);
    if (renderUnit) return renderUnit(unit);
    const tex = formatUnit(unit);
    return hasTextMode ? `\\TextOrMath{\\(${tex}\\)}{${tex}}` : tex;
  });
}
