import React from 'react';
import { CheckCircle2, Clock } from 'lucide-react';
import type { FamilyLinkCase } from '../../types/suraksha';
import { useLanguage } from '../../i18n/LanguageContext';
import { formatLocalizedNumber, translateRole } from '../../i18n/translations';
import { formatTimestamp } from '../ui/EvidenceBadge';
import { getWorkflowStepForStatus } from './types';

interface FamilyTimelineProps {
  familyCase: FamilyLinkCase;
}

export const FamilyTimeline: React.FC<FamilyTimelineProps> = ({ familyCase }) => {
  const { language, tr } = useLanguage();
  const activeStep = getWorkflowStepForStatus(familyCase.status);

  const steps = [
    {
      num: 1,
      title: tr('Submitted', 'दर्ज'),
      desc: tr('Private Ref & Claim Code issued', 'निजी संदर्भ व क्लेम कोड जारी'),
    },
    {
      num: 2,
      title: tr('Verification Pending', 'सत्यापन लंबित'),
      desc: tr('Coordinator review in progress', 'समन्वयक समीक्षा प्रगति पर'),
    },
    {
      num: 3,
      title: tr('Match Found', 'मिलान प्राप्त'),
      desc: tr('Awaiting human verification', 'मानवीय सत्यापन की प्रतीक्षा'),
    },
    {
      num: 4,
      title: familyCase.status === 'reunified' ? tr('Resolved', 'निस्तारित') : tr('Verified', 'सत्यापित'),
      desc: tr('Confirmed status update', 'पुष्ट स्थिति अपडेट'),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          {tr('Verification Progress', 'सत्यापन प्रगति')}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {steps.map((step) => {
            const done = activeStep >= step.num;
            const current = activeStep === step.num;
            return (
              <div
                key={step.num}
                className={`p-2.5 rounded-xl border text-xs transition-colors ${
                  current
                    ? 'border-[#087E8B] bg-[#087E8B]/8 dark:bg-[#0D2134]'
                    : done
                      ? 'border-[#26966F]/40 bg-[#26966F]/8 dark:bg-[#0D2134]'
                      : 'border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134]'
                }`}
              >
                <div className="flex items-center justify-between gap-1 mb-0.5">
                  <span className="font-mono font-semibold text-[#087E8B] dark:text-[#12A6A0] tabular-nums">
                    {formatLocalizedNumber(step.num, language)}/4
                  </span>
                  {done && <CheckCircle2 className="w-3.5 h-3.5 text-[#26966F]" />}
                </div>
                <div className="font-semibold text-[#102A43] dark:text-white leading-snug">
                  {step.title}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                  {step.desc}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Audit & Timeline Events */}
      <div className="space-y-2">
        <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5 text-[#087E8B]" />
          <span>
            {tr('Case Audit Timeline', 'केस ऑडिट समयरेखा')} (
            {formatLocalizedNumber(familyCase.auditHistory.length, language)})
          </span>
        </div>

        {familyCase.auditHistory.length === 0 ? (
          <div className="p-3 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] text-xs text-slate-500 dark:text-slate-400">
            {tr('Submitted at', 'दर्ज समय:')}{' '}
            {formatTimestamp(familyCase.createdAt, language)}.{' '}
            {tr('No subsequent transitions recorded yet.', 'अभी तक कोई अगला चरण दर्ज नहीं हुआ है।')}
          </div>
        ) : (
          <div className="space-y-1.5 max-h-[200px] overflow-y-auto pr-1">
            {familyCase.auditHistory.map((entry) => (
              <div
                key={entry.id}
                className="p-2.5 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] text-xs flex items-start justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-[#102A43] dark:text-white">{entry.action}</div>
                  {entry.note && (
                    <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{entry.note}</div>
                  )}
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {tr('By', 'द्वारा')} {entry.actorName} ({translateRole(language, entry.actorRole)})
                  </div>
                </div>
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                  {formatTimestamp(entry.timestamp, language)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
