/* From Uiverse.io by rmdhnkhsn - https://uiverse.io/rmdhnkhsn/horrible-firefox-67
   MIT License, Copyright (c) rmdhnkhsn (Ramadhon Ikhsan Prasetya)
*/

import React from 'react';
import { ArrowRight } from 'lucide-react';
import './heroTrustCard.css';

interface HeroTrustCardProps {
  title: string;
  subtitle: string;
  description: string;
  icon: React.ReactNode;
  linkLabel?: string;
  onLearnMore: () => void;
}

export const HeroTrustCard: React.FC<HeroTrustCardProps> = ({
  title,
  subtitle,
  description,
  icon,
  linkLabel = 'Learn More',
  onLearnMore,
}) => {
  return (
    <article className="suraksha-trust-card h-full">
      <div className="suraksha-trust-card-inner">
        <div className="space-y-2.5">
          <div className="suraksha-trust-header">
            <div className="suraksha-trust-icon" aria-hidden="true">
              {icon}
            </div>
            <div className="min-w-0">
              <h2 className="suraksha-trust-title font-display">{title}</h2>
              <p className="suraksha-trust-metric tabular-nums">{subtitle}</p>
            </div>
          </div>
          <p className="suraksha-trust-desc">{description}</p>
        </div>

        <button
          type="button"
          onClick={onLearnMore}
          className="suraksha-trust-link"
        >
          <span>{linkLabel}</span>
          <ArrowRight className="w-3.5 h-3.5 shrink-0" />
        </button>
      </div>
    </article>
  );
};
