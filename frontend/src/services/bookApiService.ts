import axios from "axios";
import { readOfflineBooks, saveOfflineBooks, withOfflineBook } from "./offlineBooks";
import { JsendResponse } from "../../../shared/types/system";
import type {
  Book,
  BookChangesRequest,
  BookChangesResult,
  ManuscriptFilter,
  ManuscriptPage,
  ManuscriptSort,
  WritingStats,
} from "../../../shared/types/books";
import { diffBook } from "../components/WritingStudio/bookChanges";
import httpService from "./httpService";
import { handleServerResponseData } from "./utilService";
import { BookQueryParams } from "../types/app";

const baseUrl = "book";

async function query({
  sort = "sortOrder",
  limit = 10000,
  searchTerm = "",
}: BookQueryParams): Promise<Book[]> {
  let url = `${baseUrl}?limit=${limit}&sort=${sort}`;
  if (searchTerm) url += `&searchTerm=${encodeURIComponent(searchTerm)}`;
  const response = (await httpService.get(url)) as unknown as JsendResponse;

  return handleServerResponseData<Book[]>(response);
}

async function fetchManuscripts(
  q: string,
  sort: ManuscriptSort,
  filter: ManuscriptFilter,
  offset: number,
  signal: AbortSignal,
) {
  const response = await axios.get<JsendResponse<ManuscriptPage>>(`/api/${baseUrl}/manuscripts`, {
    params: { q, sort, filter, offset },
    signal,
    withCredentials: true,
  });
  return handleServerResponseData(response.data);
}

async function queryManuscripts(q: string, sort: ManuscriptSort, filter: ManuscriptFilter, offset: number, signal: AbortSignal) {
  return withOfflineBook<ManuscriptPage>(() => fetchManuscripts(q, sort, filter, offset, signal), async userId => {
    const snapshot = await readOfflineBooks("studio", userId);
    if (!snapshot) return;
    const term = q.trim().toLowerCase();
    const matches = snapshot.map(entry => entry.summary).filter(summary => summary.name.toLowerCase().includes(term));
    const shelves = {
      all: matches,
      writing: matches.filter(book => book.chapterCount > 0),
      blank: matches.filter(book => book.chapterCount === 0),
      epub: matches.filter(book => Boolean(book.readerBookId)),
    };
    const counts = { all: shelves.all.length, writing: shelves.writing.length, blank: shelves.blank.length, epub: shelves.epub.length };
    const manuscripts = shelves[filter];
    if (sort === "title") manuscripts.sort((a, b) => a.name.localeCompare(b.name));
    if (sort === "words") manuscripts.sort((a, b) => b.wordCount - a.wordCount);
    return { manuscripts: offset ? [] : manuscripts, total: manuscripts.length, counts, nextOffset: null };
  });
}

/** Book and word totals for the Home profile strip. Offline it fails, and Home shows no totals. */
async function getWritingStats(signal?: AbortSignal): Promise<WritingStats> {
  const response = await axios.get<JsendResponse<WritingStats>>(`/api/${baseUrl}/stats`, {
    signal,
    withCredentials: true,
  });
  return handleServerResponseData(response.data);
}

async function fetchBook(id: string, signal?: AbortSignal): Promise<Book> {
  try {
    const { data } = await axios.get<JsendResponse<Book>>(`/api/${baseUrl}/${id}`, {
      withCredentials: true, signal,
    });
    return handleServerResponseData(data);
  } catch (error) {
    if (axios.isAxiosError<JsendResponse<Book>>(error) && error.response?.data) {
      return handleServerResponseData(error.response.data);
    }
    throw error;
  }
}

function getById(id: string): Promise<Book> {
  return withOfflineBook(() => fetchBook(id), async userId =>
    (await readOfflineBooks("studio", userId))?.find(entry => entry.summary.id === id)?.book);
}

/** The server's current version of the book. Writing Studio compares it with its own. */
async function getVersion(id: string, signal?: AbortSignal): Promise<string> {
  const { data } = await axios.get<JsendResponse<{ id: string; updatedAt: string }>>(
    `/api/${baseUrl}/${id}/version`,
    { withCredentials: true, signal },
  );
  return handleServerResponseData(data).updatedAt;
}

/** The latest book from the server. Unlike getById, it never falls back to an offline copy. */
const getLatest = (id: string, signal?: AbortSignal) => fetchBook(id, signal);

export async function refreshOfflineStudio(userId: string, signal: AbortSignal) {
  const previous = await readOfflineBooks("studio", userId);
  const { manuscripts } = await fetchManuscripts("", "recent", "all", 0, signal);
  const saved = [];
  for (const summary of manuscripts.slice(0, 6)) {
    const existing = previous?.find(entry => entry.summary.id === summary.id);
    const book = existing && existing.summary.updatedAt === summary.updatedAt ? existing.book : await fetchBook(summary.id, signal);
    saved.push({ summary, book });
  }
  if (!signal.aborted) await saveOfflineBooks("studio", userId, saved);
}

async function add(book: Book): Promise<Book> {
  const response = (await httpService.post(
    baseUrl,
    book,
  )) as unknown as JsendResponse;
  return handleServerResponseData<Book>(response);
}

/**
 * Saves only what changed between `base` (the last version the server
 * confirmed) and `book`. A note or a task sends a few KB, not the whole book.
 * Publishing settings are saved by the Publish EPUB dialog and never diffed.
 */
async function update(book: Book, base: Book): Promise<BookChangesResult> {
  const changes = diffBook(base, book);
  if (!changes.length) return { id: book.id, updatedAt: String(book.updatedAt), wordGoal: book.wordGoal };
  const request: BookChangesRequest = { updatedAt: String(book.updatedAt), changes };
  try {
    // Keep timeout scoped to manuscript writes; an uncertain response retains
    // the recovery draft and the server version check makes retries safe.
    const response = await axios.patch<JsendResponse>(
      `/api/${baseUrl}/${book.id}/changes`,
      request,
      { withCredentials: true, timeout: 20000 },
    );
    return handleServerResponseData<BookChangesResult>(response.data);
  } catch (error) {
    if (axios.isAxiosError(error)) {
      throw new Error(
        error.response?.data?.message ||
          "The save could not be confirmed. Check your connection and retry; your draft is kept locally when storage is available.",
      );
    }
    throw error;
  }
}

/** Archives a whole manuscript. It leaves the library but its data is kept. */
async function archive(id: string): Promise<void> {
  try {
    await axios.patch(`/api/${baseUrl}/${id}`, { isArchived: true }, { withCredentials: true });
  } catch (error) {
    if (axios.isAxiosError(error))
      throw new Error(error.response?.data?.message || "Unable to archive the manuscript. Please try again.");
    throw error;
  }
}

export default { query, queryManuscripts, getWritingStats, getById, getVersion, getLatest, add, update, archive };
