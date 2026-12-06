import { useEffect, useRef, useSyncExternalStore } from "react";

/** Screens that let the author hide the app header for distraction-free work. */
export type AppHeaderScreen = "studio" | "reader";

const storageKey = (screen: AppHeaderScreen) => `roza:app-header-hidden:${screen}`;
// Used when browser storage is blocked, so the choice still lasts for this visit.
const fallback: Record<AppHeaderScreen, boolean> = { studio: false, reader: false };
const listeners = new Set<() => void>();

function readHidden(screen: AppHeaderScreen) {
  try {
    const value = window.localStorage.getItem(storageKey(screen));
    return value === null ? fallback[screen] : value === "1";
  } catch {
    return fallback[screen];
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Another tab may change the choice.
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export function setAppHeaderHidden(screen: AppHeaderScreen, hidden: boolean) {
  fallback[screen] = hidden;
  try {
    if (hidden) window.localStorage.setItem(storageKey(screen), "1");
    else window.localStorage.removeItem(storageKey(screen));
  } catch {
    // The in-memory choice still applies.
  }
  listeners.forEach(listener => listener());
}

/** Whether the header is hidden on a screen. The default is shown. */
export function useAppHeaderHidden(screen: AppHeaderScreen | undefined) {
  return useSyncExternalStore(subscribe, () => (screen ? readHidden(screen) : false));
}

export { isAppHeaderShortcut } from "../../services/appHeaderShortcut";

type NavigationGuard = (path: string) => void;
let navigationGuard: NavigationGuard | null = null;

/** Header links call the guard instead of navigating, so a screen can run its own exit step. */
export function getAppHeaderNavigationGuard() {
  return navigationGuard;
}

/** Route header navigation through a screen's exit step (for example, the studio's save check). */
export function useAppHeaderNavigationGuard(guard: NavigationGuard) {
  const latest = useRef(guard);
  latest.current = guard;
  useEffect(() => {
    const current: NavigationGuard = path => latest.current(path);
    navigationGuard = current;
    return () => {
      if (navigationGuard === current) navigationGuard = null;
    };
  }, []);
}
