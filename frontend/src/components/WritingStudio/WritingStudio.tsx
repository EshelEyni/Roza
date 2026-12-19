import { StudioLanguage, studioTranslator, useStudioTranslation } from "./studioLanguage";
import { FiBook, FiBookOpen, FiChevronDown, FiChevronLeft, FiChevronRight, FiEdit3, FiExternalLink, FiSidebar } from "react-icons/fi";
import { DraftPane } from "./DraftPane";
import { createChapterDraft, changeChapterDraft, deleteDraftConfirmation, draftDisplayName, draftTimestamp, isMainBackup, matchingMainDraft, promoteChapterDraft, promoteDraftConfirmation } from "./chapterDrafts";
import type { DraftWindowAction } from "./draftWindowChannel";
import { useDraftWindow, type DraftTarget } from "./useDraftWindow";
import { Chapter, ChapterAnnotation } from "../../../../shared/types/books";
import { ChapterPlanning, type ChapterBibleTab } from "./ChapterPlanning";
import { ChapterFormatDialog } from "./ChapterFormatDialog";
import { proseBlocks, screenplayStart } from "./screenplay";
import { downloadChapterPdf } from "./screenplayPdf";
import { ItemMenu } from "./ItemMenu";
import { SaveStatus } from "./SaveStatus";
import { CategorySelect } from "./CategorySelect";
import {
  sectionLabel,
  studioSectionAliases,
  studioSections,
  StudioSection,
} from "./studioNavigation";
import { studioItemLabels } from "./studioItemLabels";
import { useConfirmation } from "../Modals/useConfirmation";
import { ReaderColorSelect } from "../Reader/ReaderColorSelect";
import "../Modals/confirmDialog.css";
import { useEffect, useId, useMemo, useReducer, useRef, useState } from "react";
import { readerMarkTextColor, readerSelectionColor, readingSentenceBackground, readingSentenceTint, readingWordTextColor } from "../../services/readerMarkColors";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  Book,
  BookDataItem,
  BooKDataItemType,
  SlateCustomElement,
} from "../../../../shared/types/books";
import { useGetBook } from "../../hooks/reactQuery/get/useGetBook";
import bookApi from "../../services/bookApiService";
import { getDefaultBookDataItem } from "../../services/bookUtilService";
import { DraftStore, clearLegacyDrafts, maxWordGoal } from "./draftStore";
import {
  download,
  downloadChapter,
  manuscriptWords,
  newId,
  plainText,
  words,
} from "./manuscript";
import { ManuscriptEditor } from "./ManuscriptEditor";
import { StoryMap } from "./StoryMap";
import "./writingStudio.css";
import { TaskBoardView } from "./TaskBoard";
import { setAppHeaderHidden, useAppHeaderHidden, useAppHeaderNavigationGuard } from "../App/appHeaderVisibility";
import { StudioFullscreenButton } from "./StudioFullscreenButton";
import { PublishDialog } from "./PublishDialog";
import type { BookPublishing } from "../../../../shared/types/books";
import { useFeatureAccess } from "../../hooks/useFeatureAccess";
import { useLoginWithToken } from "../../hooks/reactQuery/get/useLoginWithToken";
import { useStudioSync } from "./useStudioSync";

function preference(key: string, fallback: string) {
  try {
    return localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}
function remember(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* Preferences are optional. */
  }
}
const storyMapFocusKey = "roza:studio:storymap-focus";
const wordColorKey = "roza:studio:word-highlight";
const sentenceColorKey = "roza:studio:sentence-highlight";
const wordTextColorKey = "roza:studio:word-highlight-text";
const sentenceTextColorKey = "roza:studio:sentence-highlight-text";
function colorPreference(key: string, fallback: string) {
  const value = preference(key, fallback);
  return /^#[a-f0-9]{6}$/i.test(value) ? value : fallback;
}

function markForeground(color: string) {
  const [red, green, blue] = [1, 3, 5].map(start => {
    const channel = parseInt(color.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return red * 0.2126 + green * 0.7152 + blue * 0.0722 < 0.23
    ? "#ffffff"
    : readerMarkTextColor;
}
const itemName = (item: BookDataItem, index: number) =>
  item.name?.trim() ||
  (item.type === "notes"
    ? plainText(item.text).slice(0, 45) || `Note ${index + 1}`
    : `Untitled ${index + 1}`);

export default function WritingStudio() {
  const t = useStudioTranslation();
  const { id } = useParams();
  const { book, isLoadingBook, isErrorBook, errorBook } = useGetBook(id);
  if (isLoadingBook)
    return (
      <main className="ws ws-loading" role="status">{t("Opening your manuscript…")}</main>
    );
  if (isErrorBook || !book)
    return (
      <main className="ws ws-loading">
        <h1>{t("Unable to open this manuscript")}</h1>
        <p>
          {errorBook instanceof Error ? errorBook.message : t("Please try again.")}
        </p>
        <Link to="/books">{t("Return to library")}</Link>
      </main>
    );
  return <Workspace key={`${book.userId}:${book.id}`} initialBook={book} />;
}

export function Workspace({ initialBook }: { initialBook: Book }) {
  const { confirm, confirmationDialog } = useConfirmation();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const params = useParams();
  const readerAccess = useFeatureAccess("reader");
  const publishingAccess = useFeatureAccess("studioPublishing");
  const canPublish = readerAccess && publishingAccess;
  const { loggedInUser } = useLoginWithToken();
  // The EPUB settings and cover live outside the draft store. Book saves send
  // only what changed, and the Publish EPUB dialog saves these on its own.
  const [publishing, setPublishing] = useState<BookPublishing | undefined>(initialBook.publishing);
  const [publishOpen, setPublishOpen] = useState(false);
  const [store] = useState(() => {
    // Older versions kept a browser copy of the book. Delete it, so its notice never returns.
    try {
      clearLegacyDrafts(localStorage);
    } catch {
      // Storage is blocked.
    }
    return new DraftStore({ ...initialBook, publishing: undefined }, bookApi.update, {
      getItem: key => localStorage.getItem(key),
      removeItem: key => localStorage.removeItem(key),
    });
  });
  const [, render] = useReducer(n => n + 1, 0);
  const book = store.book;
  const language = book.language ?? "en";
  const t = studioTranslator(language);
  const scope = `roza:studio:${book.userId}:${book.id}`;
  const [searchParams, setSearchParams] = useSearchParams();
  const urlParams = useRef(searchParams);
  urlParams.current = searchParams;
  function studioParams(changes: Record<string, string | undefined>) {
    const next = new URLSearchParams(urlParams.current);
    for (const [key, value] of Object.entries(changes)) {
      if (value === undefined) next.delete(key);
      else next.set(key, value);
    }
    return next;
  }
  function updateStudioUrl(changes: Record<string, string | undefined>, replace = false) {
    const next = studioParams(changes);
    if (next.toString() === urlParams.current.toString()) return;
    urlParams.current = next;
    setSearchParams(next, { replace, preventScrollReset: true });
  }
  const rawRequested =
    searchParams.get("workspace") || params.dataItemType || "chapters";
  const requested = studioSectionAliases[rawRequested] || rawRequested;
  const section: StudioSection = studioSections.includes(
    requested as StudioSection,
  )
    ? (requested as StudioSection)
    : "chapters";
  const storyMap = section === "story-map";
  const tasks = section === "tasks";
  const [taskTarget, setTaskTarget] = useState("");
  const [taskChapterTarget, setTaskChapterTarget] = useState<string>();
  const planningNavigation = {
    onChapter: (id: string) => {
      setSelection(current => ({ ...current, chapters: id }));
      changeSection("chapters", id);
    },
    onEntity: (
      kind: import("../../../../shared/types/books").StoryKind,
      id: string,
    ) => {
      setSelection(current => ({ ...current, [kind]: id }));
      changeSection(kind, id);
    },
    onTask: (id: string) => {
      changeSection("tasks");
      setTaskChapterTarget(book.chapters.find(c => c.taskBoard?.lists.some(l => l.cards.some(card => card.id === id)))?.id);
      setTaskTarget(id);
    },
  };
  const category: BooKDataItemType =
    storyMap || tasks ? "chapters" : (section as BooKDataItemType);
  const [selection, setSelection] = useState<
    Partial<Record<BooKDataItemType, string>>
  >(() => {
    const entries = (
      [
        "chapters",
        "characters",
        "plotlines",
        "themes",
        "notes",
      ] as BooKDataItemType[]
    ).map(type => {
      const candidate =
        params.dataItemType === type
          ? params.dataItemId
          : type === "chapters"
            ? preference(`${scope}:chapter`, "")
            : "";
      const pages = book[type].filter(entry => !entry.isArchived);
      return [
        type,
        pages.find(entry => entry.id === candidate)?.id || pages[0]?.id || "",
      ];
    });
    return Object.fromEntries(entries);
  });
  const available = book[category].filter(entry => !entry.isArchived);
  const requestedItem = searchParams.get("studioItem");
  const selected = available.find(entry => entry.id === requestedItem)?.id ||
    available.find(entry => entry.id === selection[category])?.id || available[0]?.id || "";
  function setSelected(id: string) {
    setSelection(current => ({ ...current, [category]: id }));
    if (id !== selected) updateStudioUrl({
      studioItem: id, draft: undefined, audiobook: undefined, line: undefined, word: undefined,
      tab: view,
    });
  }
  function changeSection(next: StudioSection, itemId?: string) {
    setTaskChapterTarget(undefined);
    if (next !== section || itemId) updateStudioUrl({
      workspace: next, studioItem: itemId, tab: next === section && chapterBible ? "bible" : "write", draft: undefined,
      audiobook: undefined, line: undefined, word: undefined,
    });
    setDrawer(false);
    setSearch("");
  }
  const draftId = searchParams.get("draft") || "";
  const [visitedDrafts, setVisitedDrafts] = useState<string[]>([]);
  const [mobilePane, setMobilePane] = useState("draft");
  // Sentence or Paragraph mode is open in the main editor.
  const [focusing, setFocusing] = useState(false);
  const [audiobookHeader, setAudiobookHeader] = useState<HTMLDivElement | null>(null);
  const [drawer, setDrawer] = useState(false);
  const [showInlineNotes, setShowInlineNotes] = useState(false);
  const [bibleTab, setBibleTab] = useState<ChapterBibleTab>("summary");
  const [search, setSearch] = useState("");
  const [dark, setDark] = useState(
    () => preference("roza:studio:theme", "light") === "dark",
  );
  const [goalInput, setGoalInput] = useState<string | null>(null);
  const goal = store.wordGoal;
  const [size, setSize] = useState(() => preference("roza:studio:font", "20"));
  // Desktop only: on small screens the sidebar is already a drawer.
  const [sidebarHidden, setSidebarHidden] = useState(
    () => preference("roza:studio:sidebar", "shown") === "hidden",
  );
  function showSidebar(show: boolean) {
    setSidebarHidden(!show);
    remember("roza:studio:sidebar", show ? "shown" : "hidden");
  }
  // Story Map Focus mode: the map takes the whole window. It applies only to the
  // Story Map, and only its own button turns it off. The sidebar keeps its own setting.
  const [storyMapFocusChoice, setStoryMapFocusChoice] = useState(
    () => preference(storyMapFocusKey, "off") === "on",
  );
  const storyMapFocus = storyMap && storyMapFocusChoice;
  function toggleStoryMapFocus() {
    const next = !storyMapFocusChoice;
    setStoryMapFocusChoice(next);
    remember(storyMapFocusKey, next ? "on" : "off");
  }
  useEffect(() => {
    // The app header is outside the studio, so a class on <body> hides it.
    document.body.classList.toggle("roza-focus", storyMapFocus);
    return () => document.body.classList.remove("roza-focus");
  }, [storyMapFocus]);
  const optionsDialog = useRef<HTMLDialogElement>(null);
  const pdfDialog = useRef<HTMLDialogElement>(null);
  const pdfDialogTitle = useId();
  const [exportError, setExportError] = useState("");

  async function exportFromOptions(format: "json" | "html" | "txt" | "pdf" | "fountain") {
    if (format !== "json" && !chapter) return;
    if (format === "pdf" && chapter?.format !== "screenplay") return;
    const progressDialog = format === "pdf" ? pdfDialog.current : null;
    if (progressDialog?.open) return;
    setExportError("");
    const container = progressDialog ?? optionsDialog.current ?? undefined;
    try {
      if (progressDialog) {
        progressDialog.showModal();
        // Let the browser paint the dialog before PDF generation starts.
        await new Promise<void>(resolve => {
          const fallback = window.setTimeout(resolve, 100);
          requestAnimationFrame(() => requestAnimationFrame(() => {
            window.clearTimeout(fallback);
            resolve();
          }));
        });
      }
      if (format === "json") download(book, format, container);
      else if (chapter) {
        if (format !== "pdf") downloadChapter(chapter, format, container);
        else downloadChapterPdf(chapter, container);
      }
    } catch (error) {
      console.error(`Studio export failed (${format})`, error);
      setExportError(t("Could not export the .{0} file. Please try again.", format));
    } finally {
      progressDialog?.close();
    }
  }
  const optionsTitle = useId();
  const [wordColor, setWordColor] = useState(() => colorPreference(wordColorKey, readerSelectionColor));
  const [sentenceColor, setSentenceColor] = useState(() => colorPreference(sentenceColorKey, readingSentenceTint));
  const [wordTextColor, setWordTextColor] = useState(() => colorPreference(wordTextColorKey, readingWordTextColor));
  const [sentenceTextColor, setSentenceTextColor] = useState(() => colorPreference(sentenceTextColorKey, "#302923"));
  const wordForeground = wordTextColor || markForeground(wordColor);
  const sentenceForeground = sentenceTextColor || markForeground(sentenceColor);
  const [formatChapter, setFormatChapter] = useState<string | null>(null);
  const [restoreKey, setRestoreKey] = useState(0);
  // The Story Map edits summaries and links while the chapter stays mounted.
  // Remount the Chapter Bible after each visit so it shows those edits.
  const [storyMapVisits, setStoryMapVisits] = useState(0);
  useEffect(() => {
    if (storyMap) return () => setStoryMapVisits(n => n + 1);
  }, [storyMap]);
  const [removed, setRemoved] = useState<BookDataItem[]>([]);
  const labels = studioItemLabels(category, language);
  const lastRemoved = removed[removed.length - 1];
  const items = book[category].filter(item => !item.isArchived);
  const item = items.find(item => item.id === selected);
  const filtered = items.filter((item, index) =>
    `${itemName(item, index)} ${plainText("text" in item ? item.text : item.description)}`
      .toLocaleLowerCase()
      .includes(search.toLocaleLowerCase()),
  );
  const chapter = !storyMap && !tasks && item?.type === "chapters" ? item : undefined;
  const draftWindow = useDraftWindow({
    store,
    language,
    dark,
    fontSize: size,
    onAction: onDraftWindowAction,
    // Back beside Main, unless the author is working somewhere else by now.
    onClosed: target => {
      if (chapter?.id === target.chapterId) showBesideMain(target.draftId);
    },
  });
  const windowDraftId = draftWindow.target?.draftId;
  const { dismissBlocked } = draftWindow;
  useEffect(() => dismissBlocked(), [dismissBlocked, section, selected, draftId]);
  // A draft in its own window is not edited here too.
  const activeDraft = draftId === windowDraftId ? undefined : chapter?.drafts?.find(d => d.id === draftId);
  const drafts = chapter?.drafts?.filter(draft => !isMainBackup(draft)) ?? [];
  const mainBackups = chapter?.drafts?.filter(isMainBackup).reverse() ?? [];
  const mainSourceDraft = chapter?.drafts?.find(draft => draft.id === chapter.mainSourceDraftId);
  const matchingDraft = chapter && !chapter.mainSourceDraftId && mainBackups.length > 0
    ? matchingMainDraft(chapter, drafts)
    : undefined;
  const mainSourceLabel = mainSourceDraft
    ? isMainBackup(mainSourceDraft) ? t("Restored from backup") : t("Promoted from {0}", mainSourceDraft.name)
    : matchingDraft ? t("Matches {0}", matchingDraft.name) : undefined;
  function openDraft(id: string, nextView: typeof view = view) {
    if (id === windowDraftId) draftWindow.focus();
    else showBesideMain(id, nextView);
  }
  function showBesideMain(id: string, nextView: typeof view = view) {
    setVisitedDrafts(ids => ids.includes(id) ? ids : [...ids, id]);
    updateStudioUrl({ studioItem: selected, draft: id, tab: nextView,
      audiobook: undefined, line: undefined, word: undefined });
    setDrawer(false); setMobilePane("draft");
  }
  function closeDraft() {
    if (!draftId) return;
    updateStudioUrl({ draft: undefined, audiobook: undefined, line: undefined, word: undefined });
  }
  function editChapter(change: (chapter: Chapter) => Chapter, chapterId = chapter?.id) {
    if (!chapterId) return;
    store.edit(current => ({ ...current, chapters: current.chapters.map(c => c.id === chapterId ? change(c) : c) }));
  }
  function addDraft(blank = false) {
    if (!chapter) return;
    let number = drafts.length + 1;
    while (drafts.some(draft => draft.name === t("Draft {0}", number))) number++;
    const draft = createChapterDraft(chapter, t("Draft {0}", number), blank);
    editChapter(c => ({ ...c, drafts: [...(c.drafts || []), draft] }));
    openDraft(draft.id, "write");
  }
  function aiDraft(text: SlateCustomElement[], annotations: ChapterAnnotation[], name: string) {
    if (!chapter) return;
    const draft = { ...createChapterDraft(chapter, name), text, annotations, format: activeDraft?.format || chapter.format };
    editChapter(c => ({ ...c, drafts: [...(c.drafts || []), draft] })); openDraft(draft.id);
  }
  function promote(id: string, chapterId: string) {
    editChapter(c => c.drafts?.some(d => d.id === id) ? promoteChapterDraft(c, id) : c, chapterId);
    setRestoreKey(n => n + 1);
  }
  function removeDraft(id: string, chapterId: string) {
    editChapter(c => ({
      ...c,
      mainSourceDraftId: c.mainSourceDraftId === id ? undefined : c.mainSourceDraftId,
      drafts: c.drafts?.filter(d => d.id !== id),
    }), chapterId);
  }
  async function promoteDraft() {
    if (!chapter || !activeDraft) return;
    const chapterId = chapter.id, id = activeDraft.id;
    if (await confirm(promoteDraftConfirmation(activeDraft, t))) {
      promote(id, chapterId);
      closeDraft();
    }
  }
  async function deleteDraft() {
    if (!chapter || !activeDraft) return;
    const chapterId = chapter.id, id = activeDraft.id;
    if (await confirm(deleteDraftConfirmation(activeDraft, t))) {
      removeDraft(id, chapterId);
      closeDraft();
    }
  }
  /** The draft leaves the side-by-side view: only one window at a time edits it. */
  function leaveSideBySide(id: string) {
    // A hidden pane would keep the text from before the draft window's edits.
    setVisitedDrafts(ids => ids.filter(other => other !== id));
    if (draftId === id) closeDraft();
  }
  function switchDraftWindow({ chapterId, draftId: from }: DraftTarget, to: string) {
    draftWindow.show({ chapterId, draftId: to });
    leaveSideBySide(to);
    // After Back, the address can still name the draft that just left the window.
    if (draftId === from) closeDraft();
  }
  function openDraftWindow(id: string) {
    if (chapter && draftWindow.open({ chapterId: chapter.id, draftId: id })) leaveSideBySide(id);
  }
  function bringDraftBack({ chapterId, draftId: id }: DraftTarget) {
    draftWindow.close();
    setSelection(current => ({ ...current, chapters: chapterId }));
    updateStudioUrl({ workspace: "chapters", studioItem: chapterId, draft: id, tab: "write",
      audiobook: undefined, line: undefined, word: undefined });
    setDrawer(false); setMobilePane("draft");
  }
  function onDraftWindowAction(action: DraftWindowAction, target: DraftTarget) {
    const { chapterId, draftId: id } = target;
    if (action.type === "change") editChapter(c => changeChapterDraft(c, id, action.change), chapterId);
    else if (action.type === "flush") void store.flush();
    else if (action.type === "bringBack") bringDraftBack(target);
    else if (action.type === "select") switchDraftWindow(target, action.draftId);
    else if (action.type === "promote") {
      draftWindow.close();
      promote(id, chapterId);
    } else if (action.type === "delete") {
      draftWindow.close();
      removeDraft(id, chapterId);
    } else if (action.type === "aiDraft") {
      const source = store.book.chapters.find(c => c.id === chapterId);
      if (!source) return;
      const draft = {
        ...createChapterDraft(source, action.name), text: action.text, annotations: action.annotations,
        format: source.drafts?.find(d => d.id === id)?.format || source.format,
      };
      editChapter(c => ({ ...c, drafts: [...(c.drafts || []), draft] }), chapterId);
      switchDraftWindow(target, draft.id);
    }
  }
  const total = useMemo(() => manuscriptWords(book), [book]);
  const text = item ? ("text" in item ? item.text : item.description) : [];
  const chapterText = category === "chapters" ? plainText(text).trim() : "";
  const chapterLineCount = chapterText ? chapterText.split(/\r\n?|\n/).length : 0;
  const pageControls = !!item && !storyMap && !tasks;
  const isChapter = item?.type === "chapters";
  const tab = searchParams.get("tab");
  const view = tab === "read" ? "read" : isChapter && (tab === "summary" || tab === "bible") ? "bible" : "write";
  const preview = view === "read";
  const chapterBible = view === "bible";
  const line = searchParams.get("line");
  const word = searchParams.get("word");
  const readingPosition = {
    value: line ? `${line}:${word || "0"}` : null,
    onChange: (number: number, index: number) => updateStudioUrl({
      studioItem: selected, line: String(number), word: index ? String(index) : undefined,
    }, true),
  };
  const audiobookState = {
    open: searchParams.get("audiobook") === "open",
    onChange: (open: boolean) => updateStudioUrl({
      studioItem: selected, audiobook: open ? "open" : undefined,
    }, true),
  };
  const pageContext = item
    ? category === "chapters"
      ? `${t("CHAPTER")} ${String(items.indexOf(item) + 1).padStart(2, "0")} · ${words(text).toLocaleString()} ${t("WORDS")} · ${chapterLineCount.toLocaleString()} ${t("LINES")}`
      : t(category.toUpperCase())
    : t("WRITING STUDIO");
  const viewParams = (next: typeof view) => ({
    tab: next, studioItem: selected, draft: draftId || undefined,
    audiobook: undefined,
    ...(next === "bible" && draftId ? { line: undefined, word: undefined } : {}),
  });
  function showView(next: typeof view) {
    if (next === view) return;
    if (next === "bible") setBibleTab("summary");
    if (next === "read") {
      setDrawer(false);
      if (activeDraft) setMobilePane("draft");
    }
    updateStudioUrl(viewParams(next));
  }

  useEffect(() => store.subscribe(render), [store]);
  // Approvals in the Staging Room, and edits in other tabs, show up here without a reload.
  useStudioSync({
    store,
    bookId: initialBook.id,
    t,
    confirm,
    onUpdated: before => {
      draftWindow.refresh(before);
      const was = before[category]?.find(entry => entry.id === selected);
      const now = store.book[category]?.find(entry => entry.id === selected);
      // The editors hold their own copy of the text. Reopen them when it changed.
      if (JSON.stringify(was) !== JSON.stringify(now)) setRestoreKey(n => n + 1);
    },
  });
  useEffect(() => {
    const migration = setTimeout(store.migrateWordGoal, 0);
    return () => clearTimeout(migration);
  }, [store]);
  useEffect(() => {
    if (category === "chapters" && selected)
      remember(`${scope}:chapter`, selected);
  }, [category, scope, selected]);
  useEffect(() => {
    const unload = (event: BeforeUnloadEvent) => {
      if (store.dirty) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    const online = () => {
      if (store.state === "error" && !store.error.includes("changed"))
        void store.flush();
    };
    const hidden = () => {
      if (document.visibilityState === "hidden" && store.state !== "error")
        void store.flush();
    };
    window.addEventListener("beforeunload", unload);
    window.addEventListener("online", online);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("beforeunload", unload);
      window.removeEventListener("online", online);
      document.removeEventListener("visibilitychange", hidden);
      store.dispose();
      void queryClient.invalidateQueries({ queryKey: ["books"] });
      void queryClient.invalidateQueries({
        queryKey: ["book", initialBook.id],
      });
    };
  }, [store, queryClient, initialBook.id]);
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void store.flush();
      }
      if (event.key === "Escape") setDrawer(false);
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [store]);

  useEffect(() => {
    setVisitedDrafts([]);
  }, [selected, category]);

  function select(id: string) {
    if (storyMap || tasks) changeSection("chapters", id);
    else setSelected(id);
    setDrawer(false);
    if (category === "chapters") remember(`${scope}:chapter`, id);
  }
  function updateItem(
    change:
      | Partial<BookDataItem>
      | { name: string }
      | { description: SlateCustomElement[] },
  ) {
    if (!item) return;
    store.edit(current => ({
      ...current,
      [category]: current[category].map(entry =>
        entry.id === item.id ? { ...entry, ...change } : entry,
      ),
    }));
  }
  function addItem() {
    const entry = {
      ...getDefaultBookDataItem({ bookId: book.id, type: category }),
      id: newId(),
    };
    if ("name" in entry)
      entry.name =
        category === "chapters" ? t("Chapter {0}", items.length + 1) : t("Untitled");
    store.edit(current => ({
      ...current,
      [category]: [...current[category], entry],
    }));
    setSearch("");
    select(entry.id);
  }
  async function removeItem() {
    if (
      !item ||
      !(await confirm({
        title: labels.removeTitle,
        message: labels.removeMessage(itemName(item, items.indexOf(item))),
        confirmLabel: t("Delete"),
      }))
    )
      return;
    // A soft delete: the item is archived, so links to it stay valid.
    setRemoved(current => [...current, item]);
    updateItem({ isArchived: true });
    select(items.find(entry => entry.id !== item.id)?.id || "");
  }
  function undoRemove() {
    const entry = lastRemoved;
    if (!entry) return;
    store.edit(current => ({
      ...current,
      [entry.type]: current[entry.type].map(i =>
        i.id === entry.id ? { ...i, isArchived: false } : i,
      ),
    }));
    setSelection(current => ({ ...current, [entry.type]: entry.id }));
    changeSection(entry.type, entry.id);
    setRemoved(current => current.slice(0, -1));
  }
  async function archiveBook() {
    if (
      !(await confirm({
        title: t("Archive this book?"),
        message: t("Archive “{0}”? It will be removed from your library. Its data is retained, but restoring a whole book currently requires support.", book.name),
        confirmLabel: t("Archive"),
      }))
    )
      return;
    await store.flush();
    try {
      await bookApi.archive(book.id);
    } catch (error) {
      await confirm({
        title: t("Book not archived"),
        message: error instanceof Error ? error.message : t("Unable to archive the manuscript. Please try again."),
        confirmLabel: t("OK"),
        cancelLabel: t("Close"),
      });
      return;
    }
    void queryClient.invalidateQueries({ queryKey: ["books"] });
    navigate("/books");
  }
  async function prepareForPublishing() {
    await store.flush();
    return !store.dirty && store.state !== "error";
  }
  async function leave(destination: string) {
    await store.flush();
    if (
      store.dirty &&
      !(await confirm({
        title: t("Leave with unsaved edits?"),
        message:
          t("Your latest edits are not saved yet. If you leave now, they will be lost. Leave the studio?"),
        confirmLabel: t("Leave studio"),
        cancelLabel: t("Keep writing"),
      }))
    )
      return;
    navigate(destination);
  }
  useAppHeaderNavigationGuard(path => void leave(path));
  const headerHidden = useAppHeaderHidden("studio");

  return (
    <StudioLanguage.Provider value={language}>
    <main
      lang={language}
      dir={language === "he" ? "rtl" : "ltr"}
      className={`ws ws-studio ${tasks ? "ws-tasks-open" : ""} ${dark ? "ws-dark" : ""} ${activeDraft && !chapterBible ? "ws-draft-mode" : ""} ${storyMapFocus ? "ws-storymap-focus" : ""}`}
      style={{
        "--ws-font-size": `${size}px`,
        "--ws-word-highlight": wordColor,
        "--ws-word-highlight-text": wordForeground,
        "--ws-sentence-highlight": sentenceColor,
        "--ws-sentence-focus": readingSentenceBackground(sentenceColor),
        "--ws-sentence-highlight-text": sentenceForeground,
      } as React.CSSProperties}
    >
      {confirmationDialog}
      {publishOpen && canPublish && (
        <PublishDialog
          book={{ ...book, publishing }}
          author={loggedInUser?.fullname || ""}
          prepare={prepareForPublishing}
          onPublished={result => {
            setPublishing(result);
            void queryClient.invalidateQueries({ queryKey: ["books"] });
            void queryClient.invalidateQueries({ queryKey: ["readerBooks"] });
          }}
          onOpenReader={id => {
            setPublishOpen(false);
            void leave(`/reader/${id}`);
          }}
          onClose={() => setPublishOpen(false)}
        />
      )}
      {formatChapter &&
        item?.type === "chapters" &&
        item.id === formatChapter && (
          <ChapterFormatDialog
            key={item.id}
            value={item.format || "prose"}
            onClose={() => setFormatChapter(null)}
            onApply={format => {
              const text =
                format === "prose"
                  ? proseBlocks(item.text)
                  : screenplayStart(item.text);
              updateItem({ format, text });
              if (text !== item.text) setRestoreKey(key => key + 1);
              setFormatChapter(null);
            }}
          />
        )}
      <header className="ws-header">
        <div className="ws-book-heading">
          <span className="ws-eyebrow">{pageContext}</span>
          <input
            aria-label={t("Book title")}
            value={book.name}
            onChange={event =>
              store.edit(current => ({
                ...current,
                name: event.target.value,
              }))
            }
            onBlur={() => {
              if (!book.name.trim())
                store.edit(current => ({
                  ...current,
                  name: t("Untitled manuscript"),
                }));
            }}
          />
        </div>
        {pageControls && (
          <div className="ws-header-views">
            <div className="ws-segmented" data-view={view} role="group" aria-label={t("Page view")}>
              <button aria-pressed={view === "write"} onClick={() => showView("write")}>
                <FiEdit3 aria-hidden="true" />{t("Write")}</button>
              <button
                aria-pressed={view === "read"}
                onClick={() => showView("read")}
              >
                <FiBookOpen aria-hidden="true" />{t("Read")}</button>
            </div>
          </div>
        )}
        <div className="ws-header-end">
          <div className="ws-header-audiobook" ref={setAudiobookHeader} />
          <SaveStatus
            state={store.state}
            savedAt={store.savedAt}
            onSave={() => void store.flush()}
          />
          {pageControls && isChapter && (
            <Link
              className="ws-bible-button"
              to={{ search: studioParams(viewParams("bible")).toString() }}
              aria-current={chapterBible ? "page" : undefined}
              aria-controls={chapterBible ? "ws-chapter-bible" : undefined}
              aria-label={t("Chapter Bible")}
              onClick={event => {
                // The browser handles clicks that open a new tab or window.
                if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                event.preventDefault();
                showView("bible");
              }}
            >
              <FiBook aria-hidden="true" />{t("Bible")}</Link>
          )}
          {chapter && (
            <ItemMenu>
              <summary className="ws-version" title={t("Chapter versions")}>
                <span className="ws-version-label">{activeDraft ? draftDisplayName(activeDraft, t("Main backup")) : t("Main")}</span>
                <small> · {t(drafts.length === 1 ? "{0} draft" : "{0} drafts", drafts.length)}</small>
                <FiChevronDown aria-hidden="true" />
              </summary>
              <div className="ws-version-menu">
                <span className="ws-eyebrow">{t("VERSIONS")}</span>
                {chapterBible && (
                  <button aria-current={!activeDraft || undefined} onClick={closeDraft}>{t("Main")}</button>
                )}
                {drafts.map(d => (
                  <div className="ws-version-row" key={d.id}>
                  <button
                    aria-current={d.id === activeDraft?.id || undefined}
                    onClick={() => openDraft(d.id)}
                  >
                    <span className="ws-version-name" title={d.name}>{draftDisplayName(d, t("Main backup"))}</span>
                    {(d.id === mainSourceDraft?.id || d.id === matchingDraft?.id) && (
                      <span className="ws-version-source">
                        {d.id === mainSourceDraft?.id ? t("Promoted to Main") : t("Matches Main")}
                      </span>
                    )}
                    <small className="ws-version-meta">{draftTimestamp(d)}</small>
                    {d.summary?.trim() && (
                      <span className="ws-version-summary" dir="auto">{d.summary.trim()}</span>
                    )}
                  </button>
                  {d.id === windowDraftId ? (
                    <small className="ws-version-in-window">{t("In window")}</small>
                  ) : (
                    <button
                      type="button"
                      className="ws-version-popout"
                      aria-label={t("Open {0} in new window", d.name)}
                      title={t("Open in new window")}
                      onClick={() => openDraftWindow(d.id)}
                    >
                      <FiExternalLink aria-hidden="true" />
                    </button>
                  )}
                  </div>
                ))}
                <hr />
                <button onClick={() => addDraft()}>{t("Create draft from Main")}</button>
                <button onClick={() => addDraft(true)}>{t("Create blank draft")}</button>
                {mainBackups.length > 0 && (
                  <details className="ws-main-backups">
                    <summary>{t("Main backups ({0})", mainBackups.length)}</summary>
                    {mainBackups.map(backup => (
                      <button key={backup.id} aria-current={backup.id === activeDraft?.id || undefined}
                        onClick={() => openDraft(backup.id, chapterBible ? "bible" : "write")}>
                        {draftTimestamp(backup) || t("Main backup")}
                        {backup.id === mainSourceDraft?.id && <small className="ws-version-meta">{t("Restored to Main")}</small>}
                      </button>
                    ))}
                  </details>
                )}
              </div>
            </ItemMenu>
          )}
          <ItemMenu>
            <summary className="ws-more" aria-label={t("More")} title={t("More")}>
              •••
            </summary>
            <div className="ws-more-menu">
              {pageControls && item && (
                <>
                  <span className="ws-eyebrow">
                    {labels.menuHeading}
                  </span>
                  {item.type === "chapters" && !preview && (
                    <button
                      type="button"
                      disabled={!!activeDraft}
                      onClick={() => setFormatChapter(item.id)}
                    >{t("Chapter Format")}</button>
                  )}
                  <button onClick={removeItem}>
                    {labels.remove}
                  </button>
                  <hr />
                </>
              )}
              <span className="ws-eyebrow">{t("STUDIO")}</span>
              <StudioFullscreenButton />
              {canPublish && (
                <button
                  type="button"
                  onClick={() => setPublishOpen(true)}
                  aria-haspopup="dialog"
                >{t("Publish EPUB")}</button>
              )}
              <button
                type="button"
                onClick={() => optionsDialog.current?.showModal()}
                aria-haspopup="dialog"
              >{t("Options")}</button>
              <button
                type="button"
                className="ws-menu-danger"
                onClick={() => void archiveBook()}
              >{t("Archive book")}</button>
            </div>
          </ItemMenu>
        </div>
      </header>
      {store.state === "error" && (
        <div className="ws-notice ws-error" role="alert">
          {t(store.error)}{" "}
          <button onClick={() => download(book, "json")}>{t("Download draft backup")}</button>
        </div>
      )}
      <dialog
        ref={optionsDialog}
        className="app-confirm-dialog ws-options-dialog"
        aria-labelledby={optionsTitle}
        onClose={() => setExportError("")}
        onKeyDown={event => { if (event.key === "Escape") event.stopPropagation(); }}
      >
        <header>
          <h2 id={optionsTitle}>{t("Studio options")}</h2>
          <button type="button" onClick={() => optionsDialog.current?.close()}>{t("Close")}</button>
        </header>
        <div className="ws-options">
          <label>
            {t("Book language")}
            <select
              value={language}
              onChange={event => {
                const language = event.target.value === "he" ? "he" : "en";
                store.edit(current => ({ ...current, language }));
                void store.flush();
              }}
            >
              <option value="en" lang="en">English</option>
              <option value="he" lang="he">עברית</option>
            </select>
          </label>
          <label>{t("Appearance")}{" "}
            <select
              value={dark ? "dark" : "light"}
              onChange={event => {
                setDark(event.target.value === "dark");
                remember("roza:studio:theme", event.target.value);
              }}
            >
              <option value="light">{t("Roza light")}</option>
              <option value="dark">{t("Roza dark")}</option>
            </select>
          </label>
          <label>{t("App header")}{" "}
            <select
              value={headerHidden ? "hidden" : "shown"}
              onChange={event => setAppHeaderHidden("studio", event.target.value === "hidden")}
            >
              <option value="shown">{t("Shown")}</option>
              <option value="hidden">{t("Hidden")}</option>
            </select>
          </label>
          <label>{t("Text size")}{" "}
            <select
              value={size}
              onChange={event => {
                setSize(event.target.value);
                remember("roza:studio:font", event.target.value);
              }}
            >
              <option value="18">{t("Small")}</option>
              <option value="20">{t("Comfortable")}</option>
              <option value="24">{t("Large")}</option>
            </select>
          </label>
          <label>{t("Manuscript word goal")}{" "}
            <input
              type="number"
              min="1"
              max={maxWordGoal}
              value={goalInput ?? goal}
              onBlur={() => setGoalInput(null)}
              onChange={event => {
                setGoalInput(event.target.value);
                store.setWordGoal(event.target.valueAsNumber);
              }}
            />
          </label>
          <button type="button" onClick={() => exportFromOptions("json")}>{t("Download backup (.json)")}</button>
          {chapter && <>
            <button type="button" onClick={() => exportFromOptions("html")}>{t("Export chapter (.html)")}</button>
            {chapter.format === "screenplay" ? <>
              <button type="button" onClick={() => exportFromOptions("pdf")}>{t("Export chapter (.pdf)")}</button>
              <button type="button" onClick={() => exportFromOptions("fountain")}>{t("Export chapter (.fountain)")}</button>
            </> : (
              <button type="button" onClick={() => exportFromOptions("txt")}>{t("Export chapter (.txt)")}</button>
            )}
          </>}
          {exportError && <div className="ws-notice ws-error" role="alert">{exportError}</div>}
          <p>{t("HTML keeps the chapter’s formatting and can be printed or saved as PDF from your browser. The book backup includes planning notes.")}</p>
          <p>{t("Shortcuts: Ctrl/Cmd+S save · Ctrl/Cmd+B/I/U formatting · Ctrl/Cmd+Z undo. Browser find remains available.")}</p>
          {([
            [t("Word highlight color"), "highlight", wordColorKey, wordColor, setWordColor],
            [t("Word text color"), "text", wordTextColorKey, wordForeground, setWordTextColor],
            [t("Sentence highlight color"), "highlight", sentenceColorKey, sentenceColor, setSentenceColor],
            [t("Sentence text color"), "text", sentenceTextColorKey, sentenceForeground, setSentenceTextColor],
          ] as const).map(([label, kind, key, value, setColor]) => {
            const labelId = `${optionsTitle}-${key}`;
            return (
              <div className="ws-option-color" key={key}>
                <span id={labelId}>{label}</span>
                <ReaderColorSelect labelId={labelId} label={label} kind={kind} value={value} onChange={color => {
                  setColor(color);
                  remember(key, color);
                }} />
              </div>
            );
          })}
        </div>
      </dialog>
      <dialog
        ref={pdfDialog}
        className="app-confirm-dialog ws-pdf-progress"
        aria-labelledby={pdfDialogTitle}
        onCancel={event => event.preventDefault()}
        onKeyDown={event => { if (event.key === "Escape") event.stopPropagation(); }}
      >
        <h2 id={pdfDialogTitle}>{t("PDF download started")}</h2>
        <progress aria-label={t("Preparing your PDF")} />
      </dialog>
      <div className={`ws-layout ${preview && item && !storyMap && !tasks ? "ws-reading" : ""} ${sidebarHidden ? "ws-sidebar-hidden" : ""}`}>
        <button
          className="ws-mobile-nav"
          onClick={() => setDrawer(!drawer)}
          aria-expanded={drawer}
          aria-controls="studio-navigation"
        >
          ☰ {t(sectionLabel(section))}{" "}
          <span>
            {!storyMap && !tasks && item
              ? itemName(item, items.indexOf(item))
              : t("Choose a workspace")}
          </span>
        </button>
        {sidebarHidden && (
          <button
            type="button"
            className="ws-sidebar-restore"
            onClick={() => showSidebar(true)}
            aria-label={t("Show sidebar")}
            title={t("Show sidebar")}
          >
            <FiChevronRight aria-hidden="true" />
          </button>
        )}
        <aside
          id="studio-navigation"
          className={`ws-sidebar ${drawer ? "ws-drawer-open" : ""}`}
          aria-label={t("Manuscript navigation")}
        >
          <div className="ws-sidebar-top">
            <span className="ws-eyebrow">{t("YOUR MANUSCRIPT")}</span>
            <button
              type="button"
              className="ws-sidebar-hide"
              onClick={() => showSidebar(false)}
              aria-label={t("Hide sidebar")}
              title={t("Hide sidebar")}
            >
              <FiChevronLeft aria-hidden="true" />
            </button>
            <button
              className="ws-drawer-close"
              onClick={() => setDrawer(false)}
              aria-label={t("Close chapter navigation")}
            >
              ×
            </button>
          </div>
          <CategorySelect
            value={section}
            options={studioSections}
            onChange={changeSection}
          />
          {!storyMap && !tasks && (
            <>
              <input
                type="search"
                aria-label={t("Search manuscript")}
                placeholder={t("Search titles and text…")}
                value={search}
                onChange={event => setSearch(event.target.value)}
              />
              <nav className="ws-chapters">
                {filtered.map(entry => (
                  <button
                    key={entry.id}
                    aria-current={entry.id === selected ? "page" : undefined}
                    onClick={() => select(entry.id)}
                  >
                    <span className="ws-chapter-number">
                      {String(items.indexOf(entry) + 1).padStart(2, "0")}
                    </span>
                    <span className="ws-chapter-label">
                      <strong dir="auto">
                        {itemName(entry, items.indexOf(entry))}
                      </strong>
                      <small>
                        {words(
                          "text" in entry ? entry.text : entry.description,
                        ).toLocaleString()}{" "}{t("words")}</small>
                    </span>
                  </button>
                ))}
                {!filtered.length && (
                  <p className="ws-muted">
                    {search ? labels.noMatches : labels.emptyList}
                  </p>
                )}
              </nav>
              <button
                className="ws-add"
                onClick={addItem}
              >
                ＋ {labels.add}
              </button>
            </>
          )}
          <div className="ws-progress">
            <span>
              {total.toLocaleString()}{" "}
              <small>/ {goal.toLocaleString()}{" " + t("words")}</small>
            </span>
            <progress
              value={Math.min(total, goal)}
              max={goal}
              aria-label={t("Manuscript goal")}
            />
            <small>
              {Math.round((total / goal) * 100)}{t("% of your manuscript goal")}</small>
          </div>
        </aside>
        {storyMap && (
          <StoryMap
            book={book}
            store={store}
            planningNavigation={planningNavigation}
            onOpenChapter={chapterId => {
              setSelection(current => ({ ...current, chapters: chapterId }));
              changeSection("chapters", chapterId);
            }}
            dark={dark}
            focusMode={storyMapFocus}
            onFocusModeChange={toggleStoryMapFocus}
          />
        )}
        {tasks && (
          <div className="ws-task-surface">
            <TaskBoardView key={`${taskChapterTarget || "book"}:${taskTarget}`} store={store} initialTaskId={taskTarget} chapterId={taskChapterTarget} />
          </div>
        )}
        <section
          className="ws-writing"
          aria-label={t("Writing workspace")}
          style={storyMap || tasks ? { display: "none" } : undefined}
        >
          {item ? (
            <>
              {draftWindow.blocked && (
                <p className="ws-notice ws-error" role="alert">
                  {t("The new window did not open. Allow pop-up windows for Roza, then try again.")}
                </p>
              )}
              {draftWindow.target && draftWindow.draft && draftWindow.target.chapterId === chapter?.id && (
                <div className="ws-draft-window-bar" role="status">
                  <span dir="auto">{t("{0} is open in its own window.", draftWindow.draft.name)}</span>
                  <button type="button" className="ws-draft-button" onClick={draftWindow.focus}>
                    <FiExternalLink aria-hidden="true" />{t("Show window")}</button>
                  <button type="button" className="ws-draft-button" onClick={() => draftWindow.target && bringDraftBack(draftWindow.target)}>
                    <FiSidebar aria-hidden="true" />{t("Bring draft back")}</button>
                </div>
              )}
              {activeDraft && !chapterBible && <nav className="ws-draft-mobile-switch" aria-label={t("Writing panel")}><button aria-pressed={mobilePane === "main"} onClick={() => setMobilePane("main")}>{t("Main")}</button><button aria-pressed={mobilePane === "draft"} onClick={() => setMobilePane("draft")}>{t("Draft")}</button></nav>}
              <div className={`ws-draft-layout ws-show-${mobilePane}`}>
              <article
                className={`ws-page ws-main-pane ${chapterBible && item.type === "chapters" ? "ws-chapter-bible-page" : ""}`}
              >
                {activeDraft && !chapterBible && (
                  <h2 className="ws-main-label">{t("Main")}{mainSourceLabel && ` · ${mainSourceLabel}`}
                  </h2>
                )}
                {!(chapterBible && item.type === "chapters") && (focusing ? (
                  // Sentence and Paragraph mode edit the text only: the title is a small, fixed label.
                  <h1 dir="auto" className="ws-chapter-title ws-chapter-title-focus">{item.name || labels.untitled}</h1>
                ) : (
                  <input
                    dir="auto"
                    className="ws-chapter-title"
                    aria-label={labels.titleField}
                    value={item.name || ""}
                    readOnly={preview || !!activeDraft}
                    placeholder={labels.untitled}
                    onChange={event => updateItem({ name: event.target.value })}
                  />
                ))}

                {chapterBible && item.type === "chapters" ? (
                  <div id="ws-chapter-bible">
                    <ChapterPlanning
                      key={`bible:${item.id}:${restoreKey}:${storyMapVisits}`}
                      page
                      activeTab={bibleTab}
                      onTabChange={setBibleTab}
                      showInlineNotes={showInlineNotes}
                      inlineNotesDraft={activeDraft}
                      onShowInlineNotesChange={setShowInlineNotes}
                      store={store}
                      chapter={item}
                      {...planningNavigation}
                    />
                  </div>
                ) : (
                  <>
                    <ManuscriptEditor
                      primaryFindTarget={!activeDraft}
                      key={`${item.id}:${restoreKey}`}
                      format={
                        item.type === "chapters" ? item.format : "prose"
                      }
                      value={text}
                      focusKey={item.type === "chapters" ? `${scope}:focus:${item.id}` : undefined}
                      onFocusingChange={setFocusing}
                      aiEditing={chapter ? { bookId: book.id, chapterId: chapter.id, annotations: chapter.annotations, onDraft: aiDraft } : undefined}
                      readOnly={preview || !!activeDraft}
                      annotationsReadOnly={!!activeDraft}
                      reading={preview && !activeDraft}
                      readingPosition={pageControls ? readingPosition : undefined}
                      audiobookState={audiobookState}
                      audiobookHeader={audiobookHeader}
                      audiobook={chapter && view === "read" && pageControls && !activeDraft ? { id: chapter.id, title: chapter.name, manuscriptId: book.id } : undefined}
                      annotations={
                        item.type === "chapters"
                          ? item.annotations || []
                          : undefined
                      }
                      onChange={(value, annotations) =>
                        updateItem(
                          item.type === "chapters"
                            ? { text: value, annotations }
                            : "text" in item
                              ? { text: value }
                              : { description: value },
                        )
                      }
                    />
                    <footer className="ws-page-footer">
                      <span>
                        {words(text).toLocaleString()}{" " + t("words ·")}{" "}
                        {Math.max(1, Math.ceil(words(text) / 200))}{" " + t("min read")}</span>
                      <span className={preview ? undefined : "ws-writing-prompt"}>
                        {preview
                          ? t("Reading preview")
                          : t("Make room for your next idea.")}
                      </span>
                    </footer>
                  </>
                )}
              </article>
              {chapter && chapter.drafts?.filter(d => d.id !== windowDraftId && (d.id === draftId || visitedDrafts.includes(d.id))).map(draft => <DraftPane key={`${chapter.id}:${draft.id}:${restoreKey}`} chapter={chapter} draft={draft} active={!chapterBible && draft.id === activeDraft?.id} readOnly={preview}
                manuscriptId={book.id}
                matchingMain={draft.id === matchingDraft?.id}
                reading={draft.id === activeDraft?.id && view === "read" && pageControls} audiobookKey={mobilePane} audiobookHeader={audiobookHeader}
                readingPosition={mobilePane === "draft" ? readingPosition : undefined} audiobookState={audiobookState}
                onSelect={openDraft} onPopOut={() => openDraftWindow(draft.id)} onClose={closeDraft} onPromote={() => void promoteDraft()} onDelete={() => void deleteDraft()}
                onChange={change => editChapter(c => changeChapterDraft(c, draft.id, change))}
                aiEditing={{ bookId: book.id, chapterId: chapter.id, onDraft: aiDraft }} />)}
              </div>
            </>
          ) : (
            <div className="ws-empty">
              <span className="ws-eyebrow">{t("A PLACE FOR YOUR STORY")}</span>
              <h1>{t("Every book starts")}<br />{t("with a blank page.")}</h1>
              <p>{t("Add your first") + " "}{labels.noun}{language === "he" && " "}{t(", and make it yours.")}</p>
              <button
                className="ws-primary"
                onClick={addItem}
              >
                ＋ {labels.create}
              </button>
            </div>
          )}
          {lastRemoved && (
            <div className="ws-notice">
              {studioItemLabels(lastRemoved.type).removedNotice}{" "}
              <button onClick={undoRemove}>{t("Undo delete")}</button>
            </div>
          )}
        </section>
      </div>
    </main>
    </StudioLanguage.Provider>
  );
}
