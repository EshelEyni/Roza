import { useMemo, useState, type CSSProperties } from "react";
import { FiGrid, FiLayout, FiPlus } from "react-icons/fi";
import type {
  Book,
  Chapter,
  ChapterLink,
  ChapterPlanning,
  StoryKind,
} from "../../../../shared/types/books";
import { getDefaultBookDataItem } from "../../services/bookUtilService";
import type { PlanningNavigation } from "./ChapterPlanning";
import type { DraftStore } from "./draftStore";
import { newId, plainText, richTextHtml, words } from "./manuscript";
import { ManuscriptEditor } from "./ManuscriptEditor";
import { useStudioTranslation } from "./studioLanguage";
import {
  findLongestGap,
  plotlineFallbackColors,
  storyMapGapThreshold,
  type StoryMapGap,
} from "./storyMapModel";
import "./storyMap.css";

type Density = "cards" | "compact";
type Lane = {
  kind: StoryKind;
  id: string;
  name: string;
  color: string;
  description: string;
  links: (ChapterLink | undefined)[];
  count: number;
  gap: StoryMapGap | null;
};
type Selection = { chapterId: string; kind?: StoryKind; entityId?: string };

const densityKey = "roza:studio:story-map-density";
const laneOrder: StoryKind[] = ["plotlines", "themes", "characters"];
const groupLabels: Record<StoryKind, string> = {
  plotlines: "Plotlines",
  themes: "Themes",
  characters: "Characters",
};
const kindLabels: Record<StoryKind, string> = {
  plotlines: "Plotline",
  themes: "Theme",
  characters: "Character",
};
const emptyPlanning = (): ChapterPlanning => ({
  themes: [],
  plotlines: [],
  characters: [],
});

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
}: {
  book: Book;
  store: DraftStore;
  planningNavigation: PlanningNavigation;
  onOpenChapter: (id: string) => void;
}) {
  const t = useStudioTranslation();
  const locked = !!store.recovery;
  const [density, setDensity] = useState<Density>(readDensity);
  const [shown, setShown] = useState<Record<StoryKind, boolean>>({
    plotlines: true,
    themes: true,
    characters: true,
  });
  const [focus, setFocus] = useState<string | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [editingSummary, setEditingSummary] = useState(false);

  const chapters = useMemo(
    () => book.chapters.filter(c => !c.isArchived),
    [book.chapters],
  );
  const chapterFacts = useMemo(
    () =>
      chapters.map(c => ({
        words: words(c.text),
        summary: plainText(c.description).trim(),
      })),
    [chapters],
  );
  const mostWords = Math.max(1, ...chapterFacts.map(f => f.words));
  const totalWords = chapterFacts.reduce((n, f) => n + f.words, 0);

  const lanes = useMemo(() => {
    const result: Record<StoryKind, Lane[]> = {
      plotlines: [],
      themes: [],
      characters: [],
    };
    for (const kind of laneOrder) {
      book[kind]
        .filter(e => !e.isArchived)
        .forEach((entity, index) => {
          const links = chapters.map(c =>
            c.planning?.[kind]?.find(l => l.entityId === entity.id),
          );
          const color =
            ("color" in entity && entity.color) ||
            (kind === "plotlines"
              ? plotlineFallbackColors[index % plotlineFallbackColors.length]
              : kind === "themes"
                ? "var(--ws-brand)"
                : "var(--ws-muted)");
          result[kind].push({
            kind,
            id: entity.id,
            name: entity.name?.trim() || t("Untitled {0}", index + 1),
            color,
            description: plainText(entity.description).trim(),
            links,
            count: links.filter(Boolean).length,
            gap: findLongestGap(
              links.map(Boolean),
              storyMapGapThreshold,
            ),
          });
        });
    }
    return result;
  }, [book, chapters, t]);
  const allLanes = laneOrder.flatMap(kind => lanes[kind]);
  const focused = allLanes.find(l => `${l.kind}:${l.id}` === focus);
  const selectedIndex = selection
    ? chapters.findIndex(c => c.id === selection.chapterId)
    : -1;
  const selected = selectedIndex >= 0 ? chapters[selectedIndex] : undefined;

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
  function toggleLane(lane: Lane) {
    const key = `${lane.kind}:${lane.id}`;
    setSelection(null);
    setEditingSummary(false);
    setFocus(current => (current === key && !selection ? null : key));
  }
  function selectChapter(index: number, lane?: Lane) {
    const chapter = chapters[index];
    if (!chapter) return;
    if (chapter.id !== selection?.chapterId) {
      void store.flush();
      setEditingSummary(false);
    }
    setSelection({ chapterId: chapter.id, kind: lane?.kind, entityId: lane?.id });
  }
  function closePanel() {
    void store.flush();
    setEditingSummary(false);
    if (selection) setSelection(null);
    else setFocus(null);
  }
  function editPlanning(
    chapterId: string,
    change: (planning: ChapterPlanning) => ChapterPlanning,
  ) {
    if (locked) return;
    store.edit(b => ({
      ...b,
      chapters: b.chapters.map(c =>
        c.id === chapterId
          ? { ...c, planning: change(c.planning || emptyPlanning()) }
          : c,
      ),
    }));
  }
  function setBeat(chapterId: string, kind: StoryKind, entityId: string, note: string) {
    editPlanning(chapterId, planning => {
      const links = planning[kind] || [];
      return {
        ...planning,
        [kind]: links.some(l => l.entityId === entityId)
          ? links.map(l => (l.entityId === entityId ? { ...l, note } : l))
          : [...links, { entityId, note }],
      };
    });
  }
  function removeBeat(chapterId: string, kind: StoryKind, entityId: string) {
    editPlanning(chapterId, planning => ({
      ...planning,
      [kind]: (planning[kind] || []).filter(l => l.entityId !== entityId),
    }));
  }
  function moveChapter(from: number, to: number) {
    if (locked || to < 0 || to >= chapters.length) return;
    const ordered = [...chapters];
    const [moved] = ordered.splice(from, 1);
    ordered.splice(to, 0, moved);
    store.edit(b => ({
      ...b,
      chapters: [...ordered, ...b.chapters.filter(c => c.isArchived)],
    }));
  }
  function addChapter() {
    const chapter = {
      ...getDefaultBookDataItem({ bookId: book.id, type: "chapters" }),
      id: newId(),
      name: t("Chapter {0}", chapters.length + 1),
    } as Chapter;
    store.edit(b => ({ ...b, chapters: [...b.chapters, chapter] }));
    setFocus(null);
    setSelection({ chapterId: chapter.id });
    setEditingSummary(true);
  }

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
        open: () => toggleLane(l),
      })),
    ...lanes.plotlines
      .filter(l => !l.count)
      .map(l => ({
        key: `unused:${l.id}`,
        color: l.color,
        text: t("{0} is not in any chapter yet.", l.name),
        hint: t("Click a cell in its row to add its first beat."),
        open: () => toggleLane(l),
      })),
  ];
  const missingSummaries = chapterFacts.filter(f => !f.summary).length;
  const firstMissing = chapterFacts.findIndex(f => !f.summary);

  const panelLane =
    selected && selection?.kind && selection.entityId
      ? lanes[selection.kind].find(l => l.id === selection.entityId)
      : undefined;
  const panelLink = panelLane?.links[selectedIndex];

  return (
    <section
      className={`sm sm-${density}`}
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
          <button className="ws-primary" disabled={locked} onClick={addChapter}>
            <FiPlus aria-hidden="true" /> {t("New chapter")}
          </button>
        </div>
      </header>

      {!chapters.length ? (
        <p className="ws-empty">
          {t("Your story starts here. Create a chapter to begin mapping your story.")}
        </p>
      ) : (
        <div className="sm-body">
          <div className="sm-scroll" tabIndex={0} aria-label={t("Story grid")} role="region">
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
                              {chapterFacts[index].summary || t("No summary yet.")}
                            </span>
                          </>
                        )}
                        <span className="sm-bar" aria-hidden="true">
                          <span
                            style={{ width: `${Math.round((chapterFacts[index].words / mostWords) * 100)}%` }}
                          />
                        </span>
                        {density === "cards" && (
                          <small>
                            {chapterFacts[index].words.toLocaleString()} {t("words")}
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
                      const key = `${lane.kind}:${lane.id}`;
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
                              aria-pressed={focus === key}
                              onClick={() => toggleLane(lane)}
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

          <aside className="sm-panel" aria-label={t("Story map details")}>
            {selected ? (
              <>
                <div className="sm-panel-top">
                  <span className="ws-eyebrow">
                    {t("Chapter {0} of {1}", selectedIndex + 1, chapters.length)}
                  </span>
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
                    <button onClick={closePanel}>{t("Close")}</button>
                  </div>
                </div>
                <h2 dir="auto">{selected.name || t("Untitled chapter")}</h2>
                <p className="sm-meta">
                  {chapterFacts[selectedIndex].words.toLocaleString()} {t("words")}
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
                        <label htmlFor="sm-beat-note">
                          {t("What happens to this thread in this chapter?")}
                        </label>
                        <textarea
                          id="sm-beat-note"
                          dir="auto"
                          value={panelLink.note || ""}
                          disabled={locked}
                          placeholder={t("Write the beat in a sentence…")}
                          onChange={e =>
                            setBeat(selected.id, panelLane.kind, panelLane.id, e.target.value)
                          }
                        />
                        <button
                          className="sm-quiet"
                          disabled={locked}
                          onClick={() => removeBeat(selected.id, panelLane.kind, panelLane.id)}
                        >
                          {t("Remove from this chapter")}
                        </button>
                      </>
                    ) : (
                      <>
                        <p className="sm-hint">
                          {t("{0} is not in this chapter.", panelLane.name)}
                        </p>
                        <button
                          className="ws-primary"
                          disabled={locked}
                          onClick={() => setBeat(selected.id, panelLane.kind, panelLane.id, "")}
                        >
                          {t("Add to this chapter")}
                        </button>
                      </>
                    )}
                  </section>
                )}

                <section className="sm-panel-section">
                  <div className="sm-section-heading">
                    <h3>{t("Chapter summary")}</h3>
                    <button
                      className="sm-quiet"
                      disabled={locked}
                      onClick={() => {
                        if (editingSummary) void store.flush();
                        setEditingSummary(!editingSummary);
                      }}
                    >
                      {editingSummary
                        ? t("Done")
                        : chapterFacts[selectedIndex].summary
                          ? t("Edit summary")
                          : t("Add summary")}
                    </button>
                  </div>
                  {editingSummary ? (
                    <div className="sm-summary-editor">
                      <ManuscriptEditor
                        key={`${selected.id}:summary`}
                        value={selected.description}
                        label={t("Chapter summary")}
                        aiEditing={{ bookId: book.id, chapterId: selected.id, summary: true }}
                        readOnly={locked}
                        onChange={description =>
                          store.edit(b => ({
                            ...b,
                            chapters: b.chapters.map(c =>
                              c.id === selected.id ? { ...c, description } : c,
                            ),
                          }))
                        }
                      />
                    </div>
                  ) : chapterFacts[selectedIndex].summary ? (
                    <div
                      className="sm-summary"
                      dir="auto"
                      dangerouslySetInnerHTML={{ __html: richTextHtml(selected.description) }}
                    />
                  ) : (
                    <p className="sm-hint">{t("No summary yet.")}</p>
                  )}
                </section>

                {laneOrder.map(kind => {
                  const linked = lanes[kind].filter(l => l.links[selectedIndex]);
                  return (
                    <section className="sm-panel-section" key={kind}>
                      <h3>{t(groupLabels[kind])}</h3>
                      {linked.length ? (
                        <ul className={`sm-linked sm-linked-${kind}`}>
                          {linked.map(lane => (
                            <li
                              key={lane.id}
                              style={{ "--sm-color": lane.color } as CSSProperties}
                            >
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
                    disabled={locked || selectedIndex === 0}
                    onClick={() => moveChapter(selectedIndex, selectedIndex - 1)}
                  >
                    {t("Move earlier")}
                  </button>
                  <button
                    className="sm-quiet"
                    disabled={locked || selectedIndex === chapters.length - 1}
                    onClick={() => moveChapter(selectedIndex, selectedIndex + 1)}
                  >
                    {t("Move later")}
                  </button>
                  <button
                    className="ws-primary"
                    onClick={() => {
                      void store.flush();
                      onOpenChapter(selected.id);
                    }}
                  >
                    {t("Open chapter")}
                  </button>
                </div>
              </>
            ) : focused ? (
              <>
                <div className="sm-panel-top">
                  <span className="ws-eyebrow">
                    {t("{0} · read the thread", t(kindLabels[focused.kind]))}
                  </span>
                  <div>
                    <button onClick={closePanel}>{t("Close")}</button>
                  </div>
                </div>
                <h2
                  className="sm-thread-title"
                  style={{ "--sm-color": focused.color } as CSSProperties}
                >
                  <span className="sm-swatch" aria-hidden="true" />
                  <span dir="auto">{focused.name}</span>
                </h2>
                {focused.description && (
                  <p className="sm-description" dir="auto">{focused.description}</p>
                )}
                <ThreadList lane={focused} chapters={chapters} range={range} onChapter={i => selectChapter(i, focused)} />
                <div className="sm-panel-actions">
                  <button
                    className="sm-quiet"
                    onClick={() => planningNavigation.onEntity(focused.kind, focused.id)}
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
                            <strong>
                              {t("{0} chapters have no summary.", missingSummaries)}
                            </strong>
                            <span>{t("Open the first one.")}</span>
                          </span>
                        </button>
                      </li>
                    )}
                  </ul>
                ) : (
                  <p className="sm-hint">
                    {t("Every thread appears at least every {0} chapters.", storyMapGapThreshold)}
                  </p>
                )}
                <h3>{t("How to read the map")}</h3>
                <ul className="sm-legend">
                  <li>{t("Columns are chapters. The bar shows the word count.")}</li>
                  <li>{t("Each row is a plotline, theme or character. A card is its beat in that chapter.")}</li>
                  <li>{t("Click a row name to read the whole thread.")}</li>
                  <li>{t("Click a cell to write or add a beat.")}</li>
                  <li>{t("Switch to Compact to see the whole book at once.")}</li>
                </ul>
              </>
            )}
          </aside>
        </div>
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
  chapters: Chapter[];
  range: (gap: StoryMapGap) => string;
  onChapter: (index: number) => void;
}) {
  const t = useStudioTranslation();
  const items: ({ gap: StoryMapGap } | { index: number; link: ChapterLink })[] = [];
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
  if (!items.length)
    return <p className="sm-hint">{t("This thread is not in any chapter yet.")}</p>;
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
                <strong dir="auto">
                  {chapters[item.index].name || t("Untitled chapter")}
                </strong>
                <span dir="auto">{item.link.note || t("Linked, no beat written yet.")}</span>
              </span>
            </button>
          </li>
        ),
      )}
    </ol>
  );
}
