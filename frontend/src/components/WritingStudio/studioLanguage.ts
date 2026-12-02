import { createContext, useContext } from "react";
import type { BookLanguage } from "../../../../shared/types/books";
import hebrew from "./studioHebrew.json";

export const StudioLanguage = createContext<BookLanguage | undefined>(undefined);

const messages: Readonly<Record<string, string>> = hebrew;
type Translate = (text: string, ...values: (string | number)[]) => string;

function interpolate(text: string, values: (string | number)[]) {
  return values.length ? text.replace(/\{(\d+)\}/g, (match, index) => String(values[Number(index)] ?? match)) : text;
}

const translateHebrew: Translate = (text, ...values) =>
  interpolate(Object.prototype.hasOwnProperty.call(messages, text) ? messages[text] : text, values);
const translateEnglish: Translate = (text, ...values) => interpolate(text, values);

export const studioTranslator = (language: BookLanguage) =>
  language === "he" ? translateHebrew : translateEnglish;

export function useStudioTranslation() {
  return studioTranslator(useContext(StudioLanguage) ?? "en");
}

export function useStudioLanguageAttributes() {
  const lang = useContext(StudioLanguage);
  return { lang, dir: lang === "he" ? "rtl" as const : lang === "en" ? "ltr" as const : undefined };
}
