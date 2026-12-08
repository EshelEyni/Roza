// Tells open Writing Studio pages that a book changed somewhere else, such as an
// approval in the Staging Room. Other tabs hear it through a BroadcastChannel.
// The same tab hears it through a window event.

const channelName = "roza:book-updates";
const eventName = "roza:book-updated";

type BookUpdate = { bookId?: string };

function channel() {
  try {
    return typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(channelName);
  } catch {
    return null;
  }
}

/** Announce that a book changed. Without an id, every open book checks its version. */
export function announceBookUpdate(bookId?: string) {
  const message: BookUpdate = { bookId };
  const sender = channel();
  sender?.postMessage(message);
  sender?.close();
  window.dispatchEvent(new CustomEvent<BookUpdate>(eventName, { detail: message }));
}

/** Calls `listener` when a book changed elsewhere. Returns a function that stops listening. */
export function onBookUpdate(listener: (bookId?: string) => void) {
  const receiver = channel();
  const fromTab = (event: MessageEvent<BookUpdate>) => listener(event.data?.bookId);
  const fromPage = (event: Event) => listener((event as CustomEvent<BookUpdate>).detail?.bookId);
  receiver?.addEventListener("message", fromTab);
  window.addEventListener(eventName, fromPage);
  return () => {
    receiver?.close();
    window.removeEventListener(eventName, fromPage);
  };
}
