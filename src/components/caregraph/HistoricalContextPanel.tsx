import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BedDouble,
  Building2,
  ChevronLeft,
  ChevronRight,
  CloudRain,
  Database,
  Droplets,
  ExternalLink,
  History,
  Map as MapIcon,
  Radio,
  Search,
  ShieldAlert,
} from 'lucide-react';
import {
  fetchDailyHospitalCapacity,
  fetchDisasterAlertArchive,
  fetchExternalHealthFacilities,
  fetchLiveHazardObservations,
  fetchLiveHazards,
} from '../../services/surakshaApi';
import type {
  CwcTelemetryQueryResult,
  DailyHospitalCapacityRecord,
  DisasterAlertArchiveResult,
  DistrictReferenceContextPayload,
  ExternalHealthFacilityPoint,
  ExternalHealthFacilityQueryResult,
  HistoricalFloodsResult,
  LiveHazardObservationResult,
  LiveHazardsBundle,
} from '../../types/suraksha';
import { EvidenceBadge, formatTimestamp } from '../ui/EvidenceBadge';
import { useLanguage } from '../../i18n/LanguageContext';
import type { SupportedLanguage } from '../../types/suraksha';

type ContextSubTab =
  | 'district_profile'
  | 'cwc_archive'
  | 'flood_history'
  | 'capacity_snapshot'
  | 'external_facilities'
  | 'hazard_feed';

interface HistoricalContextPanelProps {
  activeState: string | null;
  activeDistrict: string | null;
  districtContext: DistrictReferenceContextPayload | null;
  contextLoading: boolean;
  cwcResult: CwcTelemetryQueryResult | null;
  cwcLoading: boolean;
  onQueryCwc: (params: {
    state?: string | null;
    district?: string | null;
    station?: string | null;
    recordType?: string | null;
    from?: string | null;
    to?: string | null;
    limit?: number;
    offset?: number;
  }) => Promise<void>;
  floodsResult: HistoricalFloodsResult | null;
  floodsLoading: boolean;
  onQueryFloods: (params: {
    state?: string | null;
    district?: string | null;
    severity?: string | null;
    limit?: number;
    offset?: number;
  }) => Promise<void>;
  onExternalFacilitiesLoaded?: (rows: ExternalHealthFacilityPoint[]) => void;
}

function fmtNum(val: number | null | undefined, suffix = '', lang: SupportedLanguage = 'en'): string {
  if (val === null || val === undefined || Number.isNaN(val)) return lang === 'hi' ? 'दर्ज नहीं' : 'Not reported';
  return `${val.toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN')}${suffix}`;
}

export const HistoricalContextPanel: React.FC<HistoricalContextPanelProps> = ({
  activeState,
  activeDistrict,
  districtContext,
  contextLoading,
  cwcResult,
  cwcLoading,
  onQueryCwc,
  floodsResult,
  floodsLoading,
  onQueryFloods,
  onExternalFacilitiesLoaded,
}) => {
  const { language, tr } = useLanguage();
  const [subTab, setSubTab] = useState<ContextSubTab>('district_profile');

  // CWC filter state (server-side)
  const [cwcState, setCwcState] = useState(activeState || '');
  const [cwcDistrict, setCwcDistrict] = useState(activeDistrict || '');
  const [cwcStation, setCwcStation] = useState('');
  const [cwcRecordType, setCwcRecordType] = useState('all');
  const [cwcFrom, setCwcFrom] = useState('');
  const [cwcTo, setCwcTo] = useState('');
  const [cwcOffset, setCwcOffset] = useState(0);

  // Flood filter state (server-side)
  const [floodState, setFloodState] = useState(activeState || '');
  const [floodDistrict, setFloodDistrict] = useState(activeDistrict || '');
  const [floodSeverity, setFloodSeverity] = useState('all');
  const [floodOffset, setFloodOffset] = useState(0);

  // Daily hospital capacity state (server-side)
  const [capQuery, setCapQuery] = useState('');
  const [capOffset, setCapOffset] = useState(0);
  const [capLoading, setCapLoading] = useState(false);
  const [capData, setCapData] = useState<{
    connected: boolean;
    error?: string;
    disclaimer: string;
    totalMatchingRows: number | null;
    records: DailyHospitalCapacityRecord[];
  } | null>(null);

  // ESRI External Health Facilities state (server-side, separate from hospital_directory)
  const [esriState, setEsriState] = useState(activeState || 'Odisha');
  const [esriDistrict, setEsriDistrict] = useState('');
  const [esriType, setEsriType] = useState('all');
  const [esriQ, setEsriQ] = useState('');
  const [esriOffset, setEsriOffset] = useState(0);
  const [esriLoading, setEsriLoading] = useState(false);
  const [esriData, setEsriData] = useState<ExternalHealthFacilityQueryResult | null>(null);

  // Live Hazards & Official Alert Archive state
  const [hazLoading, setHazLoading] = useState(false);
  const [liveHazardsBundle, setLiveHazardsBundle] = useState<LiveHazardsBundle | null>(null);
  const [archiveData, setArchiveData] = useState<DisasterAlertArchiveResult | null>(null);
  const [obsData, setObsData] = useState<LiveHazardObservationResult | null>(null);
  const [archStateFilter, setArchStateFilter] = useState(activeState || '');
  const [archHazardFilter, setArchHazardFilter] = useState('all');
  const [archOffset, setArchOffset] = useState(0);

  useEffect(() => {
    setCwcState(activeState || '');
    setCwcDistrict(activeDistrict || '');
    setCwcOffset(0);
    setFloodState(activeState || '');
    setFloodDistrict(activeDistrict || '');
    setFloodOffset(0);
    setArchStateFilter(activeState || '');
    setArchOffset(0);
    if (
      activeState &&
      ['odisha', 'jammu & kashmir', 'jammu and kashmir', 'himachal pradesh'].includes(
        activeState.trim().toLowerCase()
      )
    ) {
      setEsriState(activeState);
      setEsriDistrict(activeDistrict || '');
      setEsriOffset(0);
    }
  }, [activeState, activeDistrict]);

  const loadCapacity = useCallback(async (q: string, offset: number) => {
    setCapLoading(true);
    try {
      const res = await fetchDailyHospitalCapacity({ q: q.trim() || null, limit: 15, offset });
      setCapData(res);
    } catch (err) {
      setCapData({
        connected: false,
        error: err instanceof Error ? err.message : 'Unable to load hospital capacity archive.',
        disclaimer: 'Historical Reference capacity snapshot only.',
        totalMatchingRows: null,
        records: [],
      });
    } finally {
      setCapLoading(false);
    }
  }, []);

  const loadEsriFacilities = useCallback(
    async (opts: { state: string; district: string; type: string; q: string; offset: number }) => {
      setEsriLoading(true);
      try {
        const res = await fetchExternalHealthFacilities({
          state: opts.state.trim() || null,
          district: opts.district.trim() || null,
          facilityType: opts.type !== 'all' ? opts.type : null,
          q: opts.q.trim() || null,
          limit: 20,
          offset: opts.offset,
        });
        setEsriData(res);
        if (res.connected && onExternalFacilitiesLoaded) {
          onExternalFacilitiesLoaded(res.records);
        }
      } catch (err) {
        setEsriData({
          connected: false,
          error: err instanceof Error ? err.message : 'Unable to query ESRI health facility directory.',
          disclaimer: 'Geocoded external health facility map points only — capacity Not reported.',
          stateFilter: opts.state || null,
          districtFilter: opts.district || null,
          facilityTypeFilter: opts.type || null,
          totalMatchingRows: null,
          limit: 20,
          offset: opts.offset,
          records: [],
          retrievedAt: new Date().toISOString(),
        });
      } finally {
        setEsriLoading(false);
      }
    },
    [onExternalFacilitiesLoaded]
  );

  const loadHazardsAndArchive = useCallback(async (st: string, hz: string, offset: number) => {
    setHazLoading(true);
    try {
      const [bundle, archiveRes, obsRes] = await Promise.all([
        fetchLiveHazards(null),
        fetchDisasterAlertArchive({
          state: st.trim() || null,
          hazardType: hz !== 'all' ? hz : null,
          limit: 15,
          offset,
        }),
        fetchLiveHazardObservations({ limit: 15, offset: 0 }),
      ]);
      setLiveHazardsBundle(bundle);
      setArchiveData(archiveRes);
      setObsData(obsRes);
    } finally {
      setHazLoading(false);
    }
  }, []);

  useEffect(() => {
    if (subTab === 'capacity_snapshot' && !capData && !capLoading) {
      void loadCapacity(capQuery, 0);
    }
    if (subTab === 'external_facilities' && !esriData && !esriLoading) {
      void loadEsriFacilities({
        state: esriState,
        district: esriDistrict,
        type: esriType,
        q: esriQ,
        offset: 0,
      });
    }
    if (subTab === 'hazard_feed' && !liveHazardsBundle && !hazLoading) {
      void loadHazardsAndArchive(archStateFilter, archHazardFilter, 0);
    }
  }, [
    subTab,
    capData,
    capLoading,
    capQuery,
    loadCapacity,
    esriData,
    esriLoading,
    esriState,
    esriDistrict,
    esriType,
    esriQ,
    loadEsriFacilities,
    liveHazardsBundle,
    hazLoading,
    archStateFilter,
    archHazardFilter,
    loadHazardsAndArchive,
  ]);

  const effectiveFloods = floodsResult;
  const runFloodQuery = async (off: number) => {
    await onQueryFloods({
      state: floodState.trim() || null,
      district: floodDistrict.trim() || null,
      severity: floodSeverity !== 'all' ? floodSeverity : null,
      limit: 15,
      offset: off,
    });
  };

  const CWC_PAGE = 15;
  const FLOOD_PAGE = 15;
  const CAP_PAGE = 15;
  const ESRI_PAGE = 20;
  const ARCH_PAGE = 15;

  return (
    <div className="rounded-2xl bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E] p-4 sm:p-5 space-y-4 shadow-xs">
      {/* Header & Honest Disclaimer */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#DCE6EE] dark:border-[#234B6E] pb-3.5">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Database className="w-4 h-4 text-[#087E8B]" />
            <h2 className="suraksha-card-title text-[#102A43] dark:text-white">
              {tr('District Risk, CWC Telemetry & Historical Flood Reference', 'जिला जोखिम, CWC टेलीमेट्री एवं ऐतिहासिक बाढ़ संदर्भ')}
            </h2>
            <EvidenceBadge status="Historical Reference" />
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {tr('Active Reference Scope:', 'सक्रिय संदर्भ क्षेत्र:')}{' '}
            <strong className="text-[#102A43] dark:text-slate-200">
              {activeDistrict || tr('All Districts', 'सभी जिले')}
              {activeState ? `, ${activeState}` : ''}
            </strong>{' '}
            ·{' '}
            {tr(
              'Reference archives provide geographical & historical context only (never live hospital capacity or active flood warnings).',
              'संदर्भ अभिलेख केवल भौगोलिक व ऐतिहासिक संदर्भ प्रदान करते हैं (लाइव अस्पताल क्षमता या सक्रिय बाढ़ चेतावनी नहीं)।'
            )}
          </p>
        </div>

        <div className="inline-flex flex-wrap rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] p-1 text-xs font-semibold gap-1">
          {(
            [
              { id: 'district_profile', label: tr('District Risk & Health', 'जिला जोखिम व स्वास्थ्य'), icon: ShieldAlert },
              { id: 'cwc_archive', label: tr('CWC River & Rainfall', 'CWC नदी एवं वर्षा'), icon: Droplets },
              { id: 'flood_history', label: tr('Historical Floods', 'ऐतिहासिक बाढ़'), icon: History },
              { id: 'capacity_snapshot', label: tr('Hospital Capacity Archive', 'अस्पताल क्षमता अभिलेख'), icon: BedDouble },
              { id: 'external_facilities', label: tr('ESRI Facilities (11,828)', 'ESRI केंद्र (11,828)'), icon: Building2 },
              { id: 'hazard_feed', label: tr('Live Hazards & Archive', 'लाइव खतरे व अभिलेख'), icon: Radio },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg transition-colors ${
                  subTab === t.id
                    ? 'bg-[#087E8B] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-[#102A43] dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Sub-tab 1: District Risk, Flood Impact, Boundaries & Health Infrastructure */}
      {subTab === 'district_profile' && (
        <div className="space-y-4">
          {contextLoading ? (
            <div className="p-4 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] text-xs text-slate-500">
              {tr('Loading district reference context from archive...', 'अभिलेख से जिला संदर्भ डेटा लोड हो रहा है...')}
            </div>
          ) : !activeDistrict ? (
            <div className="p-4 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] text-xs text-slate-600 dark:text-slate-300">
              {tr(
                'Select a District in the Hospital Directory filters or choose an Indian Incident Zone to view district flood severity (DFSI), flooded area, climate risk, health infrastructure, and boundary metadata.',
                'जिला बाढ़ गंभीरता (DFSI), बाढ़ क्षेत्र, जलवायु जोखिम, स्वास्थ्य अवसंरचना और सीमा विवरण देखने के लिए अस्पताल निर्देशिका फ़िल्टर में एक जिला या भारतीय आपदा क्षेत्र चुनें।'
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {/* DFSI & Flooded Area */}
              <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#102A43] dark:text-white">
                    {tr('Flood Severity & Area', 'बाढ़ गंभीरता व क्षेत्र')}
                  </span>
                  <EvidenceBadge status="Historical Reference" />
                </div>
                <div className="space-y-1 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">{tr('DFSI Score', 'DFSI स्कोर')}</span>
                    <strong className="font-mono tabular-nums text-[#102A43] dark:text-white">
                      {districtContext?.floodSeverityIndex?.dfsi != null
                        ? districtContext.floodSeverityIndex.dfsi.toFixed(2)
                        : tr('Not reported', 'दर्ज नहीं')}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">{tr('Flooded Area (%)', 'बाढ़ प्रभावित क्षेत्र (%)')}</span>
                    <strong className="font-mono tabular-nums text-[#102A43] dark:text-white">
                      {districtContext?.floodedArea?.percentFloodedArea != null
                        ? `${districtContext.floodedArea.percentFloodedArea.toFixed(2)}%`
                        : tr('Not reported', 'दर्ज नहीं')}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">{tr('Corrected Flooded Area', 'संशोधित बाढ़ क्षेत्र')}</span>
                    <strong className="font-mono tabular-nums text-[#102A43] dark:text-white">
                      {districtContext?.floodedArea?.correctedPercentFloodedArea != null
                        ? `${districtContext.floodedArea.correctedPercentFloodedArea.toFixed(2)}%`
                        : tr('Not reported', 'दर्ज नहीं')}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">{tr('Permanent Water', 'स्थायी जल क्षेत्र')}</span>
                    <strong className="font-mono tabular-nums text-[#102A43] dark:text-white">
                      {districtContext?.floodedArea?.permanentWater != null
                        ? `${districtContext.floodedArea.permanentWater.toFixed(2)}%`
                        : tr('Not reported', 'दर्ज नहीं')}
                    </strong>
                  </div>
                </div>
              </div>

              {/* Historical Flood Impact */}
              <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#102A43] dark:text-white">
                    {tr('Historical District Flood Impact', 'ऐतिहासिक जिला बाढ़ प्रभाव')}
                  </span>
                  <EvidenceBadge status="Historical Reference" />
                </div>
                <div className="space-y-1 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">{tr('Historical Fatalities', 'ऐतिहासिक मृत्यु संख्या')}</span>
                    <strong className="font-mono tabular-nums text-[#102A43] dark:text-white">
                      {fmtNum(districtContext?.floodImpact?.humanFatality, '', language)}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">{tr('Historical Injured', 'ऐतिहासिक घायल')}</span>
                    <strong className="font-mono tabular-nums text-[#102A43] dark:text-white">
                      {fmtNum(districtContext?.floodImpact?.humanInjured, '', language)}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">{tr('Reference Population', 'संदर्भ जनसंख्या')}</span>
                    <strong className="font-mono tabular-nums text-[#102A43] dark:text-white">
                      {fmtNum(districtContext?.floodImpact?.population, '', language)}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">{tr('Mean Flood Duration', 'औसत बाढ़ अवधि')}</span>
                    <strong className="font-mono tabular-nums text-[#102A43] dark:text-white">
                      {fmtNum(districtContext?.floodImpact?.meanFloodDuration, language === 'hi' ? ' दिन' : ' days', language)}
                    </strong>
                  </div>
                </div>
              </div>

              {/* Climate Risk & Administrative Boundary */}
              <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#102A43] dark:text-white">
                    {tr('Climate Risk & Boundary', 'जलवायु जोखिम व सीमा')}
                  </span>
                  <EvidenceBadge status="Historical Reference" />
                </div>
                <div className="space-y-1.5 text-xs">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">
                      {tr('Climate Risk Profile (Documented Source)', 'जलवायु जोखिम प्रोफ़ाइल (दस्तावेज़ित स्रोत)')}
                    </span>
                    <strong className="text-[#102A43] dark:text-white">
                      {districtContext?.climateRisk
                        ? `${districtContext.climateRisk.riskLabel} (${districtContext.climateRisk.studyReferencePeriod || tr('Reference study', 'संदर्भ अध्ययन')})`
                        : tr('Not reported in current snapshot', 'वर्तमान स्नैपशॉट में दर्ज नहीं')}
                    </strong>
                  </div>
                  <div className="pt-1.5 border-t border-[#DCE6EE]/70 dark:border-[#234B6E] space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1">
                        <MapIcon className="w-3 h-3 text-[#087E8B]" />
                        <span>{tr('GeoJSON Boundary', 'GeoJSON सीमा')}</span>
                      </span>
                      <EvidenceBadge status="Official source" />
                    </div>
                    <strong className="text-[#102A43] dark:text-white block">
                      {districtContext?.boundary
                        ? `${districtContext.boundary.districtName} (${districtContext.boundary.sourceAgency || 'Survey of India'})`
                        : tr('Boundary polygon not included in current snapshot', 'सीमा बहुभुज वर्तमान स्नैपशॉट में शामिल नहीं है')}
                    </strong>
                  </div>
                </div>
              </div>

              {/* Public Health Infrastructure */}
              <div className="md:col-span-2 lg:col-span-3 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-[#102A43] dark:text-white">
                      {tr('District Public Health Infrastructure Baseline', 'जिला सार्वजनिक स्वास्थ्य अवसंरचना आधाररेखा')}
                    </span>
                    <EvidenceBadge status="Official source" />
                  </div>
                  {districtContext?.healthInfrastructure?.asOfDate && (
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {tr('As of', 'तारीख:')} {districtContext.healthInfrastructure.asOfDate}
                    </span>
                  )}
                </div>

                {districtContext?.healthInfrastructure ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
                    <div className="p-2 rounded-lg bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E]">
                      <span className="text-xs text-slate-500 block">{tr('Sub-Centres (R/U)', 'उप-केंद्र (ग्रा/श)')}</span>
                      <strong className="font-mono tabular-nums">
                        {fmtNum(districtContext.healthInfrastructure.subCentresRural, '', language)} /{' '}
                        {fmtNum(districtContext.healthInfrastructure.subCentresUrban, '', language)}
                      </strong>
                    </div>
                    <div className="p-2 rounded-lg bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E]">
                      <span className="text-xs text-slate-500 block">{tr('PHCs (R/U)', 'PHC (ग्रा/श)')}</span>
                      <strong className="font-mono tabular-nums">
                        {fmtNum(districtContext.healthInfrastructure.phcsRural, '', language)} /{' '}
                        {fmtNum(districtContext.healthInfrastructure.phcsUrban, '', language)}
                      </strong>
                    </div>
                    <div className="p-2 rounded-lg bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E]">
                      <span className="text-xs text-slate-500 block">{tr('CHCs (R/U)', 'CHC (ग्रा/श)')}</span>
                      <strong className="font-mono tabular-nums">
                        {fmtNum(districtContext.healthInfrastructure.chcsRural, '', language)} /{' '}
                        {fmtNum(districtContext.healthInfrastructure.chcsUrban, '', language)}
                      </strong>
                    </div>
                    <div className="p-2 rounded-lg bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E]">
                      <span className="text-xs text-slate-500 block">{tr('Sub-Divisional', 'उप-मंडलीय')}</span>
                      <strong className="font-mono tabular-nums">
                        {fmtNum(districtContext.healthInfrastructure.subDivisionalHospitals, '', language)}
                      </strong>
                    </div>
                    <div className="p-2 rounded-lg bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E]">
                      <span className="text-xs text-slate-500 block">{tr('District Hospitals', 'जिला अस्पताल')}</span>
                      <strong className="font-mono tabular-nums">
                        {fmtNum(districtContext.healthInfrastructure.standaloneDistrictHospitals, '', language)}
                      </strong>
                    </div>
                    <div className="p-2 rounded-lg bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E]">
                      <span className="text-xs text-slate-500 block">{tr('Medical Colleges', 'मेडिकल कॉलेज')}</span>
                      <strong className="font-mono tabular-nums">
                        {fmtNum(districtContext.healthInfrastructure.medicalCollegesTotal, '', language)}
                      </strong>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {language === 'hi'
                      ? `${activeDistrict} के लिए स्वास्थ्य अवसंरचना आधाररेखा वर्तमान संदर्भ स्नैपशॉट में शामिल नहीं है।`
                      : `Health infrastructure baseline for ${activeDistrict} is not included in the current reference snapshot (13 districts currently loaded).`}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Sub-tab 2: CWC Telemetry Archive (Server-Side Filtered & Paginated) */}
      {subTab === 'cwc_archive' && (
        <div className="space-y-3">
          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-300" />
            <span>
              <strong>{tr('Historical CWC Archive Only — NOT Live Flood Warning:', 'केवल ऐतिहासिक CWC अभिलेख — लाइव बाढ़ चेतावनी नहीं:')}</strong>{' '}
              {tr(
                'Server-side filtered & paginated queries over CWC telemetry observations. Live CWC flood forecasting alerts require an official live CWC feed.',
                'CWC टेलीमेट्री अवलोकनों पर सर्वर-आधारित फ़िल्टर की गई खोज। लाइव बाढ़ पूर्वानुमान के लिए आधिकारिक लाइव CWC फ़ीड आवश्यक है।'
              )}
            </span>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              setCwcOffset(0);
              void onQueryCwc({
                state: cwcState.trim() || null,
                district: cwcDistrict.trim() || null,
                station: cwcStation.trim() || null,
                recordType: cwcRecordType !== 'all' ? cwcRecordType : null,
                from: cwcFrom || null,
                to: cwcTo || null,
                limit: CWC_PAGE,
                offset: 0,
              });
            }}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-end"
          >
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">{tr('State', 'राज्य')}</label>
              <input
                type="text"
                value={cwcState}
                onChange={(e) => setCwcState(e.target.value)}
                placeholder={tr('e.g. Uttarakhand', 'उदा. उत्तराखंड')}
                className="w-full h-9 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">{tr('District', 'जिला')}</label>
              <input
                type="text"
                value={cwcDistrict}
                onChange={(e) => setCwcDistrict(e.target.value)}
                placeholder={tr('e.g. Chamoli', 'उदा. चमोली')}
                className="w-full h-9 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">{tr('Station', 'स्टेशन')}</label>
              <input
                type="text"
                value={cwcStation}
                onChange={(e) => setCwcStation(e.target.value)}
                placeholder={tr('Exact station name', 'स्टेशन का नाम')}
                className="w-full h-9 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">{tr('Record Type', 'रिकॉर्ड प्रकार')}</label>
              <select
                value={cwcRecordType}
                onChange={(e) => setCwcRecordType(e.target.value)}
                className="w-full h-9 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-xs"
              >
                <option value="all">{tr('All Types', 'सभी प्रकार')}</option>
                <option value="river_water_level">{tr('River Water Level', 'नदी जल स्तर')}</option>
                <option value="rainfall">{tr('Rainfall', 'वर्षा')}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">{tr('From / To', 'तिथि से / तक')}</label>
              <div className="flex gap-1">
                <input
                  type="date"
                  value={cwcFrom}
                  onChange={(e) => setCwcFrom(e.target.value)}
                  title={tr('From date', 'प्रारंभ तिथि')}
                  className="w-1/2 h-9 px-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-xs"
                />
                <input
                  type="date"
                  value={cwcTo}
                  onChange={(e) => setCwcTo(e.target.value)}
                  title={tr('To date', 'अंतिम तिथि')}
                  className="w-1/2 h-9 px-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-xs"
                />
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={cwcLoading}
                className="flex-1 h-9 px-3 rounded-xl bg-[#087E8B] hover:bg-[#066974] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Search className="w-3.5 h-3.5" />
                <span>{cwcLoading ? tr('Loading...', 'लोड हो रहा है...') : tr('Query CWC', 'CWC खोजें')}</span>
              </button>
            </div>
          </form>

          {cwcResult?.error && (
            <div className="p-2.5 rounded-xl bg-[#D94B4B]/10 border border-[#D94B4B]/30 text-xs text-[#D94B4B]">
              {cwcResult.error}
            </div>
          )}

          {cwcResult && cwcResult.stationSummaries.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {cwcResult.stationSummaries.slice(0, 6).map((st) => (
                <div
                  key={`${st.station}-${st.district}`}
                  className="px-3 py-2 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] text-xs"
                >
                  <div className="font-bold text-[#102A43] dark:text-white flex items-center gap-1">
                    <CloudRain className="w-3 h-3 text-[#0284C7]" />
                    <span>{st.station}</span>
                  </div>
                  <div className="text-slate-500 dark:text-slate-400">
                    {st.district} · {st.river || st.basin || tr('Basin not listed', 'बेसिन दर्ज नहीं')}
                  </div>
                  <div className="text-xs font-mono tabular-nums text-[#087E8B] dark:text-[#12A6A0]">
                    {st.latestWaterLevelM !== null ? `${tr('WL:', 'जल स्तर:')} ${st.latestWaterLevelM}m ` : ''}
                    {st.latestRainfallMm !== null ? `${tr('Rain:', 'वर्षा:')} ${st.latestRainfallMm}mm` : ''}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="overflow-x-auto border border-[#DCE6EE] dark:border-[#234B6E] rounded-xl">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#F4F7FA] dark:bg-[#0D2134] border-b border-[#DCE6EE] dark:border-[#234B6E] text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="py-2 px-3 font-semibold">{tr('Observed At', 'अवलोकन समय')}</th>
                  <th className="py-2 px-3 font-semibold">{tr('Station / River', 'स्टेशन / नदी')}</th>
                  <th className="py-2 px-3 font-semibold">{tr('District, State', 'जिला, राज्य')}</th>
                  <th className="py-2 px-3 font-semibold">{tr('Type', 'प्रकार')}</th>
                  <th className="py-2 px-3 font-semibold text-right">{tr('Water Level (m)', 'जल स्तर (मी.)')}</th>
                  <th className="py-2 px-3 font-semibold text-right">{tr('Rainfall (mm)', 'वर्षा (मिमी)')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE6EE] dark:divide-[#234B6E]">
                {!cwcResult || cwcResult.observations.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-4 px-3 text-center text-slate-500">
                      {cwcLoading
                        ? tr('Querying server-side CWC archive...', 'CWC अभिलेख से डेटा प्राप्त किया जा रहा है...')
                        : tr('No CWC observations found for the current filter. Specify a State and District (e.g. Uttarakhand / Chamoli).', 'वर्तमान फ़िल्टर के लिए कोई CWC अवलोकन नहीं मिला। राज्य और जिला दर्ज करें (उदा. उत्तराखंड / चमोली)।')}
                    </td>
                  </tr>
                ) : (
                  cwcResult.observations.map((obs, idx) => (
                    <tr key={`${obs.station}-${obs.observedAt}-${idx}`} className="hover:bg-[#F4F7FA]/60 dark:hover:bg-[#0D2134]">
                      <td className="py-2 px-3 font-mono tabular-nums whitespace-nowrap">
                        {formatTimestamp(obs.observedAt, language)}
                      </td>
                      <td className="py-2 px-3">
                        <div className="font-semibold text-[#102A43] dark:text-white">{obs.station}</div>
                        <div className="text-xs text-slate-500">{obs.river || obs.basin || tr('Not reported', 'दर्ज नहीं')}</div>
                      </td>
                      <td className="py-2 px-3 text-slate-600 dark:text-slate-300">
                        {obs.district}, {obs.state}
                      </td>
                      <td className="py-2 px-3 capitalize">{(obs.recordType || 'observation').replace(/_/g, ' ')}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {obs.riverWaterLevelM !== null ? obs.riverWaterLevelM : tr('Not reported', 'दर्ज नहीं')}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {obs.rainfallMm !== null ? obs.rainfallMm : tr('Not reported', 'दर्ज नहीं')}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>
              {cwcResult?.totalMatchingRows != null
                ? `${tr('Est. matching rows:', 'अनुमानित मिलान पंक्तियाँ:')} ${cwcResult.totalMatchingRows.toLocaleString(language === 'hi' ? 'hi-IN' : 'en-IN')}`
                : tr('Server-paginated window', 'सर्वर-पृष्ठांकित दृश्य')}{' '}
              · {tr('Offset', 'ऑफ़सेट')} {cwcOffset}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={cwcLoading || cwcOffset === 0}
                onClick={() => {
                  const next = Math.max(0, cwcOffset - CWC_PAGE);
                  setCwcOffset(next);
                  void onQueryCwc({
                    state: cwcState.trim() || null,
                    district: cwcDistrict.trim() || null,
                    station: cwcStation.trim() || null,
                    recordType: cwcRecordType !== 'all' ? cwcRecordType : null,
                    from: cwcFrom || null,
                    to: cwcTo || null,
                    limit: CWC_PAGE,
                    offset: next,
                  });
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#DCE6EE] dark:border-[#234B6E] disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>{tr('Prev', 'पिछला')}</span>
              </button>
              <button
                type="button"
                disabled={cwcLoading || !cwcResult || cwcResult.observations.length < CWC_PAGE}
                onClick={() => {
                  const next = cwcOffset + CWC_PAGE;
                  setCwcOffset(next);
                  void onQueryCwc({
                    state: cwcState.trim() || null,
                    district: cwcDistrict.trim() || null,
                    station: cwcStation.trim() || null,
                    recordType: cwcRecordType !== 'all' ? cwcRecordType : null,
                    from: cwcFrom || null,
                    to: cwcTo || null,
                    limit: CWC_PAGE,
                    offset: next,
                  });
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#DCE6EE] dark:border-[#234B6E] disabled:opacity-40"
              >
                <span>{tr('Next', 'अगला')}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sub-tab 3: Historical Flood Events */}
      {subTab === 'flood_history' && (
        <div className="space-y-3">
          <div className="p-3 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] text-xs text-slate-600 dark:text-slate-300">
            <strong>{tr('Historical Flood Inventory:', 'ऐतिहासिक बाढ़ सूची:')}</strong>{' '}
            {tr(
              'Past documented flood records for historical context and severity comparison — NOT active emergency warnings.',
              'ऐतिहासिक संदर्भ और गंभीरता तुलना के लिए पिछले दस्तावेज़ित बाढ़ रिकॉर्ड — सक्रिय आपातकालीन चेतावनी नहीं।'
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              setFloodOffset(0);
              void runFloodQuery(0);
            }}
            className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end"
          >
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">{tr('State', 'राज्य')}</label>
              <input
                type="text"
                value={floodState}
                onChange={(e) => setFloodState(e.target.value)}
                placeholder={tr('e.g. Uttarakhand', 'उदा. उत्तराखंड')}
                className="w-full h-9 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">{tr('District', 'जिला')}</label>
              <input
                type="text"
                value={floodDistrict}
                onChange={(e) => setFloodDistrict(e.target.value)}
                placeholder={tr('e.g. Chamoli', 'उदा. चमोली')}
                className="w-full h-9 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">{tr('Severity Filter', 'गंभीरता फ़िल्टर')}</label>
              <select
                value={floodSeverity}
                onChange={(e) => setFloodSeverity(e.target.value)}
                className="w-full h-9 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-xs"
              >
                <option value="all">{tr('All Severities', 'सभी गंभीरता स्तर')}</option>
                <option value="Severe">{tr('Severe', 'गंभीर')}</option>
                <option value="Extreme">{tr('Extreme', 'अत्यधिक गंभीर')}</option>
                <option value="Moderate">{tr('Moderate', 'मध्यम')}</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={floodsLoading}
              className="h-9 px-3 rounded-xl bg-[#087E8B] hover:bg-[#066974] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <Search className="w-3.5 h-3.5" />
              <span>{floodsLoading ? tr('Loading...', 'लोड हो रहा है...') : tr('Filter History', 'इतिहास फ़िल्टर करें')}</span>
            </button>
          </form>

          <div className="overflow-x-auto border border-[#DCE6EE] dark:border-[#234B6E] rounded-xl">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#F4F7FA] dark:bg-[#0D2134] border-b border-[#DCE6EE] dark:border-[#234B6E] text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="py-2 px-3 font-semibold">{tr('UEI / Dates', 'UEI / तिथियाँ')}</th>
                  <th className="py-2 px-3 font-semibold">{tr('Location & Districts', 'स्थान व जिले')}</th>
                  <th className="py-2 px-3 font-semibold">{tr('Cause & Severity', 'कारण व गंभीरता')}</th>
                  <th className="py-2 px-3 font-semibold text-right">{tr('Duration', 'अवधि')}</th>
                  <th className="py-2 px-3 font-semibold text-right">{tr('Fatalities', 'मृत्यु')}</th>
                  <th className="py-2 px-3 font-semibold text-right">{tr('Displaced', 'विस्थापित')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE6EE] dark:divide-[#234B6E]">
                {!effectiveFloods || effectiveFloods.events.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-4 px-3 text-center text-slate-500">
                      {floodsLoading ? tr('Loading historical flood inventory...', 'ऐतिहासिक बाढ़ सूची लोड हो रही है...') : tr('No historical flood events match filter.', 'फ़िल्टर से मेल खाती कोई ऐतिहासिक बाढ़ घटना नहीं मिली।')}
                    </td>
                  </tr>
                ) : (
                  effectiveFloods.events.map((ev) => (
                    <tr key={ev.uei} className="hover:bg-[#F4F7FA]/60 dark:hover:bg-[#0D2134]">
                      <td className="py-2 px-3 whitespace-nowrap">
                        <div className="font-mono font-semibold text-[#102A43] dark:text-white">{ev.uei}</div>
                        <div className="text-xs text-slate-500">
                          {ev.startDate || tr('Unknown', 'अज्ञात')} → {ev.endDate || tr('Unknown', 'अज्ञात')}
                        </div>
                      </td>
                      <td className="py-2 px-3">
                        <div className="font-semibold text-[#102A43] dark:text-white">
                          {ev.location || ev.districts || tr('Not recorded', 'दर्ज नहीं')}
                        </div>
                        <div className="text-xs text-slate-500">
                          {ev.districts || tr('District not recorded', 'जिला दर्ज नहीं')} · {ev.state || 'India'}
                        </div>
                      </td>
                      <td className="py-2 px-3">
                        <div>{ev.mainCause || tr('Not recorded', 'दर्ज नहीं')}</div>
                        <div className="text-xs text-slate-500">{ev.severity || tr('Severity not recorded', 'गंभीरता दर्ज नहीं')}</div>
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {fmtNum(ev.durationDays, language === 'hi' ? ' दिन' : 'd', language)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {fmtNum(ev.humanFatality, '', language)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {fmtNum(ev.humanDisplaced, '', language)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>
              {effectiveFloods?.totalMatchingRows != null
                ? `${tr('Matching events:', 'मिलान घटनाएँ:')} ${effectiveFloods.totalMatchingRows.toLocaleString(language === 'hi' ? 'hi-IN' : 'en-IN')}`
                : tr('Paginated view', 'पृष्ठांकित दृश्य')}{' '}
              · {tr('Offset', 'ऑफ़सेट')} {floodOffset}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={floodsLoading || floodOffset === 0}
                onClick={() => {
                  const next = Math.max(0, floodOffset - FLOOD_PAGE);
                  setFloodOffset(next);
                  void runFloodQuery(next);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#DCE6EE] dark:border-[#234B6E] disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>{tr('Prev', 'पिछला')}</span>
              </button>
              <button
                type="button"
                disabled={floodsLoading || !effectiveFloods || effectiveFloods.events.length < FLOOD_PAGE}
                onClick={() => {
                  const next = floodOffset + FLOOD_PAGE;
                  setFloodOffset(next);
                  void runFloodQuery(next);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#DCE6EE] dark:border-[#234B6E] disabled:opacity-40"
              >
                <span>{tr('Next', 'अगला')}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sub-tab 4: Daily Hospital Capacity Historical Snapshot */}
      {subTab === 'capacity_snapshot' && (
        <div className="space-y-3">
          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-300" />
            <span>
              <strong>{tr('Historical Hospital Capacity Snapshot — NOT Live Bed Availability:', 'ऐतिहासिक अस्पताल क्षमता स्नैपशॉट — लाइव बेड उपलब्धता नहीं:')}</strong>{' '}
              {tr(
                'Reported historical ward & ICU snapshots. Never treated as live operational capacity.',
                'रिपोर्ट किए गए ऐतिहासिक वार्ड व ICU स्नैपशॉट। इन्हें कभी लाइव परिचालन क्षमता नहीं माना जाता।'
              )}
            </span>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              setCapOffset(0);
              void loadCapacity(capQuery, 0);
            }}
            className="flex flex-wrap gap-2 items-center"
          >
            <input
              type="text"
              value={capQuery}
              onChange={(e) => setCapQuery(e.target.value)}
              placeholder={tr('Search hospital, ward/department, or bed category...', 'अस्पताल, वार्ड/विभाग या बेड श्रेणी खोजें...')}
              className="flex-1 min-w-[220px] h-9 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-xs"
            />
            <button
              type="submit"
              disabled={capLoading}
              className="h-9 px-3.5 rounded-xl bg-[#087E8B] hover:bg-[#066974] text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Search className="w-3.5 h-3.5" />
              <span>{capLoading ? tr('Loading...', 'लोड हो रहा है...') : tr('Search Archive', 'अभिलेख खोजें')}</span>
            </button>
          </form>

          <div className="overflow-x-auto border border-[#DCE6EE] dark:border-[#234B6E] rounded-xl">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#F4F7FA] dark:bg-[#0D2134] border-b border-[#DCE6EE] dark:border-[#234B6E] text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="py-2 px-3 font-semibold">{tr('Report Date', 'रिपोर्ट तिथि')}</th>
                  <th className="py-2 px-3 font-semibold">{tr('Hospital', 'अस्पताल')}</th>
                  <th className="py-2 px-3 font-semibold">{tr('Unit / Bed Category', 'इकाई / बेड श्रेणी')}</th>
                  <th className="py-2 px-3 font-semibold text-right">{tr('Total Beds', 'कुल बेड')}</th>
                  <th className="py-2 px-3 font-semibold text-right">{tr('Occupied', 'भरे बेड')}</th>
                  <th className="py-2 px-3 font-semibold text-right">{tr('Vacant (Hist.)', 'खाली (ऐतिहासिक)')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE6EE] dark:divide-[#234B6E]">
                {!capData || capData.records.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-4 px-3 text-center text-slate-500">
                      {capLoading ? tr('Loading historical capacity snapshots...', 'ऐतिहासिक क्षमता स्नैपशॉट लोड हो रहे हैं...') : tr('No capacity records match filter.', 'फ़िल्टर से मेल खाता कोई क्षमता रिकॉर्ड नहीं मिला।')}
                    </td>
                  </tr>
                ) : (
                  capData.records.map((rec) => (
                    <tr key={rec.id} className="hover:bg-[#F4F7FA]/60 dark:hover:bg-[#0D2134]">
                      <td className="py-2 px-3 font-mono tabular-nums whitespace-nowrap">{rec.reportDate}</td>
                      <td className="py-2 px-3 font-semibold text-[#102A43] dark:text-white">{rec.hospitalName}</td>
                      <td className="py-2 px-3 text-slate-600 dark:text-slate-300">
                        {[rec.departmentOrUnit, rec.bedCategory].filter(Boolean).join(' · ') || tr('Not reported', 'दर्ज नहीं')}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {fmtNum(rec.totalBeds ?? rec.totalAsReported, '', language)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {fmtNum(rec.occupiedBeds ?? rec.occupiedAsReported, '', language)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {fmtNum(rec.vacantBeds ?? rec.vacantAsReported, '', language)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>
              {capData?.totalMatchingRows != null
                ? `${tr('Total archive rows:', 'कुल अभिलेख पंक्तियाँ:')} ${capData.totalMatchingRows.toLocaleString(language === 'hi' ? 'hi-IN' : 'en-IN')}`
                : tr('Archive snapshot', 'अभिलेख स्नैपशॉट')}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={capLoading || capOffset === 0}
                onClick={() => {
                  const next = Math.max(0, capOffset - CAP_PAGE);
                  setCapOffset(next);
                  void loadCapacity(capQuery, next);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#DCE6EE] dark:border-[#234B6E] disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>{tr('Prev', 'पिछला')}</span>
              </button>
              <button
                type="button"
                disabled={capLoading || !capData || capData.records.length < CAP_PAGE}
                onClick={() => {
                  const next = capOffset + CAP_PAGE;
                  setCapOffset(next);
                  void loadCapacity(capQuery, next);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#DCE6EE] dark:border-[#234B6E] disabled:opacity-40"
              >
                <span>{tr('Next', 'अगला')}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sub-tab 5: ESRI India Geocoded Health Facilities (11,828 — Strictly Separate from hospital_directory) */}
      {subTab === 'external_facilities' && (
        <div className="space-y-4">
          <div className="p-3 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] text-xs text-slate-700 dark:text-slate-300 flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong>{tr('ESRI India Geocoded Health Points (11,828):', 'ESRI इंडिया जियोकोडेड स्वास्थ्य केंद्र (11,828):')}</strong>{' '}
              {tr(
                'Covers Odisha, Jammu & Kashmir, and Himachal Pradesh. Kept strictly separate from National Hospital Directory.',
                'ओडिशा, जम्मू-कश्मीर और हिमाचल प्रदेश को कवर करता है। राष्ट्रीय अस्पताल निर्देशिका से अलग रखा गया है।'
              )}{' '}
              <strong>{tr('Operational ICU/O₂/bed readiness: Not reported.', 'लाइव ICU/ऑक्सीजन/बेड तैयारी: दर्ज नहीं।')}</strong>
            </span>
            <EvidenceBadge status="Official-source directory" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
            <select
              aria-label={tr('Filter ESRI state', 'ESRI राज्य फ़िल्टर करें')}
              value={esriState}
              onChange={(e) => {
                setEsriState(e.target.value);
                setEsriOffset(0);
              }}
              className="px-3 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-xs font-semibold"
            >
              <option value="">{tr('All Covered States (3)', 'सभी कवर राज्य (3)')}</option>
              <option value="Odisha">Odisha</option>
              <option value="Jammu & Kashmir">Jammu &amp; Kashmir</option>
              <option value="Himachal Pradesh">Himachal Pradesh</option>
            </select>
            <input
              type="text"
              value={esriDistrict}
              onChange={(e) => setEsriDistrict(e.target.value)}
              placeholder={tr('District (e.g. Puri, Shimla)', 'जिला (उदा. पुरी, शिमला)')}
              className="px-3 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-xs"
            />
            <input
              type="text"
              value={esriType === 'all' ? '' : esriType}
              onChange={(e) => setEsriType(e.target.value || 'all')}
              placeholder={tr('Facility type (PHC, CHC, Clinic)', 'केंद्र प्रकार (PHC, CHC, क्लिनिक)')}
              className="px-3 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-xs"
            />
            <input
              type="text"
              value={esriQ}
              onChange={(e) => setEsriQ(e.target.value)}
              placeholder={tr('Search name, locality, address', 'नाम, क्षेत्र या पता खोजें')}
              className="px-3 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-xs"
            />
            <button
              type="button"
              onClick={() => {
                setEsriOffset(0);
                void loadEsriFacilities({
                  state: esriState,
                  district: esriDistrict,
                  type: esriType,
                  q: esriQ,
                  offset: 0,
                });
              }}
              className="px-3 py-2 rounded-xl bg-[#087E8B] hover:bg-[#066974] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
            >
              <Search className="w-3.5 h-3.5" />
              <span>{tr('Query ESRI Points', 'ESRI केंद्र खोजें')}</span>
            </button>
          </div>

          {esriLoading ? (
            <div className="p-4 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] text-xs text-slate-500">
              {tr('Querying paginated ESRI health facility directory…', 'ESRI स्वास्थ्य केंद्र निर्देशिका लोड हो रही है…')}
            </div>
          ) : esriData && !esriData.connected ? (
            <div className="p-4 rounded-xl bg-[#D94B4B]/10 border border-[#D94B4B]/30 text-xs text-[#D94B4B]">
              {esriData.error || tr('Unable to reach ESRI facilities endpoint.', 'ESRI स्वास्थ्य केंद्र डेटा उपलब्ध नहीं हो सका।')}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-[#DCE6EE] dark:border-[#234B6E]">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-[#F4F7FA] dark:bg-[#0D2134] text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="px-3 py-2 font-bold">{tr('Facility Name', 'केंद्र का नाम')}</th>
                    <th className="px-3 py-2 font-bold">{tr('Type', 'प्रकार')}</th>
                    <th className="px-3 py-2 font-bold">{tr('District / State', 'जिला / राज्य')}</th>
                    <th className="px-3 py-2 font-bold">{tr('Address / Pincode', 'पता / पिनकोड')}</th>
                    <th className="px-3 py-2 font-bold">{tr('Readiness', 'तैयारी स्थिति')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE6EE] dark:divide-[#234B6E]">
                  {(esriData?.records || []).length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-3 py-6 text-center text-slate-500">
                        {tr('No matching ESRI facility points found for this filter.', 'इस फ़िल्टर के लिए कोई मिलान ESRI केंद्र नहीं मिला।')}
                      </td>
                    </tr>
                  ) : (
                    (esriData?.records || []).map((rec) => (
                      <tr key={rec.externalId} className="hover:bg-[#F4F7FA]/60 dark:hover:bg-[#0D2134]/60">
                        <td className="px-3 py-2 font-semibold text-[#102A43] dark:text-white">
                          {rec.facilityName}
                        </td>
                        <td className="px-3 py-2 text-slate-600 dark:text-slate-300">
                          {rec.facilityType || tr('Health Facility', 'स्वास्थ्य केंद्र')}
                        </td>
                        <td className="px-3 py-2 text-slate-600 dark:text-slate-300">
                          {rec.district}, {rec.state}
                        </td>
                        <td className="px-3 py-2 text-slate-500 dark:text-slate-400">
                          {rec.address || rec.locality || tr('Address not listed', 'पता दर्ज नहीं')}
                          {rec.pincode ? ` · ${rec.pincode}` : ''}
                        </td>
                        <td className="px-3 py-2">
                          <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-[#173B57] text-slate-600 dark:text-slate-300 text-xs font-semibold">
                            {tr('Capacity Not Reported', 'क्षमता दर्ज नहीं')}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>
              {tr('Total matching:', 'कुल मिलान:')}{' '}
              {esriData?.totalMatchingRows?.toLocaleString(language === 'hi' ? 'hi-IN' : 'en-IN') ?? '—'} · {tr('Page offset', 'पृष्ठ ऑफ़सेट')} {esriOffset}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={esriLoading || esriOffset === 0}
                onClick={() => {
                  const next = Math.max(0, esriOffset - ESRI_PAGE);
                  setEsriOffset(next);
                  void loadEsriFacilities({
                    state: esriState,
                    district: esriDistrict,
                    type: esriType,
                    q: esriQ,
                    offset: next,
                  });
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#DCE6EE] dark:border-[#234B6E] disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>{tr('Prev', 'पिछला')}</span>
              </button>
              <button
                type="button"
                disabled={esriLoading || !esriData || esriData.records.length < ESRI_PAGE}
                onClick={() => {
                  const next = esriOffset + ESRI_PAGE;
                  setEsriOffset(next);
                  void loadEsriFacilities({
                    state: esriState,
                    district: esriDistrict,
                    type: esriType,
                    q: esriQ,
                    offset: next,
                  });
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#DCE6EE] dark:border-[#234B6E] disabled:opacity-40"
              >
                <span>{tr('Next', 'अगला')}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sub-tab 6: Live Official Hazards (USGS, NASA EONET, IMD) + Alert Archive */}
      {subTab === 'hazard_feed' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {/* Live USGS & NASA EONET */}
            <div className="rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#102A43] dark:text-white">
                  <Activity className="w-4 h-4 text-[#EA580C]" />
                  <span>{tr('Live USGS Earthquakes & NASA EONET (India Bbox)', 'लाइव USGS भूकंप एवं NASA EONET (भारत क्षेत्र)')}</span>
                </div>
                <EvidenceBadge status="Official source" />
              </div>
              {hazLoading && !liveHazardsBundle ? (
                <p className="text-xs text-slate-500">{tr('Fetching live USGS & NASA feeds…', 'लाइव USGS व NASA फ़ीड लोड हो रहे हैं…')}</p>
              ) : (liveHazardsBundle?.externalHazards || []).length === 0 ? (
                <p className="text-xs text-slate-500">
                  {tr(
                    'Zero active M2.5+ USGS earthquakes or open NASA EONET events currently inside India bounding box.',
                    'वर्तमान में भारत सीमा के भीतर कोई सक्रिय M2.5+ USGS भूकंप या NASA EONET घटना नहीं है।'
                  )}
                </p>
              ) : (
                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {liveHazardsBundle?.externalHazards.map((hz) => (
                    <div
                      key={hz.id}
                      className="p-2.5 rounded-lg bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E] space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs font-bold">
                        <span className="text-[#EA580C]">{hz.sourceLabel}</span>
                        <span className="text-slate-500 tabular-nums">{formatTimestamp(hz.observedAt, language)}</span>
                      </div>
                      <div className="text-xs font-bold text-[#102A43] dark:text-white">{hz.title}</div>
                      <div className="text-xs text-slate-600 dark:text-slate-300 flex items-center justify-between gap-2">
                        <span>{hz.hazardType} · {hz.severity}</span>
                        {hz.sourceUrl && (
                          <a
                            href={hz.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[#087E8B] font-semibold hover:underline"
                          >
                            <span>{tr('Source', 'स्रोत')}</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Synced live_hazard_observations & IMD status */}
            <div className="rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#102A43] dark:text-white">
                  <CloudRain className="w-4 h-4 text-[#087E8B]" />
                  <span>{tr('Synced Hazard Observations & IMD Warnings', 'सिंक किए गए खतरा अवलोकन एवं IMD चेतावनी')}</span>
                </div>
                <EvidenceBadge status="Source Verified" />
              </div>

              {(liveHazardsBundle?.imdWarnings || []).length > 0 ? (
                <div className="p-2 rounded-lg bg-white dark:bg-[#102A43] border border-[#F28C38]/40 text-xs">
                  <strong>{tr('IMD Warnings Active:', 'सक्रिय IMD चेतावनियाँ:')}</strong> {liveHazardsBundle?.imdWarnings.length}{' '}
                  {tr('district warning(s) loaded.', 'जिला चेतावनियाँ लोड हुईं।')}
                </div>
              ) : (
                <div className="p-2 rounded-lg bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E] text-xs text-slate-600 dark:text-slate-300">
                  <strong>{tr('IMD District Warnings API:', 'IMD जिला चेतावनी API:')}</strong>{' '}
                  {tr(
                    'Awaiting Credentials (NDMA SACHET IMD Nowcasts active).',
                    'प्रमाणीकरण प्रतीक्षित (NDMA SACHET IMD नाउकास्ट सक्रिय हैं)।'
                  )}
                </div>
              )}

              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {(obsData?.records || liveHazardsBundle?.supabaseLiveObservations || []).map((ob) => (
                  <div
                    key={String(ob.id)}
                    className="p-2.5 rounded-lg bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E] space-y-0.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs font-bold">
                      <span className="text-[#087E8B]">{ob.sourceCode} · {ob.hazardType || tr('Hazard', 'आपदा')}</span>
                      <span className="text-slate-500 tabular-nums">{formatTimestamp(ob.observedAt, language)}</span>
                    </div>
                    <div className="text-xs font-semibold text-[#102A43] dark:text-white">{ob.title}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {ob.location || ob.district || ob.state || 'India'} · {ob.severity || tr('Advisory', 'सलाह')}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Official Disaster Alert Archive */}
          <div className="space-y-2.5 pt-2 border-t border-[#DCE6EE] dark:border-[#234B6E]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-[#6366F1]" />
                <span className="text-xs font-bold text-[#102A43] dark:text-white">
                  {tr('Official Disaster Alert Archive', 'आधिकारिक आपदा चेतावनी अभिलेख')}
                </span>
                <EvidenceBadge status="Historical Reference" />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={archStateFilter}
                  onChange={(e) => setArchStateFilter(e.target.value)}
                  placeholder={tr('State / location', 'राज्य / स्थान')}
                  className="px-2.5 py-1.5 rounded-lg border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-xs"
                />
                <input
                  type="text"
                  value={archHazardFilter === 'all' ? '' : archHazardFilter}
                  onChange={(e) => setArchHazardFilter(e.target.value || 'all')}
                  placeholder={tr('Hazard (Rain, Heatwave…)', 'आपदा (वर्षा, लू…)')}
                  className="px-2.5 py-1.5 rounded-lg border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-xs"
                />
                <button
                  type="button"
                  onClick={() => {
                    setArchOffset(0);
                    void loadHazardsAndArchive(archStateFilter, archHazardFilter, 0);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#087E8B] text-white text-xs font-bold"
                >
                  {tr('Filter Archive', 'अभिलेख फ़िल्टर करें')}
                </button>
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-[#DCE6EE] dark:border-[#234B6E]">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-[#F4F7FA] dark:bg-[#0D2134] text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="px-3 py-2 font-bold">{tr('Hazard / Alert', 'आपदा / चेतावनी')}</th>
                    <th className="px-3 py-2 font-bold">{tr('Severity', 'गंभीरता')}</th>
                    <th className="px-3 py-2 font-bold">{tr('Location / State', 'स्थान / राज्य')}</th>
                    <th className="px-3 py-2 font-bold">{tr('Issued / Expires', 'जारी / समाप्ति')}</th>
                    <th className="px-3 py-2 font-bold">{tr('Source', 'स्रोत')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE6EE] dark:divide-[#234B6E]">
                  {(archiveData?.records || []).length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-3 py-5 text-center text-slate-500">
                        {tr('No archived official alerts match the current filter.', 'वर्तमान फ़िल्टर से मेल खाती कोई संग्रहीत आधिकारिक चेतावनी नहीं मिली।')}
                      </td>
                    </tr>
                  ) : (
                    (archiveData?.records || []).map((al) => (
                      <tr key={String(al.id)} className="hover:bg-[#F4F7FA]/60 dark:hover:bg-[#0D2134]/60">
                        <td className="px-3 py-2 font-semibold text-[#102A43] dark:text-white">
                          {al.hazardType || al.alertTitle}
                          {al.alertDescription && (
                            <div className="text-xs font-normal text-slate-500 line-clamp-1">
                              {al.alertDescription}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2 text-slate-600 dark:text-slate-300">{al.severity || tr('Not reported', 'दर्ज नहीं')}</td>
                        <td className="px-3 py-2 text-slate-600 dark:text-slate-300">
                          {al.location || al.district || al.state || 'India'}
                        </td>
                        <td className="px-3 py-2 text-slate-500 tabular-nums">
                          {formatTimestamp(al.issuedAt, language)}
                        </td>
                        <td className="px-3 py-2">
                          {al.sourceUrl ? (
                            <a
                              href={al.sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[#087E8B] font-semibold hover:underline"
                            >
                              {al.sourceCode}
                            </a>
                          ) : (
                            <span>{al.sourceCode}</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>
                {tr('Archived records matching:', 'मिलान संग्रहीत रिकॉर्ड:')}{' '}
                {archiveData?.totalMatchingRows?.toLocaleString(language === 'hi' ? 'hi-IN' : 'en-IN') ?? '—'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={hazLoading || archOffset === 0}
                  onClick={() => {
                    const next = Math.max(0, archOffset - ARCH_PAGE);
                    setArchOffset(next);
                    void loadHazardsAndArchive(archStateFilter, archHazardFilter, next);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#DCE6EE] dark:border-[#234B6E] disabled:opacity-40"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>{tr('Prev', 'पिछला')}</span>
                </button>
                <button
                  type="button"
                  disabled={hazLoading || !archiveData || archiveData.records.length < ARCH_PAGE}
                  onClick={() => {
                    const next = archOffset + ARCH_PAGE;
                    setArchOffset(next);
                    void loadHazardsAndArchive(archStateFilter, archHazardFilter, next);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#DCE6EE] dark:border-[#234B6E] disabled:opacity-40"
                >
                  <span>{tr('Next', 'अगला')}</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Optional Footer Link if Climate/Health Source URL exists */}
      {(districtContext?.climateRisk?.sourceUrl || districtContext?.healthInfrastructure?.sourceUrl) && (
        <div className="pt-2 border-t border-[#DCE6EE] dark:border-[#234B6E] flex flex-wrap gap-4 text-xs text-slate-500">
          {districtContext.climateRisk?.sourceUrl && (
            <a
              href={districtContext.climateRisk.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[#087E8B] hover:underline"
            >
              <span>{tr('Climate Risk Source', 'जलवायु जोखिम स्रोत')}</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
          {districtContext.healthInfrastructure?.sourceUrl && (
            <a
              href={districtContext.healthInfrastructure.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[#087E8B] hover:underline"
            >
              <span>{tr('Health Infrastructure Source', 'स्वास्थ्य अवसंरचना स्रोत')}</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      )}
    </div>
  );
};
