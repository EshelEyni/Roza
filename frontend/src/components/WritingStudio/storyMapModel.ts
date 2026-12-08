export type StoryMapGap = { from: number; to: number };

/** A thread that skips this many chapters in a row is flagged on the story map. */
export const storyMapGapThreshold = 4;

/** Used for plotlines that have no color of their own. They differ in lightness too. */
export const plotlineFallbackColors = [
  "#a4462a",
  "#2e6688",
  "#6e4f92",
  "#4e6e2e",
  "#8a6a1f",
  "#2f7a72",
];

/**
 * Finds the longest run of chapters without the thread, between its first and
 * last appearance. Chapters before the first or after the last appearance are
 * not a gap: a thread may start late or end early on purpose.
 */
export function findLongestGap(present: boolean[], minimum: number): StoryMapGap | null {
  let best: StoryMapGap | null = null;
  let previous = -1;
  present.forEach((here, index) => {
    if (!here) return;
    const length = index - previous - 1;
    if (previous >= 0 && length >= minimum && (!best || length > best.to - best.from + 1))
      best = { from: previous + 1, to: index - 1 };
    previous = index;
  });
  return best;
}
