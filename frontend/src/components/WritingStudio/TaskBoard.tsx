import { useStudioTranslation } from "./studioLanguage";
import { ConfirmDialog } from "../Modals/ConfirmDialog";
import { FiTrash2 } from "react-icons/fi";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  DndContext,
  PointerSensor,
  TouchSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  closestCenter,
  DragEndEvent,
  KeyboardCoordinateGetter,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  sortableKeyboardCoordinates,
  horizontalListSortingStrategy,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { TaskBoard, TaskCard, TaskList } from "../../../../shared/types/books";
import { DraftStore } from "./draftStore";
import "./taskBoard.css";
import { chapterBoard, withChapterBoard } from "./planningModel";
import { emptyBoard, moveTask, uid } from "./taskBoardModel";
const boardKeyboardCoordinates: KeyboardCoordinateGetter = (event, args) => {
  if (args.context.active?.data.current?.kind !== "list")
    return sortableKeyboardCoordinates(event, args);
  if (!["ArrowLeft", "ArrowRight"].includes(event.code)) return undefined;
  event.preventDefault();
  const containers = args.context.droppableContainers
    .getEnabled()
    .filter(c => c.data.current?.kind === "list");
  const current = containers.findIndex(
    c => c.id === (args.context.over?.id || args.context.active?.id),
  );
  const target = containers[current + (event.code === "ArrowRight" ? 1 : -1)];
  const rect = target && args.context.droppableRects.get(target.id);
  return rect ? { x: rect.left, y: rect.top } : undefined;
};
function Sortable({
  id,
  children,
  kind,
  disabled = false,
}: {
  id: string;
  children: React.ReactNode;
  kind: string;
  disabled?: boolean;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
    isOver,
  } = useSortable({
    id,
    data: { kind },
    disabled: { draggable: disabled, droppable: false },
  });
  return (
    <div
      ref={setNodeRef}
      {...(disabled ? {} : attributes)}
      aria-label={
        disabled ? undefined : kind === "list" ? "Reorder list" : "Reorder task"
      }
      onPointerDown={event => {
        if (disabled || event.pointerType === "touch") return;
        const target = event.target as HTMLElement;
        if (target.closest(".tb-sortable") !== event.currentTarget) return;
        if (
          kind === "list" &&
          target.closest("input, textarea, select, button, a")
        )
          return;
        listeners?.onPointerDown?.(event);
      }}
      onTouchStart={event => {
        if (disabled) return;
        const target = event.target as HTMLElement;
        if (target.closest(".tb-sortable") !== event.currentTarget) return;
        if (
          kind === "list" &&
          target.closest("input, textarea, select, button, a")
        )
          return;
        listeners?.onTouchStart?.(event);
      }}
      onKeyDown={event => {
        if (!disabled && event.target === event.currentTarget)
          listeners?.onKeyDown?.(event);
      }}
      className={`tb-sortable tb-${kind} ${isDragging ? "tb-dragging" : ""} ${isOver ? "tb-over" : ""}`}
      style={{
        transform: transform
          ? `translate3d(${transform.x}px,${transform.y}px,0)`
          : undefined,
        transition,
      }}
    >
      {children}
    </div>
  );
}
export function TaskBoardView({
  store,
  initialTaskId = "",
  chapterId,
}: {
  store: DraftStore;
  initialTaskId?: string;
  chapterId?: string;
  onOpenTask?: (id: string) => void;
}) {
  const t = useStudioTranslation();
  const [filter, setChapterFilter] = useState("");
  const chapterFilter = chapterId ? "" : filter;
  const [confirmation, setConfirmation] = useState<{
    message: string;
    action: () => void;
  } | null>(null);
  const [initial] = useState(emptyBoard);
  const board = useMemo(() => chapterId ? chapterBoard(store.book, chapterId) : store.book.taskBoard || initial, [store.book, chapterId, initial]);
  const [creatingIn, setCreatingIn] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(
    initialTaskId || null,
  );
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 200, tolerance: 6 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: boardKeyboardCoordinates,
    }),
  );
  const change = (next: TaskBoard) =>
    store.edit(book => chapterId ? withChapterBoard(book, chapterId, next) : ({ ...book, taskBoard: next }));
  const editList = (id: string, update: (list: TaskList) => TaskList) =>
    change({ lists: board.lists.map(l => (l.id === id ? update(l) : l)) });
  const list = board.lists.find(l => l.cards.some(c => c.id === selected));
  const card = list?.cards.find(c => c.id === selected);
  const updateCard = (patch: Partial<TaskCard>) => {
    if (list && card)
      editList(list.id, l => ({
        ...l,
        cards: l.cards.map(c =>
          c.id === card.id
            ? { ...c, ...patch, updatedAt: new Date().toISOString() }
            : c,
        ),
      }));
  };
  const drop = ({ active, over }: DragEndEvent) => {
    if (over) change(moveTask(board, String(active.id), String(over.id)));
  };
  return (
    <section
      className={`tb ${chapterId ? "tb-chapter" : ""}`}
      aria-label={chapterId ? t("Chapter task board") : t("Book task board")}
    >
      {!chapterId && (
        <div className="tb-heading">
          <div>
            <span className="ws-eyebrow">{t("MAKE SPACE FOR PROGRESS")}</span>
            <h1>{t("Your writing, in motion.")}</h1>
            <p>{t("Small steps toward your next chapter.")}</p>
          </div>
          <span>
            {board.lists.reduce((n, l) => n + l.cards.length, 0)}{" " + t("tasks")}</span>
        </div>
      )}
      {!chapterId && (
        <label className="cp-filter">{t("Chapter")}{" "}
          <select
            aria-label={t("Filter tasks by chapter")}
            value={chapterFilter}
            onChange={e => setChapterFilter(e.target.value)}
          >
            <option value="">{t("All chapters")}</option>
            {store.book.chapters
              .filter(c => !c.isArchived)
              .map(c => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </select>
        </label>
      )}
      <fieldset disabled={!!store.recovery}>
        <DndContext
          sensors={sensors}
          collisionDetection={args =>
            closestCenter({
              ...args,
              droppableContainers: args.droppableContainers.filter(
                container =>
                  args.active.data.current?.kind !== "list" ||
                  container.data.current?.kind === "list",
              ),
            })
          }
          onDragEnd={drop}
        >
          <div className="tb-columns">
            <SortableContext
              items={board.lists.map(l => l.id)}
              strategy={horizontalListSortingStrategy}
            >
              {board.lists.map(l => (
                <Sortable key={l.id} id={l.id} kind="list">
                  <header>
                    <input
                      aria-label={t("List title")}
                      maxLength={500}
                      value={l.title}
                      onChange={e =>
                        editList(l.id, x => ({
                          ...x,
                          title: e.target.value || t("Untitled list"),
                        }))
                      }
                    />
                    <button
                      className="tb-delete-list"
                      aria-label={t("Delete list {0}", l.title)}
                      title={t("Delete list")}
                      onClick={() => {
                        setConfirmation({
                          message: t("Delete “{0}” and its {1} tasks? This cannot be undone.", l.title, l.cards.length),
                          action: () =>
                            change({
                              lists: board.lists.filter(x => x.id !== l.id),
                            }),
                        });
                      }}
                    >
                      <FiTrash2 aria-hidden="true" size={16} />
                    </button>
                  </header>
                  <SortableContext
                    items={l.cards
                      .filter(
                        c => !chapterFilter || c.chapterId === chapterFilter,
                      )
                      .map(c => c.id)}
                    strategy={verticalListSortingStrategy}
                  >
                    <div className="tb-cards">
                      {l.cards
                        .filter(
                          c => !chapterFilter || c.chapterId === chapterFilter,
                        )
                        .map(c => (
                          <Sortable key={c.id} id={c.id} kind="card">
                            <button
                              className="tb-card-open"
                              onClick={() => setSelected(c.id)}
                            >
                              <div className="tb-tags">
                                {c.labels.map(tag => (
                                  <span
                                    key={tag.id}
                                    style={{ borderColor: tag.color }}
                                  >
                                    {tag.title}
                                  </span>
                                ))}
                              </div>
                              <span className="tb-card-title" dir="auto">
                                {c.title}
                              </span>
                              <div className="tb-meta">
                                {c.completed && <span>{t("✓ Completed")}</span>}
                                {c.chapterId && (
                                  <span dir="auto">
                                    {store.book.chapters.find(
                                      ch => ch.id === c.chapterId,
                                    )?.name || t("Archived chapter")}
                                  </span>
                                )}
                                {c.dueDate && (
                                  <time dateTime={c.dueDate}>
                                    ◷ {c.dueDate}
                                  </time>
                                )}
                                {!!c.checklist.length && (
                                  <span>
                                    ☑ {c.checklist.filter(i => i.done).length}/
                                    {c.checklist.length}
                                  </span>
                                )}
                                {c.description && (
                                  <span aria-label={t("Has description")}>≡</span>
                                )}
                              </div>
                            </button>
                          </Sortable>
                        ))}
                      {!l.cards.some(
                        c => !chapterFilter || c.chapterId === chapterFilter,
                      ) && (
                        <p className="tb-empty">{t("A little room for your next idea.")}</p>
                      )}
                    </div>
                  </SortableContext>
                  {creatingIn === l.id ? (
                    <form
                      onBlur={event => {
                        if (
                          !event.currentTarget.contains(
                            event.relatedTarget as Node | null,
                          )
                        )
                          setCreatingIn(null);
                      }}
                      onKeyDown={event => {
                        if (event.key === "Escape") {
                          event.preventDefault();
                          event.stopPropagation();
                          setCreatingIn(null);
                        }
                      }}
                      onSubmit={e => {
                        e.preventDefault();
                        const form = e.currentTarget;
                        const title = String(
                          new FormData(form).get("title") || "",
                        ).trim();
                        if (!title) return;
                        const now = new Date().toISOString();
                        editList(l.id, x => ({
                          ...x,
                          cards: [
                            ...x.cards,
                            {
                              id: uid(),
                              chapterId: chapterId || chapterFilter,
                              title,
                              description: "",
                              dueDate: "",
                              checklist: [],
                              labels: [],
                              createdAt: now,
                              updatedAt: now,
                            },
                          ],
                        }));
                        form.reset();
                        form
                          .querySelector<HTMLInputElement>(
                            'input[name="title"]',
                          )
                          ?.focus();
                      }}
                    >
                      <input
                        autoFocus
                        name="title"
                        aria-label={t("New task in {0}", l.title)}
                        placeholder={t("What needs doing?")}
                        required
                        maxLength={500}
                      />
                      <button type="submit">{t("Add card")}</button>
                    </form>
                  ) : (
                    <button
                      className="tb-add-card"
                      onClick={() => setCreatingIn(l.id)}
                    >{t("＋ Add Card")}</button>
                  )}
                </Sortable>
              ))}
            </SortableContext>
            <button
              className="tb-add-list"
              onClick={() =>
                change({
                  lists: [
                    ...board.lists,
                    { id: uid(), title: t("New list"), cards: [] },
                  ],
                })
              }
            >{t("＋ Add List")}</button>
          </div>
        </DndContext>
      </fieldset>
      {card && list && (
        <CardDialog
          chapters={store.book.chapters}
          chapterLocked={!!chapterId}
          card={card}
          list={list}
          update={updateCard}
          close={() => setSelected(null)}
          remove={() => {
            setConfirmation({
              message: t("Delete “{0}”? This cannot be undone.", card.title),
              action: () => {
                editList(list.id, l => ({
                  ...l,
                  cards: l.cards.filter(c => c.id !== card.id),
                }));
                setSelected(null);
              },
            });
          }}
          disabled={!!store.recovery}
        />
      )}
      {confirmation && (
        <ConfirmDialog
          title={t("Delete permanently?")}
          message={confirmation.message}
          confirmLabel="Delete"
          onCancel={() => setConfirmation(null)}
          onConfirm={() => {
            confirmation.action();
            setConfirmation(null);
          }}
        />
      )}
    </section>
  );
}
function CardDialog({
  onOpenBoard,
  chapterLocked = false,
  card,
  chapters,
  list,
  update,
  close,
  remove,
  disabled,
}: {
  chapters: import("../../../../shared/types/books").Chapter[];
  onOpenBoard?: () => void;
  chapterLocked?: boolean;
  card: TaskCard;
  list: TaskList;
  update: (patch: Partial<TaskCard>) => void;
  close: () => void;
  remove: () => void;
  disabled: boolean;
}) {
  const t = useStudioTranslation();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement;
    ref.current?.showModal();
    return () => previous?.focus();
  }, []);
  return (
    <dialog
      ref={ref}
      className="tb-dialog"
      aria-label={t("Task details")}
      onCancel={close}
      onClick={e => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <button className="tb-close" onClick={close} aria-label={t("Close task")}>
        ×
      </button>
      <span className="ws-eyebrow">{t("IN") + " "}{list.title}</span>
      <fieldset disabled={disabled}>
        <label>{t("Title")}<input
            autoFocus
            value={card.title}
            maxLength={500}
            onChange={e => {
              if (e.target.value.trim()) update({ title: e.target.value });
            }}
          />
        </label>
        <label>{t("Chapter")}<select
            aria-label={t("Task chapter")}
            disabled={chapterLocked}
            value={card.chapterId || ""}
            onChange={e => update({ chapterId: e.target.value })}
          >
            <option value="">{t("Book-wide task")}</option>
            {chapters.map(c => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.isArchived ? " (archived)" : ""}
              </option>
            ))}
          </select>
        </label>
        <label>
          <input
            type="checkbox"
            checked={!!card.completed}
            onChange={e => update({ completed: e.target.checked })}
          />{" "}{t("Completed")}</label>
        <label>{t("Description")}<textarea
            rows={5}
            value={card.description}
            maxLength={100000}
            placeholder={t("Give this idea a little context…")}
            onChange={e => update({ description: e.target.value })}
          />
        </label>
        <footer>
          <small>{t("Created") + " "}{new Date(card.createdAt).toLocaleString()}
            <br />{t("Updated") + " "}{new Date(card.updatedAt).toLocaleString()}
          </small>
          <button
            className="tb-delete"
            onClick={remove}
            aria-label={t("Delete task")}
            title={t("Delete task")}
          >
            <FiTrash2 size={18} aria-hidden="true" />
          </button>
        </footer>
      </fieldset>
      {onOpenBoard && <button onClick={onOpenBoard}>{t("Open in book board")}</button>}
      <button className="ws-primary" onClick={close}>{t("Done")}</button>
    </dialog>
  );
}
