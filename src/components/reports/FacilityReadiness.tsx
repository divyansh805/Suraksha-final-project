import React, { useMemo } from 'react';
import { Building2 } from 'lucide-react';
import type { OperationalFacility } from '../../types/suraksha';
import { useLanguage } from '../../i18n/LanguageContext';
import { formatLocalizedNumber } from '../../i18n/translations';
import { SURAKSHA_CHART_COLORS, SurakshaDonutChart } from '../charts/SurakshaCharts';

interface FacilityReadinessProps {
  facilities: OperationalFacility[];
}

export const FacilityReadiness: React.FC<FacilityReadinessProps> = ({ facilities }) => {
  const { language, tr } = useLanguage();

  const counts = useMemo(() => {
    let operational = 0;
    let constrained = 0;
    let offline = 0;
    let unknown = 0;
    facilities.forEach((f) => {
      if (f.operationalStatus === 'operational') operational += 1;
      else if (f.operationalStatus === 'constrained') constrained += 1;
      else if (f.operationalStatus === 'offline') offline += 1;
      else unknown += 1;
    });
    return { operational, constrained, offline, unknown };
  }, [facilities]);

  const hasValidNonZero =
    counts.operational + counts.constrained + counts.offline + counts.unknown > 0;

  const chartData = [
    { name: tr('Operational', 'सक्रिय'), value: counts.operational, color: SURAKSHA_CHART_COLORS.green },
    { name: tr('Constrained', 'सीमित क्षमता'), value: counts.constrained, color: SURAKSHA_CHART_COLORS.amber },
    { name: tr('Offline', 'बंद / ऑफ़लाइन'), value: counts.offline, color: SURAKSHA_CHART_COLORS.red },
    { name: tr('Unknown', 'अज्ञात'), value: counts.unknown, color: SURAKSHA_CHART_COLORS.slate },
  ];

  return (
    <div className="rounded-2xl bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E] p-4 sm:p-5 space-y-3 shadow-xs">
      <div className="flex items-center justify-between border-b border-[#DCE6EE] dark:border-[#234B6E] pb-2.5">
        <div>
          <h3 className="suraksha-card-title text-[#102A43] dark:text-white flex items-center gap-1.5">
            <Building2 className="w-4 h-4 text-[#087E8B]" />
            <span>{tr('Hospital Readiness', 'अस्पताल तत्परता')}</span>
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {tr('Operational status across tracked hospitals', 'ट्रैक किए गए अस्पतालों की परिचालन स्थिति')}
          </p>
        </div>
        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
          {formatLocalizedNumber(facilities.length, language)} {tr('total', 'कुल')}
        </span>
      </div>

      {!hasValidNonZero ? (
        <div className="h-[220px] flex flex-col items-center justify-center text-center px-4 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-dashed border-[#DCE6EE] dark:border-[#234B6E]">
          <p className="text-sm font-semibold text-[#102A43] dark:text-white">
            {tr('No hospital readiness records in current scope', 'वर्तमान क्षेत्र में कोई अस्पताल तत्परता रिकॉर्ड नहीं')}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {tr(
              'Hospital operational status chart renders only when verified or reported facility data exists.',
              'अस्पताल परिचालन स्थिति चार्ट तभी दिखता है जब सत्यापित या सूचित सुविधा डेटा उपलब्ध हो।'
            )}
          </p>
        </div>
      ) : (
        <SurakshaDonutChart
          data={chartData}
          centerLabel={tr('Facilities', 'अस्पताल')}
          emptyMessage={tr('No hospital readiness records', 'कोई अस्पताल तत्परता रिकॉर्ड नहीं')}
        />
      )}
    </div>
  );
};

