import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Activity, TrendingDown, TrendingUp, Waves } from 'lucide-react';
import type { SituationReportPayload } from '../../types/suraksha';
import { useLanguage } from '../../i18n/LanguageContext';
import { formatTimestamp } from '../ui/EvidenceBadge';

interface ReportHazardOutlookSectionProps {
  hazardOutlook: SituationReportPayload['hazardOutlook'];
  scopeLabel: string;
}

export const ReportHazardOutlookSection: React.FC<ReportHazardOutlookSectionProps> = ({
  hazardOutlook,
  scopeLabel,
}) => {
  const prefersReduced = useReducedMotion();
  const { language, tr } = useLanguage();
  const { flood, earthquake } = hazardOutlook;

  const topCwc = flood.cwcStationTrends[0] || null;
  const topEq = earthquake.recentEvents.slice(0, 2);

  const basisBadgeClass =
    flood.riskStatus.basis === 'Official Warning'
      ? 'bg-[#D94B4B]/12 text-[#B91C1C] dark:text-[#FCA5A5]'
      : flood.riskStatus.basis === 'Official Forecast'
        ? 'bg-[#F28C38]/15 text-[#B45309] dark:text-[#FDBA74]'
        : 'bg-[#087E8B]/12 text-[#087E8B] dark:text-[#12A6A0]';

  const localizeBasis = (basis: string) => {
    if (basis === 'Official Warning') return tr('Official Warning', 'आधिकारिक चेतावनी');
    if (basis === 'Official Forecast') return tr('Official Forecast', 'आधिकारिक पूर्वानुमान');
    if (basis === 'No Active Flood Alert') return tr('No Active Flood Alert', 'कोई सक्रिय बाढ़ अलर्ट नहीं');
    return basis;
  };

  return (
    <motion.section
      initial={prefersReduced ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, delay: 0.14 }}
      className="suraksha-card overflow-hidden flex flex-col"
    >
      <div className="px-4 py-3 border-b border-[#DCE6EE] dark:border-[#234B6E] bg-gradient-to-r from-[#F4F9FC] to-[#EDF8FA] dark:from-[#0D2134] dark:to-[#102A43] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Waves className="w-4 h-4 text-[#087E8B]" />
          <h2 className="text-sm font-bold text-[#102A43] dark:text-white">
            {tr('Disaster Outlook', 'आपदा परिदृश्य')}
          </h2>
        </div>
        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
          {flood.forecastValidityWindow
            ? `${tr('Forecast:', 'पूर्वानुमान:')} ${flood.forecastValidityWindow}`
            : scopeLabel}
        </span>
      </div>

      <div className="p-4 space-y-3 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-bold text-[#102A43] dark:text-white">
            {flood.riskStatus.label}
          </span>
          <span className={`px-2 py-0.5 rounded text-xs font-semibold ${basisBadgeClass}`}>
            {localizeBasis(flood.riskStatus.basis)}
          </span>
        </div>

        <p className="text-xs text-slate-600 dark:text-slate-300 leading-snug">
          {flood.officialWarnings[0]?.warningMessage ||
            flood.imdWarnings[0]?.hazardText ||
            flood.riskStatus.explanation}
        </p>

        {/* Compact CWC River Trend */}
        {topCwc && (
          <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] px-3 py-2 flex items-center justify-between gap-2 text-xs">
            <div className="min-w-0 truncate">
              <span className="font-semibold text-[#102A43] dark:text-white">
                CWC {topCwc.station}
              </span>
              <span className="text-slate-500 dark:text-slate-400">
                {' '}· {topCwc.river || topCwc.district}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0 tabular-nums font-semibold">
              <span className="text-[#102A43] dark:text-white">
                {topCwc.latestWaterLevelM != null
                  ? `${topCwc.latestWaterLevelM.toFixed(2)} ${tr('m', 'मी.')}`
                  : '—'}
              </span>
              {topCwc.trend === 'rising' ? (
                <span className="inline-flex items-center gap-0.5 text-[#D94B4B]">
                  <TrendingUp className="w-3.5 h-3.5" /> {tr('Rising', 'बढ़ता हुआ')}
                </span>
              ) : topCwc.trend === 'falling' ? (
                <span className="inline-flex items-center gap-0.5 text-[#26966F]">
                  <TrendingDown className="w-3.5 h-3.5" /> {tr('Falling', 'घटता हुआ')}
                </span>
              ) : (
                <span className="text-slate-500">{tr('Steady', 'स्थिर')}</span>
              )}
            </div>
          </div>
        )}

        {/* Compact Earthquake Feed (factual observations only, never predictive) */}
        {topEq.length > 0 && (
          <div className="pt-1 space-y-1">
            <div className="flex items-center justify-between text-xs font-bold text-[#102A43] dark:text-white">
              <span className="inline-flex items-center gap-1">
                <Activity className="w-3.5 h-3.5 text-[#D94B4B]" />
                <span>{tr('Recent Seismic Observations (USGS)', 'हालिया भूकंपीय अवलोकन (USGS)')}</span>
              </span>
              <span className="text-xs font-normal text-slate-400">
                {tr('Observed only', 'केवल दर्ज डेटा')}
              </span>
            </div>
            {topEq.map((eq) => (
              <div
                key={eq.id}
                className="text-xs text-slate-600 dark:text-slate-300 flex items-center justify-between gap-2 tabular-nums"
              >
                <span className="truncate">
                  <strong className="text-[#102A43] dark:text-white">
                    M{eq.magnitude != null ? eq.magnitude.toFixed(1) : '?'}
                  </strong>{' '}
                  · {eq.epicentre}
                </span>
                <span className="text-xs text-slate-400 shrink-0">
                  {formatTimestamp(eq.observedAt, language)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </motion.section>
  );
};
