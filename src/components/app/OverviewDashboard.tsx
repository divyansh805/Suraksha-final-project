import React, { useMemo } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Building2,
  ClipboardCheck,
  Clock,
  Download,
  ExternalLink,
  HeartHandshake,
  MapPin,
  PhoneCall,
  Radio,
  Search,
  ShieldAlert,
  Siren,
  Truck,
} from 'lucide-react';
import { formatLocalizedNumber, t, translateCareCategory, translateDisasterType, translateRole } from '../../i18n/translations';
import { exportShiftHandoverPdf } from '../../services/handoverPdf';
import { fetchShiftHandoverReport } from '../../services/surakshaApi';
import type {
  AuthorisedFacilityDependency,
  CareClockAlert,
  CareClockRecord,
  CreateIncidentInput,
  DiscoveredPlaceFacility,
  FamilyLinkCase,
  IncidentContext,
  IndiaSourcesPayload,
  NavSectionId,
  OperationalFacility,
  RescueRequest,
  RescueUnit,
  RoadDisruption,
  StaffUser,
  SupportedLanguage,
  Top10PriorityItem,
  UserRole,
} from '../../types/suraksha';
import { getEnglishAlertSummary } from '../../utils/alertText';
import { getFacilityCapacityFreshness } from '../../utils/capacityReadiness';
import { LocationSelectorBar } from '../incident/LocationSelectorBar';
import { GoogleSurakshaMap } from '../map/GoogleSurakshaMap';
import { EvidenceBadge, formatTimestamp } from '../ui/EvidenceBadge';
import { Top10PriorityPanel } from './Top10PriorityPanel';

export interface OverviewDashboardProps {
  language: SupportedLanguage;
  role: UserRole;
  activeIncident: IncidentContext | null;
  savedIncidents: IncidentContext[];
  indiaSources: IndiaSourcesPayload | null;
  operationalFacilities: OperationalFacility[];
  discoveredPlaces: DiscoveredPlaceFacility[];
  onDiscoveredPlacesChange: (places: DiscoveredPlaceFacility[]) => void;
  dependencies: AuthorisedFacilityDependency[];
  careClockRecords: CareClockRecord[];
  careClockAlerts: CareClockAlert[];
  rescueRequests: RescueRequest[];
  rescueUnits: RescueUnit[];
  familyCases: FamilyLinkCase[];
  top10: Top10PriorityItem[];
  mapsAvailable: boolean;
  quotaExhausted: boolean;
  onSelectExistingIncident: (inc: IncidentContext) => void;
  onAnalyseLocation: (input: CreateIncidentInput) => Promise<void>;
  onNavigate: (sec: NavSectionId) => void;
  onRefresh: () => Promise<void>;
  onOpenHelplines: () => void;
  currentUser?: StaffUser | null;
  roadDisruptions?: RoadDisruption[];
  incomingReferrals?: RescueRequest[];
  onUpdateHospitalStatus?: () => void;
  onOpenCommandCenter?: () => void;
  onQuickAction?: (action: 'get_help' | 'track_request' | 'find_family') => void;
}

function normalizeText(value?: string | null): string {
  return String(value || '').trim().toLowerCase();
}

export const OverviewDashboard: React.FC<OverviewDashboardProps> = ({
  language,
  role,
  activeIncident,
  savedIncidents,
  indiaSources,
  operationalFacilities,
  discoveredPlaces,
  onDiscoveredPlacesChange,
  dependencies,
  careClockRecords,
  careClockAlerts,
  rescueRequests,
  rescueUnits,
  top10,
  mapsAvailable,
  quotaExhausted,
  onSelectExistingIncident,
  onAnalyseLocation,
  onNavigate,
  onRefresh,
  onOpenHelplines,
  currentUser = null,
  roadDisruptions = [],
  incomingReferrals,
  onUpdateHospitalStatus,
  onOpenCommandCenter,
  onQuickAction,
}) => {
  const isHi = language === 'hi';
  const tr = (en: string, hi: string) => (isHi ? hi : en);

  const isCitizen = role === 'citizen';
  const isHospitalView = role === 'hospital_staff' || role === 'hospital_incharge';

  const matchedAlerts = useMemo(() => {
    if (!indiaSources) return [];
    return indiaSources.matchedIncidentAlerts.length > 0
      ? indiaSources.matchedIncidentAlerts
      : indiaSources.sachetAlerts || [];
  }, [indiaSources]);

  const matchedHospital = useMemo(() => {
    if (currentUser?.hospitalFacilityId) {
      const byId = operationalFacilities.find((f) => f.id === currentUser.hospitalFacilityId);
      if (byId) return byId;
    }
    const org = normalizeText(currentUser?.organization);
    if (org) {
      const byOrg = operationalFacilities.find((f) => {
        const fn = normalizeText(f.name);
        return fn === org || (org.length >= 5 && (fn.includes(org) || org.includes(fn)));
      });
      if (byOrg) return byOrg;
    }
    return operationalFacilities.find((f) => !f.id.startsWith('supabase-')) || operationalFacilities[0] || null;
  }, [currentUser, operationalFacilities]);

  const hospitalName =
    matchedHospital?.name ||
    currentUser?.organization ||
    (activeIncident ? `${activeIncident.districtName} Referral Hospital` : tr('Assigned Hospital', 'नियुक्त अस्पताल'));

  const hospitalFreshness = matchedHospital ? getFacilityCapacityFreshness(matchedHospital) : 'not_reported';

  const capacityRows = useMemo(() => {
    const unknownLabel = tr('Unknown', 'अज्ञात');
    return [
      {
        label: tr('ICU Beds Available', 'उपलब्ध ICU बेड'),
        value:
          matchedHospital && matchedHospital.icuBedsAvailable !== null
            ? `${matchedHospital.icuBedsAvailable}${matchedHospital.icuBedsTotal !== null ? ` / ${matchedHospital.icuBedsTotal}` : ''}`
            : unknownLabel,
        isUnknown: !matchedHospital || matchedHospital.icuBedsAvailable === null,
      },
      {
        label: tr('Ventilators Available', 'उपलब्ध वेंटिलेटर'),
        value:
          matchedHospital && matchedHospital.ventilatorsAvailable != null
            ? String(matchedHospital.ventilatorsAvailable)
            : unknownLabel,
        isUnknown: !matchedHospital || matchedHospital.ventilatorsAvailable == null,
      },
      {
        label: tr('Dialysis Stations', 'डायलिसिस स्टेशन'),
        value:
          matchedHospital && matchedHospital.dialysisStations !== null
            ? String(matchedHospital.dialysisStations)
            : unknownLabel,
        isUnknown: !matchedHospital || matchedHospital.dialysisStations === null,
      },
      {
        label: tr('Oxygen Reserve (hrs)', 'ऑक्सीजन भंडार (घंटे)'),
        value:
          matchedHospital && matchedHospital.oxygenAvailableHours !== null
            ? `${matchedHospital.oxygenAvailableHours}h`
            : unknownLabel,
        isUnknown: !matchedHospital || matchedHospital.oxygenAvailableHours === null,
      },
      {
        label: tr('Backup Power (hrs)', 'बैकअप बिजली (घंटे)'),
        value:
          matchedHospital && matchedHospital.backupPowerHours !== null
            ? `${matchedHospital.backupPowerHours}h`
            : unknownLabel,
        isUnknown: !matchedHospital || matchedHospital.backupPowerHours === null,
      },
    ];
  }, [matchedHospital, isHi]);

  const hospitalActivePatients = useMemo(
    () => careClockRecords.filter((r) => r.status !== 'completed'),
    [careClockRecords]
  );

  const openTransfersList = useMemo(() => {
    if (incomingReferrals) return incomingReferrals;
    return rescueRequests.filter(
      (r) =>
        ['submitted', 'verified', 'unit_assigned', 'dispatched', 'en_route', 'on_scene'].includes(r.status) &&
        (r.category === 'Oxygen / dialysis urgent' ||
          (matchedHospital !== null &&
            (r.targetFacilityId === matchedHospital.id ||
              normalizeText(r.targetFacilityName) === normalizeText(matchedHospital.name))))
    );
  }, [incomingReferrals, rescueRequests, matchedHospital]);

  const hospitalAreaDisruptions = useMemo(() => {
    const dist = normalizeText(matchedHospital?.districtName || currentUser?.districtName || activeIncident?.districtName);
    const localRoads = roadDisruptions.filter(
      (rd) => rd.verificationStatus !== 'Reopened' && (!dist || normalizeText(rd.districtName) === dist)
    );
    const localDeps = dependencies.filter(
      (d) =>
        d.status !== 'verified_nominal' &&
        (!matchedHospital ||
          d.facilityId === matchedHospital.id ||
          normalizeText(d.facilityName) === normalizeText(matchedHospital.name))
    );
    return matchedAlerts.length + localRoads.length + localDeps.length;
  }, [matchedAlerts.length, roadDisruptions, dependencies, matchedHospital, currentUser, activeIncident]);

  const recentActivity = useMemo(() => {
    const entries: Array<{ id: string; title: string; meta: string; timestamp: string }> = [];
    for (const rec of careClockRecords) {
      for (const aud of rec.auditHistory || []) {
        entries.push({
          id: aud.id,
          title: `${rec.maskedPatientRef} · ${aud.action}`,
          meta: aud.actorName,
          timestamp: aud.timestamp,
        });
      }
    }
    if (matchedHospital?.updatedAt) {
      entries.push({
        id: `fac-${matchedHospital.id}`,
        title: tr(
          `Hospital capacity status: ${matchedHospital.operationalStatus}`,
          `अस्पताल क्षमता स्थिति: ${matchedHospital.operationalStatus}`
        ),
        meta: matchedHospital.verifiedByName || hospitalName,
        timestamp: matchedHospital.updatedAt,
      });
    }
    return entries
      .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))
      .slice(0, 6);
  }, [careClockRecords, matchedHospital, hospitalName, isHi]);

  const handleQuickPdf = async () => {
    const res = await fetchShiftHandoverReport(activeIncident?.id ?? null);
    exportShiftHandoverPdf(res.report);
  };

  // ---------- 1. CITIZEN OVERVIEW ----------
  if (isCitizen) {
    return (
      <div className="space-y-5">
        {/* Visible 112 / 108 Emergency Helpline Strip */}
        <div className="p-4 rounded-2xl bg-[#D94B4B]/10 border border-[#D94B4B]/35 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-2.5 text-xs sm:text-sm font-semibold text-[#B91C1C] dark:text-[#FCA5A5]">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0" />
            <span>{t(language, 'helplineWarning')}</span>
          </div>
          <button
            type="button"
            onClick={onOpenHelplines}
            className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#D94B4B] hover:bg-[#B91C1C] text-white text-xs sm:text-sm font-bold shrink-0 transition-colors cursor-pointer"
          >
            <PhoneCall className="w-4 h-4" />
            <span>112 / 108 / 1078</span>
          </button>
        </div>

        {/* Selected Incident / Location Context or Helpful Empty State */}
        <div className="rounded-2xl bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#087E8B]/12 text-[#087E8B] dark:text-[#12A6A0] flex items-center justify-center shrink-0">
                <MapPin className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-[#087E8B] dark:text-[#12A6A0]">
                  {tr('Citizen Emergency Assistance', 'नागरिक आपातकालीन सहायता')}
                </div>
                {activeIncident ? (
                  <>
                    <h2 className="text-base sm:text-lg font-bold text-[#102A43] dark:text-white">
                      {activeIncident.districtName}, {activeIncident.stateName}
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                      {activeIncident.locationName} · {translateDisasterType(language, activeIncident.disasterType)} ({formatLocalizedNumber(activeIncident.radiusKm, language)} {tr('km radius', 'किमी दायरा')})
                    </p>
                  </>
                ) : (
                  <>
                    <h2 className="text-base sm:text-lg font-bold text-[#102A43] dark:text-white">
                      {tr('Select your district or share GPS to view local hospitals & warnings', 'नजदीकी अस्पताल और चेतावनियाँ देखने के लिए अपना जिला चुनें या GPS साझा करें')}
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                      {tr('You can still submit a rescue request or search for family immediately below even before selecting a zone.', 'क्षेत्र चुने बिना भी आप नीचे तुरंत सहायता अनुरोध भेज सकते हैं या परिवार खोज सकते हैं।')}
                    </p>
                  </>
                )}
              </div>
            </div>
          </div>

          <LocationSelectorBar
            language={language}
            activeIncident={activeIncident}
            savedIncidents={savedIncidents}
            mapsAvailable={mapsAvailable}
            onSelectExistingIncident={onSelectExistingIncident}
            onAnalyseLocation={onAnalyseLocation}
            compact
          />
        </div>

        {/* ONLY 3 Prominent Citizen Actions */}
        <section aria-label={tr('Citizen Actions', 'नागरिक प्रमुख विकल्प')}>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <button
              type="button"
              onClick={() => (onQuickAction ? onQuickAction('get_help') : onNavigate('rescuetrack'))}
              className="min-h-[124px] p-5 rounded-2xl bg-[#D94B4B] hover:bg-[#B91C1C] text-white text-left flex flex-col justify-between gap-3 shadow-sm transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center">
                  <Siren className="w-5 h-5" />
                </span>
                <ArrowRight className="w-5 h-5 opacity-90" />
              </div>
              <div>
                <div className="text-base font-extrabold">
                  {tr('Get Emergency Help', 'तत्काल आपात सहायता लें')}
                </div>
                <div className="text-xs text-white/90 mt-1">
                  {tr('Submit a 30-second medical or evacuation request. Works offline on this device.', '30 सेकंड में चिकित्सा या बचाव अनुरोध भेजें। नेटवर्क न होने पर भी सुरक्षित।')}
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => (onQuickAction ? onQuickAction('track_request') : onNavigate('rescuetrack'))}
              className="min-h-[124px] p-5 rounded-2xl bg-[#102A43] hover:bg-[#173B57] text-white text-left flex flex-col justify-between gap-3 shadow-sm transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center">
                  <Search className="w-5 h-5" />
                </span>
                <ArrowRight className="w-5 h-5 opacity-90" />
              </div>
              <div>
                <div className="text-base font-extrabold">
                  {tr('Track My Request', 'मेरा अनुरोध ट्रैक करें')}
                </div>
                <div className="text-xs text-slate-200 mt-1">
                  {tr('Check live dispatch & ambulance status using your Reference ID + Claim Code.', 'अपने रेफरेंस ID और क्लेम कोड से डिस्पैच की स्थिति देखें।')}
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => (onQuickAction ? onQuickAction('find_family') : onNavigate('familylink'))}
              className="min-h-[124px] p-5 rounded-2xl bg-[#26966F] hover:bg-[#1E7A5A] text-white text-left flex flex-col justify-between gap-3 shadow-sm transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center">
                  <HeartHandshake className="w-5 h-5" />
                </span>
                <ArrowRight className="w-5 h-5 opacity-90" />
              </div>
              <div>
                <div className="text-base font-extrabold">
                  {tr('Find My Family', 'मेरा परिवार खोजें')}
                </div>
                <div className="text-xs text-white/90 mt-1">
                  {tr('Mark "I Am Safe" or search for separated loved ones with privacy protection.', '"मैं सुरक्षित हूँ" दर्ज करें या गोपनीयता सुरक्षा के साथ परिवार खोजें।')}
                </div>
              </div>
            </button>
          </div>
        </section>

        {/* Simple Local Context: Nearby Map + Official SACHET Public Bulletins */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7">
            <GoogleSurakshaMap
              activeIncident={activeIncident}
              sachetAlerts={indiaSources?.sachetAlerts || []}
              operationalFacilities={operationalFacilities}
              discoveredPlaces={discoveredPlaces}
              onDiscoveredPlacesChange={onDiscoveredPlacesChange}
              rescueRequests={[]}
              rescueUnits={[]}
              role="citizen"
              heightClass="h-[340px]"
              quotaExhausted={quotaExhausted}
              mapsKeyConfigured={mapsAvailable}
            />
          </div>

          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-2xl bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E] p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#102A43] dark:text-white flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-[#F28C38]" />
                  <span>{tr('Official NDMA SACHET Warnings', 'आधिकारिक NDMA SACHET चेतावनियाँ')}</span>
                </h3>
                <EvidenceBadge status={indiaSources?.staleSnapshotNotice ? 'Stale' : 'Official source'} />
              </div>

              {matchedAlerts.length === 0 ? (
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {tr(
                    'No active public CAP weather/disaster warnings matched this zone right now.',
                    'इस क्षेत्र के लिए अभी कोई सक्रिय सार्वजनिक चेतावनी दर्ज नहीं है।'
                  )}
                </p>
              ) : (
                <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
                  {matchedAlerts.slice(0, 4).map((al) => {
                    const normalized = getEnglishAlertSummary(al, language);
                    return (
                      <div
                        key={al.identifier}
                        className="p-3 rounded-xl border border-slate-200 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-bold text-[#102A43] dark:text-white">
                            {normalized.disasterType} ({al.severity})
                          </span>
                          <span className="font-semibold text-[#087E8B]">{normalized.alertSource}</span>
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          {normalized.summary}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="rounded-2xl bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E] p-4 flex items-start gap-3">
              <Building2 className="w-5 h-5 text-[#087E8B] shrink-0 mt-0.5" />
              <p className="text-xs text-slate-600 dark:text-slate-300">{t(language, 'unverifiedWarning')}</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ---------- 2. HOSPITAL STAFF / IN-CHARGE OVERVIEW ("MY SHIFT") ----------
  if (isHospitalView) {
    const missingOrStaleCount =
      hospitalFreshness === 'fresh'
        ? capacityRows.filter((r) => r.isUnknown).length
        : capacityRows.length;

    return (
      <div className="space-y-6">
        {/* My Shift Header Card */}
        <section className="rounded-2xl bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E] p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#087E8B] dark:text-[#12A6A0]">
                <span>{tr('My Shift', 'मेरी शिफ्ट')}</span>
                <span>·</span>
                <span>{translateRole(language, role)}</span>
                {matchedHospital?.updatedAt && (
                  <>
                    <span>·</span>
                    <span className="font-medium normal-case text-slate-500 dark:text-slate-300">
                      {tr('Last update:', 'अंतिम अपडेट:')} {formatTimestamp(matchedHospital.updatedAt, language)}
                    </span>
                  </>
                )}
              </div>
              <h2 className="text-xl sm:text-2xl font-bold text-[#102A43] dark:text-white truncate">
                {hospitalName}
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                {tr(
                  'Keep time-critical treatment deadlines updated, report honest oxygen/ICU capacity, and coordinate safe patient transfers.',
                  'गंभीर उपचार समयसीमाएँ अद्यतन रखें, ऑक्सीजन/ICU क्षमता की सही स्थिति दर्ज करें और सुरक्षित रोगी स्थानांतरण समन्वय करें।'
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => (onUpdateHospitalStatus ? onUpdateHospitalStatus() : onNavigate('careclock'))}
                className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#087E8B] hover:bg-[#066974] text-white text-xs sm:text-sm font-bold transition-colors cursor-pointer"
              >
                <ClipboardCheck className="w-4 h-4" />
                <span>{tr('Update Hospital Status', 'अस्पताल स्थिति अपडेट करें')}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleQuickPdf()}
                className="min-h-[44px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-[#102A43] dark:text-white text-xs font-bold hover:border-[#087E8B] transition-colors cursor-pointer"
              >
                <Download className="w-4 h-4 text-[#087E8B]" />
                <span>{t(language, 'shiftHandoverPdf')}</span>
              </button>
            </div>
          </div>
        </section>

        {/* 4 Compact Hospital Indicators */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 rounded-2xl bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E]">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {tr('Patients at risk', 'जोखिमग्रस्त रोगी')}
            </div>
            <div className="text-2xl font-bold text-[#D94B4B] tabular-nums mt-1">
              {formatLocalizedNumber(careClockAlerts.length, language)}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {tr(
                `${careClockAlerts.filter((a) => a.urgencyBand === 'RED').length} critical (<2h / overdue)`,
                `${careClockAlerts.filter((a) => a.urgencyBand === 'RED').length} अति गंभीर (<2 घंटे)`
              )}
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E]">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {tr('Hospital resources to report', 'रिपोर्ट किए जाने वाले संसाधन')}
            </div>
            <div className="text-2xl font-bold text-[#F28C38] tabular-nums mt-1">
              {formatLocalizedNumber(missingOrStaleCount, language)}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {hospitalFreshness === 'stale'
                ? tr('Stale (>6h since verification)', 'पुराना डेटा (>6 घंटे से असत्यापित)')
                : hospitalFreshness === 'not_reported'
                  ? tr('All capacity fields currently Unknown', 'क्षमता विवरण अभी अज्ञात हैं')
                  : missingOrStaleCount === 0
                    ? tr('Verified within 6 hours', '6 घंटे के भीतर सत्यापित')
                    : tr('Unreported resource fields remaining', 'अदर्ज संसाधन फ़ील्ड शेष')}
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E]">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {tr('Open transfers', 'सक्रिय स्थानांतरण')}
            </div>
            <div className="text-2xl font-bold text-[#087E8B] dark:text-[#12A6A0] tabular-nums mt-1">
              {formatLocalizedNumber(openTransfersList.length, language)}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {tr('Active coordinated ambulance referrals', 'सक्रिय समन्वित एम्बुलेंस रेफरल')}
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E]">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {tr("Alerts in the hospital's area", 'अस्पताल क्षेत्र के अलर्ट')}
            </div>
            <div className="text-2xl font-bold text-[#102A43] dark:text-white tabular-nums mt-1">
              {formatLocalizedNumber(hospitalAreaDisruptions, language)}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {tr('SACHET, feeder & corridor disruptions', 'SACHET, सप्लाई व सड़क अवरोध')}
            </div>
          </div>
        </section>

        {/* Main Hospital Shift Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: CareClock Priority Queue + Patients Requiring Attention */}
          <div className="lg:col-span-7 space-y-5">
            <div className="rounded-2xl bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#102A43] dark:text-white flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#D94B4B]" />
                  <span>{tr('CareClock Priority Queue', 'CareClock प्राथमिकता कतार')}</span>
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigate('careclock')}
                  className="text-xs font-bold text-[#087E8B] dark:text-[#12A6A0] hover:underline cursor-pointer"
                >
                  {tr('Open Full CareClock', 'पूर्ण CareClock खोलें')}
                </button>
              </div>

              {careClockAlerts.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
                  {tr(
                    'No patients currently flagged inside the 24-hour CareClock risk window.',
                    'वर्तमान में 24 घंटे की CareClock जोखिम समयसीमा में कोई रोगी चिह्नित नहीं है।'
                  )}
                </p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-[#234B6E] border border-slate-200 dark:border-[#234B6E] rounded-xl">
                  {careClockAlerts.slice(0, 6).map((al) => {
                    const badgeClass =
                      al.urgencyBand === 'RED'
                        ? 'bg-[#D94B4B]/12 text-[#D94B4B]'
                        : al.urgencyBand === 'ORANGE'
                          ? 'bg-[#F28C38]/15 text-[#C2410C] dark:text-[#FDBA74]'
                          : 'bg-amber-500/15 text-amber-700 dark:text-amber-300';
                    return (
                      <div key={al.id} className="p-3.5 flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-[#102A43] dark:text-white truncate">
                            {al.maskedPatientRef} · {translateCareCategory(language, al.careCategory)}
                          </div>
                          <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                            {al.triggerReasons[0] || al.facilityName}
                          </div>
                        </div>
                        <span className={`px-2.5 py-1 rounded-lg text-xs font-extrabold tabular-nums ${badgeClass}`}>
                          {al.urgencyBand} · {al.isOverdue ? tr('OVERDUE', 'समय समाप्त') : `${al.hoursRemaining}h`}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Patients requiring attention — rendered ONLY when actual patient records exist */}
            {hospitalActivePatients.length > 0 && (
              <div className="rounded-2xl bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E] p-5 space-y-3">
                <h3 className="text-sm font-bold text-[#102A43] dark:text-white">
                  {tr(
                    `Patients requiring attention (${hospitalActivePatients.length})`,
                    `ध्यान देने योग्य रोगी (${hospitalActivePatients.length})`
                  )}
                </h3>
                <div className="space-y-2">
                  {hospitalActivePatients.slice(0, 5).map((rec) => (
                    <div
                      key={rec.id}
                      className="p-3 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-slate-200 dark:border-[#234B6E] flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#102A43] dark:text-white truncate">
                          {rec.maskedPatientRef} · {translateCareCategory(language, rec.careCategory)}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {rec.clinicianNotes || rec.facilityName}
                        </div>
                      </div>
                      <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 shrink-0">
                        {formatTimestamp(rec.dueAt, language)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right: Pending Hospital Updates (Unknown kept strictly Unknown) + Recent Operational Activity */}
          <div className="lg:col-span-5 space-y-5">
            <div className="rounded-2xl bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#102A43] dark:text-white flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-[#087E8B]" />
                  <span>{tr('Pending Hospital Updates', 'लंबित अस्पताल क्षमता अपडेट')}</span>
                </h3>
                <EvidenceBadge
                  status={
                    hospitalFreshness === 'fresh'
                      ? 'Verified'
                      : hospitalFreshness === 'stale'
                        ? 'Stale'
                        : 'Not reported'
                  }
                />
              </div>

              <div className="divide-y divide-slate-200 dark:divide-[#234B6E] border border-slate-200 dark:border-[#234B6E] rounded-xl">
                {capacityRows.map((row) => (
                  <div key={row.label} className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs sm:text-sm">
                    <span className="text-slate-600 dark:text-slate-300">{row.label}</span>
                    <span
                      className={`font-bold tabular-nums ${
                        row.isUnknown ? 'text-slate-500 dark:text-slate-400' : 'text-[#102A43] dark:text-white'
                      }`}
                    >
                      {row.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E] p-5 space-y-3">
              <h3 className="text-sm font-bold text-[#102A43] dark:text-white flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#26966F]" />
                <span>{tr('Recent Operational Activity', 'हालिया परिचालन गतिविधि')}</span>
              </h3>
              {recentActivity.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {tr('No shift updates logged yet in this session.', 'इस सत्र में अभी कोई शिफ्ट गतिविधि दर्ज नहीं हुई है।')}
                </p>
              ) : (
                <div className="space-y-2">
                  {recentActivity.map((item) => (
                    <div
                      key={item.id}
                      className="p-2.5 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-slate-200 dark:border-[#234B6E] flex items-start justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-[#102A43] dark:text-white truncate">{item.title}</div>
                        <div className="text-slate-500 dark:text-slate-400 truncate">{item.meta}</div>
                      </div>
                      <span className="text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                        {formatTimestamp(item.timestamp, language)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ---------- 3. COORDINATOR / RESCUE ADMIN OVERVIEW ----------
  const openRescueRequests = rescueRequests.filter((r) =>
    ['submitted', 'verified', 'unit_assigned', 'dispatched', 'en_route', 'on_scene'].includes(r.status)
  );
  const unassignedCriticalRequests = openRescueRequests.filter(
    (r) => r.urgency === 'critical' && !r.assignedUnitId
  );
  const blockedOrDisruptedRoads = roadDisruptions.filter((rd) => rd.verificationStatus !== 'Reopened');
  const facilityAccessConcerns =
    operationalFacilities.filter(
      (f) =>
        !f.id.startsWith('supabase-') &&
        (f.operationalStatus === 'offline' ||
          f.operationalStatus === 'constrained' ||
          getFacilityCapacityFreshness(f) === 'stale')
    ).length +
    blockedOrDisruptedRoads.length +
    dependencies.filter((d) => d.status !== 'verified_nominal').length;

  return (
    <div className="space-y-6">
      {/* Location-First Pan-India Selector */}
      <LocationSelectorBar
        language={language}
        activeIncident={activeIncident}
        savedIncidents={savedIncidents}
        mapsAvailable={mapsAvailable}
        onSelectExistingIncident={onSelectExistingIncident}
        onAnalyseLocation={onAnalyseLocation}
      />

      {/* Explicit 112 / 108 Warning Strip + Open Command Center CTA */}
      <div className="p-3.5 rounded-2xl bg-[#D94B4B]/10 border border-[#D94B4B]/30 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#D94B4B]">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{t(language, 'helplineWarning')}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => (onOpenCommandCenter ? onOpenCommandCenter() : onNavigate('rescuetrack'))}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#087E8B] hover:bg-[#066974] text-white text-xs font-bold transition-colors cursor-pointer"
          >
            <Radio className="w-3.5 h-3.5" />
            <span>{tr('Open Command Center', 'कमांड सेंटर खोलें')}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onOpenHelplines}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#D94B4B] text-white text-xs font-bold cursor-pointer"
          >
            <PhoneCall className="w-3.5 h-3.5" />
            <span>112 / 108</span>
          </button>
          <button
            type="button"
            onClick={() => void handleQuickPdf()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#102A43] dark:bg-[#173B57] text-white text-xs font-bold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{t(language, 'shiftHandoverPdf')}</span>
          </button>
        </div>
      </div>

      {/* Focused 4-Card Coordinator / Rescue Admin KPI Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E]">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {tr('Active incidents', 'सक्रिय घटनाएँ')}
          </div>
          <div className="text-2xl font-bold text-[#102A43] dark:text-white tabular-nums mt-1">
            {formatLocalizedNumber(Math.max(savedIncidents.length, activeIncident ? 1 : 0), language)}
          </div>
          <div className="text-xs text-slate-500 mt-1 truncate">
            {activeIncident ? `${activeIncident.districtName}, ${activeIncident.stateName}` : tr('All India scope', 'अखिल भारतीय क्षेत्र')}
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E]">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {tr('Rescue requests requiring attention', 'ध्यान देने योग्य बचाव अनुरोध')}
          </div>
          <div className="text-2xl font-bold text-[#F28C38] tabular-nums mt-1">
            {formatLocalizedNumber(openRescueRequests.length, language)}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {tr(
              `${rescueUnits.filter((u) => u.status === 'available').length} rescue unit(s) available`,
              `${rescueUnits.filter((u) => u.status === 'available').length} बचाव इकाइयाँ उपलब्ध`
            )}
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E]">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {tr('Unassigned critical requests', 'असाइन न किए गए गंभीर अनुरोध')}
          </div>
          <div className="text-2xl font-bold text-[#D94B4B] tabular-nums mt-1">
            {formatLocalizedNumber(unassignedCriticalRequests.length, language)}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {tr('Require immediate unit verification & dispatch', 'तत्काल इकाई सत्यापन व डिस्पैच आवश्यक')}
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E]">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {tr('Hospital / road access concerns', 'अस्पताल / सड़क पहुँच जोखिम')}
          </div>
          <div className="text-2xl font-bold text-[#087E8B] dark:text-[#12A6A0] tabular-nums mt-1">
            {formatLocalizedNumber(facilityAccessConcerns, language)}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {tr(
              `${blockedOrDisruptedRoads.length} road corridor(s) · ${careClockAlerts.length} CareClock alert(s)`,
              `${blockedOrDisruptedRoads.length} सड़क मार्ग · ${careClockAlerts.length} CareClock अलर्ट`
            )}
          </div>
        </div>
      </div>

      {/* Focused Operational Grid: Regional Map + Top Priority Queue & SACHET */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-5">
          <GoogleSurakshaMap
            activeIncident={activeIncident}
            sachetAlerts={indiaSources?.sachetAlerts || []}
            operationalFacilities={operationalFacilities}
            discoveredPlaces={discoveredPlaces}
            onDiscoveredPlacesChange={onDiscoveredPlacesChange}
            rescueRequests={rescueRequests}
            rescueUnits={rescueUnits}
            roadDisruptions={roadDisruptions}
            role={role}
            heightClass="h-[390px]"
            quotaExhausted={quotaExhausted}
            mapsKeyConfigured={mapsAvailable}
          />

          <Top10PriorityPanel items={top10} role={role} onNavigate={onNavigate} onRefresh={onRefresh} />
        </div>

        <div className="lg:col-span-5 space-y-5">
          {/* Concise Command Center Launcher Card (without duplicating the Command Center itself) */}
          <div className="rounded-2xl bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#102A43] dark:text-white flex items-center gap-2">
                <Truck className="w-4 h-4 text-[#087E8B]" />
                <span>{tr('Regional Dispatch & Triage Workspace', 'क्षेत्रीय डिस्पैच एवं ट्राइएज कार्यक्षेत्र')}</span>
              </h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {tr(
                'Inspect unverified rescue requests, assign ambulances along open routes, confirm CareGraph dependencies, and verify FamilyLink shelter matches in the full Command Center.',
                'पूर्ण कमांड सेंटर में असत्यापित बचाव अनुरोध जांचें, खुले मार्गों पर एम्बुलेंस भेजें, और अस्पताल व परिवार सत्यापन पूरा करें।'
              )}
            </p>
            <button
              type="button"
              onClick={() => (onOpenCommandCenter ? onOpenCommandCenter() : onNavigate('rescuetrack'))}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#087E8B] hover:bg-[#066974] text-white text-sm font-bold transition-colors cursor-pointer"
            >
              <span>{tr('Open Command Center', 'कमांड सेंटर खोलें')}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          {/* Official NDMA SACHET Alerts Feed */}
          <div className="rounded-2xl bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#102A43] dark:text-white flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-[#F28C38]" />
                <span>{tr('Official NDMA SACHET Alerts', 'आधिकारिक NDMA SACHET अलर्ट')}</span>
              </h3>
              <EvidenceBadge status={indiaSources?.staleSnapshotNotice ? 'Stale' : 'Official source'} />
            </div>

            {matchedAlerts.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {tr(
                  `No active NDMA SACHET CAP alerts returned for this zone at ${formatTimestamp(indiaSources?.retrievedAt, language)}.`,
                  `इस क्षेत्र के लिए ${formatTimestamp(indiaSources?.retrievedAt, language)} पर कोई सक्रिय NDMA SACHET CAP अलर्ट नहीं मिला।`
                )}
              </p>
            ) : (
              <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                {matchedAlerts.slice(0, 6).map((al) => {
                  const normalized = getEnglishAlertSummary(al, language);
                  return (
                    <div
                      key={al.identifier}
                      className="p-3 rounded-xl border border-slate-200 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-[#102A43] dark:text-white">
                          {normalized.disasterType} ({al.severity})
                        </span>
                        <span className="text-xs font-semibold text-[#087E8B]">{normalized.alertSource}</span>
                      </div>
                      <div className="text-xs font-medium text-slate-700 dark:text-slate-200">
                        {normalized.areaDescription}
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {normalized.summary}
                      </div>
                      {al.sourceUrl && (
                        <a
                          href={al.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#087E8B] dark:text-[#12A6A0] hover:underline"
                        >
                          <span>{tr('Official CAP', 'आधिकारिक CAP')}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
