import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { MapPin, ShieldCheck } from 'lucide-react';
import type { FamilyLinkCase } from '../../types/suraksha';
import { useLanguage } from '../../i18n/LanguageContext';
import { StatusBadge, formatRelativeAge, type SurakshaStatusTone } from '../ui/EvidenceBadge';
import { mapFamilyStatusToUi } from './types';

interface FamilyCaseCardProps {
  familyCase: FamilyLinkCase;
  selected: boolean;
  onSelect: () => void;
}

function getCaseTypeLabel(caseType: string, tr: (en: string, hi: string) => string): string {
  if (caseType === 'i_am_safe') return tr('I Am Safe', 'मैं सुरक्षित हूँ');
  if (caseType === 'missing_person') return tr('Missing Inquiry', 'लापता व्यक्ति खोज');
  if (caseType === 'rescued_person') return tr('Rescued / Shelter', 'बचाया गया / आश्रय');
  return caseType.replace(/_/g, ' ');
}

function getAgeBandLabel(ageBand: string, tr: (en: string, hi: string) => string): string {
  if (ageBand === 'Child (0-12)') return tr('Child (0-12)', 'बच्चा (0-12)');
  if (ageBand === 'Youth (13-17)') return tr('Youth (13-17)', 'किशोर (13-17)');
  if (ageBand === 'Adult (18-59)') return tr('Adult (18-59)', 'वयस्क (18-59)');
  if (ageBand === 'Older Adult (60+)') return tr('Older Adult (60+)', 'वरिष्ठ नागरिक (60+)');
  if (ageBand === 'Unknown') return tr('Unknown', 'अज्ञात');
  return ageBand;
}

export const FamilyCaseCard: React.FC<FamilyCaseCardProps> = ({
  familyCase,
  selected,
  onSelect,
}) => {
  const prefersReduced = useReducedMotion();
  const { language, tr } = useLanguage();
  const uiStatus = mapFamilyStatusToUi(familyCase.status);

  return (
    <motion.article
      onClick={onSelect}
      whileHover={prefersReduced ? undefined : { scale: 1.008 }}
      whileTap={prefersReduced ? undefined : { scale: 0.995 }}
      transition={{ duration: 0.15 }}
      className={`rounded-xl bg-white dark:bg-[#102A43] border p-3.5 space-y-2 cursor-pointer transition-colors ${
        selected
          ? 'border-[#F28C38] ring-2 ring-[#F28C38]/25 shadow-sm'
          : 'border-[#DCE6EE] dark:border-[#234B6E] hover:border-[#087E8B]/70'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-mono text-xs font-semibold text-[#087E8B] dark:text-[#12A6A0]">
              {familyCase.trackingCode}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {getCaseTypeLabel(familyCase.caseType, tr)}
            </span>
          </div>
          <h3 className="text-sm font-semibold text-[#102A43] dark:text-white truncate mt-0.5">
            {familyCase.maskedSubjectRef} ({getAgeBandLabel(familyCase.ageBand, tr)})
          </h3>
        </div>
        <StatusBadge status={uiStatus as SurakshaStatusTone} />
      </div>

      <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 truncate">
        <MapPin className="w-3.5 h-3.5 text-[#087E8B] shrink-0" />
        <span className="truncate">
          {familyCase.lastKnownLocation}, {familyCase.district}
        </span>
      </div>

      <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#DCE6EE]/70 dark:border-[#1E3A56] text-xs text-slate-500 dark:text-slate-400">
        <span className="inline-flex items-center gap-1">
          <ShieldCheck
            className={`w-3.5 h-3.5 ${
              familyCase.consentForNotification ? 'text-[#26966F]' : 'text-slate-400'
            }`}
          />
          <span>
            {tr('Consent:', 'सहमति:')}{' '}
            {familyCase.consentForNotification ? tr('Granted', 'स्वीकृत') : tr('Not granted', 'अस्वीकृत')}
          </span>
        </span>
        <span className="tabular-nums">{formatRelativeAge(familyCase.updatedAt, language)}</span>
      </div>
    </motion.article>
  );
};

