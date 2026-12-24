// Minimal i18n (replaces vue-i18n): nested message objects per locale, `{name}` interpolation,
// English fallback, reactive locale. Keys are type-checked against the English messages.
// English is built in; another locale's messages are a chunk of their own, loaded when chosen (the
// app waits for the current one before it mounts: {@link loadLocale}).
import { useLocalStorage } from "@vueuse/core";
import { shallowReactive, watch, watchEffect, type App } from "vue";
import en from "./en.ts";
import { LOCALES, type Locale } from "./locales.ts";

export { LOCALE_NAMES, LOCALES, type Locale } from "./locales.ts";

type Messages = typeof en;
const LOADERS: Record<Exclude<Locale, "en">, () => Promise<{ default: Messages }>> = {
  de: () => import("./de.ts"),
  it: () => import("./it.ts"),
  sl: () => import("./sl.ts"),
  es: () => import("./es.ts"),
  fr: () => import("./fr.ts"),
  ro: () => import("./ro.ts"),
  hr: () => import("./hr.ts"),
  fi: () => import("./fi.ts"),
  nb: () => import("./nb.ts"),
  sv: () => import("./sv.ts"),
  da: () => import("./da.ts"),
  et: () => import("./et.ts"),
  lv: () => import("./lv.ts"),
  lt: () => import("./lt.ts"),
  hu: () => import("./hu.ts"),
};
/** the messages loaded so far (reactive: a locale's arriving re-renders what fell back) */
const MESSAGES = shallowReactive<Partial<Record<Locale, Messages>>>({ en });

/** loads a locale's messages (until then, and if that fails, English is shown) */
export async function loadLocale(l: Locale): Promise<void> {
  if (l !== "en" && !MESSAGES[l]) MESSAGES[l] = (await LOADERS[l]()).default;
}

/** dotted paths to string messages, e.g. "nav.trains" */
type Leaves<T, P extends string = ""> = {
  [K in keyof T & string]: T[K] extends string
    ? `${P}${K}`
    : T[K] extends readonly unknown[]
      ? never
      : Leaves<T[K], `${P}${K}.`>;
}[keyof T & string];
export type MessageKey = Leaves<Messages>;
/** dotted paths to any message value (also arrays/objects), for tm() */
type Paths<T, P extends string = ""> = {
  [K in keyof T & string]: T[K] extends string | readonly unknown[]
    ? `${P}${K}`
    : `${P}${K}` | Paths<T[K], `${P}${K}.`>;
}[keyof T & string];
type At<T, K extends string> = K extends `${infer H}.${infer R}`
  ? H extends keyof T
    ? At<T[H], R>
    : never
  : K extends keyof T
    ? T[K]
    : never;

const isLocale = (l: unknown): l is Locale => (LOCALES as readonly unknown[]).includes(l);

/** the browser's language, if supported, else English */
function browserLocale(): Locale {
  for (const l of navigator.languages ?? [navigator.language]) {
    // Norwegian: "no" and Nynorsk get Bokmål
    const short = l.slice(0, 2).replace(/^n[on]$/, "nb") as Locale;
    if (LOCALES.includes(short)) return short;
  }
  return "en";
}

/**
 * the current locale, the user's choice kept in localStorage (synced across tabs); reading it
 * inside t() makes every render that translates reactive
 */
export const locale = useLocalStorage<Locale>("zugx:lang", browserLocale(), {
  // only a chosen language is stored; an unknown stored value falls back to the browser's
  writeDefaults: false,
  serializer: { read: (v) => (isLocale(v) ? v : browserLocale()), write: (v) => v },
});
watchEffect(() => (document.documentElement.lang = locale.value));
watch(locale, (l) => void loadLocale(l).catch((e) => console.warn(`zugx: ${l} not loaded:`, e)));

const lookup = (messages: unknown, key: string): unknown =>
  key
    .split(".")
    .reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], messages);

/** Translate a key; `{name}` placeholders are replaced from params. Missing → English → the key. */
export function t(key: MessageKey, params?: Record<string, string | number | undefined>): string {
  const msg = lookup(MESSAGES[locale.value], key) ?? lookup(en, key);
  if (typeof msg !== "string") return key;
  return params
    ? msg.replace(/\{(\w+)\}/g, (m, p: string) => String(p in params ? (params[p] ?? "") : m))
    : msg;
}

/** Raw message value (e.g. an array of weekday names). */
export function tm<K extends Paths<Messages>>(key: K): At<Messages, K> {
  return (lookup(MESSAGES[locale.value], key) ?? lookup(en, key)) as At<Messages, K>;
}

export function setLocale(l: Locale) {
  locale.value = l;
}

/** Composition API access, same shape as before */
export const useI18n = () => ({ t, tm, locale });

/** Vue plugin: `$t` in templates */
export const i18n = {
  install(app: App) {
    app.config.globalProperties.$t = t;
  },
};

declare module "vue" {
  interface ComponentCustomProperties {
    $t: typeof t;
  }
}

/** HAFAS language code for the current locale (the others get ÖBB HAFAS's English texts) */
export const hafasLang = (): "deu" | "eng" | "ita" =>
  locale.value === "de" ? "deu" : locale.value === "it" ? "ita" : "eng";
