import { useEffect, useState } from "react";

// Chrome keeps one zoom level per website, so zooming one Roza window also zooms the
// other. A pop-out window that uses this hook has its own zoom: it handles the zoom
// keys itself, and cancels the zoom the browser applies because of the other window.

/** The same steps as the browser. */
const levels = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5];

/** The next level up (1) or down (-1). */
export function stepZoom(zoom: number, direction: 1 | -1) {
  const next = direction > 0
    ? levels.find(level => level > zoom + 0.01)
    : levels.filter(level => level < zoom - 0.01).pop();
  return next ?? zoom;
}

/**
 * The browser's zoom level. No API gives it. The outer window size does not change with
 * zoom, so outer / inner is close to it; the window border makes that slightly wrong.
 * The pixel ratio is exactly zoom x screen scale, and screens scale in steps of 25%, so
 * the estimate only has to find the right step.
 */
export function browserZoom({ outerWidth, innerWidth, devicePixelRatio }:
  Pick<Window, "outerWidth" | "innerWidth" | "devicePixelRatio">): number | null {
  // About half of the window border on Windows. Zero sizes: the window is minimized or not ready.
  const estimate = (outerWidth - 8) / innerWidth;
  if (!(innerWidth > 0) || !(estimate > 0)) return null;
  const screenScale = Math.max(1, Math.round((devicePixelRatio / estimate) * 4) / 4);
  return devicePixelRatio / screenScale;
}

function savedZoom(key: string) {
  try {
    const value = Number(localStorage.getItem(key));
    return value >= levels[0] && value <= levels[levels.length - 1] ? value : null;
  } catch {
    return null;
  }
}

/** Pixels of Ctrl + wheel for one zoom step. One notch of a mouse wheel is more than this. */
const WHEEL_STEP = 60;

/** The CSS zoom for the window's content. Until the author zooms here, it opens at the browser's zoom. */
export function usePanelZoom(key: string) {
  const [browser, setBrowser] = useState(() => browserZoom(window));
  const [own, setOwn] = useState(() => savedZoom(key) ?? browser);
  if (own === null && browser !== null) setOwn(browser);

  useEffect(() => {
    const measure = () => setBrowser(current => browserZoom(window) ?? current);
    // Changing the browser zoom resizes the page.
    window.addEventListener("resize", measure);
    measure();
    return () => window.removeEventListener("resize", measure);
  }, []);

  useEffect(() => {
    const change = (next: (zoom: number) => number) => setOwn(current => {
      const zoom = next(current ?? 1);
      try {
        localStorage.setItem(key, String(zoom));
      } catch {
        /* Preferences are optional. */
      }
      return zoom;
    });
    const keydown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      if (event.key === "+" || event.key === "=") change(zoom => stepZoom(zoom, 1));
      else if (event.key === "-" || event.key === "_") change(zoom => stepZoom(zoom, -1));
      else if (event.key === "0") change(() => 1);
      else return;
      event.preventDefault();
    };
    let turned = 0;
    const wheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      if (turned * event.deltaY < 0) turned = 0;
      turned += event.deltaY;
      if (Math.abs(turned) < WHEEL_STEP) return;
      const direction = turned < 0 ? 1 : -1;
      turned = 0;
      change(zoom => stepZoom(zoom, direction));
    };
    window.addEventListener("keydown", keydown, true);
    window.addEventListener("wheel", wheel, { passive: false, capture: true });
    return () => {
      window.removeEventListener("keydown", keydown, true);
      window.removeEventListener("wheel", wheel, true);
    };
  }, [key]);

  return (own ?? 1) / (browser ?? 1);
}
