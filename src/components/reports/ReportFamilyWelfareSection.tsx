import React, { useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ChevronRight, Lock, ShieldCheck, Users } from 'lucide-react';
import type { FamilyWelfareUiStage, SituationFamilyItem, SituationReportPayload } from '../../types/suraksha';
import { useLanguage } from '../../i18n/LanguageContext';
import { formatLocalizedNumber } from '../../i18n/translations';
import { CenteredModal } from '../ui/CenteredModal';
import { formatTimestamp } from '../ui/EvidenceBadge';

interface ReportFamilyWelfareSectionProps {
  familyWelfare: SituationReportPayload['familyWelfare'];
  kpis: SituationReportPayload['kpis']['familyLink'];
  onOpenAuthModal: () => void;
}

function mapStageToSimpleBadge(
  item: SituationFamilyItem,
  tr: (en: string, hi: string) => string
): {
  kind: 'Confirmed' | 'Pending' | 'Match Found' | 'Contact Established' | 'Resolved';
  label: string;
  cls: string;
} {
  if (item.stage === 'Resolved') {
    return {
      kind: 'Resolved',
      label: tr('Resolved', 'पूर्ण'),
      cls: 'bg-[#26966F]/12 text-[#1D7A59] dark:text-[#34D399]',
    };
  }
  if (item.stage === 'Contact established') {
    return {
      kind: 'Contact Established',
      label: tr('Contact Established', 'संपर्क स्थापित'),
      cls: 'bg-[#087E8B]/12 text-[#087E8B] dark:text-[#12A6A0]',
    };
  }
  if (item.stage === 'Match found') {
    return {
      kind: 'Match Found',
      label: tr('Match Found', 'संभावित मिलान'),
      cls: 'bg-[#F28C38]/15 text-[#B45309] dark:text-[#FDBA74]',
    };
  }
  if (item.requestType === 'I Am Safe') {
    return {
      kind: 'Confirmed',
      label: tr('Confirmed', 'पुष्ट'),
      cls: 'bg-[#26966F]/12 text-[#1D7A59] dark:text-[#34D399]',
    };
  }
  return {
    kind: 'Pending',
    label: tr('Pending', 'लंबित'),
    cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  };
}

function localizeRequestType(reqType: string, tr: (en: string, hi: string) => string): string {
  if (reqType === 'I Am Safe') return tr('I Am Safe', 'मैं सुरक्षित हूँ');
  if (reqType === 'Find Family') return tr('Find Family', 'परिवार खोजें');
  if (reqType === 'Shelter / Assistance') return tr('Shelter / Assistance', 'आश्रय / सहायता');
  return reqType;
}

export const ReportFamilyWelfareSection: React.FC<ReportFamilyWelfareSectionProps> = ({
  familyWelfare,
  kpis,
  onOpenAuthModal,
}) => {
  const prefersReduced = useReducedMotion();
  const { language, tr } = useLanguage();
  const [allModalOpen, setAllModalOpen] = useState(false);

  const pendingCount = kpis.received + kpis.awaiting;

  // Prioritise pending/unresolved items first, capped to 4 concise rows
  const prioritisedCases = useMemo(() => {
    const rank = (stage: FamilyWelfareUiStage) =>
      stage === 'Received' || stage === 'Awaiting response'
        ? 0
        : stage === 'Match found'
          ? 1
          : stage === 'Contact established'
            ? 2
            : 3;
    return [...familyWelfare.cases].sort((a, b) => rank(a.stage) - rank(b.stage));
  }, [familyWelfare.cases]);

  return (
    <motion.section
      initial={prefersReduced ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, delay: 0.1 }}
      className="suraksha-card overflow-hidden flex flex-col"
    >
      <div className="px-4 py-3 border-b border-[#DCE6EE] dark:border-[#234B6E] bg-gradient-to-r from-[#F4F9FC] to-[#EEF9F3] dark:from-[#0D2134] dark:to-[#102A43] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Users className="w-4 h-4 text-[#26966F]" />
          <h2 className="text-sm font-bold text-[#102A43] dark:text-white">
            {tr('Family Safety & Assistance', 'परिवार सुरक्षा एवं सहायता')}
          </h2>
        </div>

        <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
          <span className="text-[#26966F]">
            {tr('Confirmed:', 'पुष्ट:')} {formatLocalizedNumber(kpis.confirmedSafe, language)}
          </span>
          <span>·</span>
          <span className={pendingCount > 0 ? 'text-[#B45309] dark:text-[#FDBA74]' : ''}>
            {tr('Pending:', 'लंबित:')} {formatLocalizedNumber(pendingCount, language)}
          </span>
          {!familyWelfare.restrictedForCitizen && prioritisedCases.length > 4 && (
            <button
              type="button"
              onClick={() => setAllModalOpen(true)}
              className="ml-1 text-[#087E8B] dark:text-[#12A6A0] hover:underline inline-flex items-center gap-0.5"
            >
              <span>
                {tr('View All', 'सभी देखें')} ({formatLocalizedNumber(prioritisedCases.length, language)})
              </span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Compact Type Strip */}
      <div className="px-4 py-2 border-b border-[#DCE6EE]/70 dark:border-[#1E3F5E] bg-[#F4F7FA]/40 dark:bg-[#0D2134]/50 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium text-slate-600 dark:text-slate-300 tabular-nums">
        <span>
          {tr('I Am Safe:', 'मैं सुरक्षित हूँ:')}{' '}
          <strong className="text-[#102A43] dark:text-white">{formatLocalizedNumber(kpis.iAmSafe, language)}</strong>
        </span>
        <span>
          {tr('Find Family:', 'परिवार खोजें:')}{' '}
          <strong className="text-[#102A43] dark:text-white">{formatLocalizedNumber(kpis.findFamily, language)}</strong>
        </span>
        <span>
          {tr('Assistance:', 'सहायता:')}{' '}
          <strong className="text-[#102A43] dark:text-white">
            {formatLocalizedNumber(kpis.assistanceRequests, language)}
          </strong>
        </span>
        <span>
          {tr('Resolved:', 'पूर्ण:')}{' '}
          <strong className="text-[#102A43] dark:text-white">{formatLocalizedNumber(kpis.resolved, language)}</strong>
        </span>
      </div>

      {familyWelfare.restrictedForCitizen ? (
        <div className="p-4 flex-1 flex flex-col justify-center gap-3">
          <div className="flex items-start gap-2.5 text-xs">
            <Lock className="w-4 h-4 text-[#087E8B] shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-[#102A43] dark:text-white">
                {tr('Privacy-Protected FamilyLink Directory', 'गोपनीयता-सुरक्षित FamilyLink निर्देशिका')}
              </div>
              <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                {tr(
                  `Individual inquiries are hidden to protect families. Totals above reflect recorded scope activity (${formatLocalizedNumber(kpis.total, language)} total).`,
                  `परिवारों की सुरक्षा के लिए व्यक्तिगत पूछताछ छिपाई गई हैं। ऊपर दिए गए आंकड़े दर्ज क्षेत्रीय गतिविधि दर्शाते हैं (कुल ${formatLocalizedNumber(kpis.total, language)})।`
                )}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenAuthModal}
            className="suraksha-gradient-pill self-start inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold hover:opacity-95 transition-opacity cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{tr('Authorised Staff Sign-In', 'अधिकृत स्टाफ साइन-इन')}</span>
          </button>
        </div>
      ) : prioritisedCases.length === 0 ? (
        <div className="p-5 flex-1 flex items-center justify-center text-xs sm:text-sm text-slate-500 dark:text-slate-400">
          {tr('No active records for this incident.', 'इस घटना के लिए कोई सक्रिय रिकॉर्ड नहीं है।')}
        </div>
      ) : (
        <div className="p-3.5 space-y-2 flex-1">
          {prioritisedCases.slice(0, 4).map((item) => {
            const badge = mapStageToSimpleBadge(item, tr);
            const isPending = badge.kind === 'Pending' || badge.kind === 'Match Found';
            return (
              <div
                key={item.id}
                className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2.5 text-xs transition-colors ${
                  isPending
                    ? 'bg-[#F28C38]/6 border-[#F28C38]/30'
                    : 'bg-[#F4F7FA]/60 dark:bg-[#0D2134] border-[#DCE6EE] dark:border-[#234B6E]'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-[#102A43] dark:text-white">
                      {item.trackingCode}
                    </span>
                    <span className="text-xs font-medium text-slate-600 dark:text-slate-300 truncate">
                      {localizeRequestType(item.requestType, tr)}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums truncate mt-0.5">
                    {tr('Submitted', 'दर्ज:')} {formatTimestamp(item.submittedAt, language)} ·{' '}
                    {tr('Updated', 'अद्यतन:')} {formatTimestamp(item.updatedAt, language)}
                  </div>
                </div>
                <span className={`px-2 py-0.5 rounded-md text-xs font-semibold shrink-0 ${badge.cls}`}>
                  {badge.label}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {/* View All Cases Centered Modal */}
      <CenteredModal
        open={allModalOpen}
        onClose={() => setAllModalOpen(false)}
        maxWidthClass="max-w-2xl"
        icon={<Users className="w-5 h-5" />}
        title={`${tr('All Family Safety & Assistance Requests', 'सभी परिवार सुरक्षा एवं सहायता अनुरोध')} (${formatLocalizedNumber(
          prioritisedCases.length,
          language
        )})`}
      >
        <div className="-mx-5 -my-4 divide-y divide-[#DCE6EE] dark:divide-[#234B6E]">
          {prioritisedCases.map((item) => {
            const badge = mapStageToSimpleBadge(item, tr);
            return (
              <div
                key={item.id}
                className="px-5 py-2.5 flex items-center justify-between gap-3 text-xs"
              >
                <div>
                  <div className="font-mono font-bold text-[#102A43] dark:text-white">
                    {item.trackingCode} · {localizeRequestType(item.requestType, tr)}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {item.district} · {tr('Updated', 'अद्यतन:')} {formatTimestamp(item.updatedAt, language)}
                  </div>
                </div>
                <span className={`px-2 py-0.5 rounded text-xs font-semibold ${badge.cls}`}>
                  {badge.label}
                </span>
              </div>
            );
          })}
        </div>
      </CenteredModal>
    </motion.section>
  );
};

