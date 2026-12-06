import React from 'react';
import { Building2, HeartHandshake, Radio } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import { formatLocalizedNumber } from '../../i18n/translations';

interface ModuleBreakdownProps {
  scopeFilter: 'all' | 'caregraph' | 'rescuetrack' | 'familylink';
  isStaff: boolean;
  careGraphStats: {
    totalFacilities: number;
    verifiedFacilities: number;
    constrainedFacilities: number;
    disruptedDeps: number;
    careClockDueOrInterrupted: number;
  };
  rescueStats: {
    openRequests: number;
    dispatchedOrEnRoute: number;
    completedRequests: number;
    unitsTotal: number;
    unitsWithGps: number;
  };
  familyStats: {
    openCases: number;
    pendingHumanGate: number;
    reunited: number;
  };
}

export const ModuleBreakdown: React.FC<ModuleBreakdownProps> = ({
  scopeFilter,
  isStaff,
  careGraphStats,
  rescueStats,
  familyStats,
}) => {
  const { language, tr } = useLanguage();
  const showCareGraph = scopeFilter === 'all' || scopeFilter === 'caregraph';
  const showRescue = scopeFilter === 'all' || scopeFilter === 'rescuetrack';
  const showFamily = scopeFilter === 'all' || scopeFilter === 'familylink';

  return (
    <div className="rounded-2xl bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E] p-4 sm:p-5 space-y-3.5 shadow-xs">
      <div className="border-b border-[#DCE6EE] dark:border-[#234B6E] pb-2.5">
        <h3 className="suraksha-card-title text-[#102A43] dark:text-white">
          {tr('Module Operational Breakdown', 'मॉड्यूल परिचालन विवरण')}
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          {tr('Real counts across active coordination modules', 'सक्रिय समन्वय मॉड्यूल में वास्तविक संख्या')}
        </p>
      </div>

      <div className="space-y-2.5 text-xs sm:text-sm">
        {showCareGraph && (
          <div className="p-3 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] space-y-1.5">
            <div className="flex items-center justify-between font-semibold text-[#102A43] dark:text-white">
              <span className="inline-flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-[#087E8B]" />
                <span>CareGraph &amp; CareClock</span>
              </span>
              <span className="tabular-nums text-[#087E8B] dark:text-[#12A6A0]">
                {formatLocalizedNumber(careGraphStats.totalFacilities, language)} {tr('hospitals', 'अस्पताल')}
              </span>
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
              {tr('Verified:', 'सत्यापित:')}{' '}
              <strong>{formatLocalizedNumber(careGraphStats.verifiedFacilities, language)}</strong> ·{' '}
              {tr('Constrained/Offline:', 'सीमित/बंद:')}{' '}
              <strong>{formatLocalizedNumber(careGraphStats.constrainedFacilities, language)}</strong> ·{' '}
              {tr('Utility risks:', 'यूटिलिटी जोखिम:')}{' '}
              <strong>{formatLocalizedNumber(careGraphStats.disruptedDeps, language)}</strong>
              {isStaff && (
                <>
                  {' '}
                  · {tr('CareClock due/interrupted:', 'CareClock देय/बाधित:')}{' '}
                  <strong>{formatLocalizedNumber(careGraphStats.careClockDueOrInterrupted, language)}</strong>
                </>
              )}
            </div>
          </div>
        )}

        {showRescue && (
          <div className="p-3 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] space-y-1.5">
            <div className="flex items-center justify-between font-semibold text-[#102A43] dark:text-white">
              <span className="inline-flex items-center gap-1.5">
                <Radio className="w-3.5 h-3.5 text-[#087E8B]" />
                <span>RescueTrack</span>
              </span>
              <span className="tabular-nums text-[#087E8B] dark:text-[#12A6A0]">
                {formatLocalizedNumber(rescueStats.unitsTotal, language)} {tr('units', 'यूनिट')}
              </span>
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
              {isStaff ? (
                <>
                  {tr('Open queue:', 'सक्रिय कतार:')}{' '}
                  <strong>{formatLocalizedNumber(rescueStats.openRequests, language)}</strong> ·{' '}
                  {tr('En route/dispatched:', 'रास्ते में/प्रेषित:')}{' '}
                  <strong>{formatLocalizedNumber(rescueStats.dispatchedOrEnRoute, language)}</strong> ·{' '}
                  {tr('Completed:', 'पूर्ण:')}{' '}
                  <strong>{formatLocalizedNumber(rescueStats.completedRequests, language)}</strong> ·{' '}
                  {tr('Live GPS:', 'लाइव GPS:')}{' '}
                  <strong>{formatLocalizedNumber(rescueStats.unitsWithGps, language)}</strong>
                </>
              ) : (
                <>
                  {tr('Live GPS units:', 'लाइव GPS यूनिट:')}{' '}
                  <strong>{formatLocalizedNumber(rescueStats.unitsWithGps, language)}</strong> ·{' '}
                  {tr('Request queue protected for staff', 'अनुरोध कतार स्टाफ के लिए सुरक्षित है')}
                </>
              )}
            </div>
          </div>
        )}

        {showFamily && (
          <div className="p-3 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] space-y-1.5">
            <div className="flex items-center justify-between font-semibold text-[#102A43] dark:text-white">
              <span className="inline-flex items-center gap-1.5">
                <HeartHandshake className="w-3.5 h-3.5 text-[#087E8B]" />
                <span>FamilyLink</span>
              </span>
              <span className="tabular-nums text-[#087E8B] dark:text-[#12A6A0]">
                {isStaff
                  ? `${formatLocalizedNumber(familyStats.openCases, language)} ${tr('open', 'सक्रिय')}`
                  : tr('Privacy protected', 'गोपनीयता सुरक्षित')}
              </span>
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
              {isStaff ? (
                <>
                  {tr('Human verification pending:', 'मानवीय सत्यापन शेष:')}{' '}
                  <strong>{formatLocalizedNumber(familyStats.pendingHumanGate, language)}</strong> ·{' '}
                  {tr('Reunified:', 'पुनर्मिलन पूर्ण:')}{' '}
                  <strong>{formatLocalizedNumber(familyStats.reunited, language)}</strong>
                </>
              ) : (
                tr(
                  'Masked check-ins & reunification cases require coordinator sign-in or private Ref + Claim Code.',
                  'गोपनीय चेक-इन और पुनर्मिलन मामलों के लिए समन्वयक साइन-इन या निजी संदर्भ + क्लेम कोड आवश्यक है।'
                )
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

