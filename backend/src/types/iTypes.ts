import { ReaderState } from "../../../shared/types/reader";
import mongoose, { Document } from "mongoose";
import { BooKDataItemType, SlateCustomElement, SlateCustomText } from "../../../shared/types/books";

export interface IUser extends Document {
  username: string;
  password: string;
  passwordConfirm: string;
  email: string;
  language: string;
  passwordChangedAt?: Date;
  passwordResetToken?: string;
  passwordResetExpires?: Date;
  fullname: string;
  roles: string[];
  demoExpiresAt?: Date;
  lastVisitedPage: string;
  entityFilterOrder: {
    books: string;
    bookReviews: string;
  };
  createdAt: Date;
  updatedAt: Date;
  active: boolean;
  // eslint-disable-next-line no-unused-vars
  checkPassword: (candidatePassword: string, userPassword: string) => Promise<boolean>;
  // eslint-disable-next-line no-unused-vars
  changedPasswordAfter: (JWTTimestamp: number) => boolean;
  createPasswordResetToken: () => string;
  loginAttempts: number;
  lockedUntil: number;
}

export interface IBook extends Document {
  audiobookNarrator?: import("../../../shared/types/reader").ReaderAudiobookNarrator;
  taskBoard?: import("../../../shared/types/books").TaskBoard;
  publishing?: Omit<import("../../../shared/types/books").BookPublishing, "readerBookId" | "publishedAt" | "sourceUpdatedAt"> & {
    readerBookId?: mongoose.Types.ObjectId;
    publishedAt?: Date;
    sourceUpdatedAt?: Date;
  };
  userId: mongoose.Types.ObjectId;
  name: string;
  chapters: IChapter[];
  characters: ICharacter[];
  themes: ITheme[];
  plotlines: IPlotline[];
  notes: INote[];
  filterBy: BooKDataItemType;
  createdAt: Date;
  updatedAt: Date;
  isArchived: boolean;
  isReadMode: boolean;
  bookLang?: "en" | "he";
  language?: "en" | "he";
  wordGoal?: number;
}

export interface IBasicBookDataItem extends Document {
  bookId: mongoose.Types.ObjectId;
  isArchived: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface IChapter extends IBasicBookDataItem {
  mainSourceDraftId?: string;
  drafts?: import("../../../shared/types/books").ChapterDraft[];
  taskBoard?: import("../../../shared/types/books").TaskBoard;
  planning?: import("../../../shared/types/books").ChapterPlanning;
  format?: "prose" | "screenplay";
  annotations?: import("../../../shared/types/books").ChapterAnnotation[];
  name: string;
  description: ISlateCustomElement[];
  text: ISlateCustomElement[];
  type: "chapters";
}

export interface ICharacter extends IBasicBookDataItem {
  name: string;
  description: ISlateCustomElement[];
  type: "characters";
}

export interface ITheme extends IBasicBookDataItem {
  color?: string;
  name: string;
  description: ISlateCustomElement[];
  type: "themes";
}

export interface IPlotline extends IBasicBookDataItem {
  color?: string;
  name: string;
  description: ISlateCustomElement[];
  type: "plotlines";
}

export interface INote extends IBasicBookDataItem {
  name?: string;
  text: ISlateCustomElement[];
  type: "notes";
}

export interface IChapterNote {
  chapterId: mongoose.Types.ObjectId;
  noteId: mongoose.Types.ObjectId;
  text: string;
  isArchived: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface IBookReview extends Document {
  userId: mongoose.Types.ObjectId;
  name: string;
  reviews: IReview[];
  references: IReference[];
  structure: ISlateCustomElement[];
  sortOrder: number;
  createdAt: Date | string | number | null;
  updatedAt: Date | string | number | null;
  isArchived: boolean;
}

export interface IReview extends Document {
  text: ISlateCustomElement[];
  isArchived: boolean;
  isMinimized: boolean;
  createdAt: Date | string | number | null;
  updatedAt: Date | string | number | null;
}

export interface IReference extends Document {
  pages: string;
  text: ISlateCustomElement[];
  imgs: string[];
  isArchived: boolean;
  isMinimized: boolean;
  createdAt: Date | string | number | null;
  updatedAt: Date | string | number | null;
}

export type ISlateCustomElement = SlateCustomElement & Document;

export interface ISlateCustomText extends SlateCustomText, Document {}

export interface IReaderBook extends Document {
  audiobookNarrator?: import("../../../shared/types/reader").ReaderAudiobookNarrator;
  archived: boolean;
  pinned: boolean;
  customRank?: number;
  userId: mongoose.Types.ObjectId;
  title: string;
  author: string;
  cover: string;
  filename: string;
  size: number;
  fileId: mongoose.Types.ObjectId;
  originalFileId: mongoose.Types.ObjectId;
  state: ReaderState;
}

export interface IReaderConversation extends Document {
  memorySummary?: import("../services/reader/readerMemoryService").ReaderMemorySummary;
  contextSummaryFailed?: boolean;
  contextOmittedTurns?: number;
  userId: mongoose.Types.ObjectId;
  bookId: mongoose.Types.ObjectId;
  title: string;
  passage?: { cfi: string; text: string; endCfi?: string };
  spoilersAllowed: boolean;
  lockedUntil: Date;
  lockToken?: string;
  turns: {
    id: string;
    question: string;
    answer: string;
    status: "pending" | "completed" | "failed";
    currentCfi: string;
    passage?: { cfi: string; endCfi?: string; text: string };
    excerpts?: { label: string; text: string }[];
    spoilersAllowed: boolean;
    createdAt: Date;
  }[];
}
