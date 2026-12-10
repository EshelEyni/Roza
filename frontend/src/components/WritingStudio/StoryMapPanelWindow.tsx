import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { StudioLanguage, studioTranslator } from "./studioLanguage";
import {
  openStoryMapChannel,
  savePanelBounds,
  type StoryMapAction,
  type StoryMapMessage,
  type StoryMapPanelState,
} from "./storyMapChannel";
import { StoryMapPanel } from "./StoryMapPanel";
import "./writingStudio.css";
import "./storyMap.css";

function preferredLanguage(): "en" | "he" {
  return document.documentElement.lang === "he" ? "he" : "en";
}

/**
 * The pop-out window for the Story Map details panel. It keeps no copy of the
 * book and saves nothing: it shows what the main window sends, and sends back
 * each edit as a named action. The main window applies and saves it.
 */
export default function StoryMapPanelWindow() {
  const { id = "" } = useParams();
  const [params] = useSearchParams();
  const owner = params.get("owner") || "";
  const [state, setState] = useState<StoryMapPanelState | null>(null);
  const channel = useRef<BroadcastChannel | null>(null);

  const send = useCallback(
    (message: { type: "ready" } | { type: "closed" } | { type: "action"; action: StoryMapAction }) => {
      try {
        channel.current?.postMessage({ ...message, owner, from: "panel" } as StoryMapMessage);
      } catch {
        // The main window is gone. It closes this window when it can.
      }
    },
    [owner],
  );

  useEffect(() => {
    const opened = openStoryMapChannel(id);
    channel.current = opened;
    if (!opened) return;
    opened.onmessage = (event: MessageEvent<StoryMapMessage>) => {
      const message = event.data;
      if (!message || message.owner !== owner || message.from !== "main") return;
      if (message.type === "state") setState(message.state);
      else if (message.type === "close") window.close();
    };
    const rememberBounds = () =>
      savePanelBounds({ left: window.screenX, top: window.screenY, width: window.outerWidth, height: window.outerHeight });
    const leave = () => {
      rememberBounds();
      send({ type: "closed" });
    };
    // Moving a window fires no event, so the position is also saved now and then.
    const timer = window.setInterval(rememberBounds, 2000);
    window.addEventListener("pagehide", leave);
    send({ type: "ready" });
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("pagehide", leave);
      opened.close();
      channel.current = null;
    };
  }, [id, owner, send]);

  const language = state?.language ?? preferredLanguage();
  const t = studioTranslator(language);
  useEffect(() => {
    document.title = state?.bookName ? `${t("Book at a glance")} · ${state.bookName}` : t("Book at a glance");
  }, [state?.bookName, t]);

  return (
    <StudioLanguage.Provider value={language}>
      <main
        lang={language}
        dir={language === "he" ? "rtl" : "ltr"}
        className={`ws ws-studio sm-popout${state?.dark ? " ws-dark" : ""}`}
      >
        {state ? (
          <StoryMapPanel
            data={state.data}
            selection={state.selection}
            focus={state.focus}
            dispatch={action => send({ type: "action", action })}
          />
        ) : (
          <p className="sm-popout-waiting" role="status">
            {channel.current || typeof BroadcastChannel !== "undefined"
              ? t("Waiting for the Story Map in the main window…")
              : t("This window cannot connect to the Story Map.")}
          </p>
        )}
      </main>
    </StudioLanguage.Provider>
  );
}
