import { useCallback, useEffect, useRef, useState } from "react";

// A part of the studio can move to a second window (the Story Map panel, a draft).
// The main window keeps the only copy of the book and the only save queue. The
// pop-out is a remote view: it shows what the main window sends and sends back
// named actions. Both windows share the origin, so a BroadcastChannel joins them.

/** Each message names the main window it belongs to, so two open studios never mix. */
export type PopoutMessage<State, Action> =
  | { owner: string; from: "main"; type: "state"; state: State }
  /** Answers every action, so the pop-out knows that the main window still listens. */
  | { owner: string; from: "main"; type: "ack" }
  | { owner: string; from: "main"; type: "close" }
  | { owner: string; from: "panel"; type: "ready" }
  | { owner: string; from: "panel"; type: "closed" }
  | { owner: string; from: "panel"; type: "action"; action: Action };

type From<M, Side> = M extends { from: Side } ? Omit<M, "owner" | "from"> : never;

function openChannel(name: string): BroadcastChannel | null {
  try {
    return typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(name);
  } catch {
    return null;
  }
}

type WindowSize = { width: number; height: number };
export type WindowBounds = WindowSize & { left: number; top: number };

// Where a pop-out window was last, so it opens on the second screen again.
export function readWindowBounds(key: string): WindowBounds | null {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "null");
    const fields = ["left", "top", "width", "height"] as const;
    if (!value || fields.some(field => !Number.isFinite(value[field]))) return null;
    if (value.width < 280 || value.height < 240) return null;
    return { left: value.left, top: value.top, width: value.width, height: value.height };
  } catch {
    return null;
  }
}

function saveWindowBounds(key: string) {
  try {
    localStorage.setItem(key, JSON.stringify({
      left: window.screenX, top: window.screenY, width: window.outerWidth, height: window.outerHeight,
    }));
  } catch {
    /* Preferences are optional. */
  }
}

/** The window.open features string: the saved size and position, or the default size. */
export function windowFeatures(key: string, size: WindowSize) {
  const bounds: WindowSize & Partial<WindowBounds> = readWindowBounds(key) ?? size;
  const { left, top, width, height } = bounds;
  const parts = [`width=${Math.round(width)}`, `height=${Math.round(height)}`];
  if (left !== undefined && top !== undefined) parts.push(`left=${Math.round(left)}`, `top=${Math.round(top)}`);
  return parts.join(",");
}

/**
 * The main window's side. It opens the window, sends it the state after every
 * change, and applies the actions it sends back. Unmounting, or closing the main
 * window, closes the pop-out.
 */
export function usePopout<State, Action>({
  channelName,
  windowName,
  url,
  features,
  state,
  onAction,
  onReady,
  onClosed,
}: {
  channelName: string;
  windowName: string;
  url: (owner: string) => string;
  features: () => string;
  /** Null while there is nothing to show. */
  state: State | null;
  onAction: (action: Action) => void;
  /** The pop-out loaded, or reloaded. */
  onReady?: () => void;
  /** The author closed the pop-out window. Not called after close(). */
  onClosed?: () => void;
}) {
  const [owner] = useState(() => crypto.randomUUID());
  const [popped, setPopped] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const popup = useRef<Window | null>(null);
  const channel = useRef<BroadcastChannel | null>(null);
  const latest = useRef({ state, onAction, onReady, onClosed });
  latest.current = { state, onAction, onReady, onClosed };

  const post = useCallback(
    (message: From<PopoutMessage<State, Action>, "main">) => {
      try {
        channel.current?.postMessage({ ...message, owner, from: "main" });
      } catch {
        // The pop-out is gone. Nothing waits for this message.
      }
    },
    [owner],
  );

  const checkClosed = useCallback(() => {
    if (!popup.current?.closed) return;
    popup.current = null;
    setPopped(false);
    latest.current.onClosed?.();
  }, []);

  useEffect(() => {
    const opened = openChannel(channelName);
    channel.current = opened;
    if (!opened) return;
    let closing: number | undefined;
    opened.onmessage = (event: MessageEvent<PopoutMessage<State, Action>>) => {
      const message = event.data;
      if (!message || message.owner !== owner || message.from !== "panel") return;
      if (message.type === "ready") {
        // Also after the pop-out reloads: it asks for the state again.
        setPopped(true);
        setBlocked(false);
        if (latest.current.state !== null) post({ type: "state", state: latest.current.state });
        latest.current.onReady?.();
      } else if (message.type === "closed") {
        // A reload says this too, so look whether the window is really gone.
        window.clearTimeout(closing);
        closing = window.setTimeout(checkClosed, 200);
      } else if (message.type === "action") {
        latest.current.onAction(message.action);
        post({ type: "ack" });
      }
    };
    const leave = () => {
      post({ type: "close" });
      popup.current?.close();
    };
    window.addEventListener("pagehide", leave);
    return () => {
      window.clearTimeout(closing);
      window.removeEventListener("pagehide", leave);
      leave();
      opened.close();
      channel.current = null;
      popup.current = null;
    };
  }, [channelName, owner, post, checkClosed]);

  // Keep the pop-out in step with every change.
  useEffect(() => {
    if (popped && state !== null) post({ type: "state", state });
  }, [popped, post, state]);

  // A window can also close without saying so (a crash).
  useEffect(() => {
    if (!popped) return;
    const timer = window.setInterval(checkClosed, 1000);
    return () => window.clearInterval(timer);
  }, [popped, checkClosed]);

  /** Opens the window, or brings the open one to the front. False when the browser blocked it. */
  const popOut = () => {
    if (popup.current && !popup.current.closed) {
      popup.current.focus();
      return true;
    }
    const opened = channel.current && window.open(url(owner), windowName, features());
    setBlocked(!opened);
    if (!opened) return false;
    popup.current = opened;
    setPopped(true);
    return true;
  };

  const close = useCallback(() => {
    post({ type: "close" });
    popup.current?.close();
    popup.current = null;
    setPopped(false);
  }, [post]);

  const dismissBlocked = useCallback(() => setBlocked(false), []);

  return { popped, blocked, popOut, close, dismissBlocked };
}

/** An action without an answer for this long means the main window is gone. */
const ANSWER_TIMEOUT_MS = 5000;

/** The pop-out window's side: the last state from the main window, and a way to send actions. */
export function usePopoutPanel<State, Action>({
  channelName,
  owner,
  boundsKey,
}: {
  channelName: string;
  owner: string;
  boundsKey: string;
}) {
  const [state, setState] = useState<State | null>(null);
  const [unanswered, setUnanswered] = useState(false);
  const channel = useRef<BroadcastChannel | null>(null);
  const waiting = useRef<number>();

  const post = useCallback(
    (message: From<PopoutMessage<State, Action>, "panel">) => {
      try {
        channel.current?.postMessage({ ...message, owner, from: "panel" });
      } catch {
        // The main window is gone. It closes this window when it can.
      }
    },
    [owner],
  );

  const send = useCallback(
    (action: Action) => {
      post({ type: "action", action });
      waiting.current ??= window.setTimeout(() => setUnanswered(true), ANSWER_TIMEOUT_MS);
    },
    [post],
  );

  useEffect(() => {
    const opened = openChannel(channelName);
    channel.current = opened;
    if (!opened) return;
    const answered = () => {
      window.clearTimeout(waiting.current);
      waiting.current = undefined;
      setUnanswered(false);
    };
    opened.onmessage = (event: MessageEvent<PopoutMessage<State, Action>>) => {
      const message = event.data;
      if (!message || message.owner !== owner || message.from !== "main") return;
      if (message.type === "state") setState(message.state);
      else if (message.type === "ack") answered();
      else if (message.type === "close") window.close();
    };
    const rememberBounds = () => saveWindowBounds(boundsKey);
    const leave = () => {
      // A field that saves on blur, such as the draft name, keeps what was typed.
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      rememberBounds();
      post({ type: "closed" });
    };
    // Moving a window fires no event, so the position is also saved now and then.
    const timer = window.setInterval(rememberBounds, 2000);
    window.addEventListener("pagehide", leave);
    post({ type: "ready" });
    return () => {
      window.clearInterval(timer);
      answered();
      window.removeEventListener("pagehide", leave);
      opened.close();
      channel.current = null;
    };
  }, [channelName, owner, boundsKey, post]);

  return { state, connected: typeof BroadcastChannel !== "undefined", unanswered, send };
}
