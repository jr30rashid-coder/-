export type Locale = "ar" | "en";

export const translations = {
  ar: {
    "app.title": "الهجوم المعاكس: سادة الظلام",
    "stage.badge": "المرحلة 1 · النواة ثلاثية الأبعاد",
    "language.switch": "التبديل إلى الإنجليزية",
    "language.code": "EN",
    "camera.replay": "إعادة الجولة السينمائية",
    "quality.label": "جودة الرسوم",
    "quality.auto": "تلقائي",
    "quality.low": "منخفض",
    "quality.medium": "متوسط",
    "quality.high": "مرتفع",
    "scene.chapter": "الفصل الأول · غابة الفجر",
    "scene.name": "الطريق إلى آخر معقل",
    "scene.description": "استطلع التضاريس والخامات قبل أن يقود جيش الظلام هجومه المعاكس.",
    "scene.controls": "اسحب للتدوير · عجلة الفأرة للتقريب · F لملء الشاشة",
    "scene.label": "مشهد ثلاثي الأبعاد لغابة الفجر المحصنة",
    "stage.goal": "بوابة المرحلة: مشهد محلي، خامات PBR، CI ولقطات موثقة",
    "loading.title": "ننسج أرض المعركة",
    "loading.detail": "توليد التضاريس والخامات المحلية…",
    "loading.progress": "الخامة {current} من {total}",
    "error.title": "تعذر تشغيل المشهد ثلاثي الأبعاد",
    "error.body": "تأكد من تفعيل WebGL2 أو أعد تحميل الصفحة. لم يتم إرسال أي بيانات.",
    "error.retry": "إعادة المحاولة",
    "status.cinematic": "جولة سينمائية",
    "status.orbit": "استكشاف حر",
    "status.paused": "متوقف مؤقتًا",
    "debug.title": "قياسات المرحلة"
  },
  en: {
    "app.title": "Reverse Assault: Lords of Darkness",
    "stage.badge": "Stage 1 · 3D foundation",
    "language.switch": "Switch to Arabic",
    "language.code": "عربي",
    "camera.replay": "Replay cinematic camera",
    "quality.label": "Graphics quality",
    "quality.auto": "Auto",
    "quality.low": "Low",
    "quality.medium": "Medium",
    "quality.high": "High",
    "scene.chapter": "Chapter I · Dawnwood",
    "scene.name": "The road to the last bastion",
    "scene.description": "Scout the terrain and materials before the dark host begins its reverse assault.",
    "scene.controls": "Drag to orbit · Wheel to zoom · F for fullscreen",
    "scene.label": "A 3D scene of the fortified Dawnwood",
    "stage.goal": "Stage gate: local scene, PBR materials, CI and documented screenshots",
    "loading.title": "Weaving the battlefield",
    "loading.detail": "Generating terrain and local material maps…",
    "loading.progress": "Material {current} of {total}",
    "error.title": "The 3D scene could not start",
    "error.body": "Enable WebGL2 or reload the page. No data was transmitted.",
    "error.retry": "Try again",
    "status.cinematic": "Cinematic flight",
    "status.orbit": "Free orbit",
    "status.paused": "Paused",
    "debug.title": "Stage metrics"
  }
} as const;

export type TranslationKey = keyof (typeof translations)["ar"];
export type Dictionary = Record<TranslationKey, string>;

export function isLocale(value: string | null): value is Locale {
  return value === "ar" || value === "en";
}

export function translate(
  locale: Locale,
  key: TranslationKey,
  values?: Readonly<Record<string, string | number>>
): string {
  let text: string = translations[locale][key];
  if (values) {
    for (const [name, value] of Object.entries(values)) {
      text = text.replaceAll(`{${name}}`, String(value));
    }
  }
  return text;
}

export function applyTranslations(root: ParentNode, locale: Locale): void {
  const elements = root.querySelectorAll<HTMLElement>("[data-i18n], [data-i18n-aria]");
  for (const element of elements) {
    const key = element.dataset.i18n;
    if (key && key in translations[locale]) {
      element.textContent = translate(locale, key as TranslationKey);
    }
    const ariaKey = element.dataset.i18nAria;
    if (ariaKey && ariaKey in translations[locale]) {
      element.setAttribute("aria-label", translate(locale, ariaKey as TranslationKey));
    }
  }
}

export function readStoredLocale(storage: Pick<Storage, "getItem"> | null): Locale {
  try {
    const value = storage?.getItem("rtd3d.locale") ?? null;
    return isLocale(value) ? value : "ar";
  } catch {
    return "ar";
  }
}

export function storeLocale(storage: Pick<Storage, "setItem"> | null, locale: Locale): void {
  try {
    storage?.setItem("rtd3d.locale", locale);
  } catch {
    // الاستمرار دون تخزين أفضل من تعطيل التجربة.
  }
}
