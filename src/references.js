import { referenceText } from './inline.js';

const structure = (target) => JSON.stringify([
  target.kind,
  target.images?.map((image) => image.path),
  target.rows?.map((row) => row.map(({ text, rowspan, colspan }) => [text, rowspan, colspan])),
  target.content,
]);

export function renameReferences(previous, current, changes) {
  if (!previous || !changes || changes.empty) return [];
  const currentByOffset = new Map(current.targets.map((target) => [target.idOffset, target]));
  const renamed = new Map();
  for (const oldTarget of previous.targets) {
    if (!oldTarget.caption || oldTarget.idOffset == null) continue;
    const lineStart = previous.sourceMap.starts[oldTarget.idLine];
    const nextTarget = currentByOffset.get(changes.mapPos(oldTarget.idOffset, -1))
      ?? currentByOffset.get(changes.mapPos(oldTarget.idOffset, 1));
    if (!nextTarget?.caption || oldTarget.caption === nextTarget.caption || /[{}]/.test(nextTarget.caption)) continue;
    if (changes.mapPos(lineStart, -1) !== current.sourceMap.starts[nextTarget.idLine]) continue;
    if (oldTarget.id !== nextTarget.id || structure(oldTarget) !== structure(nextTarget)) continue;
    const matches = current.index[nextTarget.kind].get(nextTarget.caption);
    if (matches?.length === 1 && matches[0] === nextTarget) renamed.set(oldTarget, nextTarget);
  }
  const edits = [];
  for (const reference of previous.references) {
    const nextTarget = renamed.get(reference.meta.target);
    if (!nextTarget || reference.meta.key !== reference.meta.target.caption) continue;
    const from = changes.mapPos(reference.from, 1);
    const to = changes.mapPos(reference.to, -1);
    if (current.source.slice(from, to) === reference.meta.raw) {
      edits.push({ from, to, insert: referenceText(nextTarget.kind, nextTarget.caption) });
    }
  }
  return edits;
}

function stableReference(target, document, edits, alwaysStable) {
  const candidates = target.kind === 'fig' ? [target.caption, target.id] : [target.id, target.caption];
  for (const key of candidates) {
    if (!key || /[{}]/u.test(key) || (alwaysStable && key !== target.id)) continue;
    const matches = document.index[target.kind].get(key);
    const explicit = matches?.filter((entry) => entry.id === key);
    const resolved = explicit?.length ? explicit : matches;
    if (resolved?.length === 1 && resolved[0] === target) return referenceText(target.kind, key);
  }
  if (target.idOffset == null || target.id) return null;
  const id = `rd-${crypto.randomUUID().slice(0, 12)}`;
  edits.push({ from: target.idOffset, insert: ` {${target.kind}:${id}}` });
  return referenceText(target.kind, id);
}

export function bindNumbers(document, caret = null) {
  const edits = [];
  const references = new Map();
  const targets = new Map(document.targets.map((target) => [target.label, target]));
  for (const reference of document.references) {
    if (reference.type !== 'rd_number' || (caret != null && reference.from <= caret && caret <= reference.to)) continue;
    const target = targets.get(reference.meta.label);
    if (!target) continue;
    if (!references.has(target)) references.set(target, stableReference(target, document, edits, true));
    const insert = references.get(target);
    if (insert) edits.push({ from: reference.from, to: reference.to, insert });
  }
  return edits;
}

export function completeRelative(document, caret) {
  const reference = document.references.find((entry) => entry.to === caret && ['prev', 'next'].includes(entry.meta.key));
  if (!reference) return null;
  const { from, to, meta } = reference;
  const targets = document.targets.filter((target) => target.kind === meta.kind);
  const target = meta.key === 'prev'
    ? targets.findLast((entry) => entry.map[1] < reference.line)
    : targets.find((entry) => entry.line > reference.line);
  return target ? insertReference(document, target, from, to) : null;
}

export function insertReference(document, target, from, to = from) {
  if (target.idOffset != null && from < target.idOffset && target.idOffset < to) return null;
  const edits = [];
  const insert = stableReference(target, document, edits, false);
  if (!insert) return null;
  const shift = edits.filter((edit) => edit.from < from).reduce((total, edit) => total + edit.insert.length, 0);
  edits.push({ from, to, insert });
  return { changes: edits, selection: { anchor: from + shift + insert.length } };
}
