import React, { useMemo } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  CloudSun,
  Clock,
  Route,
  ShieldCheck,
} from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import type {
  IndiaSourcesPayload,
  OperationalFacility,
  RoadDisruption,
} from '../../types/suraksha';
import { getFacilityCapacityFreshness } from '../../utils/capacityReadiness';

interface DistrictDataReadinessProps {
  scopeLabel?: string | null;
  facilities: OperationalFacility[];
  roadDisruptions: RoadDisruption[];
  indiaSources?: IndiaSourcesPayload | null;
  weatherConnected?: boolean | null;
  compact?: boolean;
}

export const DistrictDataReadiness: React.FC<DistrictDataReadinessProps> = ({
  scopeLabel,
  facilities,
  roadDisruptions,
  indiaSources = null,
  weatherConnected = null,
  compact = false,
}) => {
  const { tr } = useLanguage();

  const stats = useMemo(() => {
    const now = Date.now();
    let fresh = 0;
    let stale = 0;
    let notReported = 0;
    for (const fac of facilities) {
      const state = getFacilityCapacityFreshness(fac, now);
      if (state === 'fresh') fresh += 1;
      else if (state === 'stale') stale += 1;
      else notReported += 1;
    }

    const activeRoads = roadDisruptions.filter((r) => r.verificationStatus !== 'Reopened').length;
    const confirmedRoads = roadDisruptions.filter(
      (r) => r.verificationStatus === 'Confirmed blocked'
    ).length;

    const sachetFeed = indiaSources?.sources?.find((f) => f.id === 'ndma_sachet');
    const sachetCount =
      indiaSources?.matchedIncidentAlerts?.length ?? indiaSources?.sachetAlerts?.length ?? 0;

    const weatherFeed = indiaSources?.sources?.find(
      (f) => f.id === 'open_meteo' || f.id === 'imd'
    );
    const isWeatherLive =
      weatherConnected !== null
        ? weatherConnected
        : Boolean(weatherFeed && (weatherFeed.status === 'live' || weatherFeed.status === 'snapshot'));

    const sachetLimited =
      sachetFeed?.status === 'unavailable' ||
      sachetFeed?.status === 'error' ||
      sachetFeed?.status === 'stale';

    return {
      totalFacilities: facilities.length,
      fresh,
      stale,
      notReported,
      totalRoads: roadDisruptions.length,
      activeRoads,
      confirmedRoads,
      sachetLimited,
      sachetCount,
      isWeatherLive,
      weatherStatus: weatherFeed?.status || (isWeatherLive ? 'live' : 'not_connected'),
    };
  }, [facilities, roadDisruptions, indiaSources, weatherConnected]);

  return (
    <section
      aria-label={tr('District Data Readiness', 'जिला डेटा तत्परता')}
      className={`suraksha-card ${compact ? 'p-3.5' : 'p-4'} space-y-2.5`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <ShieldCheck className="w-4 h-4 text-[#087E8B] shrink-0" />
          <span className="text-xs sm:text-sm font-bold text-[#102A43] dark:text-white truncate">
            {tr('District Data Readiness', 'जिला डेटा तत्परता')}
            {scopeLabel ? ` · ${scopeLabel}` : ''}
          </span>
        </div>
        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
          {tr(
            'Observed feed counts only (no estimated scores)',
            'केवल वास्तविक दर्ज डेटा (कोई अनुमानित प्रतिशत नहीं)'
          )}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
        {/* 1. Facilities Loaded */}
        <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] px-3 py-2.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            <Building2 className="w-3.5 h-3.5 text-[#087E8B]" />
            <span>{tr('Facilities Loaded', 'लोड किए गए केंद्र')}</span>
          </div>
          <div className="text-sm font-bold text-[#102A43] dark:text-white tabular-nums mt-1">
            {stats.totalFacilities > 0
              ? `${stats.totalFacilities} ${tr('listed', 'सूचीबद्ध')}`
              : tr('None loaded', 'कोई दर्ज नहीं')}
          </div>
        </div>

        {/* 2. Staff Capacity Reports (<6h Fresh vs >6h Stale vs Not reported) */}
        <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] px-3 py-2.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            <Clock className="w-3.5 h-3.5 text-[#087E8B]" />
            <span>{tr('Staff Capacity Reports', 'स्टाफ क्षमता रिपोर्ट')}</span>
          </div>
          <div className="text-xs font-bold text-[#102A43] dark:text-white tabular-nums mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="text-[#26966F] dark:text-[#6EE7B7]">
              {stats.fresh} {tr('Fresh (<6h)', 'ताज़ा (<6घं)')}
            </span>
            <span className="text-[#B45309] dark:text-[#FDBA74]">
              {stats.stale} {tr('Stale (>6h)', 'पुराना (>6घं)')}
            </span>
            <span className="text-slate-500 dark:text-slate-400">
              {stats.notReported} {tr('Not reported', 'दर्ज नहीं')}
            </span>
          </div>
        </div>

        {/* 3. Road Reports */}
        <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] px-3 py-2.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            <Route className="w-3.5 h-3.5 text-[#F28C38]" />
            <span>{tr('Road Reports', 'सड़क रिपोर्ट')}</span>
          </div>
          <div className="text-xs sm:text-sm font-bold text-[#102A43] dark:text-white tabular-nums mt-1">
            {stats.totalRoads > 0
              ? tr(
                  `${stats.activeRoads} active (${stats.confirmedRoads} confirmed)`,
                  `${stats.activeRoads} सक्रिय (${stats.confirmedRoads} पुष्ट)`
                )
              : tr('None reported', 'कोई अवरोध दर्ज नहीं')}
          </div>
        </div>

        {/* 4. NDMA SACHET Alerts */}
        <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] px-3 py-2.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            <AlertTriangle className="w-3.5 h-3.5 text-[#D94B4B]" />
            <span>{tr('NDMA SACHET Alerts', 'NDMA SACHET अलर्ट')}</span>
          </div>
          <div className="text-xs sm:text-sm font-bold text-[#102A43] dark:text-white tabular-nums mt-1">
            {stats.sachetLimited
              ? tr('Feed limited / cached', 'फ़ीड सीमित / कैश्ड')
              : stats.sachetCount > 0
                ? `${stats.sachetCount} ${tr('active', 'सक्रिय')}`
                : tr('0 active', '0 सक्रिय')}
          </div>
        </div>

        {/* 5. Weather Feed */}
        <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] px-3 py-2.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            <CloudSun className="w-3.5 h-3.5 text-[#087E8B]" />
            <span>{tr('Weather Feed', 'मौसम फ़ीड')}</span>
          </div>
          <div className="text-xs sm:text-sm font-bold mt-1 flex items-center gap-1.5">
            {stats.isWeatherLive ? (
              <span className="inline-flex items-center gap-1 text-[#26966F] dark:text-[#6EE7B7]">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{tr('Connected', 'कनेक्टेड')}</span>
              </span>
            ) : (
              <span className="text-slate-600 dark:text-slate-300">
                {stats.weatherStatus === 'not_connected'
                  ? tr('Check in CareGraph', 'CareGraph में देखें')
                  : tr('Limited / Offline', 'सीमित / ऑफ़लाइन')}
              </span>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
