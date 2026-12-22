export function getTableFoldRanges(doc, cmDoc) {
  if (!doc?.tokens || !cmDoc) return [];
  const ranges = [];
  for (const token of doc.tokens) {
    if (token.type !== 'rd_table' || !token.map) continue;
    const startLine = Math.max(1, token.map[0] + 1);
    const endLine = Math.min(cmDoc.lines, token.map[1]);
    if (endLine <= startLine) continue;
    const first = cmDoc.line(startLine);
    const last = cmDoc.line(endLine);
    if (last.to <= first.to) continue;
    ranges.push({
      from: first.to,
      to: last.to,
      startLine,
      endLine,
      hiddenLines: endLine - startLine,
      label: token.meta?.label || '表',
      caption: token.meta?.caption || '',
    });
  }
  return ranges;
}

export function formatTableFoldLabel(range) {
  const title = range.caption ? `${range.label} ${range.caption}` : range.label;
  return `… ${title}（+${range.hiddenLines}行）`;
}
