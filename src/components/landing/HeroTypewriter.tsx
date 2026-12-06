import React, { useEffect, useMemo, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { useLanguage } from '../../i18n/LanguageContext';

const PHRASES_BY_LANG = {
  en: [
    'When Every Second Matters, Every Connection Counts.',
    'When the road is gone, care carries on.',
  ],
  hi: [
    'जब हर सेकंड मायने रखता है, हर जुड़ाव ज़रूरी होता है।',
    'जब रास्ता बंद हो जाए, तब भी देखभाल जारी रहती है।',
  ],
} as const;

const TYPE_SPEED_MS = 46;
const DELETE_SPEED_MS = 24;
const HOLD_INTRO_MS = 2200;
const HOLD_TAGLINE_MS = 3400;
const PAUSE_BEFORE_TYPE_MS = 260;

export const HeroTypewriter: React.FC = () => {
  const prefersReduced = useReducedMotion();
  const { language } = useLanguage();
  const phrases = useMemo(() => PHRASES_BY_LANG[language] || PHRASES_BY_LANG.en, [language]);

  const [phraseIndex, setPhraseIndex] = useState(0);
  const [charCount, setCharCount] = useState(phrases[0].length);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    setPhraseIndex(0);
    setCharCount(phrases[0].length);
    setIsDeleting(false);
  }, [phrases]);

  useEffect(() => {
    if (prefersReduced) {
      return;
    }

    const currentPhrase = phrases[phraseIndex] || phrases[0];

    // Hold full phrase before starting to delete
    if (!isDeleting && charCount >= currentPhrase.length) {
      const holdMs = phraseIndex === 0 ? HOLD_INTRO_MS : HOLD_TAGLINE_MS;
      const timer = window.setTimeout(() => {
        setIsDeleting(true);
      }, holdMs);
      return () => window.clearTimeout(timer);
    }

    // Finished deleting -> move to next phrase
    if (isDeleting && charCount === 0) {
      const timer = window.setTimeout(() => {
        setIsDeleting(false);
        setPhraseIndex((prev) => (prev + 1) % phrases.length);
      }, PAUSE_BEFORE_TYPE_MS);
      return () => window.clearTimeout(timer);
    }

    // Step one character forward or backward
    const timer = window.setTimeout(
      () => {
        setCharCount((prev) => Math.max(0, Math.min(currentPhrase.length, prev + (isDeleting ? -1 : 1))));
      },
      isDeleting ? DELETE_SPEED_MS : TYPE_SPEED_MS
    );

    return () => window.clearTimeout(timer);
  }, [charCount, isDeleting, phraseIndex, phrases, prefersReduced]);

  if (prefersReduced) {
    return (
      <h1 className="suraksha-page-title font-display text-[#102A43] dark:text-white [text-wrap:balance]">
        <span>{phrases[0]} </span>
        <span className="text-[#087E8B] dark:text-[#12A6A0]">{phrases[1]}</span>
      </h1>
    );
  }

  const visibleText = (phrases[phraseIndex] || phrases[0]).slice(0, charCount);
  const isTaglinePhrase = phraseIndex === 1;

  return (
    <h1
      className="suraksha-page-title font-display text-[#102A43] dark:text-white min-h-[4.25rem] sm:min-h-[4.25rem] lg:min-h-[4.65rem] flex items-start"
      aria-label={`${phrases[0]} ${phrases[1]}`}
    >
      <span className="inline">
        <span className={isTaglinePhrase ? 'text-[#087E8B] dark:text-[#12A6A0]' : ''}>
          {visibleText}
        </span>
        <span
          aria-hidden="true"
          className="inline-block w-[3px] h-[0.92em] ml-1 align-[-0.1em] rounded-xs bg-[#087E8B] dark:bg-[#12A6A0] animate-pulse"
        />
      </span>
    </h1>
  );
};
