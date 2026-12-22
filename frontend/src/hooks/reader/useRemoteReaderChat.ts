import { useMemo, useRef, useState } from "react";
import type { ReaderChatWindowAction, ChatWindowCommand } from "../../services/readerChatWindow";
import type { ReaderChatWorkspaceState } from "../../services/readerChatWorkspace";
import { readerChatController, type ReaderChatCommands, type TabActions } from "../useReaderChat";

/**
 * The conversations as the AI window sees them: the reader's last state, with every
 * change sent to the reader as an action.
 */
export function useRemoteReaderChat(workspace: ReaderChatWorkspaceState, send: (action: ReaderChatWindowAction) => void) {
  // What is typed here shows at once. Waiting for the reader's copy would move the cursor.
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const latest = useRef(workspace);
  latest.current = workspace;

  const { commands, actionsFor } = useMemo(() => {
    const run = (name: ChatWindowCommand, ...args: unknown[]) => send({ type: "command", name, args });
    const commands: ReaderChatCommands = {
      setHistory: history => run("setHistory", history),
      // The new tab's key comes with the reader's next state.
      start: (selected, groupId) => { run("start", selected, groupId); return ""; },
      open: async (id, groupId, beside) => run("open", id, groupId, beside),
      remove: async id => run("remove", id),
      loadHistory: async before => run("loadHistory", before),
      selectTab: key => run("selectTab", key),
      closeTab: key => run("closeTab", key),
      reopenTab: () => run("reopenTab"),
      rememberScroll: (key, scrollTop, viewedAnswerIds) => {
        // As in the workspace: scrolling is remembered without a render.
        const tab = latest.current.tabs[key];
        if (tab) latest.current.tabs[key] = { ...tab, scrollTop, ...(viewedAnswerIds ? { viewedAnswerIds } : {}) };
        run("rememberScroll", key, scrollTop, viewedAnswerIds);
      },
      flush: () => run("flush"),
      setPanelWidth: width => run("setPanelWidth", width),
      focusGroup: id => run("focusGroup", id),
      splitGroup: () => { run("splitGroup"); return ""; },
      mergeGroups: () => run("mergeGroups"),
      moveTab: (key, targetId, beforeKey) => run("moveTab", key, targetId, beforeKey),
      moveToSide: key => run("moveToSide", key),
      setGroupRatio: ratio => run("setGroupRatio", ratio),
    };
    const cache = new Map<string | null, TabActions>();
    const actionsFor = (key: string | null) => {
      let actions = cache.get(key);
      if (!actions) {
        actions = {
          setDraft: draft => {
            if (key) setDrafts(current => ({ ...current, [key]: draft }));
            send({ type: "draft", key, draft });
          },
          setSpoilersAllowed: allowed => send({ type: "spoilers", key, allowed }),
          setViewing: visible => send({ type: "viewing", key, visible }),
          retryLoad: () => send({ type: "retryLoad", key }),
          attach: passage => send({ type: "attach", key, passage }),
          send: (question, retryId) => {
            // The reader decides, and clears the draft only when it takes the question.
            if (key && !retryId) setDrafts(current =>
              Object.fromEntries(Object.entries(current).filter(([other]) => other !== key)));
            send({ type: "send", key, question, retryId });
            return false;
          },
        };
        cache.set(key, actions);
      }
      return actions;
    };
    return { commands, actionsFor };
  }, [send]);

  const shown = useMemo(() => {
    const typed = Object.keys(drafts).filter(key => workspace.tabs[key] && workspace.tabs[key].draft !== drafts[key]);
    if (!typed.length) return workspace;
    const tabs = { ...workspace.tabs };
    for (const key of typed) tabs[key] = { ...tabs[key], draft: drafts[key] };
    return { ...workspace, tabs };
  }, [workspace, drafts]);
  latest.current = shown;

  return readerChatController(commands, shown, actionsFor);
}
