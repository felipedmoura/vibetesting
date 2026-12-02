import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { fallbackLocale, locales } from '@vibetesting/contracts';
import en from './locales/en.json';
import es from './locales/es.json';
import fr from './locales/fr.json';
import pt from './locales/pt.json';

/**
 * One file per locale, keys grouped by domain (`projects.*`, `errors.*`).
 * English is the source of truth; a test enforces identical key sets.
 */
export const resources = { en, pt, es, fr } as const;

void i18n.use(initReactI18next).init({
  resources: Object.fromEntries(
    Object.entries(resources).map(([locale, translation]) => [locale, { translation }]),
  ),
  lng: fallbackLocale,
  fallbackLng: fallbackLocale,
  supportedLngs: locales,
  interpolation: { escapeValue: false },
  returnNull: false,
});

i18n.on('languageChanged', (language) => {
  document.documentElement.lang = language;
});

export default i18n;
