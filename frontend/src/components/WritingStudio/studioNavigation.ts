import type { BooKDataItemType } from "../../../../shared/types/books";

export type StudioSection = BooKDataItemType | "story-map" | "tasks";
export const studioSections: StudioSection[] = [
  "chapters",
  "story-map",
  "characters",
  "plotlines",
  "themes",
  "notes",
  "tasks",
];
/** Old links to the removed Chapter Overview open the Story Map. */
export const studioSectionAliases: Record<string, StudioSection> = {
  overview: "story-map",
};
export const sectionLabel = (value: StudioSection) =>
  value === "story-map"
    ? "Story Map"
    : value[0].toUpperCase() + value.slice(1);
