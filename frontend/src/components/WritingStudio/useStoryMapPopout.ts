import { usePopout, windowFeatures } from "./popoutWindow";
import {
  storyMapBoundsKey,
  storyMapChannelName,
  storyMapPanelUrl,
  type StoryMapAction,
  type StoryMapPanelState,
} from "./storyMapChannel";

const actionTypes = new Set<StoryMapAction["type"]>([
  "edit", "select", "move", "focusLane", "closePanel", "flush", "openChapter", "openEntity",
]);

/** The main window's side of the pop-out details panel. Leaving the Story Map closes it. */
export function useStoryMapPopout({
  bookId,
  state,
  onAction,
}: {
  bookId: string;
  state: StoryMapPanelState;
  onAction: (action: StoryMapAction) => void;
}) {
  const { popped, blocked, popOut, close } = usePopout<StoryMapPanelState, StoryMapAction>({
    channelName: storyMapChannelName(bookId),
    windowName: `roza-storymap-${bookId}`,
    url: owner => storyMapPanelUrl(bookId, owner),
    features: () => windowFeatures(storyMapBoundsKey, { width: 460, height: 820 }),
    state,
    onAction: action => {
      if (actionTypes.has(action?.type)) onAction(action);
    },
  });
  return { popped, blocked, popOut, bringBack: close };
}
