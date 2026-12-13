import React, { createContext, useContext, useEffect, useState } from 'react';
import type { Language } from '../types/schema';
import { TRANSLATIONS, type TranslationBundle } from '../i18n/translations';

interface I18nContextValue {
  lang: Language;
  dir: 'rtl' | 'ltr';
  setLang: (lang: Language) => void;
  t: TranslationBundle;
  tri: (ps: string, fa: string, en: string) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

const LANG_STORAGE_KEY = 'maktabpro_lang';

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<Language>(() => {
    try {
      const saved = localStorage.getItem(LANG_STORAGE_KEY) as Language | null;
      if (saved === 'ps' || saved === 'fa' || saved === 'en') return saved;
    } catch {
      // ignore
    }
    return 'ps';
  });

  const dir: 'rtl' | 'ltr' = lang === 'en' ? 'ltr' : 'rtl';

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
    try {
      localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // ignore
    }
  }, [lang, dir]);

  const setLang = (next: Language) => {
    setLangState(next);
  };

  const tri = (ps: string, fa: string, en: string) => {
    if (lang === 'ps') return ps;
    if (lang === 'fa') return fa;
    return en;
  };

  return (
    <I18nContext.Provider
      value={{
        lang,
        dir,
        setLang,
        t: TRANSLATIONS[lang],
        tri,
      }}
    >
      {children}
    </I18nContext.Provider>
  );
};

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider');
  return ctx;
}
