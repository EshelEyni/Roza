import { useEffect, type CSSProperties } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { StudioLanguage, studioTranslator } from "./studioLanguage";
import { usePanelZoom } from "./panelZoom";
import { usePopoutPanel } from "./popoutWindow";
import {
  storyMapBoundsKey,
  storyMapChannelName,
  storyMapZoomKey,
  type StoryMapAction,
  type StoryMapPanelState,
} from "./storyMapChannel";
import { useArrowKeys } from "./storyMapKeys";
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
  const { state, connected, send } = usePopoutPanel<StoryMapPanelState, StoryMapAction>({
    channelName: storyMapChannelName(id),
    owner: params.get("owner") || "",
    boundsKey: storyMapBoundsKey,
  });

  const zoom = usePanelZoom(storyMapZoomKey);
  useArrowKeys(key => send({ type: "move", key }));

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
        style={{ zoom, "--panel-zoom": zoom } as CSSProperties}
      >
        {state ? (
          <StoryMapPanel
            data={state.data}
            selection={state.selection}
            focus={state.focus}
            dispatch={send}
          />
        ) : (
          <p className="sm-popout-waiting" role="status">
            {connected
              ? t("Waiting for the Story Map in the main window…")
              : t("This window cannot connect to the Story Map.")}
          </p>
        )}
      </main>
    </StudioLanguage.Provider>
  );
}
