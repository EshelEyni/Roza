// The Story Map details panel ("Book at a Glance"), a chapter draft, and the reader's AI
// conversations can open in their own window, which the user may move to a second screen. Only these pages open inside
// the app; every other window.open goes to the external browser, as before.

const popoutPaths = ["/story-map-panel/", "/draft-window/", "/ai-window/"];

function isStudioPopout(url, origin) {
  try {
    const target = new URL(url);
    return target.origin === origin && popoutPaths.some((path) => target.pathname.startsWith(path));
  } catch {
    return false;
  }
}

/**
 * The size and position from the window.open features ("width=460,height=820,left=..,top=..").
 * A saved position may be on a screen that is no longer connected. Then the window is centered.
 * Electron also reads left and top from the features, so those are cleared when off screen.
 */
function panelBounds(features, displays) {
  const values = Object.fromEntries(
    String(features || "").split(",").map((part) => part.split("=").map((text) => text.trim())),
  );
  const [x, y, width, height] = [values.left, values.top, values.width, values.height].map(Number);
  if (![width, height].every(Number.isFinite)) return {};
  if (![x, y].every(Number.isFinite)) return { width, height };
  const fits = displays.some(({ workArea: area }) =>
    x < area.x + area.width - 40 && x + width > area.x + 40 && y >= area.y - 10 && y < area.y + area.height - 40);
  return fits ? { x, y, width, height } : { width, height, x: undefined, y: undefined, center: true };
}

/**
 * The main window's window.open handler. The pop-out gets a free window with the same
 * session, sandbox, isolation and preload as the main window: not a modal, and not a
 * child tied to the main window, so the author can drag it to another screen.
 */
function createWindowOpenHandler({ origin, webPreferences, getDisplays, openInBrowser }) {
  return ({ url, features }) => {
    if (!isStudioPopout(url, origin)) {
      openInBrowser(url);
      return { action: "deny" };
    }
    return {
      action: "allow",
      overrideBrowserWindowOptions: {
        ...panelBounds(features, getDisplays()),
        minWidth: 320,
        minHeight: 360,
        parent: undefined,
        modal: false,
        autoHideMenuBar: true,
        webPreferences,
      },
    };
  };
}

module.exports = { popoutPaths, isStudioPopout, panelBounds, createWindowOpenHandler };
