import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { AlertTriangle, ChevronDown, ShieldCheck } from 'lucide-react';
import type {
  ExternalHazardEvent,
  IncidentContext,
  SachetCapAlert,
} from '../../../types/suraksha';
import { formatTimestamp } from '../../ui/EvidenceBadge';
import { filterLocationMatchedAlerts } from './citizenUtils';
import { useLanguage } from '../../../i18n/LanguageContext';
import { getEnglishAlertSummary } from '../../../utils/alertText';

interface EmergencyInsightsPanelProps {
  incident: IncidentContext;
  sachetAlerts: SachetCapAlert[];
  externalHazards: ExternalHazardEvent[];
}

export const EmergencyInsightsPanel: React.FC<EmergencyInsightsPanelProps> = ({
  incident,
  sachetAlerts,
  externalHazards,
}) => {
  const prefersReduced = useReducedMotion();
  const { language, isHi, tr } = useLanguage();
  const [expanded, setExpanded] = useState(true);

  const { matchedSachet, matchedExternal } = useMemo(
    () => filterLocationMatchedAlerts(sachetAlerts, externalHazards, incident),
    [sachetAlerts, externalHazards, incident]
  );

  const totalMatchedAlerts = matchedSachet.length + matchedExternal.length;

  return (
    <section
      aria-label={tr('Location Hazard & NDMA Alerts', 'स्थान आपदा और NDMA अलर्ट')}
      className="rounded-2xl bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E] px-5 py-4 shadow-2xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div
            className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
              totalMatchedAlerts > 0
                ? 'bg-[#F28C38]/12 text-[#C26518] dark:text-[#FDBA74]'
                : 'bg-[#26966F]/12 text-[#1F7D5C] dark:text-[#3FC093]'
            }`}
          >
            {totalMatchedAlerts > 0 ? (
              <AlertTriangle className="w-4 h-4" />
            ) : (
              <ShieldCheck className="w-4 h-4" />
            )}
          </div>
          <div>
            <h2 className="text-sm font-bold text-[#102A43] dark:text-white leading-tight">
              {tr('Location Alerts', 'स्थानीय चेतावनी')}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {totalMatchedAlerts > 0
                ? isHi
                  ? `${incident.districtName}, ${incident.stateName} के लिए ${totalMatchedAlerts} सक्रिय चेतावनी मिली`
                  : `${totalMatchedAlerts} active alert${totalMatchedAlerts === 1 ? '' : 's'} matched to ${incident.districtName}, ${incident.stateName}`
                : isHi
                  ? `${incident.districtName} के लिए NDMA SACHET या आपदा फ़ीड में कोई सक्रिय स्थानीय चेतावनी नहीं है`
                  : `No active location-specific alerts found in NDMA SACHET or hazard feeds for ${incident.districtName}`}
            </p>
          </div>
        </div>

        {totalMatchedAlerts > 0 && (
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-xs font-semibold text-[#102A43] dark:text-slate-200 hover:bg-[#E7F0F4] dark:hover:bg-[#173B57] transition-colors"
          >
            <span>
              {expanded
                ? tr('Hide Alerts', 'चेतावनियाँ छिपाएँ')
                : isHi
                  ? `${totalMatchedAlerts} देखें`
                  : `View ${totalMatchedAlerts}`}
            </span>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform duration-200 ${
                expanded ? 'rotate-180' : ''
              }`}
            />
          </button>
        )}
      </div>

      <AnimatePresence initial={false}>
        {totalMatchedAlerts > 0 && expanded && (
          <motion.div
            initial={prefersReduced ? false : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={prefersReduced ? undefined : { opacity: 0, height: 0 }}
            transition={{ duration: prefersReduced ? 0 : 0.2 }}
            className="overflow-hidden"
          >
            <div className="pt-3 mt-3 border-t border-[#DCE6EE] dark:border-[#234B6E] grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {matchedSachet.map((alert) => {
                const localized = getEnglishAlertSummary(alert, language);
                return (
                  <div
                    key={alert.identifier}
                    className="rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA]/75 dark:bg-[#0D2134] p-3 space-y-1"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-[#102A43] dark:text-white">
                          {localized.disasterType}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-[#F28C38]/12 text-[#C26518] dark:text-[#FDBA74] text-xs font-semibold">
                          {alert.severity}
                        </span>
                      </div>
                      <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {formatTimestamp(alert.effectiveStartTime || alert.retrievedAt, language)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                      {localized.summary}
                    </p>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {localized.alertSource} · {localized.areaDescription}
                    </div>
                  </div>
                );
              })}

              {matchedExternal.map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA]/75 dark:bg-[#0D2134] p-3 space-y-1"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#102A43] dark:text-white">
                      {ev.title}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {formatTimestamp(ev.observedAt, language)}
                    </span>
                  </div>
                  {ev.description && (
                    <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                      {ev.description}
                    </p>
                  )}
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {ev.sourceLabel} · {ev.location}
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
};
