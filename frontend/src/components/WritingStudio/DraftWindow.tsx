import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import type { ChapterDraft } from "../../../../shared/types/books";
import { useConfirmation } from "../Modals/useConfirmation";
import { deleteDraftConfirmation, promoteDraftConfirmation } from "./chapterDrafts";
import { DraftPane } from "./DraftPane";
import {
  draftWindowBoundsKey,
  draftWindowChannelName,
  type DraftChange,
  type DraftWindowAction,
  type DraftWindowState,
} from "./draftWindowChannel";
import { usePopoutPanel } from "./popoutWindow";
import { SaveStatus } from "./SaveStatus";
import { StudioLanguage, studioTranslator } from "./studioLanguage";
import "./writingStudio.css";

/**
 * A draft in its own window. It saves nothing: each edit goes to the main window,
 * which applies and saves it.
 */
export default function DraftWindow() {
  const { id = "" } = useParams();
  const [params] = useSearchParams();
  const { state, connected, unanswered, send } = usePopoutPanel<DraftWindowState, DraftWindowAction>({
    channelName: draftWindowChannelName(id),
    owner: params.get("owner") || "",
    boundsKey: draftWindowBoundsKey,
  });
  const { confirm, confirmationDialog } = useConfirmation();

  // The window's own copy, with every edit made here. A new version replaces it.
  const [own, setOwn] = useState<{ version: string; draft: ChapterDraft } | null>(null);
  if (state && own?.version !== state.version) setOwn({ version: state.version, draft: state.draft });
  const draft = own?.draft;

  const language = state?.language ?? (document.documentElement.lang === "he" ? "he" : "en");
  const t = studioTranslator(language);
  const title = state && draft ? `${draft.name} · ${state.chapter.name} · ${state.bookName}` : t("Draft");
  useEffect(() => {
    document.title = title;
  }, [title]);

  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "s") return;
      event.preventDefault();
      send({ type: "flush" });
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [send]);

  function change(next: DraftChange) {
    if (!own) return;
    setOwn(current => current && { ...current, draft: { ...current.draft, ...next } });
    send({ type: "change", version: own.version, change: next });
  }
  async function ask(type: "promote" | "delete") {
    if (!draft) return;
    const options = type === "promote" ? promoteDraftConfirmation(draft, t) : deleteDraftConfirmation(draft, t);
    if (await confirm(options)) send({ type });
  }

  return (
    <StudioLanguage.Provider value={language}>
      <main
        lang={language}
        dir={language === "he" ? "rtl" : "ltr"}
        className={`ws ws-studio ws-draft-mode ws-draft-window${state?.dark ? " ws-dark" : ""}`}
        style={{ "--ws-font-size": `${state?.fontSize ?? 20}px` } as React.CSSProperties}
      >
        {confirmationDialog}
        {unanswered && (
          <p className="ws-notice ws-error" role="alert">
            {t("The Writing Studio window is not answering, so new edits here are not saved. Copy your latest text before you close this window.")}
          </p>
        )}
        {state && own && draft ? (
          <DraftPane
            key={own.version}
            chapter={state.chapter}
            manuscriptId={state.bookId}
            draft={draft}
            matchingMain={state.matchingMain}
            active
            readOnly={false}
            onSelect={draftId => send({ type: "select", draftId })}
            onPromote={() => void ask("promote")}
            onDelete={() => void ask("delete")}
            onChange={change}
            onBringBack={() => send({ type: "bringBack" })}
            saveStatus={
              <SaveStatus state={state.saveState} savedAt={state.savedAt} onSave={() => send({ type: "flush" })} />
            }
            aiEditing={{
              bookId: state.bookId,
              chapterId: state.chapter.id,
              onDraft: (text, annotations, name) => send({ type: "aiDraft", text, annotations, name }),
            }}
          />
        ) : (
          <p className="ws-draft-window-waiting" role="status">
            {connected
              ? t("Waiting for the draft from the Writing Studio window…")
              : t("This window cannot connect to the Writing Studio.")}
          </p>
        )}
      </main>
    </StudioLanguage.Provider>
  );
}
