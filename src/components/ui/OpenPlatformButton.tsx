/* From Uiverse.io by satyamchaudharydev - https://uiverse.io/satyamchaudharydev/rude-wolverine-24
   MIT License, Copyright (c) satyamchaudharydev (satyam)
*/

import React from 'react';
import { useLanguage } from '../../i18n/LanguageContext';
import './openPlatformButton.css';

interface OpenPlatformButtonProps {
  onClick: () => void;
  size?: 'sm' | 'md';
  label?: string;
  className?: string;
}

export const OpenPlatformButton: React.FC<OpenPlatformButtonProps> = ({
  onClick,
  size = 'md',
  label,
  className = '',
}) => {
  const { tr } = useLanguage();
  const displayLabel = label ?? tr('Open Platform', 'प्लेटफ़ॉर्म खोलें');
  return (
    <button
      type="button"
      onClick={onClick}
      className={`suraksha-open-btn ${
        size === 'sm' ? 'suraksha-open-btn--sm' : 'suraksha-open-btn--md'
      } ${className}`}
    >
      <span>{displayLabel}</span>
      <svg
        fill="currentColor"
        viewBox="0 0 24 24"
        className="suraksha-open-btn-icon"
        aria-hidden="true"
      >
        <path
          clipRule="evenodd"
          d="M12 2.25c-5.385 0-9.75 4.365-9.75 9.75s4.365 9.75 9.75 9.75 9.75-4.365 9.75-9.75S17.385 2.25 12 2.25zm4.28 10.28a.75.75 0 000-1.06l-3-3a.75.75 0 10-1.06 1.06l1.72 1.72H8.25a.75.75 0 000 1.5h5.69l-1.72 1.72a.75.75 0 101.06 1.06l3-3z"
          fillRule="evenodd"
        />
      </svg>
    </button>
  );
};
