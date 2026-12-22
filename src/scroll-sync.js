const anchorOffset = (height) => Math.min(120, height * 0.22);

export function connectScroll(view, preview, isCurrent, isEnabled = () => true) {
  const editor = view.scrollDOM;
  let landmarks = [];
  let ignoreEditor;
  let ignorePreview;
  let frame;
  let requested;
  let cursorFollowUntil = 0;

  function follow(direction) {
    if (!isEnabled()) return;
    if (requested !== 'cursor' || direction === 'preview') requested = direction;
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      const next = requested;
      requested = null;
      if (!isEnabled() || !isCurrent() || !landmarks.length || !preview.clientHeight) return;
      if (next === 'preview') followPreview();
      else followEditor(next === 'cursor');
    });
  }

  function followEditor(cursor) {
    const sourceOffset = anchorOffset(editor.clientHeight);
    const position = cursor ? view.state.selection.main.head : editor.scrollTop === 0 ? 0
      : view.lineBlockAtHeight(editor.getBoundingClientRect().top + sourceOffset - view.documentTop).from;
    const line = view.state.doc.lineAt(position).number;
    let nearest;
    let distance = Infinity;
    for (const block of landmarks) {
      const gap = Math.max(block.start - line, line - block.end, 0);
      const prefer = gap === distance && (gap === 0
        ? block.end - block.start < nearest.end - nearest.start
        : block.start > line && nearest.end < line);
      if (gap < distance || prefer) {
        nearest = block;
        distance = gap;
      }
    }
    const target = nearest.element.getBoundingClientRect();
    const bounds = preview.getBoundingClientRect();
    const offset = anchorOffset(bounds.height);
    const ratio = Math.min(1, Math.max(0, (line - nearest.start) / (nearest.end - nearest.start + 1)));
    const y = target.top + target.height * ratio - bounds.top;
    if (cursor && y >= 12 && y <= bounds.height - 24) return;
    preview.scrollTop += y - offset;
    ignorePreview = preview.scrollTop;
  }

  function followPreview() {
    if (!editor.clientHeight) return;
    const bounds = preview.getBoundingClientRect();
    const y = bounds.top + anchorOffset(bounds.height);
    let nearest;
    let distance = Infinity;
    let target;
    for (const block of landmarks) {
      const rect = block.element.getBoundingClientRect();
      const gap = Math.max(rect.top - y, y - rect.bottom, 0);
      if (gap <= distance) {
        nearest = block;
        distance = gap;
        target = rect;
      }
    }
    const ratio = target.height ? Math.max(0, Math.min(1, (y - target.top) / target.height)) : 0;
    const line = Math.min(nearest.end, nearest.start + Math.floor(ratio * (nearest.end - nearest.start + 1)));
    const pos = view.state.doc.line(Math.min(line, view.state.doc.lines)).from;
    const top = view.documentTop + view.lineBlockAt(pos).top - editor.getBoundingClientRect().top;
    editor.scrollTop += top - anchorOffset(editor.clientHeight);
    ignoreEditor = editor.scrollTop;
  }

  editor.addEventListener('wheel', () => { cursorFollowUntil = 0; }, { passive: true });
  editor.addEventListener('scroll', () => {
    if (ignoreEditor === editor.scrollTop) return;
    ignoreEditor = undefined;
    if (!isEnabled()) return;
    follow(performance.now() < cursorFollowUntil ? 'cursor' : 'editor');
  }, { passive: true });
  preview.addEventListener('scroll', () => {
    if (ignorePreview === preview.scrollTop) return;
    ignorePreview = undefined;
    if (!isEnabled()) return;
    follow('preview');
  }, { passive: true });

  return {
    cursor() {
      if (!isEnabled()) return;
      // CodeMirror can scroll on a later frame after a keyboard caret change.
      cursorFollowUntil = performance.now() + 100;
      follow('cursor');
    },
    layout() {
      landmarks = Array.from(preview.querySelectorAll('[data-source-start]'), (element) => ({
        element, start: Number(element.dataset.sourceStart), end: Number(element.dataset.sourceEnd),
      }));
      ignorePreview = preview.scrollTop;
      if (isEnabled()) follow('cursor');
    },
  };
}
