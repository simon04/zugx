// The app's languages: the official ones of its countries, and English.

/** each language in its own name, in the order of the language menu */
export const LOCALE_NAMES = {
  da: "Dansk",
  de: "Deutsch",
  et: "Eesti",
  en: "English",
  es: "Español",
  fr: "Français",
  hr: "Hrvatski",
  it: "Italiano",
  lv: "Latviešu",
  lt: "Lietuvių",
  hu: "Magyar",
  nb: "Norsk bokmål",
  ro: "Română",
  sl: "Slovenščina",
  fi: "Suomi",
  sv: "Svenska",
} as const;
export type Locale = keyof typeof LOCALE_NAMES;
export const LOCALES = Object.keys(LOCALE_NAMES) as Locale[];
