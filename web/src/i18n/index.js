import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './locales/en/index.js';
import ur from './locales/ur/index.js';

export const SUPPORTED_LANGUAGES = [
  { code: 'en', label: 'English', nativeLabel: 'English' },
  { code: 'ur', label: 'Urdu', nativeLabel: 'اردو' },
];

export const LANGUAGE_STORAGE_KEY = 'gtex.language';

function normalizeLanguage(value) {
  return value === 'ur' ? 'ur' : 'en';
}

function storedLanguage() {
  try {
    const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (saved) return normalizeLanguage(saved);
  } catch {
    /* storage unavailable */
  }
  return 'en';
}

export function applyDocumentLanguage(value) {
  const language = normalizeLanguage(value);
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.lang = language;
    root.dir = language === 'ur' ? 'rtl' : 'ltr';
    root.dataset.language = language;
  }
  return language;
}

const initialLanguage = applyDocumentLanguage(storedLanguage());

i18n.use(initReactI18next).init({
  resources: {
    en: { translation: en },
    ur: { translation: ur },
  },
  lng: initialLanguage,
  fallbackLng: 'en',
  supportedLngs: ['en', 'ur'],
  interpolation: { escapeValue: false },
  returnNull: false,
});

i18n.on('languageChanged', (language) => {
  const next = applyDocumentLanguage(language);
  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, next);
  } catch {
    /* storage unavailable */
  }
});

export async function changeLanguage(value) {
  const next = applyDocumentLanguage(value);
  await i18n.changeLanguage(next);
}

export function currentLanguage() {
  return normalizeLanguage(i18n.resolvedLanguage || i18n.language);
}

export default i18n;
