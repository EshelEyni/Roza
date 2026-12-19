import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { FiGrid, FiLayout, FiMaximize2, FiMinimize2, FiPlus, FiSidebar } from "react-icons/fi";
import type { Book, Chapter, StoryKind } from "../../../../shared/types/books";
import { getDefaultBookDataItem } from "../../services/bookUtilService";
import type { PlanningNavigation } from "./ChapterPlanning";
import type { DraftStore } from "./draftStore";
import { newId } from "./manuscript";
import { useStudioTranslation } from "./studioLanguage";
import type { StoryMapAction, StoryMapPanelState } from "./storyMapChannel";
import {
  applyStoryMapEdit,
  groupLabels,
  laneOrder,
  storyMapData,
  storyMapLanes,
  type Lane,
  type StoryMapSelection,
} from "./storyMapData";
import { moveOnStoryMap, rowKey, useArrowKeys, type ArrowKey } from "./storyMapKeys";
import type { StoryMapGap } from "./storyMapModel";
import { StoryMapPanel } from "./StoryMapPanel";
import { useStoryMapPopout } from "./useStoryMapPopout";
import "./storyMap.css";

type Density = "cards" | "compact";

const densityKey = "roza:studio:story-map-density";

function readDensity(): Density {
  try {
    return localStorage.getItem(densityKey) === "compact" ? "compact" : "cards";
  } catch {
    return "cards";
  }
}

export function StoryMap({
  book,
  store,
  planningNavigation,
  onOpenChapter,
  dark,
  focusMode,
  onFocusModeChange,
}: {
  book: Book;
  store: DraftStore;
  planningNavigation: PlanningNavigation;
  onOpenChapter: (id: string) => void;
  dark: boolean;
  /** Focus mode hides the app header, the book header and the sidebar. */
  focusMode: boolean;
  onFocusModeChange: () => void;
}) {
  const t = useStudioTranslation();
  const [density, setDensity] = useState<Density>(readDensity);
  const [shown, setShown] = useState<Record<StoryKind, boolean>>({
    plotlines: true,
    themes: true,
    characters: true,
  });
  const [focus, setFocus] = useState<string | null>(null);
  const [selection, setSelection] = useState<StoryMapSelection | null>(null);

  const data = useMemo(() => storyMapData(book), [book]);
  const chapters = data.chapters;
  const lanes = useMemo(() => storyMapLanes(data, t), [data, t]);
  const mostWords = Math.max(1, ...chapters.map(c => c.words));
  const totalWords = chapters.reduce((n, c) => n + c.words, 0);
  const selectedIndex = selection ? chapters.findIndex(c => c.id === selection.chapterId) : -1;

  const range = (gap: StoryMapGap) =>
    gap.from === gap.to
      ? t("chapter {0}", gap.from + 1)
      : t("chapters {0}–{1}", gap.from + 1, gap.to + 1);

  function chooseDensity(next: Density) {
    setDensity(next);
    try {
      localStorage.setItem(densityKey, next);
    } catch {
      /* Preferences are optional. */
    }
  }
  function toggleLane(key: string) {
    setSelection(null);
    setFocus(current => (current === key && !selection ? null : key));
  }
  function select(next: StoryMapSelection) {
    if (!chapters.some(c => c.id === next.chapterId)) return;
    if (next.chapterId !== selection?.chapterId) void store.flush();
    setSelection(next);
  }
  function selectChapter(index: number, lane?: Lane) {
    const chapter = chapters[index];
    if (chapter) select({ chapterId: chapter.id, kind: lane?.kind, entityId: lane?.id });
  }
  function closePanel() {
    void store.flush();
    if (selection) setSelection(null);
    else setFocus(null);
  }
  function addChapter() {
    const chapter = {
      ...getDefaultBookDataItem({ bookId: book.id, type: "chapters" }),
      id: newId(),
      name: t("Chapter {0}", chapters.length + 1),
    } as Chapter;
    store.edit(b => ({ ...b, chapters: [...b.chapters, chapter] }));
    setFocus(null);
    setSelection({ chapterId: chapter.id, editSummary: true });
  }
  const language = book.language === "he" ? "he" : "en";
  const grid = useRef<HTMLDivElement>(null);
  const movedByKey = useRef(false);
  function move(key: ArrowKey) {
    const rows = laneOrder.filter(kind => shown[kind]).flatMap(kind => lanes[kind]);
    const next = moveOnStoryMap({ selection, focus }, key, chapters.map(c => c.id), rows, language === "he");
    movedByKey.current = true;
    if (next.selection && next.selection !== selection) select(next.selection);
    setFocus(next.focus);
  }
  useArrowKeys(move);
  // After an arrow key, show the new place and move the keyboard focus there.
  useLayoutEffect(() => {
    if (!movedByKey.current || !grid.current) return;
    movedByKey.current = false;
    const row = selection?.entityId ? `${selection.kind}:${selection.entityId}` : focus;
    const place = grid.current.querySelector<HTMLElement>(
      `[data-place="${CSS.escape(`${selection?.chapterId ?? ""}|${row ?? ""}`)}"]`,
    );
    if (!place) return;
    // The chapter titles and the row names stay in view and cover the edges of the grid.
    const corner = grid.current.querySelector<HTMLElement>(".sm-corner");
    grid.current.style.scrollPadding = "8px";
    grid.current.style.scrollPaddingBlockStart = `${(corner?.offsetHeight ?? 0) + 8}px`;
    grid.current.style.scrollPaddingInlineStart = `${(corner?.offsetWidth ?? 0) + 8}px`;
    place.scrollIntoView({ block: "nearest", inline: "nearest" });
    if (grid.current.contains(document.activeElement)) place.focus({ preventScroll: true });
  }, [selection, focus]);

  // The panel, here or in the pop-out window, asks for every change through this.
  function dispatch(action: StoryMapAction) {
    switch (action.type) {
      case "edit":
        store.edit(b => applyStoryMapEdit(b, action.edit));
        break;
      case "select":
        select({ chapterId: action.chapterId, kind: action.kind, entityId: action.entityId });
        break;
      case "move":
        move(action.key);
        break;
      case "focusLane":
        toggleLane(action.key);
        break;
      case "closePanel":
        closePanel();
        break;
      case "flush":
        void store.flush();
        break;
      case "openChapter":
        void store.flush();
        onOpenChapter(action.chapterId);
        break;
      case "openEntity":
        planningNavigation.onEntity(action.kind, action.entityId);
        break;
    }
  }

  const panelState = useMemo<StoryMapPanelState>(
    () => ({ data, selection, focus, language, dark, bookName: book.name }),
    [data, selection, focus, language, dark, book.name],
  );
  const popout = useStoryMapPopout({ bookId: book.id, state: panelState, onAction: dispatch });

  return (
    <section
      className={`sm sm-${density}${popout.popped ? " sm-popped" : ""}`}
      aria-label={t("Story map")}
    >
      <header className="sm-heading">
        <div>
          <span className="ws-eyebrow">{t("THE SHAPE OF YOUR STORY")}</span>
          <h1>{t("Story map")}</h1>
          <p>
            {t(
              "{0} chapters · {1} words · {2} plotlines · {3} themes · {4} characters",
              chapters.length,
              totalWords.toLocaleString(),
              lanes.plotlines.length,
              lanes.themes.length,
              lanes.characters.length,
            )}
          </p>
        </div>
        <div className="sm-tools">
          <div className="ws-library-filters" role="group" aria-label={t("Rows shown")}>
            {laneOrder.map(kind => (
              <button
                key={kind}
                aria-pressed={shown[kind]}
                onClick={() => setShown(s => ({ ...s, [kind]: !s[kind] }))}
              >
                {t(groupLabels[kind])}
              </button>
            ))}
          </div>
          <div className="ws-segmented sm-density" data-view={density} role="group" aria-label={t("Density")}>
            <button aria-pressed={density === "cards"} onClick={() => chooseDensity("cards")}>
              <FiLayout aria-hidden="true" />{t("Cards")}</button>
            <button aria-pressed={density === "compact"} onClick={() => chooseDensity("compact")}>
              <FiGrid aria-hidden="true" />{t("Compact")}</button>
          </div>
          <button className="ws-primary" onClick={addChapter}>
            <FiPlus aria-hidden="true" /> {t("New chapter")}
          </button>
          {popout.popped && (
            <button type="button" className="sm-quiet sm-tool" onClick={popout.bringBack}>
              <FiSidebar aria-hidden="true" />
              {t("Bring panel back")}
            </button>
          )}
          <button
            type="button"
            className="sm-quiet sm-tool sm-focus-toggle"
            aria-pressed={focusMode}
            onClick={onFocusModeChange}
            title={focusMode ? t("Exit focus mode") : t("Focus mode")}
          >
            {focusMode ? <FiMinimize2 aria-hidden="true" /> : <FiMaximize2 aria-hidden="true" />}
            {focusMode ? t("Exit focus mode") : t("Focus mode")}
          </button>
        </div>
      </header>

      {popout.blocked && (
        <p className="ws-notice ws-error" role="alert">
          {t("The new window did not open. Allow pop-up windows for Roza, then try again.")}
        </p>
      )}
      {!chapters.length ? (
        <p className="ws-empty">
          {t("Your story starts here. Create a chapter to begin mapping your story.")}
        </p>
      ) : (
        <div className="sm-body">
          <div className="sm-scroll" ref={grid} tabIndex={0} aria-label={t("Story grid")} role="region">
            <table className="sm-grid">
              <caption className="ws-sr-only">
                {t("Rows are plotlines, themes and characters. Columns are chapters.")}
              </caption>
              <thead>
                <tr>
                  <th scope="col" className="sm-corner">
                    {density === "cards" && (
                      <span className="ws-muted">{t("Click a row to read its thread.")}</span>
                    )}
                  </th>
                  {chapters.map((chapter, index) => (
                    <th
                      scope="col"
                      key={chapter.id}
                      className={index === selectedIndex ? "is-selected" : undefined}
                    >
                      <button
                        className="sm-chapter"
                        data-place={`${chapter.id}|`}
                        aria-label={t("Chapter {0}: {1}", index + 1, chapter.name || t("Untitled chapter"))}
                        aria-pressed={index === selectedIndex && !selection?.kind}
                        onClick={() => selectChapter(index)}
                      >
                        <span className="sm-chapter-number">
                          {density === "compact" ? index + 1 : t("Ch {0}", index + 1)}
                        </span>
                        {density === "cards" && (
                          <>
                            <strong dir="auto">{chapter.name || t("Untitled chapter")}</strong>
                            <span className="sm-chapter-summary" dir="auto">
                              {chapters[index].summary || t("No summary yet.")}
                            </span>
                          </>
                        )}
                        <span className="sm-bar" aria-hidden="true">
                          <span
                            style={{ width: `${Math.round((chapters[index].words / mostWords) * 100)}%` }}
                          />
                        </span>
                        {density === "cards" && (
                          <small>
                            {chapters[index].words.toLocaleString()} {t("words")}
                          </small>
                        )}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              {laneOrder
                .filter(kind => shown[kind])
                .map(kind => (
                  <tbody key={kind}>
                    <tr className="sm-group">
                      <th scope="colgroup" colSpan={chapters.length + 1}>
                        <span>{t(groupLabels[kind])}</span>
                      </th>
                    </tr>
                    {!lanes[kind].length && (
                      <tr>
                        <td colSpan={chapters.length + 1} className="sm-none">
                          <span>
                            {t("No {0} yet. Add them from a chapter's Chapter Bible.", t(kind))}
                          </span>
                        </td>
                      </tr>
                    )}
                    {lanes[kind].map(lane => {
                      const key = rowKey(lane);
                      const dim = !!focus && focus !== key;
                      return (
                        <tr
                          key={lane.id}
                          className={`sm-lane sm-lane-${kind}${dim ? " is-dim" : ""}`}
                          style={{ "--sm-color": lane.color } as CSSProperties}
                        >
                          <th scope="row">
                            <button
                              className="sm-lane-label"
                              data-place={`|${key}`}
                              aria-pressed={focus === key}
                              onClick={() => toggleLane(key)}
                            >
                              <span className="sm-lane-name">
                                <span className="sm-swatch" aria-hidden="true" />
                                <span dir="auto">{lane.name}</span>
                              </span>
                              {density === "cards" && (
                                <small>
                                  {t("{0} of {1} chapters", lane.count, chapters.length)}
                                </small>
                              )}
                              {lane.gap && (
                                <span className="sm-gap-badge">
                                  {density === "cards"
                                    ? t("Silent in {0}", range(lane.gap))
                                    : "!"}
                                </span>
                              )}
                            </button>
                          </th>
                          {chapters.map((chapter, index) => {
                            const link = lane.links[index];
                            const inGap =
                              !!lane.gap && index >= lane.gap.from && index <= lane.gap.to;
                            const active =
                              selection?.chapterId === chapter.id &&
                              selection.kind === kind &&
                              selection.entityId === lane.id;
                            return (
                              <td
                                key={chapter.id}
                                className={index === selectedIndex ? "is-selected" : undefined}
                              >
                                <button
                                  data-place={`${chapter.id}|${key}`}
                                  className={`sm-cell${link ? " has-beat" : ""}${inGap ? " in-gap" : ""}${active ? " is-active" : ""}`}
                                  aria-label={
                                    link
                                      ? t("{0} in chapter {1}: {2}", lane.name, index + 1, link.note || t("linked"))
                                      : t("{0} is not in chapter {1}", lane.name, index + 1)
                                  }
                                  onClick={() => selectChapter(index, lane)}
                                >
                                  {link && <span className="sm-dot" aria-hidden="true" />}
                                  {link && density === "cards" && (
                                    <span dir="auto">{link.note || t("Linked")}</span>
                                  )}
                                </button>
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                ))}
            </table>
          </div>

          {!popout.popped && (
            <StoryMapPanel
              data={data}
              selection={selection}
              focus={focus}
              dispatch={dispatch}
              onPopOut={popout.popOut}
            />
          )}
        </div>
      )}
    </section>
  );
}
