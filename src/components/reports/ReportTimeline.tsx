import React from 'react';
import { Clock } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import { formatLocalizedNumber } from '../../i18n/translations';
import { StatusBadge, formatTimestamp, type SurakshaStatusTone } from '../ui/EvidenceBadge';

export interface ReportTimelineEvent {
  id: string;
  module: 'CareGraph' | 'RescueTrack' | 'FamilyLink';
  title: string;
  detail: string;
  tone: SurakshaStatusTone;
  timestamp: string;
}

interface ReportTimelineProps {
  events: ReportTimelineEvent[];
}

export const ReportTimeline: React.FC<ReportTimelineProps> = ({ events }) => {
  const { language, tr } = useLanguage();
  const localizeModule = (mod: ReportTimelineEvent['module']) => {
    if (mod === 'CareGraph') return tr('CareGraph', 'केयरग्राफ');
    if (mod === 'RescueTrack') return tr('RescueTrack', 'रेस्क्यूट्रैक');
    return tr('FamilyLink', 'फैमिलीलिंक');
  };

  return (
    <div className="rounded-2xl bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E] p-4 sm:p-5 space-y-3.5 shadow-xs">
      <div className="flex items-center justify-between border-b border-[#DCE6EE] dark:border-[#234B6E] pb-2.5">
        <div>
          <h3 className="suraksha-card-title text-[#102A43] dark:text-white flex items-center gap-1.5">
            <Clock className="w-4 h-4 text-[#087E8B]" />
            <span>
              {tr('Operational Timeline', 'संचालन समयरेखा')} ({formatLocalizedNumber(events.length, language)})
            </span>
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {tr(
              'Chronological log from verified timestamps across modules',
              'सभी मॉड्यूल के सत्यापित समय-चिह्नों से कालानुक्रमिक लॉग',
            )}
          </p>
        </div>
      </div>

      {events.length === 0 ? (
        <div className="p-4 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] text-sm text-slate-500 dark:text-slate-400 text-center">
          {tr(
            'No dated operational events match the selected module and time window.',
            'चयनित मॉड्यूल और समय अवधि से कोई दिनांकित संचालन घटना मेल नहीं खाती।',
          )}
        </div>
      ) : (
        <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
          {events.map((ev) => (
            <div
              key={ev.id}
              className="p-3 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] flex flex-wrap items-start justify-between gap-2 text-sm"
            >
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-semibold text-[#087E8B] dark:text-[#12A6A0]">
                    {localizeModule(ev.module)}
                  </span>
                  <span className="font-semibold text-[#102A43] dark:text-white truncate">
                    {ev.title}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">{ev.detail}</p>
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
                <StatusBadge status={ev.tone} />
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {formatTimestamp(ev.timestamp, language)}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
