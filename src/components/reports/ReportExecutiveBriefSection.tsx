import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { CheckCircle2 } from 'lucide-react';
import type { SituationReportPayload } from '../../types/suraksha';
import { useLanguage } from '../../i18n/LanguageContext';
import { formatLocalizedNumber } from '../../i18n/translations';

interface ReportExecutiveBriefSectionProps {
  kpis: SituationReportPayload['kpis'];
  brief: SituationReportPayload['brief'];
  riskBasis: SituationReportPayload['hazardOutlook']['flood']['riskStatus'];
}

export const ReportExecutiveBriefSection: React.FC<ReportExecutiveBriefSectionProps> = ({
  kpis,
  brief,
  riskBasis,
}) => {
  const prefersReduced = useReducedMotion();
  const { language, tr } = useLanguage();

  const roadConfirmed = formatLocalizedNumber(kpis.roadDisruptions.confirmed, language);
  const roadReported = formatLocalizedNumber(kpis.roadDisruptions.reportedUnverified, language);
  const roadCleared = formatLocalizedNumber(kpis.roadDisruptions.cleared, language);

  const rescueActive = formatLocalizedNumber(
    kpis.rescueProgress.assigned + kpis.rescueProgress.enRoute + kpis.rescueProgress.arrived,
    language
  );
  const rescueSubmitted = formatLocalizedNumber(kpis.rescueProgress.submitted, language);
  const rescueDone = formatLocalizedNumber(kpis.rescueProgress.completed, language);

  const familySafe = formatLocalizedNumber(kpis.familyLink.confirmedSafe, language);
  const familyPending = formatLocalizedNumber(
    kpis.familyLink.received + kpis.familyLink.awaiting,
    language
  );
  const familyResolved = formatLocalizedNumber(kpis.familyLink.resolved, language);

  const hazardCount = formatLocalizedNumber(
    kpis.activeOfficialHazards.sachetMatched + kpis.activeOfficialHazards.imdWarnings,
    language
  );

  const bullets = [
    {
      label: tr('Road situation', 'सड़क स्थिति'),
      text: tr(
        `${roadConfirmed} confirmed/partial disruption(s), ${roadReported} reported, ${roadCleared} cleared.`,
        `${roadConfirmed} पुष्ट/आंशिक अवरोध, ${roadReported} सूचित, ${roadCleared} खुले मार्ग।`
      ),
      dot: kpis.roadDisruptions.confirmed > 0 ? '#D94B4B' : '#26966F',
    },
    {
      label: tr('Rescue situation', 'बचाव स्थिति'),
      text: tr(
        `${rescueActive} in progress, ${rescueSubmitted} awaiting assignment, ${rescueDone} completed.`,
        `${rescueActive} प्रगति पर, ${rescueSubmitted} असाइनमेंट की प्रतीक्षा में, ${rescueDone} पूर्ण।`
      ),
      dot: kpis.rescueProgress.submitted > 0 ? '#F28C38' : '#087E8B',
    },
    {
      label: tr('Family situation', 'पारिवारिक स्थिति'),
      text: tr(
        `${familySafe} confirmed safe, ${familyPending} pending response, ${familyResolved} resolved.`,
        `${familySafe} सुरक्षित पुष्ट, ${familyPending} प्रतिक्रिया लंबित, ${familyResolved} हल किए गए।`
      ),
      dot: kpis.familyLink.received + kpis.familyLink.awaiting > 0 ? '#F28C38' : '#26966F',
    },
    {
      label: tr('Hazard situation', 'आपदा जोखिम स्थिति'),
      text: tr(
        `${hazardCount} active flood/weather alert(s) · ${riskBasis.label}.`,
        `${hazardCount} सक्रिय बाढ़/मौसम अलर्ट · ${riskBasis.label}।`
      ),
      dot: kpis.activeOfficialHazards.sachetMatched > 0 ? '#F28C38' : '#087E8B',
    },
    {
      label: tr('Priority', 'प्राथमिकता'),
      text:
        brief.recommendedPriorities[0] ||
        tr(
          'Maintain routine monitoring of active district alerts.',
          'सक्रिय जिला अलर्ट की नियमित निगरानी बनाए रखें।'
        ),
      dot: '#102A43',
    },
  ];

  return (
    <motion.section
      initial={prefersReduced ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, delay: 0.18 }}
      className="suraksha-card overflow-hidden flex flex-col"
    >
      <div className="px-4 py-3 border-b border-[#DCE6EE] dark:border-[#234B6E] bg-gradient-to-r from-[#F4F9FC] to-[#EDF8FA] dark:from-[#0D2134] dark:to-[#102A43] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-[#087E8B]" />
          <h2 className="text-sm font-bold text-[#102A43] dark:text-white">
            {tr('Plain-Language Incident Brief', 'सरल भाषा घटना सारांश')}
          </h2>
        </div>
        <span className="text-xs font-semibold text-[#087E8B] dark:text-[#12A6A0]">
          {riskBasis.label}
        </span>
      </div>

      <div className="p-4 space-y-3 flex-1">
        {brief.currentSituation && (
          <p className="text-sm font-medium text-[#102A43] dark:text-slate-100 leading-relaxed bg-[#F4F7FA]/75 dark:bg-[#0D2134] rounded-xl px-3.5 py-2.5 border border-[#DCE6EE] dark:border-[#234B6E]">
            {brief.currentSituation}
          </p>
        )}

        <ul className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2.5">
          {bullets.map((b) => (
            <li key={b.label} className="flex items-start gap-2.5 text-xs sm:text-sm leading-snug">
              <span
                className="w-2 h-2 rounded-full shrink-0 mt-1.5"
                style={{ backgroundColor: b.dot }}
              />
              <span className="text-slate-600 dark:text-slate-300">
                <strong className="text-[#102A43] dark:text-white">{b.label}:</strong> {b.text}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </motion.section>
  );
};

