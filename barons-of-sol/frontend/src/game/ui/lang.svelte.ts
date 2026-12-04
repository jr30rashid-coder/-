// Reactive language state for the phone UI.

import { detectLang, formatNumber, rememberLang, translate, type Lang } from "../i18n";

export const ui = $state({
  lang: detectLang(),
});

export function setLang(lang: Lang): void {
  ui.lang = lang;
  rememberLang(lang);
  applyDocumentLanguage(lang);
}

export function applyDocumentLanguage(lang: Lang): void {
  if (typeof document === "undefined") return;
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
}

export function t(key: string, params: Record<string, string | number> = {}): string {
  return translate(ui.lang, key, params);
}

export function n(value: number): string {
  return formatNumber(value, ui.lang);
}

export function isRtl(): boolean {
  return ui.lang === "ar";
}
