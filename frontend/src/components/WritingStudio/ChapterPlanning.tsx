import { useStudioTranslation } from "./studioLanguage";
import { ChapterGeneralNotes } from "./ChapterGeneralNotes";
import { ChapterElements } from "./ChapterElements";
import { TaskBoardView } from "./TaskBoard";
import { chapterBoard, withChapterBoard, chapterTasks, storyKinds } from "./planningModel";
import {
  Book,
  Chapter,
  ChapterDraft,
  StoryKind,
  TaskCard,
} from "../../../../shared/types/books";
import { ReactNode, useState } from "react";
import { DraftStore } from "./draftStore";
import { ManuscriptEditor } from "./ManuscriptEditor";
import { getDefaultBookDataItem } from "../../services/bookUtilService";
import { newId } from "./manuscript";
import { emptyBoard, uid } from "./taskBoardModel";
import "./chapterPlanning.css";

export function PlanningBadges({
  book,
  chapter,
}: {
  book: Book;
  chapter: Chapter;
}) {
  const t = useStudioTranslation();
  const tasks = chapterTasks(book, chapter.id);
  return (
    <div className="cp-badges">
      {!!tasks.length && (
        <span>
          {tasks.filter(t => t.completed).length}/{tasks.length}{" " + t("completed")}</span>
      )}
      {(chapter.planning?.themes || []).slice(0, 3).map(link => {
        const theme = book.themes.find(
          t => t.id === link.entityId && !t.isArchived,
        );
        return (
          theme && (
            <span
              key={theme.id}
              style={{ borderColor: theme.color }}
              dir="auto"
            >
              {theme.name}
            </span>
          )
        );
      })}
      {(chapter.planning?.themes.length || 0) > 3 && (
        <span>+{chapter.planning!.themes.length - 3}{" " + t("themes")}</span>
      )}
      {!!chapter.planning?.plotlines.length && (
        <span>{chapter.planning.plotlines.length}{" " + t("plotlines")}</span>
      )}
      {!!chapter.planning?.characters.length && (
        <span>{chapter.planning.characters.length}{" " + t("characters")}</span>
      )}
    </div>
  );
}
export type PlanningNavigation = {
  onChapter: (id: string) => void;
  onEntity: (kind: StoryKind, id: string) => void;
  onTask: (id: string) => void;
};
function PlanningGroup({
  page,
  visible,
  title,
  children,
  onToggle,
}: {
  page: boolean;
  visible: boolean;
  title: ReactNode;
  children: ReactNode;
  onToggle?: (open: boolean) => void;
}) {
  if (page)
    return visible ? (
      <section className="cp-bible-section">
        {title && <h2>{title}</h2>}
        {children}
      </section>
    ) : null;
  return (
    <details
      onToggle={e => {
        if (e.target === e.currentTarget) onToggle?.(e.currentTarget.open);
      }}
    >
      <summary>{title}</summary>
      {children}
    </details>
  );
}
export type ChapterBibleTab = StoryKind | "tasks" | "summary" | "general-notes";

export function ChapterPlanning({
  store,
  chapter,
  onChapter,
  onEntity,
  onTask,
  summaryElsewhere = false,
  page = false,
  activeTab = page ? "summary" : "characters",
  onTabChange,
  showInlineNotes = false,
  inlineNotesDraft,
  onShowInlineNotesChange,
}: {
  store: DraftStore;
  chapter: Chapter;
  summaryElsewhere?: boolean;
  page?: boolean;
  activeTab?: ChapterBibleTab;
  onTabChange?: (tab: ChapterBibleTab) => void;
  showInlineNotes?: boolean;
  inlineNotesDraft?: ChapterDraft;
  onShowInlineNotesChange?: (show: boolean) => void;
} & PlanningNavigation) {
  const t = useStudioTranslation();
  const Container = page ? "section" : "details";
  const [expanded, setExpanded] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const book = store.book;
  const tasks = chapterTasks(book, chapter.id);
  function editTasks(update: (b: Book) => Book) {
    store.edit(b => withChapterBoard(b, chapter.id, update({ ...b, taskBoard: chapterBoard(b, chapter.id) }).taskBoard!));
  }
  function patchTask(id: string, patch: Partial<TaskCard>) {
    editTasks(b => ({
      ...b,
      taskBoard: {
        lists: (b.taskBoard?.lists || []).map(l => ({
          ...l,
          cards: l.cards.map(c =>
            c.id === id
              ? { ...c, ...patch, updatedAt: new Date().toISOString() }
              : c,
          ),
        })),
      },
    }));
  }
  function link(
    kind: StoryKind,
    entityId: string,
    remove = false,
    note?: string,
  ) {
    store.edit(b => ({
      ...b,
      chapters: b.chapters.map(c => {
        if (c.id !== chapter.id) return c;
        const planning = c.planning || {
          themes: [],
          plotlines: [],
          characters: [],
        };
        const links = planning[kind].filter(l => l.entityId !== entityId);
        return {
          ...c,
          planning: {
            ...planning,
            [kind]: remove ? links : [...links, { entityId, note: note || "" }],
          },
        };
      }),
    }));
  }
  return (
    <Container
      aria-label={page ? t("Chapter Bible") : undefined}
      className={page ? "cp-chapter-bible" : "cp-inspector"}
      onToggle={e => {
        if (
          e.target === e.currentTarget &&
          e.currentTarget instanceof HTMLDetailsElement
        )
          setExpanded(e.currentTarget.open);
      }}
    >
      {page ? (
        <>
          <p className="cp-chapter-context">
            <span>{t("CHAPTER")}{" "}
              {String(
                book.chapters
                  .filter(c => !c.isArchived)
                  .findIndex(c => c.id === chapter.id) + 1,
              ).padStart(2, "0")}
            </span>
            <span aria-hidden="true"> · </span>
            <bdi>{chapter.name || t("Untitled chapter")}</bdi>
          </p>
          <h1>{t("Chapter Bible")}</h1>
          <nav className="cp-bible-nav" aria-label={t("Chapter Bible sections")}>
            {(
              ["summary", "characters", "themes", "plotlines", "general-notes", "tasks"] as const
            ).map(tab => (
              <button
                key={tab}
                aria-pressed={activeTab === tab}
                onClick={() => onTabChange?.(tab)}
              >
                {tab === "general-notes" ? t("Notes") : t(tab[0].toUpperCase() + tab.slice(1))}
              </button>
            ))}
          </nav>
          <label className="cp-inline-notes-toggle">
            <input
              type="checkbox"
              checked={showInlineNotes}
              onChange={event => onShowInlineNotesChange?.(event.target.checked)}
            />{t("Show inline notes")}</label>
        </>
      ) : (
        <summary>{t("Chapter Planning")}{" "}
          <small>
            {tasks.length
              ? `${tasks.filter(t => t.completed).length}/${tasks.length} completed`
              : ""}
          </small>
        </summary>
      )}
      {(page || expanded) && (
        <div className="cp-content">
          <fieldset disabled={!!store.recovery}>
            <PlanningGroup
              page={page}
              visible={activeTab === "summary"}
              title={page ? null : t("Summary")}
              onToggle={setSummaryOpen}
            >
              {summaryElsewhere ? (
                <p className="ws-muted">{t("Edit the summary below.")}</p>
              ) : (
                (page || summaryOpen) && (
                  <ManuscriptEditor
                    key={chapter.id}
                    value={chapter.description}
                    primaryFindTarget={page && activeTab === "summary"}
                    label={page ? t("Chapter summary") : t("Planning summary")}
                    placeholder={t("Summarize what happens in this chapter…")}
                    aiEditing={{ bookId: store.book.id, chapterId: chapter.id, summary: true }}
                    readOnly={!!store.recovery}
                    onChange={description =>
                      store.edit(b => ({
                        ...b,
                        chapters: b.chapters.map(c =>
                          c.id === chapter.id ? { ...c, description } : c,
                        ),
                      }))
                    }
                  />
                )
              )}
            </PlanningGroup>
            <PlanningGroup
              page={page}
              visible={activeTab === "tasks"}
              title={
                page ? null : (
                  <>{t("Tasks ·") + " "}{tasks.filter(t => t.completed).length}/
                    {tasks.length}{" " + t("completed")}</>
                )
              }
            >
              {page ? (
                <TaskBoardView
                  store={store}
                  chapterId={chapter.id}
                  onOpenTask={onTask}
                />
              ) : (
                <>
                  {tasks.map(task => (
                    <div className="cp-task" key={task.id}>
                      <input
                        type="checkbox"
                        aria-label={t("Complete {0}", task.title)}
                        checked={!!task.completed}
                        onChange={e =>
                          patchTask(task.id, { completed: e.target.checked })
                        }
                      />
                      <input
                        dir="auto"
                        aria-label={t("Chapter task title")}
                        maxLength={500}
                        value={task.title}
                        onChange={e => {
                          if (e.target.value.trim())
                            patchTask(task.id, { title: e.target.value });
                        }}
                      />
                      <button onClick={() => onTask(task.id)}>{t("Open in board")}</button>
                      <button
                        aria-label={t("Delete task {0}", task.title)}
                        onClick={() => {
                          if (window.confirm(t("Delete “{0}”?", task.title)))
                            editTasks(b => ({
                              ...b,
                              taskBoard: {
                                lists: (b.taskBoard?.lists || []).map(l => ({
                                  ...l,
                                  cards: l.cards.filter(c => c.id !== task.id),
                                })),
                              },
                            }));
                        }}
                      >
                        ×
                      </button>
                    </div>
                  ))}
                  <form
                    className="cp-create"
                    onSubmit={e => {
                      e.preventDefault();
                      const form = e.currentTarget;
                      const title = String(
                        new FormData(form).get("title") || "",
                      ).trim();
                      if (!title) return;
                      editTasks(b => {
                        const board = structuredClone(
                          b.taskBoard || emptyBoard(),
                        );
                        if (!board.lists.length)
                          board.lists.push({
                            id: uid(),
                            title: t("To Do"),
                            cards: [],
                          });
                        const now = new Date().toISOString();
                        board.lists[0].cards.push({
                          id: uid(),
                          title,
                          chapterId: chapter.id,
                          completed: false,
                          description: "",
                          dueDate: "",
                          checklist: [],
                          labels: [],
                          createdAt: now,
                          updatedAt: now,
                        });
                        return { ...b, taskBoard: board };
                      });
                      form.reset();
                    }}
                  >
                    <input
                      dir="auto"
                      name="title"
                      aria-label={t("New chapter task")}
                      maxLength={500}
                      placeholder={t("What needs doing?")}
                      required
                    />
                    <button>{t("Add task")}</button>
                  </form>
                  <label>{t("Associate existing task")}<select
                      value=""
                      onChange={e => {
                        if (e.target.value)
                          editTasks(b => {
                            const card = book.taskBoard?.lists.flatMap(l => l.cards).find(c => c.id === e.target.value);
                            if (!card) return b;
                            const board = structuredClone(b.taskBoard!);
                            if (!board.lists.length) board.lists = emptyBoard().lists;
                            board.lists[0].cards.push({ ...structuredClone(card), id: uid(), chapterId: chapter.id });
                            return { ...b, taskBoard: board };
                          });
                      }}
                    >
                      <option value="">{t("Choose a task…")}</option>
                      {(book.taskBoard?.lists || [])
                        .flatMap(l => l.cards)
                        .filter(c => c.chapterId !== chapter.id)
                        .map(c => (
                          <option key={c.id} value={c.id}>
                            {c.title}
                          </option>
                        ))}
                    </select>
                  </label>
                </>
              )}
            </PlanningGroup>
            <PlanningGroup page={page} visible={activeTab === "general-notes"} title={page ? null : t("Notes")}>
              <ChapterGeneralNotes store={store} chapter={chapter} />
            </PlanningGroup>
            {storyKinds.map(kind => (
              <PlanningGroup
                key={kind}
                page={page}
                visible={activeTab === kind}
                title={
                  page ? null : (
                    <>
                      {kind[0].toUpperCase() + kind.slice(1)} ·{" "}
                      {chapter.planning?.[kind].length || 0}
                    </>
                  )
                }
              >
                {page ? (
                  <ChapterElements
                    store={store}
                    chapter={chapter}
                    kind={kind}
                    link={link}
                    onEntity={onEntity}
                    onChapter={onChapter}
                  />
                ) : (
                  <>
                    {(chapter.planning?.[kind] || []).map(association => {
                      const entity = book[kind].find(
                        v => v.id === association.entityId && !v.isArchived,
                      );
                      if (!entity) return null;
                      return (
                        <div
                          className={`cp-link ${kind === "themes" ? "cp-theme" : ""}`}
                          key={entity.id}
                        >
                          <div className="cp-link-heading">
                            <button
                              dir="auto"
                              style={{
                                borderColor:
                                  "color" in entity ? entity.color : undefined,
                              }}
                              onClick={() => onEntity(kind, entity.id)}
                            >
                              {entity.name}
                            </button>
                            <button
                              aria-label={t("Remove {0} from chapter", entity.name)}
                              onClick={() => link(kind, entity.id, true)}
                            >
                              ×
                            </button>
                          </div>
                          {kind !== "themes" && (
                            <textarea
                              dir="auto"
                              aria-label={t("{0} chapter contribution", entity.name)}
                              maxLength={50000}
                              placeholder={t("Development in this chapter…")}
                              value={association.note || ""}
                              onChange={e =>
                                link(kind, entity.id, false, e.target.value)
                              }
                            />
                          )}
                          <div className="cp-related">
                            {book.chapters
                              .filter(
                                c =>
                                  !c.isArchived &&
                                  c.id !== chapter.id &&
                                  c.planning?.[kind].some(
                                    l => l.entityId === entity.id,
                                  ),
                              )
                              .map(c => (
                                <button
                                  key={c.id}
                                  dir="auto"
                                  onClick={() => onChapter(c.id)}
                                >
                                  {c.name}
                                </button>
                              ))}
                          </div>
                        </div>
                      );
                    })}
                    <label>{t("Add")}{" "}
                      {kind === "themes"
                        ? "theme"
                        : kind === "plotlines"
                          ? "plotline"
                          : "character"}
                      <select
                        aria-label={t("Associate {0} with chapter", t(kind))}
                        value=""
                        onChange={e => {
                          if (e.target.value) link(kind, e.target.value);
                        }}
                      >
                        <option value="">{t("Choose existing…")}</option>
                        {book[kind]
                          .filter(
                            v =>
                              !v.isArchived &&
                              !chapter.planning?.[kind].some(
                                l => l.entityId === v.id,
                              ),
                          )
                          .map(v => (
                            <option key={v.id} value={v.id}>
                              {v.name}
                            </option>
                          ))}
                      </select>
                    </label>
                    <form
                      className="cp-create"
                      onSubmit={e => {
                        e.preventDefault();
                        const form = e.currentTarget;
                        const name = String(
                          new FormData(form).get("name") || "",
                        ).trim();
                        if (!name) return;
                        const entity = {
                          ...getDefaultBookDataItem({
                            bookId: book.id,
                            type: kind,
                          }),
                          id: newId(),
                          name,
                        };
                        store.edit(b => ({
                          ...b,
                          [kind]: [...b[kind], entity],
                        }));
                        link(kind, entity.id);
                        form.reset();
                      }}
                    >
                      <input
                        dir="auto"
                        name="name"
                        aria-label={t("New {0} name", t(kind))}
                        maxLength={500}
                        placeholder={t("Create a new story element…")}
                        required
                      />
                      <button>{t("Create & link")}</button>
                    </form>
                  </>
                )}
              </PlanningGroup>
            ))}
          </fieldset>
          {page && showInlineNotes && (
            <ChapterGeneralNotes store={store} chapter={chapter} inline draft={inlineNotesDraft} />
          )}
        </div>
      )}
    </Container>
  );
}
export function PlanningFilter({
  book,
  value,
  onChange,
}: {
  book: Book;
  value: string;
  onChange: (value: string) => void;
}) {
  const t = useStudioTranslation();
  return (
    <label className="cp-filter">{t("Focus chapters")}{" "}
      <select
        aria-label={t("Filter chapter planning")}
        value={value}
        onChange={e => onChange(e.target.value)}
      >
        <option value="">{t("All chapters")}</option>
        <option value="unfinished">{t("Unfinished tasks")}</option>
        {storyKinds.map(kind => (
          <optgroup key={kind} label={kind}>
            {book[kind]
              .filter(e => !e.isArchived)
              .map(e => (
                <option key={e.id} value={`${kind}:${e.id}`}>
                  {e.name}
                </option>
              ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
}
