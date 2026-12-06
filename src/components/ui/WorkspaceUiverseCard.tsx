/* From Uiverse.io by gharsh11032000 - https://uiverse.io/gharsh11032000/fuzzy-robin-67
   MIT License, Copyright (c) gharsh11032000 (Harsh Gupta)
*/

import React from 'react';
import { ArrowRight } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import './workspaceUiverseCard.css';

interface WorkspaceUiverseCardProps {
  title: string;
  moduleName: string;
  accessLabel: string;
  description: string;
  focusLabel: string;
  focusValue: string;
  icon: React.ReactNode;
  actionLabel: string;
  active?: boolean;
  onSelect: () => void;
  onLaunch: () => void;
}

export const WorkspaceUiverseCard: React.FC<WorkspaceUiverseCardProps> = ({
  title,
  moduleName,
  accessLabel,
  description,
  focusLabel,
  focusValue,
  icon,
  actionLabel,
  active = false,
  onSelect,
  onLaunch,
}) => {
  const { tr } = useLanguage();
  return (
    <div
      className={`suraksha-ws-card-wrap ${active ? 'suraksha-ws-card-wrap--active' : ''}`}
    >
      <article
        onClick={onSelect}
        className="suraksha-ws-card cursor-pointer"
      >
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="suraksha-ws-icon" aria-hidden="true">
              {icon}
            </div>
            <span className="text-xs font-mono font-semibold text-[#087E8B] dark:text-[#12A6A0]">
              {moduleName}
            </span>
          </div>

          <div className="space-y-1">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {accessLabel}
            </p>
            <h3 className="suraksha-card-title font-display text-[#102A43] dark:text-white">
              {title}
            </h3>
          </div>

          <p className="text-[13.5px] leading-[1.55] text-slate-600 dark:text-slate-300">
            {description}
          </p>
        </div>

        <div className="mt-4 pt-3 border-t border-slate-200/80 dark:border-[#1E3A56] space-y-3">
          <div className="flex items-center justify-between gap-2 text-[12.5px]">
            <span className="text-slate-500 dark:text-slate-400">{focusLabel}</span>
            <span className="font-semibold text-[#102A43] dark:text-slate-200 text-right">
              {focusValue}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onLaunch();
              }}
              className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#087E8B] dark:text-[#12A6A0] hover:underline whitespace-nowrap"
            >
              <span>{actionLabel}</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
            </button>

            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {active ? tr('Selected', 'चयनित') : tr('Preview', 'पूर्वावलोकन')}
            </span>
          </div>
        </div>
      </article>
    </div>
  );
};
