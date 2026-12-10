import { useCallback, useEffect, useRef, useState } from "react";
import {
  openStoryMapChannel,
  panelWindowFeatures,
  storyMapPanelUrl,
  type StoryMapAction,
  type StoryMapMessage,
  type StoryMapPanelState,
} from "./storyMapChannel";

type Outgoing<M = Extract<StoryMapMessage, { from: "main" }>> = M extends unknown ? Omit<M, "owner" | "from"> : never;

const actionTypes = new Set<StoryMapAction["type"]>([
  "edit", "select", "focusLane", "closePanel", "flush", "openChapter", "openEntity",
]);

/**
 * The main window's side of the pop-out details panel. It opens the window,
 * sends it the panel state after every change, and applies the actions it sends
 * back. Leaving the Story Map, or closing this window, closes the pop-out.
 */
export function useStoryMapPopout({
  bookId,
  state,
  onAction,
}: {
  bookId: string;
  state: StoryMapPanelState;
  onAction: (action: StoryMapAction) => void;
}) {
  const [owner] = useState(() => crypto.randomUUID());
  const [popped, setPopped] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const popup = useRef<Window | null>(null);
  const channel = useRef<BroadcastChannel | null>(null);
  const latest = useRef({ state, onAction });
  latest.current = { state, onAction };

  const post = useCallback(
    (message: Outgoing) => {
      try {
        channel.current?.postMessage({ ...message, owner, from: "main" });
      } catch {
        // The pop-out is gone. Nothing waits for this message.
      }
    },
    [owner],
  );

  useEffect(() => {
    const opened = openStoryMapChannel(bookId);
    channel.current = opened;
    if (!opened) return;
    opened.onmessage = (event: MessageEvent<StoryMapMessage>) => {
      const message = event.data;
      if (!message || message.owner !== owner || message.from !== "panel") return;
      if (message.type === "ready") {
        // Also after the pop-out reloads: it asks for the state again.
        setPopped(true);
        setBlocked(false);
        post({ type: "state", state: latest.current.state });
      } else if (message.type === "closed") {
        popup.current = null;
        setPopped(false);
      } else if (message.type === "action" && actionTypes.has(message.action?.type)) {
        latest.current.onAction(message.action);
      }
    };
    const leave = () => {
      post({ type: "close" });
      popup.current?.close();
    };
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      leave();
      opened.close();
      channel.current = null;
      popup.current = null;
    };
  }, [bookId, owner, post]);

  // Keep the pop-out in step with every change: edits, selection, theme.
  useEffect(() => {
    if (popped) post({ type: "state", state });
  }, [popped, post, state]);

  // A window that closed without saying so (a crash) brings the panel back too.
  useEffect(() => {
    if (!popped) return;
    const timer = window.setInterval(() => {
      if (popup.current?.closed) {
        popup.current = null;
        setPopped(false);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [popped]);

  const popOut = useCallback(() => {
    if (!channel.current) {
      setBlocked(true);
      return;
    }
    const opened = window.open(storyMapPanelUrl(bookId, owner), `roza-storymap-${bookId}`, panelWindowFeatures());
    if (!opened) {
      setBlocked(true);
      return;
    }
    popup.current = opened;
    setBlocked(false);
    setPopped(true);
  }, [bookId, owner]);

  const bringBack = useCallback(() => {
    post({ type: "close" });
    popup.current?.close();
    popup.current = null;
    setPopped(false);
  }, [post]);

  return { popped, blocked, popOut, bringBack };
}
