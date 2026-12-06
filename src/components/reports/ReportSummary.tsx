import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FileDown, MapPin, RefreshCw } from 'lucide-react';
import { exportSituationReportPdf } from '../../services/situationReportPdf';
import { fetchSituationReport } from '../../services/surakshaApi';
import { useLanguage } from '../../i18n/LanguageContext';
import { translateDisasterType } from '../../i18n/translations';
import type {
  AuthorisedFacilityDependency,
  CareClockAlert,
  CareClockRecord,
  FamilyLinkCase,
  IncidentContext,
  IndiaSourcesPayload,
  OperationalFacility,
  RescueRequest,
  RescueUnit,
  RoadDisruption,
  SituationReportPayload,
  SupportedLanguage,
  Top10PriorityItem,
  UserRole,
} from '../../types/suraksha';
import { DistrictDataReadiness } from '../ui/DistrictDataReadiness';
import { formatTimestamp } from '../ui/EvidenceBadge';
import { DashboardSkeleton, ErrorState } from '../ui/StateViews';
import { ReportExecutiveBriefSection } from './ReportExecutiveBriefSection';
import { ReportFamilyWelfareSection } from './ReportFamilyWelfareSection';
import { ReportHazardOutlookSection } from './ReportHazardOutlookSection';
import { ReportKpiStrip } from './ReportKpiStrip';
import { ReportRescueOpsSection } from './ReportRescueOpsSection';
import { ReportRoadImpactSection } from './ReportRoadImpactSection';

interface ReportSummaryProps {
  role: UserRole;
  language?: SupportedLanguage;
  activeIncident: IncidentContext | null;
  savedIncidents?: IncidentContext[];
  onSelectExistingIncident?: (inc: IncidentContext) => void;
  mapsAvailable?: boolean;
  quotaExhausted?: boolean;
  indiaSources: IndiaSourcesPayload | null;
  operationalFacilities?: OperationalFacility[];
  dependencies?: AuthorisedFacilityDependency[];
  careClockRecords?: CareClockRecord[];
  careClockAlerts?: CareClockAlert[];
  rescueRequests?: RescueRequest[];
  rescueUnits?: RescueUnit[];
  roadDisruptions?: RoadDisruption[];
  familyCases?: FamilyLinkCase[];
  top10?: Top10PriorityItem[];
  onRefresh: () => Promise<void>;
  onOpenAuthModal: () => void;
  onReportGenerated?: () => void;
}

export const ReportSummary: React.FC<ReportSummaryProps> = ({
  role,
  language: propLanguage,
  activeIncident,
  savedIncidents = [],
  onSelectExistingIncident,
  mapsAvailable = false,
  quotaExhausted = false,
  indiaSources = null,
  operationalFacilities = [],
  roadDisruptions = [],
  onRefresh,
  onOpenAuthModal,
  onReportGenerated,
}) => {
  const { language: ctxLanguage } = useLanguage();
  const language = ctxLanguage || propLanguage || 'en';
  const tr = (en: string, hi: string) => (language === 'hi' ? hi : en);

  const [selectedIncidentId, setSelectedIncidentId] = useState<string>(activeIncident?.id || '');
  const [report, setReport] = useState<SituationReportPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [mapFocus, setMapFocus] = useState<{ lat: number; lng: number; seq: number } | null>(null);

  useEffect(() => {
    setSelectedIncidentId(activeIncident?.id || '');
  }, [activeIncident?.id]);

  const loadReport = useCallback(
    async (opts?: { isManualRefresh?: boolean }) => {
      if (opts?.isManualRefresh) setRefreshing(true);
      else if (!report) setLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetchSituationReport({
          incidentId: selectedIncidentId || null,
          dateRange: 'all',
        });
        setReport(res.report);
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : tr('Unable to load Incident Situation Report.', 'घटना स्थिति रिपोर्ट लोड नहीं हो सकी।')
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedIncidentId, report]
  );

  useEffect(() => {
    void loadReport();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedIncidentId, role]);

  const incidentChoices = useMemo(() => {
    const map = new Map<string, { id: string; label: string }>();
    savedIncidents.forEach((inc) => {
      map.set(inc.id, {
        id: inc.id,
        label: `${inc.districtName}, ${inc.stateName} — ${translateDisasterType(language, inc.disasterType)}${
          inc.isTraining ? (language === 'hi' ? ' [अभ्यास]' : ' [Drill]') : ''
        }`,
      });
    });
    (report?.availableIncidents || []).forEach((inc) => {
      if (!map.has(inc.id)) {
        map.set(inc.id, {
          id: inc.id,
          label: `${inc.label}${inc.isTraining ? (language === 'hi' ? ' [अभ्यास]' : ' [Drill]') : ''}`,
        });
      }
    });
    return Array.from(map.values());
  }, [savedIncidents, report?.availableIncidents, language]);

  const handleIncidentChange = (id: string) => {
    setSelectedIncidentId(id);
    const found = savedIncidents.find((i) => i.id === id);
    if (found && onSelectExistingIncident) {
      onSelectExistingIncident(found);
    }
  };

  if (loading && !report) {
    return <DashboardSkeleton />;
  }

  return (
    <div className="space-y-4">
      {/* Compact Header */}
      <div className="suraksha-card px-5 py-3.5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="suraksha-page-title">
                {tr('Incident Situation Report', 'घटना स्थिति रिपोर्ट')}
              </h1>
              {report?.scope.severity && (
                <span className="px-2 py-0.5 rounded-md text-xs font-bold uppercase bg-[#D94B4B]/10 text-[#B91C1C] dark:text-[#FCA5A5]">
                  {report.scope.severity}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              <span className="inline-flex items-center gap-1 font-semibold text-[#087E8B] dark:text-[#12A6A0]">
                <MapPin className="w-3.5 h-3.5" />
                <span>
                  {report?.scope.locationLabel ||
                    activeIncident?.locationName ||
                    tr('India Operational Scope', 'भारत परिचालन क्षेत्र')}
                </span>
              </span>
              {report?.scope.disasterType && (
                <>
                  <span>·</span>
                  <span>{translateDisasterType(language, report.scope.disasterType)}</span>
                </>
              )}
              {report?.scope.createdAt && (
                <>
                  <span>·</span>
                  <span className="tabular-nums">
                    {tr('Started', 'प्रारंभ:')} {formatTimestamp(report.scope.createdAt, language)}
                  </span>
                </>
              )}
              {report?.generatedAt && (
                <>
                  <span>·</span>
                  <span className="tabular-nums">
                    {tr('Updated', 'अद्यतन:')} {formatTimestamp(report.generatedAt, language)}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 suraksha-no-print shrink-0">
            {incidentChoices.length > 1 && (
              <select
                value={selectedIncidentId}
                onChange={(e) => handleIncidentChange(e.target.value)}
                aria-label={tr('Select active incident', 'सक्रिय घटना चुनें')}
                className="h-9 px-2.5 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-xs font-semibold text-[#102A43] dark:text-white max-w-[230px]"
              >
                {incidentChoices.map((inc) => (
                  <option key={inc.id} value={inc.id}>
                    {inc.label}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={async () => {
                await Promise.all([onRefresh(), loadReport({ isManualRefresh: true })]);
              }}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-xs font-semibold text-[#102A43] dark:text-slate-200 hover:border-[#087E8B] transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-[#087E8B]' : ''}`} />
              <span>{refreshing ? tr('Refreshing', 'ताज़ा हो रहा है') : tr('Refresh Report', 'रिपोर्ट ताज़ा करें')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (!report) return;
                exportSituationReportPdf(report);
                onReportGenerated?.();
              }}
              disabled={!report}
              className="suraksha-gradient-pill inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-xl text-xs font-semibold hover:opacity-95 transition-opacity disabled:opacity-50 cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>{tr('Export PDF', 'PDF निर्यात करें')}</span>
            </button>
          </div>
        </div>
      </div>

      {errorMsg && (
        <ErrorState
          title={tr('Situation Report Sync Notice', 'स्थिति रिपोर्ट सिंक सूचना')}
          message={errorMsg}
          onRetry={() => void loadReport({ isManualRefresh: true })}
        />
      )}

      {report && (
        <>
          {/* Row 1: Short Plain-Language Incident Summary First */}
          <ReportExecutiveBriefSection
            kpis={report.kpis}
            brief={report.brief}
            riskBasis={report.hazardOutlook.flood.riskStatus}
          />

          {/* Row 2: Four Compact Visual Indicators */}
          <ReportKpiStrip
            kpis={report.kpis}
            floodRiskLabel={report.hazardOutlook.flood.riskStatus.label}
          />

          {/* Honest District Data Readiness Strip */}
          <DistrictDataReadiness
            compact
            scopeLabel={report.scope.locationLabel}
            facilities={operationalFacilities}
            roadDisruptions={
              roadDisruptions.length > 0 ? roadDisruptions : report.roadImpact.disruptions || []
            }
            indiaSources={indiaSources}
          />

          {/* Row 3: Road Blockage Situation & Incident Map */}
          <ReportRoadImpactSection
            roadImpact={report.roadImpact}
            scope={report.scope}
            rescueRequests={report.rescueOperations.requests}
            activeGpsUnits={report.rescueOperations.activeGpsUnits}
            focusCoords={mapFocus}
            mapsAvailable={mapsAvailable}
            quotaExhausted={quotaExhausted}
          />

          {/* Row 4: Rescue Operations + Family Safety & Assistance */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <ReportRescueOpsSection
              rescueOperations={report.rescueOperations}
              kpis={report.kpis.rescueProgress}
              onLocateCoords={(lat, lng) => setMapFocus({ lat, lng, seq: Date.now() })}
              onOpenAuthModal={onOpenAuthModal}
            />
            <ReportFamilyWelfareSection
              familyWelfare={report.familyWelfare}
              kpis={report.kpis.familyLink}
              onOpenAuthModal={onOpenAuthModal}
            />
          </div>

          {/* Row 5: Official Hazard Outlook */}
          <ReportHazardOutlookSection
            hazardOutlook={report.hazardOutlook}
            scopeLabel={report.scope.locationLabel}
          />
        </>
      )}
    </div>
  );
};

