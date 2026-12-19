import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { FiExternalLink } from "react-icons/fi";
import { ManuscriptEditor } from "./ManuscriptEditor";
import { richTextHtml } from "./manuscript";
import { useStudioTranslation } from "./studioLanguage";
import type { StoryMapAction } from "./storyMapChannel";
import {
  groupLabels,
  kindLabels,
  laneOrder,
  storyMapGapThreshold,
  storyMapLanes,
  type Lane,
  type StoryMapChapter,
  type StoryMapData,
  type StoryMapSelection,
} from "./storyMapData";
import type { StoryMapGap } from "./storyMapModel";

/**
 * The Story Map details panel: "Book at a Glance", a chapter's details, or a whole
 * thread. It holds no book data of its own. Data comes in, actions go out, so the
 * main window and the pop-out window render the same component.
 */
export function StoryMapPanel({
  data,
  selection,
  focus,
  dispatch,
  onPopOut,
}: {
  data: StoryMapData;
  selection: StoryMapSelection | null;
  focus: string | null;
  dispatch: (action: StoryMapAction) => void;
  /** Shown only in the main window: moves the panel to its own window. */
  onPopOut?: () => void;
}) {
  const t = useStudioTranslation();
  const chapters = data.chapters;
  const lanes = useMemo(() => storyMapLanes(data, t), [data, t]);
  const allLanes = laneOrder.flatMap(kind => lanes[kind]);
  const focused = allLanes.find(l => `${l.kind}:${l.id}` === focus);
  const selectedIndex = selection ? chapters.findIndex(c => c.id === selection.chapterId) : -1;
  const selected = selectedIndex >= 0 ? chapters[selectedIndex] : undefined;

  // Each chapter opens with its summary read-only, except a chapter that was just added.
  const [editingSummary, setEditingSummary] = useState(!!selection?.editSummary);
  const selectedId = selected?.id;
  useEffect(() => {
    setEditingSummary(!!selection?.editSummary);
    // Only a change of chapter resets the editor; picking another row keeps it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  const range = (gap: StoryMapGap) =>
    gap.from === gap.to ? t("chapter {0}", gap.from + 1) : t("chapters {0}–{1}", gap.from + 1, gap.to + 1);
  const selectChapter = (index: number, lane?: Lane) => {
    const chapter = chapters[index];
    if (chapter) dispatch({ type: "select", chapterId: chapter.id, kind: lane?.kind, entityId: lane?.id });
  };
  const focusLane = (lane: Lane) => dispatch({ type: "focusLane", key: `${lane.kind}:${lane.id}` });
  const close = () => {
    setEditingSummary(false);
    dispatch({ type: "closePanel" });
  };

  const attention = [
    ...allLanes
      .filter(l => l.gap)
      .map(l => ({
        key: `gap:${l.kind}:${l.id}`,
        color: l.color,
        text: t("{0} is silent in {1}.", l.name, range(l.gap!)),
        hint:
          l.kind === "plotlines"
            ? t("A plotline this quiet can feel dropped.")
            : l.kind === "themes"
              ? t("The theme fades from view here.")
              : t("Readers may forget this character."),
        open: () => focusLane(l),
      })),
    ...lanes.plotlines
      .filter(l => !l.count)
      .map(l => ({
        key: `unused:${l.id}`,
        color: l.color,
        text: t("{0} is not in any chapter yet.", l.name),
        hint: t("Click a cell in its row to add its first beat."),
        open: () => focusLane(l),
      })),
  ];
  const missingSummaries = chapters.filter(c => !c.summary).length;
  const firstMissing = chapters.findIndex(c => !c.summary);

  const panelLane =
    selected && selection?.kind && selection.entityId
      ? lanes[selection.kind].find(l => l.id === selection.entityId)
      : undefined;
  const panelLink = panelLane?.links[selectedIndex];

  return (
    <aside className="sm-panel" aria-label={t("Story map details")}>
      {onPopOut && (
        <div className="sm-panel-window">
          <button
            type="button"
            className="sm-quiet"
            onClick={onPopOut}
            aria-label={t("Open in new window")}
            title={t("Open in new window")}
          >
            <FiExternalLink aria-hidden="true" />
            <span>{t("New window")}</span>
          </button>
        </div>
      )}
      {selected ? (
        <>
          <div className="sm-panel-top">
            <span className="ws-eyebrow">{t("Chapter {0} of {1}", selectedIndex + 1, chapters.length)}</span>
            <div>
              <button
                aria-label={t("Previous chapter")}
                disabled={selectedIndex === 0}
                onClick={() => selectChapter(selectedIndex - 1)}
              >
                ‹
              </button>
              <button
                aria-label={t("Next chapter")}
                disabled={selectedIndex === chapters.length - 1}
                onClick={() => selectChapter(selectedIndex + 1)}
              >
                ›
              </button>
              <button onClick={close}>{t("Close")}</button>
            </div>
          </div>
          <h2 dir="auto">{selected.name || t("Untitled chapter")}</h2>
          <p className="sm-meta">
            {selected.words.toLocaleString()} {t("words")}
          </p>

          {panelLane && (
            <section
              className="sm-beat-editor"
              style={{ "--sm-color": panelLane.color } as CSSProperties}
              aria-label={t("Beat for {0}", panelLane.name)}
            >
              <h3>
                <span className="sm-swatch" aria-hidden="true" />
                <span dir="auto">{panelLane.name}</span>
              </h3>
              {panelLink ? (
                <>
                  <label htmlFor="sm-beat-note">{t("What happens to this thread in this chapter?")}</label>
                  <BeatNote
                    key={`${selected.id}:${panelLane.kind}:${panelLane.id}`}
                    note={panelLink.note || ""}
                    placeholder={t("Write the beat in a sentence…")}
                    onChange={note =>
                      dispatch({
                        type: "edit",
                        edit: { type: "setBeat", chapterId: selected.id, kind: panelLane.kind, entityId: panelLane.id, note },
                      })
                    }
                  />
                  <button
                    className="sm-quiet"
                    onClick={() =>
                      dispatch({
                        type: "edit",
                        edit: { type: "removeBeat", chapterId: selected.id, kind: panelLane.kind, entityId: panelLane.id },
                      })
                    }
                  >
                    {t("Remove from this chapter")}
                  </button>
                </>
              ) : (
                <>
                  <p className="sm-hint">{t("{0} is not in this chapter.", panelLane.name)}</p>
                  <button
                    className="ws-primary"
                    onClick={() =>
                      dispatch({
                        type: "edit",
                        edit: { type: "setBeat", chapterId: selected.id, kind: panelLane.kind, entityId: panelLane.id, note: "" },
                      })
                    }
                  >
                    {t("Add to this chapter")}
                  </button>
                </>
              )}
            </section>
          )}

          <ChapterSummary
            bookId={data.bookId}
            chapter={selected}
            editing={editingSummary}
            onEditing={editing => {
              if (!editing) dispatch({ type: "flush" });
              setEditingSummary(editing);
            }}
            onChange={description =>
              dispatch({ type: "edit", edit: { type: "setSummary", chapterId: selected.id, description } })
            }
          />

          {laneOrder.map(kind => {
            const linked = lanes[kind].filter(l => l.links[selectedIndex]);
            return (
              <section className="sm-panel-section" key={kind}>
                <h3>{t(groupLabels[kind])}</h3>
                {linked.length ? (
                  <ul className={`sm-linked sm-linked-${kind}`}>
                    {linked.map(lane => (
                      <li key={lane.id} style={{ "--sm-color": lane.color } as CSSProperties}>
                        <button onClick={() => selectChapter(selectedIndex, lane)}>
                          <span className="sm-swatch" aria-hidden="true" />
                          <span>
                            <strong dir="auto">{lane.name}</strong>
                            {lane.links[selectedIndex]?.note && (
                              <span dir="auto">{lane.links[selectedIndex]!.note}</span>
                            )}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="sm-hint">{t("None in this chapter.")}</p>
                )}
              </section>
            );
          })}

          <div className="sm-panel-actions">
            <button
              className="sm-quiet"
              disabled={selectedIndex === 0}
              onClick={() => dispatch({ type: "edit", edit: { type: "moveChapter", chapterId: selected.id, offset: -1 } })}
            >
              {t("Move earlier")}
            </button>
            <button
              className="sm-quiet"
              disabled={selectedIndex === chapters.length - 1}
              onClick={() => dispatch({ type: "edit", edit: { type: "moveChapter", chapterId: selected.id, offset: 1 } })}
            >
              {t("Move later")}
            </button>
            <button className="ws-primary" onClick={() => dispatch({ type: "openChapter", chapterId: selected.id })}>
              {t("Open chapter")}
            </button>
          </div>
        </>
      ) : focused ? (
        <>
          <div className="sm-panel-top">
            <span className="ws-eyebrow">{t("{0} · read the thread", t(kindLabels[focused.kind]))}</span>
            <div>
              <button onClick={close}>{t("Close")}</button>
            </div>
          </div>
          <h2 className="sm-thread-title" style={{ "--sm-color": focused.color } as CSSProperties}>
            <span className="sm-swatch" aria-hidden="true" />
            <span dir="auto">{focused.name}</span>
          </h2>
          {focused.description && <p className="sm-description" dir="auto">{focused.description}</p>}
          <ThreadList lane={focused} chapters={chapters} range={range} onChapter={i => selectChapter(i, focused)} />
          <div className="sm-panel-actions">
            <button
              className="sm-quiet"
              onClick={() => dispatch({ type: "openEntity", kind: focused.kind, entityId: focused.id })}
            >
              {t("Open full profile")}
            </button>
          </div>
        </>
      ) : (
        <>
          <span className="ws-eyebrow">{t("BOOK AT A GLANCE")}</span>
          <h2>{t("Needs attention")}</h2>
          {attention.length || missingSummaries ? (
            <ul className="sm-attention">
              {attention.map(item => (
                <li key={item.key} style={{ "--sm-color": item.color } as CSSProperties}>
                  <button onClick={item.open}>
                    <span className="sm-swatch" aria-hidden="true" />
                    <span>
                      <strong dir="auto">{item.text}</strong>
                      <span>{item.hint}</span>
                    </span>
                  </button>
                </li>
              ))}
              {!!missingSummaries && (
                <li>
                  <button onClick={() => selectChapter(firstMissing)}>
                    <span className="sm-swatch" aria-hidden="true" />
                    <span>
                      <strong>{t("{0} chapters have no summary.", missingSummaries)}</strong>
                      <span>{t("Open the first one.")}</span>
                    </span>
                  </button>
                </li>
              )}
            </ul>
          ) : (
            <p className="sm-hint">{t("Every thread appears at least every {0} chapters.", storyMapGapThreshold)}</p>
          )}
          <h3>{t("How to read the map")}</h3>
          <ul className="sm-legend">
            <li>{t("Columns are chapters. The bar shows the word count.")}</li>
            <li>{t("Each row is a plotline, theme or character. A card is its beat in that chapter.")}</li>
            <li>{t("Click a row name to read the whole thread.")}</li>
            <li>{t("Click a cell to write or add a beat.")}</li>
            <li>{t("Arrow keys move on the map: left and right between chapters, up and down between rows.")}</li>
            <li>{t("Switch to Compact to see the whole book at once.")}</li>
          </ul>
        </>
      )}
    </aside>
  );
}

/**
 * The beat text. While the author types, it shows what they typed. The saved
 * value comes back a moment later (from the other window, when popped out), and
 * an older copy must not overwrite newer typing.
 */
function BeatNote({ note, placeholder, onChange }: { note: string; placeholder: string; onChange: (note: string) => void }) {
  const [typing, setTyping] = useState<string | null>(null);
  return (
    <textarea
      id="sm-beat-note"
      dir="auto"
      value={typing ?? note}
      placeholder={placeholder}
      onFocus={() => setTyping(note)}
      onBlur={() => setTyping(null)}
      onChange={event => {
        setTyping(event.target.value);
        onChange(event.target.value);
      }}
    />
  );
}

function ChapterSummary({
  bookId,
  chapter,
  editing,
  onEditing,
  onChange,
}: {
  bookId: string;
  chapter: StoryMapChapter;
  editing: boolean;
  onEditing: (editing: boolean) => void;
  onChange: (description: StoryMapChapter["description"]) => void;
}) {
  const t = useStudioTranslation();
  return (
    <section className="sm-panel-section">
      <div className="sm-section-heading">
        <h3>{t("Chapter summary")}</h3>
        <button className="sm-quiet" onClick={() => onEditing(!editing)}>
          {editing ? t("Done") : chapter.summary ? t("Edit summary") : t("Add summary")}
        </button>
      </div>
      {editing ? (
        <div className="sm-summary-editor">
          {/* The editor keeps its own copy of the text, so updates from the other window do not move the caret. */}
          <ManuscriptEditor
            key={`${chapter.id}:summary`}
            value={chapter.description}
            label={t("Chapter summary")}
            aiEditing={{ bookId, chapterId: chapter.id, summary: true }}
            onChange={onChange}
          />
        </div>
      ) : chapter.summary ? (
        <div className="sm-summary" dir="auto" dangerouslySetInnerHTML={{ __html: richTextHtml(chapter.description) }} />
      ) : (
        <p className="sm-hint">{t("No summary yet.")}</p>
      )}
    </section>
  );
}

function ThreadList({
  lane,
  chapters,
  range,
  onChapter,
}: {
  lane: Lane;
  chapters: StoryMapChapter[];
  range: (gap: StoryMapGap) => string;
  onChapter: (index: number) => void;
}) {
  const t = useStudioTranslation();
  const items: ({ gap: StoryMapGap } | { index: number; link: NonNullable<Lane["links"][number]> })[] = [];
  let run: StoryMapGap | null = null;
  lane.links.forEach((link, index) => {
    if (link) {
      if (run) items.push({ gap: run });
      run = null;
      items.push({ index, link });
    } else if (items.length) {
      run = run ? { from: run.from, to: index } : { from: index, to: index };
    }
  });
  if (!items.length) return <p className="sm-hint">{t("This thread is not in any chapter yet.")}</p>;
  return (
    <ol className="sm-thread">
      {items.map(item =>
        "gap" in item ? (
          <li key={`gap:${item.gap.from}`} className="sm-thread-gap">
            {t("Not in {0}", range(item.gap))}
          </li>
        ) : (
          <li key={item.index}>
            <button onClick={() => onChapter(item.index)}>
              <span className="sm-thread-ch">{t("Ch {0}", item.index + 1)}</span>
              <span>
                <strong dir="auto">{chapters[item.index].name || t("Untitled chapter")}</strong>
                <span dir="auto">{item.link.note || t("Linked, no beat written yet.")}</span>
              </span>
            </button>
          </li>
        ),
      )}
    </ol>
  );
}
