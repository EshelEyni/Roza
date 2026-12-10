export interface BookReview {
  id: string;
  userId: string;
  name: string;
  reviews: Review[];
  references: Reference[];
  structure: SlateCustomElement[];
  sortOrder: number;
  createdAt: Date | string;
  updatedAt: Date | string;
  isArchived: boolean;
}

export interface Review {
  readonly id: string;
  text: SlateCustomElement[];
  createdAt: Date | string;
  isArchived: boolean;
  isMinimized: boolean;
}

export interface Reference {
  readonly id: string;
  pages: string;
  text: SlateCustomElement[];
  imgs: string[];
  isArchived: boolean;
  isMinimized: boolean;
  createdAt: Date | string;
}

export interface TaskCard {
  chapterId?: string;
  completed?: boolean;
  id: string;
  title: string;
  description: string;
  dueDate: string;
  checklist: { id: string; title: string; done: boolean }[];
  labels: { id: string; title: string; color: string }[];
  createdAt: string;
  updatedAt: string;
}
export interface TaskList {
  id: string;
  title: string;
  cards: TaskCard[];
}
export interface TaskBoard {
  lists: TaskList[];
}
export interface Book {
  language?: BookLanguage;
  taskBoard?: TaskBoard;
  id: string;
  userId: string;
  name: string;
  chapters: Chapter[];
  characters: Character[];
  themes: Theme[];
  plotlines: Plotline[];
  notes: Note[];
  filterBy: BooKDataItemType;
  createdAt: Date | string;
  updatedAt: Date | string;
  isArchived: boolean;
  isReadMode: boolean;
  wordGoal?: number;
  /** EPUB edition settings. The server writes it; manuscript autosave never sends it. */
  publishing?: BookPublishing;
}

export type ManuscriptSort = "recent" | "title" | "words";
/** Library shelves: all, has chapters, no chapters yet, published as EPUB. */
export type ManuscriptFilter = "all" | "writing" | "blank" | "epub";

export interface ManuscriptSummary {
  id: string;
  name: string;
  updatedAt: Date | string;
  chapterCount: number;
  wordCount: number;
  wordGoal?: number;
  cover?: string;
  readerBookId?: string;
}

/** An author's writing totals: active manuscripts and the words in their active chapters. */
export interface WritingStats {
  books: number;
  words: number;
}

export interface ManuscriptPage {
  manuscripts: ManuscriptSummary[];
  /** Matches for the requested filter. */
  total: number;
  /** Matches for each filter, with the same search term. */
  counts: Record<ManuscriptFilter, number>;
  nextOffset: number | null;
}

export type BookLanguage = "he" | "en";

/** What the author chooses in the Publish EPUB dialog. */
export interface BookPublishingOptions {
  title: string;
  author: string;
  language: BookLanguage;
  includeTitlePage: boolean;
  includeToc: boolean;
  /** Chapters to include, by id. Studio order decides the reading order. */
  chapterIds: string[];
}

export interface BookPublishing extends BookPublishingOptions {
  /** Cover image as a PNG or JPEG data URL, or empty for no cover. */
  cover: string;
  identifier: string;
  readerBookId?: string;
  publishedAt?: string;
  /** The manuscript's updatedAt when this edition was built. */
  sourceUpdatedAt?: string;
}

export interface BookPublishingRequest extends BookPublishingOptions {
  cover: string;
}

export interface BasicBookDataItem {
  readonly id: string;
  bookId: string;
  isArchived: boolean;
  createdAt: Date | string | number | null;
  updatedAt: Date | string | number | null;
}

export type BookDataItem = Chapter | Character | Theme | Plotline | Note;

export interface ChapterAnnotation {
  general?: boolean;
  id: string;
  content: string;
  /** Slate range transformed with document operations; null means deleted text. */
  anchor: {
    anchor: { path: number[]; offset: number };
    focus: { path: number[]; offset: number };
  } | null;
  quote: string;
}

export type StoryKind = "themes" | "plotlines" | "characters";
export interface ChapterLink {
  entityId: string;
  note?: string;
}
export interface ChapterPlanning {
  themes: ChapterLink[];
  plotlines: ChapterLink[];
  characters: ChapterLink[];
}

export interface ChapterDraft {
  id: string;
  kind?: "main-backup";
  summary?: string;
  chapterId: string;
  name: string;
  text: SlateCustomElement[];
  createdAt: string;
  updatedAt: string;
  // Preserve anchors and chapter formatting through promotion/recovery.
  annotations?: ChapterAnnotation[];
  format?: "prose" | "screenplay";
}

export interface Chapter extends BasicBookDataItem {
  mainSourceDraftId?: string;
  drafts?: ChapterDraft[];
  taskBoard?: TaskBoard;
  planning?: ChapterPlanning;
  format?: "prose" | "screenplay";
  annotations?: ChapterAnnotation[];
  name: string;
  description: SlateCustomElement[];
  text: SlateCustomElement[];
  type: "chapters";
}

export interface Character extends BasicBookDataItem {
  name: string;
  description: SlateCustomElement[];
  type: "characters";
}

export interface Theme extends BasicBookDataItem {
  color?: string;
  name: string;
  description: SlateCustomElement[];
  type: "themes";
}

export interface Plotline extends BasicBookDataItem {
  color?: string;
  name: string;
  description: SlateCustomElement[];
  type: "plotlines";
}

export interface Note extends BasicBookDataItem {
  name?: string;
  text: SlateCustomElement[];
  type: "notes";
}

export type BooKDataItemType =
  | "chapters"
  | "characters"
  | "themes"
  | "plotlines"
  | "notes";

export type ScreenplayType =
  | "scene_heading"
  | "action"
  | "character"
  | "dialogue"
  | "parenthetical"
  | "transition";
export interface ScreenplayElement extends BaseElement {
  type: ScreenplayType;
  children: SlateCustomText[];
}
export type SlateElementType =
  | ScreenplayType
  | "paragraph"
  | "heading-one"
  | "heading-two"
  | "block-quote"
  | "bulleted-list"
  | "numbered-list"
  | "list-item";

export type SlateElementAlign = "left" | "center" | "right" | "justify";

interface BaseElement {
  type: SlateElementType;
  align?: SlateElementAlign;
}

export interface ListItemElement extends BaseElement {
  type: "list-item";
  children: SlateCustomText[];
}

export interface ListElement extends BaseElement {
  type: "bulleted-list" | "numbered-list";
  children: ListItemElement[];
}

export interface ParagraphElement extends BaseElement {
  type: "paragraph";
  children: SlateCustomText[];
}

export interface HeadingOneElement extends BaseElement {
  type: "heading-one";
  children: SlateCustomText[];
}

export interface HeadingTwoElement extends BaseElement {
  type: "heading-two";
  children: SlateCustomText[];
}

export interface BlockQuoteElement extends BaseElement {
  type: "block-quote";
  children: SlateCustomText[];
}

export type SlateCustomElement =
  | ScreenplayElement
  | ListItemElement
  | ListElement
  | ParagraphElement
  | HeadingOneElement
  | HeadingTwoElement
  | BlockQuoteElement;

export interface SlateCustomText {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
}

/**
 * One change in a Writing Studio save. A save sends only the changes since the
 * last confirmed version, not the whole book. Every change is idempotent, so a
 * retry after an uncertain response is safe; the server also checks updatedAt.
 */
export type BookCollection = "chapters" | "characters" | "themes" | "plotlines" | "notes";
export type BookFieldChanges = Partial<
  Pick<Book, "name" | "language" | "filterBy" | "isReadMode" | "wordGoal" | "taskBoard">
>;
export type BookChange =
  /** Sets book-level fields. */
  | { type: "book"; set: BookFieldChanges }
  /** Creates the item, or sets these top-level fields on it. `unset` removes fields. */
  | { type: "item"; collection: BookCollection; id: string; set: Record<string, unknown>; unset?: string[] }
  /** The new order of the collection. Unlisted archived items stay; unlisted others are removed. */
  | { type: "order"; collection: BookCollection; ids: string[] }
  /** Creates a chapter draft, or sets these top-level fields on it. */
  | { type: "draft"; chapterId: string; id: string; set: Partial<ChapterDraft>; unset?: string[] }
  /** The new order of a chapter's drafts. Unlisted drafts are removed. */
  | { type: "draftOrder"; chapterId: string; ids: string[] };

export interface BookChangesRequest {
  /**
   * Optional. The updatedAt the client last saw. When given, the save fails with 409
   * if the book changed since. Without it, the latest save wins (Writing Studio).
   */
  updatedAt?: string;
  changes: BookChange[];
}

export interface BookChangesResult {
  id: string;
  updatedAt: string;
  wordGoal?: number;
  /** The server version the changes were applied on. */
  previousUpdatedAt?: string;
}
