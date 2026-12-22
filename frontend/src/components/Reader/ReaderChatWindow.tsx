import { useCallback, useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useParams, useSearchParams } from "react-router-dom";
import type { ReaderPassage } from "../../../../shared/types/readerChat";
import { useRemoteReaderChat } from "../../hooks/reader/useRemoteReaderChat";
import { readerPassageKey } from "../../services/readerChatPresentation";
import {
  chatWindowBoundsKey,
  chatWindowChannelName,
  type ReaderChatWindowAction,
  type ReaderChatWindowState,
} from "../../services/readerChatWindow";
import { usePopoutPanel } from "../WritingStudio/popoutWindow";
import { ReaderPassageMarks, type PassageMarks } from "./ReaderPassageMarks";
import { ReaderWorkspace } from "./ReaderWorkspace";
import "../../styles/app/_reader.scss";

type Send = (action: ReaderChatWindowAction) => void;

function Conversations({ state, send }: { state: ReaderChatWindowState; send: Send }) {
  const chat = useRemoteReaderChat(state.workspace, send);
  const { hiddenMarks } = state;
  const register = useCallback((passage: ReaderPassage) => {
    send({ type: "mark", passage, shown: true });
    return () => send({ type: "mark", passage, shown: false });
  }, [send]);
  const marks = useMemo<PassageMarks>(() => ({
    register,
    toggle: passage => send({ type: "toggleMark", passage }),
    enabled: passage => !hiddenMarks.includes(readerPassageKey(passage)),
  }), [register, send, hiddenMarks]);
  const bringBack = useCallback(() => send({ type: "bringBack" }), [send]);
  return (
    <ReaderPassageMarks.Provider value={marks}>
      <ReaderWorkspace chat={chat} onClose={bringBack} onBringBack={bringBack}
        onPassageNavigate={passage => send({ type: "reveal", passage })} />
    </ReaderPassageMarks.Provider>
  );
}

/** The reader's AI conversations in their own window. The reader does the work and saves it. */
export default function ReaderChatWindow() {
  const { t } = useTranslation();
  const { id = "" } = useParams();
  const [params] = useSearchParams();
  const { state, connected, unanswered, send } = usePopoutPanel<ReaderChatWindowState, ReaderChatWindowAction>({
    channelName: chatWindowChannelName(id),
    owner: params.get("owner") || "",
    boundsKey: chatWindowBoundsKey,
  });
  const title = t("reader.groups.title") + (state ? " · " + state.bookTitle : "");
  useEffect(() => {
    document.title = title;
  }, [title]);
  return (
    <main className={"reader-chat-window reader-theme-" + (state?.theme ?? "sepia")}>
      {unanswered && <p className="reader-chat-error" role="alert">{t("reader.groups.windowUnanswered")}</p>}
      {state
        ? <Conversations state={state} send={send} />
        : <p className="reader-message" role="status">{t(connected ? "reader.groups.windowWaiting" : "reader.groups.windowDisconnected")}</p>}
    </main>
  );
}
