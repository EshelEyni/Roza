import type { BookLanguage, BooKDataItemType } from "../../../../shared/types/books";

const nouns: Record<BooKDataItemType, string> = {
  chapters: "chapter",
  characters: "character",
  plotlines: "plotline",
  themes: "theme",
  notes: "note",
};

const hebrewNouns: Record<BooKDataItemType, { noun: string; plural: string; deleted: string }> = {
  chapters: { noun: "פרק", plural: "פרקים", deleted: "הפרק נמחק." },
  characters: { noun: "דמות", plural: "דמויות", deleted: "הדמות נמחקה." },
  plotlines: { noun: "קו עלילה", plural: "קווי עלילה", deleted: "קו העלילה נמחק." },
  themes: { noun: "נושא", plural: "נושאים", deleted: "הנושא נמחק." },
  notes: { noun: "הערה", plural: "הערות", deleted: "ההערה נמחקה." },
};

const capitalize = (value: string) => value[0].toUpperCase() + value.slice(1);

/**
 * All Writing Studio wording that names the kind of item on screen.
 * "Delete" is a soft delete: the item is archived on the server, so planning
 * links and tasks that point at it stay valid.
 */
export function studioItemLabels(type: BooKDataItemType, language: BookLanguage = "en") {
  if (language === "he") {
    const { noun, plural, deleted } = hebrewNouns[type];
    return {
      noun,
      add: `הוספת ${noun}`,
      create: `יצירת ${noun}`,
      menuHeading: `פעולות: ${noun}`,
      remove: `מחיקת ${noun}`,
      removeTitle: `למחוק את הפריט?`,
      removeMessage: (name: string) => `למחוק את „${name}”? אפשר לבטל את המחיקה לפני היציאה מסביבת הכתיבה.`,
      removedNotice: deleted,
      titleField: `שם: ${noun}`,
      untitled: "ללא שם",
      noMatches: `לא נמצאו ${plural}.`,
      emptyList: `אין ${plural} עדיין.`,
    };
  }
  const noun = nouns[type];
  const Noun = capitalize(noun);
  return {
    noun,
    add: `Add ${noun}`,
    create: `Create a ${noun}`,
    menuHeading: `THIS ${noun.toUpperCase()}`,
    remove: `Delete ${noun}`,
    removeTitle: `Delete this ${noun}?`,
    removeMessage: (name: string) =>
      `Delete “${name}”? You can undo this here before leaving the studio.`,
    removedNotice: `${Noun} deleted.`,
    titleField: `${Noun} title`,
    untitled: `Untitled ${noun}`,
    noMatches: `No matching ${type}.`,
    emptyList: `No ${type} yet.`,
  };
}
