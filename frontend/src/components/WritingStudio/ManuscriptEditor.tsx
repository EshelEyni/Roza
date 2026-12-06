import { useStudioLanguageAttributes, useStudioTranslation } from "./studioLanguage";
import { AiEdit, AiEditingContext } from "./AiEdit";
import { ManuscriptAudiobook } from "./ManuscriptAudiobook";
import { useManuscriptReadingMarks, type ManuscriptReadingPosition } from "./useManuscriptReadingMarks";
import { ScreenplayToolbar } from "./ScreenplayToolbar";
import {
  isScreenplay,
  screenplayTypes,
  withScreenplay,
  parseScreenplay,
  screenplayStart,
} from "./screenplay";
import { ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { createEditor, Editor, Point, Range, Text, Transforms, Node } from "slate";
import { FocusedEditing, type FocusedEditingHandle, type FocusStart } from "./FocusedEditing";
import { focusPoint } from "./focusedEditingSlate";
import { parseFocusPosition, type FocusMode } from "./focusedEditingPieces";
import { ChapterAnnotation } from "../../../../shared/types/books";
import { AnnotationMargin } from "./AnnotationMargin";
import { annotationSentenceRange, manuscriptLines, transformAnnotations, validAnchor } from "./annotations";
import { ReadingGoToLine } from "./ReadingGoToLine";
import type { DraftComparisonMark } from "./draftComparison";
import { findManuscriptMatches, ManuscriptFind, type ManuscriptFindOptions } from "./ManuscriptFind";
import { isGoToLineShortcut } from "./goToLineInput";
import { Editable, ReactEditor, Slate, useSlate, withReact } from "slate-react";
import { HistoryEditor, withHistory } from "slate-history";
import { SlateCustomElement } from "../../../../shared/types/books";
import { TextEditorElement } from "../SlateTextEditor/TextEditorElement";
import { Leaf } from "../SlateTextEditor/Leaf";
import { btns } from "../SlateTextEditor/textEditorBtns";
import {
  getIsActive,
  onFormatText,
} from "../SlateTextEditor/textEditorService";

function FocusToggle({ mode, onPick }: { mode: FocusMode | null; onPick: (mode: FocusMode) => void }) {
  const t = useStudioTranslation();
  const options: [FocusMode, string, string][] = [
    ["sentence", t("Sentence"), t("Sentence mode: edit one sentence at a time. Mark text first to start there.")],
    ["paragraph", t("Paragraph"), t("Paragraph mode: edit one paragraph at a time. Mark text first to edit exactly that text.")],
  ];
  return (
    <span className="ws-focus-toggle" role="group" aria-label={t("Focused editing")}>
      {options.map(([value, label, title]) => (
        <button
          key={value}
          type="button"
          aria-pressed={mode === value}
          title={title}
          // Keep the marked text: the editor's or the focus box's selection decides where to start.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onPick(value)}
        >{label}</button>
      ))}
    </span>
  );
}

function Toolbar({
  onAddNote,
  noteCount,
  screenplayControls,
  aiEditing,
  focusControls,
  focusing = false,
}: {
  onAddNote?: () => void;
  noteCount: number;
  screenplayControls?: ReactNode;
  aiEditing?: AiEditingContext;
  focusControls?: ReactNode;
  focusing?: boolean;
}) {
  const t = useStudioTranslation();
  const editor = useSlate() as ReturnType<typeof useSlate> & HistoryEditor;
  // Formatting acts on the full text; while focusing, the focus box has its own actions.
  if (focusing)
    return (
      <div className="ws-toolbar" role="toolbar" aria-label={t("Text formatting")}>
        <div className="ws-toolbar-end">{focusControls}</div>
      </div>
    );
  return (
    <div className="ws-toolbar" role="toolbar" aria-label={t("Text formatting")}>
      {btns.slice(0, 8).map((button) => (
        <button
          key={button.format}
          type="button"
          aria-label={t(button.format.replace(/-/g, " "))}
          title={t(button.format.replace(/-/g, " "))}
          aria-pressed={getIsActive(editor, button)}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onFormatText({ editor, button })}
        >
          {button.icon}
        </button>
      ))}
      <details className="ws-alignment">
        <summary
          onMouseDown={(event) => event.preventDefault()}
          title={t("Paragraph alignment")}
        >{t("Align")}</summary>
        <div>
          {btns.slice(8).map((button) => (
            <button
              key={button.format}
              type="button"
              aria-label={t("Align {0}", t(button.format))}
              title={t("Align {0}", t(button.format))}
              aria-pressed={getIsActive(editor, button)}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onFormatText({ editor, button })}
            >
              {button.icon}
            </button>
          ))}
        </div>
      </details>
      <span className="ws-toolbar-divider" />
      <button
        type="button"
        aria-label={t("Undo")}
        title={t("Undo (Ctrl/Cmd+Z)")}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => HistoryEditor.undo(editor)}
      >
        ↶
      </button>
      <button
        type="button"
        aria-label={t("Redo")}
        title={t("Redo (Ctrl/Cmd+Shift+Z)")}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => HistoryEditor.redo(editor)}
      >
        ↷
      </button>
      <div className="ws-toolbar-end">
        {focusControls}
        {aiEditing && <AiEdit context={aiEditing} />}
        {screenplayControls}
        {onAddNote && (
          <button
            type="button"
            className="ws-add-selection-note"
            onMouseDown={(event) => event.preventDefault()}
            onClick={onAddNote}
            title={t("Add note to selected text or current paragraph")}
          >{t("+ Note (")}{noteCount})
          </button>
        )}
      </div>
    </div>
  );
}
export function ManuscriptEditor({
  audiobook,
  audiobookKey,
  audiobookHeader,
  audiobookState,
  readingPosition,
  value,
  format = "prose",
  onChange,
  readOnly = false,
  reading = false,
  annotationsReadOnly = readOnly,
  label = "Manuscript",
  placeholder,
  annotations,
  showAnnotations = true,
  legacyNotes,
  onRevealAnnotations,
  aiEditing,
  primaryFindTarget = false,
  draftComparison,
  focusKey,
}: {
  /** Enables Focused editing; the storage key keeps the last position per chapter. */
  focusKey?: string;
  aiEditing?: AiEditingContext;
  audiobook?: { id: string; title: string; manuscriptId: string };
  audiobookKey?: string;
  audiobookHeader?: HTMLDivElement | null;
  audiobookState?: { open: boolean; onChange: (open: boolean) => void };
  readingPosition?: ManuscriptReadingPosition;
  value: SlateCustomElement[];
  format?: "prose" | "screenplay";
  onChange: (
    value: SlateCustomElement[],
    annotations?: ChapterAnnotation[],
  ) => void;
  annotations?: ChapterAnnotation[];
  showAnnotations?: boolean;
  legacyNotes?: ReactNode;
  onRevealAnnotations?: () => void;
  readOnly?: boolean;
  reading?: boolean;
  annotationsReadOnly?: boolean;
  label?: string;
  placeholder?: string;
  primaryFindTarget?: boolean;
  draftComparison?: ReadonlyMap<string, DraftComparisonMark[]>;
}) {
  const t = useStudioTranslation();
  const { dir: direction } = useStudioLanguageAttributes();
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState("");
  const [findOptions, setFindOptions] = useState<ManuscriptFindOptions>({ matchCase: false, wholeWord: false });
  const [findIndex, setFindIndex] = useState(0);
  const [findFocus, setFindFocus] = useState(0);
  const [findDocumentVersion, setFindDocumentVersion] = useState(0);
  // Line count while Read Mode's Go to line dialog is open.
  const [goToLineTotal, setGoToLineTotal] = useState<number | null>(null);
  const [activeNote, setActiveNote] = useState<string | null>(null);
  const activeAnchor = annotations?.find(
    (note) => note.id === activeNote,
  )?.anchor;
  const notes = useRef(annotations || []);
  const receivedNotes = useRef(annotations);
  if (receivedNotes.current !== annotations) {
    notes.current = annotations || [];
    receivedNotes.current = annotations;
  }
  const screenplayMode = useRef(format === "screenplay");
  screenplayMode.current = format === "screenplay";
  const editor = useMemo(() => {
    const instance = withHistory(withReact(createEditor()));
    withScreenplay(instance, () => screenplayMode.current);
    const insertData = instance.insertData;
    instance.insertData = (data) => {
      const text = data.getData("text/plain");
      if (
        screenplayMode.current &&
        !data.getData("application/x-slate-fragment") &&
        /[\r\n]/.test(text)
      ) {
        const blocks = parseScreenplay(text);
        if (blocks.length)
          Transforms.insertNodes(instance, blocks, { select: true });
      } else insertData(data);
    };
    const apply = instance.apply;
    instance.apply = (operation) => {
      notes.current = transformAnnotations(notes.current, operation);
      apply(operation);
    };
    return instance;
  }, []);
  const [focusMode, setFocusMode] = useState<FocusMode | null>(null);
  const [focusSession, setFocusSession] = useState(0);
  const focusStart = useRef<FocusStart | null>(null);
  const focusPanel = useRef<FocusedEditingHandle>(null);
  const returnFocus = useRef(false);
  const focusing = !!focusMode && !!focusKey && !readOnly;
  const rememberedPoint = () => {
    try {
      const at = parseFocusPosition(focusKey ? localStorage.getItem(focusKey) : null);
      return at && focusPoint(editor, at);
    } catch {
      return undefined;
    }
  };
  // Like Sentence mode in the reader: marked text decides where a mode starts.
  // Sentence opens the sentence at the mark; Paragraph opens exactly the marked text.
  const pickFocus = (mode: FocusMode) => {
    let point: Point;
    let marked: Range | null = null;
    if (focusing) {
      const now = focusPanel.current?.prepareSwitch();
      if (!now) return;
      point = now.point;
      marked = now.selection;
      if (mode === focusMode && !marked && !(mode === "paragraph" && now.marked)) {
        setFocusMode(null);
        Transforms.select(editor, point);
        returnFocus.current = true;
        return;
      }
    } else {
      const selection = editor.selection && validAnchor(editor, editor.selection) ? editor.selection : null;
      if (selection && Range.isExpanded(selection)) marked = selection;
      point = selection ? Range.start(selection) : rememberedPoint() ?? Editor.start(editor, []);
    }
    if (marked) point = Range.start(marked);
    focusStart.current = { point, marked: mode === "paragraph" ? marked : null };
    setFocusSession((session) => session + 1);
    setFocusMode(mode);
  };
  useEffect(() => {
    // Read mode, recovery and drafts are read-only: leave focus mode, never resume it silently.
    if (readOnly) setFocusMode(null);
  }, [readOnly]);
  useEffect(() => {
    if (focusing || !returnFocus.current) return;
    returnFocus.current = false;
    // Back in the full text: put the caret where the writer stopped.
    requestAnimationFrame(() => {
      try {
        ReactEditor.focus(editor);
        if (editor.selection)
          ReactEditor.toDOMRange(editor, editor.selection).startContainer.parentElement
            ?.scrollIntoView({ block: "center" });
      } catch {
        /* The editor is not mounted. */
      }
    });
  }, [editor, focusing]);
  const readingMarks = useManuscriptReadingMarks(reading, editor, readingPosition);
  const findRoot = readingMarks.root;
  const matches = useMemo(
    () => findManuscriptMatches(editor, findOpen ? findQuery : "", findOptions),
    [editor, findOpen, findQuery, findDocumentVersion, findOptions],
  );
  const currentMatch = Math.min(findIndex, matches.count - 1);
  useEffect(() => {
    const openFind = (event: KeyboardEvent) => {
      if (event.isComposing || event.code !== "KeyF" || !event.ctrlKey || !event.altKey ||
          event.shiftKey || event.metaKey || event.getModifierState("AltGraph")) return;
      const root = findRoot.current;
      const target = event.target;
      if (!root || !(target instanceof Element) || target.closest("dialog[open]")) return;
      const focusedEditor = target.closest("[data-slate-editor], [data-ws-find]");
      const isTarget = focusedEditor ? root.contains(focusedEditor) : primaryFindTarget;
      if (!isTarget) {
        setFindOpen(false);
        return;
      }
      if (event.defaultPrevented) return;
      event.preventDefault();
      if (event.repeat) return;
      setFindOpen(true);
      setFindFocus(request => request + 1);
    };
    window.addEventListener("keydown", openFind);
    return () => window.removeEventListener("keydown", openFind);
  }, [findRoot, primaryFindTarget]);
  useEffect(() => {
    if (currentMatch < 0) return;
    findRoot.current?.querySelector(`[data-ws-find-match="${currentMatch}"]`)
      ?.scrollIntoView({ block: "center", inline: "nearest" });
  }, [currentMatch, matches, findFocus, findRoot]);
  const noteAnchor = activeAnchor ?? null;
  const activeHighlight = reading && validAnchor(editor, noteAnchor) && Range.isExpanded(noteAnchor)
    ? noteAnchor
    : annotationSentenceRange(editor, noteAnchor);
  const persistNotes = (next: ChapterAnnotation[]) => {
    notes.current = next;
    onChange(editor.children as SlateCustomElement[], next);
  };
  const noteCount = annotations?.filter(note => !note.general).length ?? 0;
  const canAddNote = annotations !== undefined && !annotationsReadOnly;
  useEffect(() => {
    if (!reading) {
      setGoToLineTotal(null);
      return;
    }
    const open = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || !isGoToLineShortcut(event)) return;
      event.preventDefault();
      if (!event.repeat) setGoToLineTotal(manuscriptLines(editor).length);
    };
    window.addEventListener("keydown", open);
    return () => window.removeEventListener("keydown", open);
  }, [editor, reading]);
  const goToLine = (number: number) => {
    setGoToLineTotal(null);
    const line = manuscriptLines(editor)[number - 1];
    if (!line) return;
    // Wait for the dialog to close and hand focus back before moving the reading position.
    requestAnimationFrame(() => {
      try {
        readingMarks.revealLine(ReactEditor.toDOMNode(editor, line[0]));
      } catch {
        /* The text changed while the dialog was open. */
      }
    });
  };
  const selectedPassage = () => {
    const editable = findRoot.current?.querySelector<HTMLElement>("[data-slate-editor]");
    const selection = editable?.ownerDocument.getSelection();
    if (!selection?.rangeCount || selection.isCollapsed ||
        !editable?.contains(selection.anchorNode) || !editable.contains(selection.focusNode)) return;
    const anchor = ReactEditor.toSlateRange(editor, selection.getRangeAt(0), {
      exactMatch: false,
      suppressThrow: true,
    });
    if (validAnchor(editor, anchor) && Range.isExpanded(anchor)) {
      return { anchor, quote: selection.toString() };
    }
  };
  const markedReadingSentence = () => {
    const marked = readingMarks.markedSentence.current;
    if (!marked || !findRoot.current?.contains(marked.commonAncestorContainer)) return;
    return annotationSentenceRange(editor, ReactEditor.toSlateRange(editor, marked, {
      exactMatch: false,
      suppressThrow: true,
    }));
  };
  const resumeReadingAtNote = (note: ChapterAnnotation) => {
    const sentence = annotationSentenceRange(editor, note.anchor);
    if (!sentence) return;
    // Closing the card removes its Slate decoration and changes the DOM text leaves.
    requestAnimationFrame(() => {
      const editable = readingMarks.root.current?.querySelector<HTMLElement>("[data-slate-editor]");
      if (!editable || !validAnchor(editor, sentence)) return;
      editable.focus({ preventScroll: true });
      editable.ownerDocument.getSelection()?.removeAllRanges();
      readingMarks.markRange(ReactEditor.toDOMRange(editor, sentence));
    });
  };
  const addSelectionNote = ({ shortcut, line }: { shortcut?: boolean; line?: Range } = {}) => {
    if (!canAddNote) return false;
    const passage = selectedPassage();
    const readingAnchor = reading ? passage?.anchor ?? (!line ? markedReadingSentence() : undefined) : undefined;
    if (shortcut && !readingAnchor) return false;
    if (readingAnchor) {
      readingMarks.clear();
      readingMarks.root.current?.ownerDocument.getSelection()?.removeAllRanges();
    }
    const selection = editor.selection;
    const expandedSelection = !line && selection && Range.isExpanded(selection) ? selection : null;
    const anchor = passage?.anchor ?? line ?? readingAnchor ?? expandedSelection ??
      Editor.range(editor, selection ? selection.anchor.path.slice(0, -1) : [0]);
    const selected = passage || (!readingAnchor && expandedSelection);
    const quote = passage?.quote ?? Editor.string(editor, anchor);
    const note: ChapterAnnotation = {
      id: crypto.randomUUID(),
      content: "",
      anchor,
      quote: selected ? quote : quote.slice(0, 500),
    };
    persistNotes([...notes.current, note]);
    setActiveNote(note.id);
    onRevealAnnotations?.();
    return true;
  };
  return (
    <Slate
      editor={editor}
      initialValue={
        format === "screenplay"
          ? structuredClone(screenplayStart(value))
          : value.length
            ? structuredClone(value)
            : [{ type: "paragraph", children: [{ text: "" }] }]
      }
      onChange={(next) => {
        if (
          editor.operations.some(
            (operation) => operation.type !== "set_selection",
          )
        ) {
          if (findOpen) setFindDocumentVersion(version => version + 1);
          onChange(
            next as SlateCustomElement[],
            annotations === undefined
              ? undefined
              : notes.current.map((note) => ({
                  ...note,
                  anchor: validAnchor(editor, note.anchor) ? note.anchor : null,
                })),
          );
        }
      }}
    >
      {!readOnly && (
        <Toolbar
          focusing={focusing}
          focusControls={focusKey ? <FocusToggle mode={focusing ? focusMode : null} onPick={pickFocus} /> : undefined}
          aiEditing={aiEditing}
          screenplayControls={
            format === "screenplay" ? <ScreenplayToolbar /> : undefined
          }
          noteCount={noteCount}
          onAddNote={canAddNote && (showAnnotations || onRevealAnnotations) ? () => addSelectionNote() : undefined}
        />
      )}
      {reading && audiobook && audiobookHeader && audiobookState && (
        <ManuscriptAudiobook key={audiobookKey} chapter={audiobook} header={audiobookHeader} root={readingMarks.root} markedSentence={readingMarks.markedSentence}
          open={audiobookState.open} onOpenChange={audiobookState.onChange} onPositionChange={readingMarks.saveRangePosition} />
      )}
      {reading && canAddNote && (
        <button
          type="button"
          className="ws-add-selection-note"
          aria-keyshortcuts="Control+Alt+N"
          title={t("Add a note to the selected text or marked sentence (Ctrl+Alt+N)")}
          onMouseDown={event => event.preventDefault()}
          onClick={() => addSelectionNote()}
        >{t("+ Note (")}{noteCount})
        </button>
      )}
      {focusing && focusStart.current ? (
        <FocusedEditing key={focusSession} ref={focusPanel} mode={focusMode!} start={focusStart.current} storageKey={focusKey} />
      ) : (
      <div
        ref={findRoot}
        className={
          [annotations !== undefined && "ws-annotated-editor", reading && "ws-reading-editor"].filter(Boolean).join(" ")
        }
      >
        <Editable
          autoFocus={
            !readOnly &&
            format === "screenplay" &&
            value.every((node) => Node.string(node) === "")
          }
          className={`ws-prose ${reading ? "ws-prose-reading" : ""} ${format === "screenplay" ? "sp-page" : ""}`}
          tabIndex={reading ? 0 : undefined}
          onClick={readingMarks.onClick}
          onKeyDownCapture={event => {
            if (reading && canAddNote && !event.repeat && !event.nativeEvent.isComposing &&
                event.ctrlKey && event.altKey && !event.shiftKey && !event.metaKey &&
                !event.getModifierState("AltGraph") && event.code === "KeyN" && addSelectionNote({ shortcut: true })) {
              event.preventDefault();
              return;
            }
            readingMarks.onKeyDown?.(event);
          }}
          onKeyDown={(event) => {
            if (readOnly || event.nativeEvent.isComposing) return;
            if (event.ctrlKey || event.metaKey) {
              const button = btns
                .slice(0, 3)
                .find((button) => button.keyboardSequence.key === event.code);
              if (button && !event.shiftKey && !event.altKey) {
                event.preventDefault();
                onFormatText({ editor, button });
                return;
              }
            }
            if (format !== "screenplay") return;
            if (event.key === "Enter" && event.shiftKey) {
              event.preventDefault();
              Transforms.insertText(editor, "\n");
              return;
            }
            if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
              const index = editor.selection?.anchor.path[0] ?? 0;
              const block = editor.children[index];
              if (!("children" in block) || !block.children.every(Text.isText))
                return;
              event.preventDefault();
              const type = "type" in block ? String(block.type) : "action";
              Transforms.setNodes(
                editor,
                {
                  type: screenplayTypes[
                    (screenplayTypes.indexOf(
                      isScreenplay(type) ? type : "action",
                    ) +
                      1) %
                      screenplayTypes.length
                  ],
                } as never,
                { at: [index] },
              );
            }
          }}
          // Override Slate's measured placeholder height with the writing-area height.
          style={{ minHeight: "var(--ws-editor-min-height, 42vh)" }}
          aria-label={t(label)}
          dir={direction === "rtl" ? "rtl" : "auto"}
          readOnly={readOnly}
          spellCheck
          placeholder={
            draftComparison ? undefined : format === "screenplay" ? "INT. LOCATION - DAY" : placeholder ?? t("Begin here. The next sentence is yours.")
          }
          renderElement={(props) => <TextEditorElement {...props} />}
          decorate={([node, path]) => {
            if (!Text.isText(node)) return [];
            const key = path.join(".");
            const found = matches.highlights.get(key) ?? [];
            const intersection = activeHighlight && Range.intersection(
              Editor.range(editor, path),
              activeHighlight,
            );
            const decorations = intersection ? [...found, { ...intersection, annotationActive: true }] : found;
            const comparison = draftComparison?.get(key);
            return comparison ? [...decorations, ...comparison] : decorations;
          }}
          renderLeaf={props => {
            const { annotationActive, findMatch, draftAddition, draftDeletion, draftAddedBreak } = props.leaf as Text & DraftComparisonMark & {
              annotationActive?: boolean;
              findMatch?: number;
            };
            let children = annotationActive
              ? <mark className="ws-annotation-highlight">{props.children}</mark>
              : props.children;
            if (draftAddition) children = <ins className="ws-draft-insertion">{children}</ins>;
            if (findMatch !== undefined) {
              children = (
                <mark className="ws-manuscript-match" data-ws-find-match={findMatch}
                  data-current={findMatch === currentMatch}>
                  {children}
                </mark>
              );
            }
            return (
              <Leaf {...props}>
                {draftDeletion && <del className="ws-draft-deletion" contentEditable={false}>{draftDeletion}</del>}
                {draftAddedBreak && <ins className="ws-draft-break" contentEditable={false} aria-label={t("Added paragraph break")}>{"\u21b5"}</ins>}
                {children}
              </Leaf>
            );
          }}
        />
        {reading && <div className="ws-reading-highlights" aria-hidden="true" />}
        {annotations !== undefined && (
          <AnnotationMargin
            notes={annotations}
            active={activeNote}
            onActive={setActiveNote}
            onAddAtLine={line => addSelectionNote({ line })}
            onConfirm={reading ? resumeReadingAtNote : undefined}
            onReveal={onRevealAnnotations}
            visible={showAnnotations}
            readOnly={annotationsReadOnly}
            onChange={persistNotes}
            legacyNotes={legacyNotes}
          />
        )}
        {findOpen && (
          <ManuscriptFind
            query={findQuery}
            count={matches.count}
            current={currentMatch}
            focusRequest={findFocus}
            options={findOptions}
            onOptions={options => {
              setFindOptions(options);
              setFindIndex(0);
            }}
            onQuery={query => {
              setFindQuery(query);
              setFindIndex(0);
            }}
            onStep={direction => {
              if (matches.count) {
                setFindIndex((currentMatch + direction + matches.count) % matches.count);
              }
            }}
            onClose={() => {
              setFindOpen(false);
              findRoot.current?.querySelector<HTMLElement>("[data-slate-editor]")
                ?.focus({ preventScroll: true });
            }}
          />
        )}
      </div>
      )}
      {reading && goToLineTotal !== null && (
        <ReadingGoToLine
          total={goToLineTotal}
          onGo={goToLine}
          onCancel={() => setGoToLineTotal(null)}
        />
      )}
    </Slate>
  );
}
