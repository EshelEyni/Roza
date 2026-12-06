import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from "react";
import { Editor, Path, Point, PointRef, Range, RangeRef, Transforms } from "slate";
import { HistoryEditor } from "slate-history";
import { useSlate } from "slate-react";
import { FiChevronLeft, FiChevronRight, FiCornerUpLeft, FiX } from "react-icons/fi";
import { readerSentenceSpans } from "../../services/readerSentenceSpans";
import { captureEdit, rangeText, replaceEditedText } from "./aiEditing";
import {
  deletionSpan,
  focusCommand,
  focusPieces,
  markedNeighbours,
  pieceIndexAt,
  type FocusMode,
  type FocusPosition,
} from "./focusedEditingPieces";
import { focusPoint, linePoint, lines, pieceRange, position, rangeLeaves } from "./focusedEditingSlate";

// Where each focused edit happened, so Undo returns to it. Kept per editor, so it
// survives switching between Sentence and Paragraph mode.
const undoPositions = new WeakMap<Editor, FocusPosition[]>();
import { useStudioLanguageAttributes, useStudioTranslation } from "./studioLanguage";

export type FocusStart = { point: Point; marked: Range | null };
export type FocusSwitch = { point: Point; selection: Range | null; marked: boolean };
export type FocusedEditingHandle = {
  /** Saves the open edit. Returns where the writer is, or null while a delete waits for confirmation. */
  prepareSwitch: () => FocusSwitch | null;
};


export const FocusedEditing = forwardRef<FocusedEditingHandle, {
  mode: FocusMode;
  start: FocusStart;
  storageKey?: string;
  /** Back to the full text. */
  onExit: () => void;
}>(function FocusedEditing({ mode, start, storageKey, onExit }, handle) {
  const editor = useSlate() as ReturnType<typeof useSlate> & HistoryEditor;
  const t = useStudioTranslation();
  const { lang, dir } = useStudioLanguageAttributes();
  const rtl = dir === "rtl";
  const [, rerender] = useState(0);
  const [draft, setDraft] = useState<{ key: string; value: string } | null>(null);
  const [confirm, setConfirm] = useState<number | null>(null);
  const [notice, setNotice] = useState("");
  const textarea = useRef<HTMLTextAreaElement>(null);
  const panel = useRef<HTMLElement>(null);
  // The latest key handler, read by the window listener below.
  const onKey = useRef<(event: KeyboardEvent) => void>(() => {});
  // Refs follow the document through every edit, undo included.
  const cursor = useRef<PointRef | null>(null);
  const marked = useRef<RangeRef | null>(null);
  // Where to rebuild the refs from after a cleanup (React's dev double mount runs one).
  const parked = useRef<FocusStart | null>(null);
  if (!cursor.current) {
    const from = parked.current ?? start;
    parked.current = null;
    cursor.current = Editor.pointRef(editor, from.point, { affinity: "backward" });
    if (mode === "paragraph" && from.marked && Range.isExpanded(from.marked))
      marked.current = Editor.rangeRef(editor, from.marked, { affinity: "outward" });
  }
  useEffect(() => {
    if (!cursor.current) rerender((n) => n + 1);
    return () => {
      parked.current = {
        point: cursor.current?.current ?? start.point,
        marked: marked.current?.current ?? null,
      };
      cursor.current?.unref();
      marked.current?.unref();
      cursor.current = null;
      marked.current = null;
    };
  }, [start]);
  useEffect(() => {
    // Start with the cursor in the box, so typing and shortcuts work at once.
    textarea.current?.focus({ preventScroll: true });
    // Shortcuts work wherever focus is in the panel (a button, the box) or on the page,
    // but never steal Ctrl+arrow word moves from other fields, notes or dialogs.
    const listener = (event: KeyboardEvent) => onKey.current(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 2800);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const sentences = (text: string) =>
    readerSentenceSpans(text.replace(/\r?\n(?:[\t ]*\r?\n)+/g, (breaks) => " ".repeat(breaks.length)), lang);

  /** Everything the panel shows, read fresh from the document. */
  const read = () => {
    const all = lines(editor);
    const pieces = focusPieces(all.map((line) => line.text), mode, sentences);
    const custom = marked.current?.current;
    if (custom && Range.isExpanded(custom)) {
      const [from, to] = Range.edges(custom);
      const near = markedNeighbours(pieces, position(editor, all, from), position(editor, all, to));
      return { all, pieces, range: custom, index: -1, previous: near.previous, next: near.next, custom: true };
    }
    const point = cursor.current?.current ?? Editor.start(editor, []);
    const index = pieceIndexAt(pieces, position(editor, all, point));
    const range = index === -1 ? null : pieceRange(editor, all, pieces[index]);
    return {
      all, pieces, range, index, custom: false,
      previous: index > 0 ? index - 1 : -1,
      next: index !== -1 && index < pieces.length - 1 ? index + 1 : -1,
    };
  };
  const view = read();
  const original = view.range ? rangeText(editor, view.range).text : "";
  const key = view.range ? `${JSON.stringify(view.range)}|${original}` : "";
  const value = draft?.key === key ? draft.value : original;
  const dirty = !!view.range && value !== original;

  const remember = () => {
    if (!storageKey || !cursor.current?.current) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(position(editor, lines(editor), cursor.current.current)));
    } catch {
      /* Storage can be full or blocked. */
    }
  };
  const moveTo = (point: Point) => {
    cursor.current?.unref();
    cursor.current = Editor.pointRef(editor, point, { affinity: "backward" });
    marked.current?.unref();
    marked.current = null;
  };
  const undoStack = () => {
    let stack = undoPositions.get(editor);
    if (!stack) undoPositions.set(editor, (stack = []));
    return stack;
  };
  const moveToPosition = (at: FocusPosition) => {
    const all = lines(editor);
    const point = focusPoint(editor, at) ??
      (all.length ? Editor.end(editor, all[all.length - 1].path) : Editor.start(editor, []));
    moveTo(point);
  };
  const go = (delta: number) => {
    const now = read();
    if (!now.range) return;
    let parts = 1;
    if (dirty) {
      if (!value.trim()) {
        setConfirm(delta);
        return;
      }
      const count = now.pieces.length;
      const at = position(editor, now.all, Range.start(now.range));
      if (!replaceEditedText(editor, captureEdit(editor, now.range), value)) return;
      undoStack().push(at);
      if (!now.custom) {
        parts = read().pieces.length - count + 1;
        if (parts > 1)
          setNotice(t(mode === "sentence" ? "Split into {0} sentences" : "Split into {0} paragraphs", parts));
      }
      if (delta === 0 && parts <= 1) setNotice(t("Saved"));
    }
    setDraft(null);
    setConfirm(null);
    const after = read();
    const target = after.custom
      ? delta > 0 ? after.next : delta < 0 ? after.previous : -1
      : delta > 0 ? after.index + Math.max(parts, 1) : delta < 0 ? after.index - 1 : -1;
    const piece = after.pieces[Math.min(target, after.pieces.length - 1)];
    if (target >= 0 && piece) moveTo(pieceRange(editor, after.all, piece).anchor);
    remember();
    rerender((n) => n + 1);
  };
  const remove = () => {
    const now = read();
    const range = now.range;
    if (!range) return;
    const delta = confirm ?? 0;
    const [from, to] = Range.edges(range);
    const at = position(editor, now.all, from);
    // Where the next piece starts once the text is gone.
    let next: FocusPosition = at;
    Editor.withoutNormalizing(editor, () => {
      if (Path.equals(Path.parent(from.path), Path.parent(to.path)) || !now.custom) {
        const line = now.all[at.block];
        const span = deletionSpan(line.text, at.offset, position(editor, now.all, to).offset);
        if (span.emptiesLine && line.path.length === 1 && editor.children.length > 1) {
          Transforms.removeNodes(editor, { at: line.path });
          next = { block: at.block, offset: 0 };
        } else {
          Transforms.delete(editor, {
            at: { anchor: linePoint(editor, line.path, span.start), focus: linePoint(editor, line.path, span.end) },
          });
          next = { block: at.block, offset: span.start };
        }
      } else Transforms.delete(editor, { at: range });
    });
    undoStack().push(at);
    moveToPosition(next);
    setConfirm(null);
    setDraft(null);
    setNotice(t("Deleted. Press Undo to bring it back."));
    if (delta < 0) {
      const after = read();
      const piece = after.pieces[after.index - 1];
      if (piece) moveTo(pieceRange(editor, after.all, piece).anchor);
    }
    remember();
    rerender((n) => n + 1);
  };
  const undo = () => {
    if (dirty || confirm !== null) {
      setDraft(null);
      setConfirm(null);
      return;
    }
    const at = undoStack().pop();
    if (!at) return;
    HistoryEditor.undo(editor);
    // The document is back to how it was, so the edit's old position is valid again.
    moveToPosition(at);
    remember();
    setNotice(t("Last edit undone"));
    rerender((n) => n + 1);
  };

  useImperativeHandle(handle, () => ({
    prepareSwitch() {
      const field = textarea.current;
      const selected = field && field.selectionEnd > field.selectionStart
        ? [field.selectionStart, field.selectionEnd] as const
        : null;
      if (dirty && !value.trim()) {
        setConfirm(0);
        return null;
      }
      go(0);
      const now = read();
      const point = now.range ? Range.start(now.range) : cursor.current?.current ?? Editor.start(editor, []);
      let selection: Range | null = null;
      if (selected && now.range) {
        // After a save the piece's text is exactly what the box shows, so offsets line up.
        const { points, text } = rangeText(editor, now.range);
        if (selected[1] <= text.length) selection = { anchor: points[selected[0]], focus: points[selected[1]] };
      }
      return { point, selection, marked: now.custom };
    },
  }));

  onKey.current = (event) => {
    if (event.defaultPrevented) return;
    const command = focusCommand(event, rtl);
    if (!command) return;
    const target = event.target instanceof Element ? event.target : null;
    const inside = !!target && !!panel.current?.contains(target);
    if (!inside) {
      // Leave other fields, the notes margin and open dialogs alone.
      if (target?.closest("input, textarea, select, [contenteditable='true'], [role='dialog'], [role='menu']")) return;
      if (document.querySelector("[aria-modal='true']")) return;
    }
    event.preventDefault();
    if (command === "revert") {
      if (dirty || confirm !== null) {
        setDraft(null);
        setConfirm(null);
      } else onExit();
    } else go(command === "previous" ? -1 : 1);
  };

  const unit = mode === "sentence" ? t("Sentence") : t("Paragraph");
  const label = view.custom
    ? (() => {
        const count = original.trim().split(/\s+/).filter(Boolean).length;
        return count === 1 ? t("Marked text · 1 word") : t("Marked text · {0} words", count);
      })()
    : view.index === -1
      ? t("Nothing to edit yet")
      : t("{0} {1} of {2}", unit, view.index + 1, view.pieces.length);
  const progress = view.custom
    ? Math.round(((view.next === -1 ? view.pieces.length : view.next) / Math.max(view.pieces.length, 1)) * 100)
    : view.pieces.length ? Math.round(((view.index + 1) / view.pieces.length) * 100) : 0;
  const context = (index: number) => {
    const piece = view.pieces[index];
    return piece ? view.all[piece.block].text.slice(piece.start, piece.end) : "";
  };
  const status = dirty ? t("Unsaved changes") : notice;
  const fieldId = "ws-focus-draft";

  return (
    <section ref={panel} className="ws-focus" aria-label={t("Focused editing")} lang={lang} dir={dir}>
      {/* No switching inside: to change mode, the writer goes back to the full text. */}
      <div className="ws-focus-header">
        <h2 className="ws-focus-title">{mode === "sentence" ? t("Sentence mode") : t("Paragraph mode")}</h2>
        <button type="button" className="ws-focus-exit" onClick={onExit} title={t("Back to the full text (Esc)")}>
          <FiX aria-hidden="true" />
          {t("Exit")}
        </button>
      </div>
      <div className="ws-focus-status">
        <span className="ws-focus-position">{label}</span>
        <span className="ws-focus-progress" aria-hidden="true"><span style={{ inlineSize: `${progress}%` }} /></span>
        <span className="ws-focus-notice" role="status" data-unsaved={dirty || undefined}>{status}</span>
      </div>
      {view.range ? (
        <>
          <div className="ws-focus-view ws-prose">
            {view.previous !== -1 && <p className="ws-focus-context" dir="auto">{context(view.previous)}</p>}
            <p className="ws-focus-current" dir="auto">
              {rangeLeaves(editor, view.range).map((leaf, index) => {
                let text: ReactNode = leaf.text;
                if (leaf.bold) text = <strong>{text}</strong>;
                if (leaf.italic) text = <em>{text}</em>;
                if (leaf.underline) text = <u>{text}</u>;
                return <span key={index}>{text}</span>;
              })}
            </p>
            {view.next !== -1 && <p className="ws-focus-context" dir="auto">{context(view.next)}</p>}
          </div>
          <label className="ws-focus-label" htmlFor={fieldId}>
            {view.custom ? t("Edit the marked text") : mode === "sentence" ? t("Edit this sentence") : t("Edit this paragraph")}
          </label>
          <textarea
            id={fieldId}
            ref={textarea}
            className="ws-focus-field"
            dir="auto"
            spellCheck
            rows={mode === "sentence" && !view.custom ? 3 : 7}
            value={value}
            onChange={(event) => {
              setConfirm(null);
              setDraft({ key, value: event.target.value });
            }}
          />
          <p className="ws-focus-hint">
            {/* Key names stay left-to-right inside Hebrew text. */}
            <kbd dir="ltr">{rtl ? "Ctrl+→ / Ctrl+←" : "Ctrl+← / Ctrl+→"}</kbd> {t("to move")} ·{" "}
            <kbd dir="ltr">Ctrl+Enter</kbd> {t("to save and go to next")} ·{" "}
            <kbd dir="ltr">Esc</kbd> {dirty ? t("to drop changes") : t("to leave focus mode")}
          </p>
          {confirm !== null && (
            <div className="ws-focus-confirm" role="alertdialog" aria-label={t("Delete this text?")}>
              <span>{view.custom ? t("Delete the marked text?") : mode === "sentence" ? t("Delete this sentence?") : t("Delete this paragraph?")}</span>
              <button type="button" onClick={() => setConfirm(null)}>{t("Keep editing")}</button>
              <button type="button" className="ws-focus-danger" onClick={remove}>{t("Delete")}</button>
            </div>
          )}
        </>
      ) : (
        <p className="ws-focus-empty">{t("This chapter has no text to edit yet.")}</p>
      )}
      <div className="ws-focus-actions">
        <button type="button" onClick={() => go(-1)} disabled={view.previous === -1}>
          <FiChevronLeft className="ws-directional-icon" aria-hidden="true" />
          {t("Previous")}
        </button>
        <span className="ws-focus-actions-middle">
          <button type="button" onClick={undo} disabled={!dirty && confirm === null && !undoPositions.get(editor)?.length}
            aria-label={dirty ? t("Drop unsaved changes") : t("Undo last edit")}
            title={dirty ? t("Drop unsaved changes") : t("Undo last edit")}>
            <FiCornerUpLeft className="ws-directional-icon" aria-hidden="true" />
          </button>
          <button type="button" onClick={() => go(0)} disabled={!dirty}>{t("Save")}</button>
          <button type="button" className="ws-primary ws-focus-next" onClick={() => go(1)} disabled={view.next === -1 && !dirty}>
            {t("Next")}
            <FiChevronRight className="ws-directional-icon" aria-hidden="true" />
          </button>
        </span>
      </div>
    </section>
  );
});
