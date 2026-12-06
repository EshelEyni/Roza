/** Ctrl+Shift+H (Cmd+Shift+H on Mac) shows or hides the app header in the Studio and Reader. */
export function isAppHeaderShortcut(event: KeyboardEvent) {
  return event.code === "KeyH" && event.shiftKey && !event.altKey && (event.ctrlKey || event.metaKey);
}
