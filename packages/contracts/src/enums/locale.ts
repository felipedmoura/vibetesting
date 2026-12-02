/** Supported UI locales. English is the source and fallback locale. */
export const Locale = {
  English: 'en',
  Portuguese: 'pt',
  Spanish: 'es',
  French: 'fr',
} as const;

export type Locale = (typeof Locale)[keyof typeof Locale];

export const locales = Object.values(Locale) as [Locale, ...Locale[]];

export const fallbackLocale: Locale = Locale.English;
