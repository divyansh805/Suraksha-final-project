import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { SupportedLanguage } from '../types/suraksha';

const STORAGE_KEY = 'suraksha_lang';

export function getStoredLanguage(): SupportedLanguage {
  if (typeof window === 'undefined') return 'en';
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return saved === 'hi' ? 'hi' : 'en';
  } catch {
    return 'en';
  }
}

interface LanguageContextValue {
  language: SupportedLanguage;
  isHi: boolean;
  setLanguage: (lang: SupportedLanguage) => void;
  toggleLanguage: () => void;
  tr: (enText: string, hiText: string) => string;
}

const LanguageContext = createContext<LanguageContextValue>({
  language: 'en',
  isHi: false,
  setLanguage: () => {},
  toggleLanguage: () => {},
  tr: (enText) => enText,
});

export const LanguageProvider: React.FC<{
  children: React.ReactNode;
  initialLanguage?: SupportedLanguage;
}> = ({ children, initialLanguage }) => {
  const [language, setLanguageState] = useState<SupportedLanguage>(
    () => initialLanguage ?? getStoredLanguage()
  );

  const setLanguage = useCallback((lang: SupportedLanguage) => {
    setLanguageState(lang);
    try {
      window.localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      // ignore storage errors
    }
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
    }
  }, []);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = language;
    }
  }, [language]);

  const toggleLanguage = useCallback(() => {
    setLanguage(language === 'en' ? 'hi' : 'en');
  }, [language, setLanguage]);

  const tr = useCallback(
    (enText: string, hiText: string) => (language === 'hi' ? hiText : enText),
    [language]
  );

  const isHi = language === 'hi';

  const value = useMemo(
    () => ({ language, isHi, setLanguage, toggleLanguage, tr }),
    [language, isHi, setLanguage, toggleLanguage, tr]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}
