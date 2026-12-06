import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  HeartHandshake,
  LocateFixed,
  Lock,
  Search,
  ShieldCheck,
  UserPlus,
  WifiOff,
  X,
} from 'lucide-react';
import { ALL_INDIAN_STATES, getDistrictsForState } from '../../data/indianStatesDistricts';
import { enqueueOfflineSafeCheckIn } from '../../services/offlineQueue';
import {
  createFamilyLinkCase,
  submitSafeCheckIn,
  trackFamilyLinkCase,
  transitionFamilyLinkCase,
} from '../../services/surakshaApi';
import type {
  AgeBand,
  FamilyLinkCandidateSuggestion,
  FamilyLinkCase,
  FamilyLinkStatus,
  IncidentContext,
  SupportedLanguage,
  UserRole,
} from '../../types/suraksha';
import { useLanguage } from '../../i18n/LanguageContext';
import { formatLocalizedNumber } from '../../i18n/translations';
import { FamilyCaseDetails } from '../familylink/FamilyCaseDetails';
import { FamilyCaseList } from '../familylink/FamilyCaseList';
import { VerificationPanel } from '../familylink/VerificationPanel';
import { mapFamilyStatusToUi, type FamilyUiStatus } from '../familylink/types';
import { CenteredModal } from '../ui/CenteredModal';

interface FamilyLinkWorkspaceProps {
  activeIncident: IncidentContext | null;
  cases: FamilyLinkCase[];
  candidateSuggestions: FamilyLinkCandidateSuggestion[];
  role: UserRole;
  language?: SupportedLanguage;
  mapsAvailable?: boolean;
  quotaExhausted?: boolean;
  onRefresh: () => Promise<void>;
  onOpenAuthModal: () => void;
  onFormSubmitted?: () => void;
  openFindFamilySignal?: number;
}

const AGE_BANDS: { value: AgeBand; labelEn: string; labelHi: string }[] = [
  { value: 'Child (0-12)', labelEn: 'Child (0-12)', labelHi: 'बच्चा (0-12)' },
  { value: 'Youth (13-17)', labelEn: 'Youth (13-17)', labelHi: 'किशोर (13-17)' },
  { value: 'Adult (18-59)', labelEn: 'Adult (18-59)', labelHi: 'वयस्क (18-59)' },
  { value: 'Older Adult (60+)', labelEn: 'Older Adult (60+)', labelHi: 'वरिष्ठ नागरिक (60+)' },
  { value: 'Unknown', labelEn: 'Unknown', labelHi: 'अज्ञात' },
];

export const FamilyLinkWorkspace: React.FC<FamilyLinkWorkspaceProps> = ({
  activeIncident,
  cases,
  candidateSuggestions,
  role,
  language: propLanguage,
  mapsAvailable = Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY),
  quotaExhausted = Boolean(typeof window !== 'undefined' && window.__surakshaMapsQuotaExhausted),
  onRefresh,
  onOpenAuthModal,
  onFormSubmitted,
  openFindFamilySignal = 0,
}) => {
  const { language: ctxLanguage } = useLanguage();
  const language = ctxLanguage || propLanguage || 'en';
  const tr = (en: string, hi: string) => (language === 'hi' ? hi : en);
  const isStaff = ['hospital_staff', 'hospital_incharge', 'coordinator', 'admin'].includes(role);
  const canVerifyHumanGate = ['coordinator', 'admin'].includes(role);

  // Modal States
  const [intakeModalOpen, setIntakeModalOpen] = useState(false);
  const [trackerModalOpen, setTrackerModalOpen] = useState(false);

  React.useEffect(() => {
    if (openFindFamilySignal > 0) {
      setMode('find_family');
      setReceipt(null);
      setErrorMsg(null);
      setIntakeModalOpen(true);
    }
  }, [openFindFamilySignal]);

  // Intake Form State
  const [mode, setMode] = useState<'i_am_safe' | 'find_family'>('i_am_safe');
  const [caseType, setCaseType] = useState<'missing_person' | 'rescued_person'>('missing_person');
  const [maskedSubjectRef, setMaskedSubjectRef] = useState('');
  const [ageBand, setAgeBand] = useState<AgeBand>('Adult (18-59)');
  const [genderHint, setGenderHint] = useState('Unspecified');
  const [relationshipHint, setRelationshipHint] = useState('Immediate Family');
  const [contactHint, setContactHint] = useState('');
  const [nonSensitiveDescriptors, setNonSensitiveDescriptors] = useState('');
  const [stateName, setStateName] = useState(activeIncident?.stateName || 'Uttarakhand');
  const [district, setDistrict] = useState(activeIncident?.districtName || 'Chamoli');
  const [lastKnownLocation, setLastKnownLocation] = useState('');
  const [lastKnownTime, setLastKnownTime] = useState('');
  const [shelterOrFacilityName, setShelterOrFacilityName] = useState('');
  const [consentForNotification, setConsentForNotification] = useState(true);
  const [consentCoords, setConsentCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [receipt, setReceipt] = useState<{
    trackingCode: string;
    claimCode: string;
    offline?: boolean;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notifyNote, setNotifyNote] = useState<string | null>(null);

  // Private Case Tracker
  const [trackCode, setTrackCode] = useState('');
  const [claimCode, setClaimCode] = useState('');
  const [trackedCase, setTrackedCase] = useState<FamilyLinkCase | null>(null);
  const [trackErr, setTrackErr] = useState<string | null>(null);

  // List Filters & Selection
  const [statusFilter, setStatusFilter] = useState<'all' | FamilyUiStatus>('all');
  const [districtFilter, setDistrictFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);

  const districtSuggestions = useMemo(
    () => getDistrictsForState(stateName, district ? [district] : []),
    [stateName, district]
  );

  const districtFilterOptions = useMemo(() => {
    const s = new Set<string>();
    cases.forEach((c) => {
      if (c.district) s.add(c.district);
    });
    return Array.from(s).sort();
  }, [cases]);

  // Real KPI Metrics
  const familyMetrics = useMemo(() => {
    const openCases = cases.filter((c) => c.status !== 'reunified' && c.status !== 'closed').length;
    const verificationPending = cases.filter((c) =>
      ['submitted', 'under_review'].includes(c.status)
    ).length;
    const matchesRequiringReview = cases.filter((c) =>
      ['candidate_matched', 'human_verification_pending'].includes(c.status)
    ).length;
    const reunitedCompleted = cases.filter((c) => c.status === 'reunified').length;
    const verifiedCount = cases.filter((c) =>
      ['verified_match', 'family_notified', 'reunified'].includes(c.status)
    ).length;
    return {
      openCases,
      verificationPending,
      matchesRequiringReview,
      reunitedCompleted,
      verifiedCount,
    };
  }, [cases]);

  const filteredCases = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return cases.filter((c) => {
      if (statusFilter !== 'all' && mapFamilyStatusToUi(c.status) !== statusFilter) return false;
      if (districtFilter !== 'all' && c.district !== districtFilter) return false;
      if (dateFilter && !c.createdAt.startsWith(dateFilter) && !c.updatedAt.startsWith(dateFilter)) {
        return false;
      }
      if (!q) return true;
      return (
        c.trackingCode.toLowerCase().includes(q) ||
        c.maskedSubjectRef.toLowerCase().includes(q) ||
        c.district.toLowerCase().includes(q) ||
        c.lastKnownLocation.toLowerCase().includes(q)
      );
    });
  }, [cases, statusFilter, districtFilter, dateFilter, searchQuery]);

  const inspectedCase = useMemo(() => {
    if (trackedCase && (!isStaff || !selectedCaseId)) return trackedCase;
    if (isStaff) {
      return (
        filteredCases.find((c) => c.id === selectedCaseId) ||
        cases.find((c) => c.id === selectedCaseId) ||
        filteredCases[0] ||
        trackedCase ||
        null
      );
    }
    return trackedCase;
  }, [trackedCase, isStaff, selectedCaseId, filteredCases, cases]);

  const handleCaptureGps = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setConsentCoords({
          lat: Math.round(pos.coords.latitude * 100000) / 100000,
          lng: Math.round(pos.coords.longitude * 100000) / 100000,
        });
      },
      () => undefined,
      { enableHighAccuracy: true, timeout: 7000 }
    );
  };

  const buildCombinedDescriptors = (defaultLabel: string) => {
    const parts = [
      genderHint !== 'Unspecified' ? `Gender: ${genderHint}` : null,
      mode === 'find_family' && relationshipHint ? `Relation: ${relationshipHint}` : null,
      contactHint.trim() ? `Contact Ref: ${contactHint.trim()}` : null,
      nonSensitiveDescriptors.trim() || defaultLabel,
    ].filter(Boolean);
    return parts.join(' · ');
  };

  const handleSafeCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setReceipt(null);
    const payload = {
      incidentId: activeIncident?.id ?? null,
      caseType: 'i_am_safe' as const,
      maskedSubjectRef: maskedSubjectRef.trim(),
      ageBand,
      nonSensitiveDescriptors: buildCombinedDescriptors('Citizen self-reported I Am Safe status'),
      stateName: stateName || activeIncident?.stateName || 'India',
      district: district.trim() || activeIncident?.districtName || 'District',
      lastKnownLocation: lastKnownLocation.trim(),
      lastKnownTime: lastKnownTime.trim() || new Date().toLocaleTimeString('en-IN'),
      consentForNotification,
      consentLat: consentCoords?.lat ?? null,
      consentLng: consentCoords?.lng ?? null,
      createdAtClient: new Date().toISOString(),
    };

    if (!navigator.onLine) {
      const queued = await enqueueOfflineSafeCheckIn(payload);
      setReceipt({ trackingCode: queued.clientTempId, claimCode: 'SYNC-ON-RECONNECT', offline: true });
      setMaskedSubjectRef('');
      setLastKnownLocation('');
      setContactHint('');
      onFormSubmitted?.();
      return;
    }

    try {
      const res = await submitSafeCheckIn(payload);
      setReceipt({ trackingCode: res.familyCase.trackingCode, claimCode: res.claimCode });
      setTrackedCase(res.familyCase);
      setTrackCode(res.familyCase.trackingCode);
      setClaimCode(res.claimCode);
      setMaskedSubjectRef('');
      setLastKnownLocation('');
      setContactHint('');
      await onRefresh();
      onFormSubmitted?.();
    } catch {
      const queued = await enqueueOfflineSafeCheckIn(payload);
      setReceipt({ trackingCode: queued.clientTempId, claimCode: 'SYNC-ON-RECONNECT', offline: true });
      onFormSubmitted?.();
    }
  };

  const handleFindFamilySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setReceipt(null);
    try {
      const res = await createFamilyLinkCase({
        incidentId: activeIncident?.id ?? null,
        caseType: isStaff ? caseType : 'missing_person',
        maskedSubjectRef: maskedSubjectRef.trim(),
        ageBand,
        nonSensitiveDescriptors: buildCombinedDescriptors('Privacy-masked inquiry'),
        stateName: stateName || activeIncident?.stateName || 'India',
        district: district.trim() || activeIncident?.districtName || 'District',
        lastKnownLocation: lastKnownLocation.trim(),
        lastKnownTime: lastKnownTime.trim() || 'Unknown time',
        shelterOrFacilityName: shelterOrFacilityName.trim() || undefined,
        consentForNotification,
      });
      setReceipt({ trackingCode: res.familyCase.trackingCode, claimCode: res.claimCode });
      setTrackedCase(res.familyCase);
      setTrackCode(res.familyCase.trackingCode);
      setClaimCode(res.claimCode);
      setMaskedSubjectRef('');
      setNonSensitiveDescriptors('');
      setLastKnownLocation('');
      setContactHint('');
      await onRefresh();
      onFormSubmitted?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : tr('Submission failed.', 'सबमिशन विफल रहा।'));
    }
  };

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    setTrackErr(null);
    setTrackedCase(null);
    try {
      const res = await trackFamilyLinkCase(trackCode, claimCode);
      setTrackedCase(res.familyCase);
      setTrackerModalOpen(false);
      onFormSubmitted?.();
    } catch (err) {
      setTrackErr(err instanceof Error ? err.message : tr('Case not found', 'केस नहीं मिला'));
    }
  };

  const handleTransitionCase = async (
    caseId: string,
    payload: {
      status: FamilyLinkStatus;
      linkedCandidateCaseId?: string;
      candidateMatchNote?: string;
    }
  ) => {
    setNotifyNote(null);
    const res = await transitionFamilyLinkCase(caseId, payload);
    if (res.notificationResult) {
      setNotifyNote(`${tr('Notification update:', 'सूचना अपडेट:')} ${res.notificationResult.detail}`);
    }
    await onRefresh();
  };

  const openIntakeWithMode = (targetMode: 'i_am_safe' | 'find_family') => {
    setMode(targetMode);
    setReceipt(null);
    setErrorMsg(null);
    setIntakeModalOpen(true);
  };

  return (
    <div className="space-y-4">
      {/* Top Action Bar */}
      <div className="suraksha-card px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs sm:text-sm font-medium text-[#102A43] dark:text-slate-200">
          <Lock className="w-4 h-4 text-[#0B8793] shrink-0" />
          <span>
            {tr(
              'Masked identities only · Exact shelter locations require human verification.',
              'केवल गोपनीय पहचान · सटीक आश्रय स्थान मानवीय सत्यापन के बाद ही साझा किए जाते हैं।'
            )}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openIntakeWithMode('i_am_safe')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl suraksha-kpi-mint border hover:shadow-xs text-[#1F7D5C] dark:text-[#6EE7B7] text-xs font-bold transition-all cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{tr('I Am Safe', 'मैं सुरक्षित हूँ')}</span>
          </button>

          <button
            type="button"
            onClick={() => openIntakeWithMode('find_family')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl suraksha-gradient-pill text-xs font-semibold transition-all cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>{tr('Find My Family', 'परिवार को खोजें')}</span>
          </button>

          <button
            type="button"
            onClick={() => setTrackerModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-xs font-semibold text-[#102A43] dark:text-slate-200 hover:border-[#0B8793] transition-colors cursor-pointer"
          >
            <Search className="w-3.5 h-3.5 text-[#0B8793]" />
            <span>{tr('Track Case', 'केस ट्रैक करें')}</span>
          </button>
        </div>
      </div>

      {/* Persistent Citizen Receipt Banner after I Am Safe / Find My Family */}
      {receipt && !isStaff && (
        <div
          className={`rounded-2xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs ${
            receipt.offline
              ? 'bg-amber-500/12 border-amber-500/40 text-amber-800 dark:text-amber-300'
              : 'bg-[#26966F]/10 border-[#26966F]/35 text-[#1F7D5C] dark:text-[#3FC093]'
          }`}
        >
          <div className="flex flex-wrap items-center gap-2.5">
            {receipt.offline ? <WifiOff className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
            <span className="font-bold">
              {receipt.offline
                ? tr(
                    'Pending sync — saved on this device until connection returns:',
                    'Pending sync — कनेक्शन लौटने तक इस डिवाइस पर सहेजा गया:'
                  )
                : tr('Saved to SURAKSHA · Keep both private codes:', 'SURAKSHA में दर्ज · दोनों निजी कोड सुरक्षित रखें:')}
            </span>
            <span className="font-mono text-[#102A43] dark:text-white tabular-nums">
              {tr('Ref:', 'संदर्भ:')} <strong>{receipt.trackingCode}</strong> ·{' '}
              {tr('Claim Code:', 'क्लेम कोड:')} <strong>{receipt.claimCode}</strong>
            </span>
          </div>
          <button
            type="button"
            onClick={() => setReceipt(null)}
            aria-label={tr('Dismiss receipt', 'रसीद बंद करें')}
            className="p-1 rounded-lg text-slate-500 hover:text-[#102A43] dark:hover:text-white"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Staff KPI Strip (Shown exclusively to verified staff) */}
      {isStaff && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-2xl suraksha-kpi-teal border p-3.5 space-y-0.5">
            <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
              {tr('Open Cases', 'सक्रिय मामले')}
            </div>
            <div className="suraksha-kpi-value text-[#102A43] dark:text-white tabular-nums">
              {formatLocalizedNumber(familyMetrics.openCases, language)}
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-400">
              {tr('Active reunification records', 'सक्रिय पुनर्मिलन रिकॉर्ड')}
            </div>
          </div>

          <div className="rounded-2xl suraksha-kpi-teal border p-3.5 space-y-0.5">
            <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
              {tr('Verification Pending', 'सत्यापन लंबित')}
            </div>
            <div className="suraksha-kpi-value text-[#0B8793] dark:text-[#12A6A0] tabular-nums">
              {formatLocalizedNumber(familyMetrics.verificationPending, language)}
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-400">
              {tr('Awaiting coordinator check', 'समन्वयक जाँच की प्रतीक्षा में')}
            </div>
          </div>

          <div className="rounded-2xl suraksha-kpi-amber border p-3.5 space-y-0.5">
            <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
              {tr('Matches Requiring Review', 'समीक्षाधीन संभावित मिलान')}
            </div>
            <div className="suraksha-kpi-value text-[#C26518] dark:text-[#FDBA74] tabular-nums">
              {formatLocalizedNumber(familyMetrics.matchesRequiringReview + candidateSuggestions.length, language)}
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-400">
              {tr('No automatic disclosure', 'कोई स्वचालित प्रकटीकरण नहीं')}
            </div>
          </div>

          <div className="rounded-2xl suraksha-kpi-mint border p-3.5 space-y-0.5">
            <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
              {tr('Resolved / Reunified', 'निस्तारित / पुनर्मिलन पूर्ण')}
            </div>
            <div className="suraksha-kpi-value text-[#26966F] dark:text-[#3FC093] tabular-nums">
              {formatLocalizedNumber(familyMetrics.reunitedCompleted, language)}
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-400">
              {tr('Confirmed family reunions', 'पुष्ट पारिवारिक पुनर्मिलन')}
            </div>
          </div>
        </div>
      )}

      {/* Workspace Body: Focused 2-Pane for Citizens, 3-Pane Coordinator Desk for Staff */}
      {!isStaff ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left: Clean Inline Case Tracker + Clear Status Guide */}
          <div className="lg:col-span-5 space-y-4">
            <div className="suraksha-card p-5 space-y-3.5">
              <div className="flex items-center gap-2 border-b border-[#DCE6EE] dark:border-[#234B6E] pb-3">
                <Search className="w-4 h-4 text-[#0B8793]" />
                <h2 className="suraksha-card-title text-[#102A43] dark:text-white">
                  {tr('Track Your Case', 'अपना केस ट्रैक करें')}
                </h2>
              </div>

              <form onSubmit={handleTrack} className="space-y-3">
                <input
                  type="text"
                  required
                  value={trackCode}
                  onChange={(e) => setTrackCode(e.target.value)}
                  placeholder={tr('Reference Code (e.g. FML-123456)', 'संदर्भ कोड (उदा. FML-123456)')}
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm font-mono uppercase"
                />
                <input
                  type="text"
                  required
                  value={claimCode}
                  onChange={(e) => setClaimCode(e.target.value)}
                  placeholder={tr('Secret Claim Code', 'गोपनीय क्लेम कोड')}
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm font-mono uppercase"
                />
                {trackErr && <p className="text-xs font-semibold text-[#D94B4B]">{trackErr}</p>}
                <button
                  type="submit"
                  className="w-full min-h-[40px] py-2 rounded-xl suraksha-gradient-pill text-sm font-semibold transition-all cursor-pointer"
                >
                  {tr('Track Case Progress', 'केस प्रगति ट्रैक करें')}
                </button>
              </form>
            </div>

            <div className="suraksha-card p-4 space-y-2.5">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {tr('5-Stage Verification Status Guide', '5-चरणीय सत्यापन स्थिति मार्गदर्शिका')}
              </div>
              <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#087E8B] dark:text-[#12A6A0]">{tr('1. Submitted', '1. दर्ज')}</span>
                  <span>{tr('Logged with private Reference & Claim Code', 'निजी संदर्भ व क्लेम कोड के साथ दर्ज')}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#C26518] dark:text-[#FDBA74]">{tr('2. Verification Pending', '2. सत्यापन लंबित')}</span>
                  <span>{tr('Under review by authorised staff', 'अधिकृत स्टाफ द्वारा समीक्षाधीन')}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#102A43] dark:text-white">
                    {tr('3. Match Found — Awaiting Verification', '3. मिलान प्राप्त — सत्यापन प्रतीक्षित')}
                  </span>
                  <span>{tr('Human gate active', 'मानवीय सत्यापन शेष')}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#087E8B] dark:text-[#5EEAD4]">
                    {tr('4. Verified Match', '4. सत्यापित मिलान')}
                  </span>
                  <span>{tr('Identity & safety confirmed by staff', 'स्टाफ द्वारा पहचान व सुरक्षा पुष्ट')}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#26966F] dark:text-[#3FC093]">
                    {tr('5. Resolved / Reunified', '5. निस्तारित / पुनर्मिलन पूर्ण')}
                  </span>
                  <span>{tr('Confirmed update released safely', 'सुरक्षित रूप से पुष्ट अपडेट जारी')}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Right: Tracked or Submitted Case Details */}
          <div className="lg:col-span-7">
            <FamilyCaseDetails
              familyCase={inspectedCase}
              activeIncident={activeIncident}
              role={role}
              isStaff={false}
              mapsAvailable={mapsAvailable}
              quotaExhausted={quotaExhausted}
            />
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-4 xl:col-span-3">
            <FamilyCaseList
              isStaff={isStaff}
              cases={filteredCases}
              selectedCaseId={inspectedCase?.id || null}
              onSelectCase={(c) => {
                setSelectedCaseId(c.id);
                setTrackedCase(null);
              }}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              statusFilter={statusFilter}
              onStatusFilterChange={setStatusFilter}
              districtFilter={districtFilter}
              onDistrictFilterChange={setDistrictFilter}
              districtOptions={districtFilterOptions}
              dateFilter={dateFilter}
              onDateFilterChange={setDateFilter}
              onResetFilters={() => {
                setStatusFilter('all');
                setDistrictFilter('all');
                setDateFilter('');
                setSearchQuery('');
              }}
              onOpenSafeCheckIn={() => openIntakeWithMode('i_am_safe')}
              onOpenFindFamily={() => openIntakeWithMode('find_family')}
              onOpenTracker={() => setTrackerModalOpen(true)}
              onOpenAuthModal={onOpenAuthModal}
            />
          </div>

          <div className="lg:col-span-8 xl:col-span-6">
            <FamilyCaseDetails
              familyCase={inspectedCase}
              activeIncident={activeIncident}
              role={role}
              isStaff={isStaff}
              mapsAvailable={mapsAvailable}
              quotaExhausted={quotaExhausted}
            />
          </div>

          <div className="lg:col-span-12 xl:col-span-3">
            <VerificationPanel
              inspectedCase={inspectedCase}
              candidateSuggestions={candidateSuggestions}
              isStaff={isStaff}
              canVerifyHumanGate={canVerifyHumanGate}
              notifyNote={notifyNote}
              onTransitionCase={handleTransitionCase}
              onOpenAuthModal={onOpenAuthModal}
            />
          </div>
        </div>
      )}

      {/* Intake Modal ("I Am Safe" / "Find My Family") */}
      <CenteredModal
        open={intakeModalOpen}
        onClose={() => setIntakeModalOpen(false)}
        maxWidthClass="max-w-2xl"
        icon={<HeartHandshake className="w-5 h-5" />}
        title={
          mode === 'i_am_safe'
            ? tr('I Am Safe — Safety Check-In', 'मैं सुरक्षित हूँ — सुरक्षा चेक-इन')
            : tr('Find My Family — Privacy Inquiry', 'परिवार को खोजें — गोपनीय पूछताछ')
        }
        subtitle={tr(
          'Privacy-protected intake: use masked initials or reference cues only.',
          'गोपनीयता-सुरक्षित प्रविष्टि: केवल मास्क किए गए संकेताक्षर या संदर्भ दर्ज करें।'
        )}
      >
        <div className="space-y-4">
              {/* Mode Toggle */}
              <div className="inline-flex rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] p-1 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setMode('i_am_safe');
                    setReceipt(null);
                  }}
                  className={`px-3.5 py-1.5 rounded-lg transition-colors ${
                    mode === 'i_am_safe' ? 'bg-[#26966F] text-white' : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {tr('I Am Safe (Check-In)', 'मैं सुरक्षित हूँ (चेक-इन)')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('find_family');
                    setReceipt(null);
                  }}
                  className={`px-3.5 py-1.5 rounded-lg transition-colors ${
                    mode === 'find_family' ? 'bg-[#087E8B] text-white' : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {tr('Find My Family', 'परिवार को खोजें')}
                </button>
              </div>

              <form onSubmit={mode === 'i_am_safe' ? handleSafeCheckIn : handleFindFamilySubmit} className="space-y-3.5">
                {mode === 'find_family' && isStaff && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setCaseType('missing_person')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold border ${
                        caseType === 'missing_person'
                          ? 'bg-[#087E8B] text-white border-[#087E8B]'
                          : 'border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134]'
                      }`}
                    >
                      {tr('Missing Inquiry', 'लापता पूछताछ')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setCaseType('rescued_person')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold border ${
                        caseType === 'rescued_person'
                          ? 'bg-[#26966F] text-white border-[#26966F]'
                          : 'border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134]'
                      }`}
                    >
                      {tr('Hospital / Shelter Intake', 'अस्पताल / आश्रय प्रविष्टि')}
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block suraksha-label text-slate-600 dark:text-slate-300 mb-1">
                      {tr('Masked Initials / Ref *', 'गोपनीय नाम संकेताक्षर / संदर्भ *')}
                    </label>
                    <input
                      type="text"
                      required
                      value={maskedSubjectRef}
                      onChange={(e) => setMaskedSubjectRef(e.target.value)}
                      placeholder={tr('e.g. A.K. (never Aadhaar)', 'उदा. A.K. (आधार संख्या न लिखें)')}
                      className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
                    />
                  </div>
                  <div>
                    <label className="block suraksha-label text-slate-600 dark:text-slate-300 mb-1">
                      {tr('Age Band', 'आयु वर्ग')}
                    </label>
                    <select
                      value={ageBand}
                      onChange={(e) => setAgeBand(e.target.value as AgeBand)}
                      className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
                    >
                      {AGE_BANDS.map((b) => (
                        <option key={b.value} value={b.value}>
                          {language === 'hi' ? b.labelHi : b.labelEn}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block suraksha-label text-slate-600 dark:text-slate-300 mb-1">
                      {mode === 'find_family'
                        ? tr('Relationship', 'संबंध')
                        : tr('Gender (Optional)', 'लिंग (वैकल्पिक)')}
                    </label>
                    {mode === 'find_family' ? (
                      <input
                        type="text"
                        value={relationshipHint}
                        onChange={(e) => setRelationshipHint(e.target.value)}
                        placeholder={tr('e.g. Mother, Son', 'उदा. माता, पुत्र')}
                        className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
                      />
                    ) : (
                      <select
                        value={genderHint}
                        onChange={(e) => setGenderHint(e.target.value)}
                        className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
                      >
                        <option value="Unspecified">{tr('Unspecified', 'अनिर्दिष्ट')}</option>
                        <option value="Female">{tr('Female', 'महिला')}</option>
                        <option value="Male">{tr('Male', 'पुरुष')}</option>
                        <option value="Other">{tr('Other', 'अन्य')}</option>
                      </select>
                    )}
                  </div>

                  <div>
                    <label className="block suraksha-label text-slate-600 dark:text-slate-300 mb-1">
                      {tr('Masked Contact Ref', 'गोपनीय संपर्क संदर्भ')}
                    </label>
                    <input
                      type="text"
                      value={contactHint}
                      onChange={(e) => setContactHint(e.target.value)}
                      placeholder={tr('Optional last 4 digits / shelter desk', 'वैकल्पिक अंतिम 4 अंक / आश्रय डेस्क')}
                      className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
                    />
                  </div>

                  <div>
                    <label className="block suraksha-label text-slate-600 dark:text-slate-300 mb-1">
                      {tr('State / UT', 'राज्य / केंद्र शासित प्रदेश')}
                    </label>
                    <select
                      value={stateName}
                      onChange={(e) => setStateName(e.target.value)}
                      className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
                    >
                      {ALL_INDIAN_STATES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block suraksha-label text-slate-600 dark:text-slate-300 mb-1">
                      {tr('District *', 'जिला *')}
                    </label>
                    <input
                      type="text"
                      required
                      list="familylink-district-list-modal"
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      placeholder={tr('District', 'जिला')}
                      className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
                    />
                    <datalist id="familylink-district-list-modal">
                      {districtSuggestions.map((d) => (
                        <option key={d} value={d} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label className="block suraksha-label text-slate-600 dark:text-slate-300 mb-1">
                      {mode === 'i_am_safe'
                        ? tr('Current Safe Point *', 'वर्तमान सुरक्षित स्थान *')
                        : tr('Last Known Location *', 'अंतिम ज्ञात स्थान *')}
                    </label>
                    <input
                      type="text"
                      required
                      value={lastKnownLocation}
                      onChange={(e) => setLastKnownLocation(e.target.value)}
                      placeholder={tr('Town / relief centre / ward', 'कस्बा / राहत केंद्र / वार्ड')}
                      className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
                    />
                  </div>

                  <div>
                    <label className="block suraksha-label text-slate-600 dark:text-slate-300 mb-1">
                      {tr('Last Seen Time', 'अंतिम देखे जाने का समय')}
                    </label>
                    <input
                      type="text"
                      value={lastKnownTime}
                      onChange={(e) => setLastKnownTime(e.target.value)}
                      placeholder={tr('e.g. 26 Nov 14:00 IST', 'उदा. 26 नवंबर 14:00 IST')}
                      className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block suraksha-label text-slate-600 dark:text-slate-300 mb-1">
                    {tr('Non-Sensitive Descriptors', 'गैर-संवेदनशील पहचान विवरण')}{' '}
                    {mode === 'find_family' ? '*' : ''}
                  </label>
                  <input
                    type="text"
                    required={mode === 'find_family'}
                    value={nonSensitiveDescriptors}
                    onChange={(e) => setNonSensitiveDescriptors(e.target.value)}
                    placeholder={tr(
                      'Spoken language, jacket colour, landmark cues',
                      'बोली जाने वाली भाषा, कपड़ों का रंग, आसपास का स्थान संकेत'
                    )}
                    className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
                  />
                </div>

                {mode === 'find_family' && isStaff && caseType === 'rescued_person' && (
                  <div>
                    <label className="block suraksha-label text-slate-600 dark:text-slate-300 mb-1">
                      {tr('Protected Shelter / Hospital Name', 'संरक्षित आश्रय / अस्पताल का नाम')}
                    </label>
                    <input
                      type="text"
                      value={shelterOrFacilityName}
                      onChange={(e) => setShelterOrFacilityName(e.target.value)}
                      placeholder={tr('Hidden until human verification', 'मानवीय सत्यापन तक गोपनीय रखा जाएगा')}
                      className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
                    />
                  </div>
                )}

                {mode === 'i_am_safe' && (
                  <button
                    type="button"
                    onClick={handleCaptureGps}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-xs font-semibold text-[#087E8B] hover:border-[#087E8B]"
                  >
                    <LocateFixed className="w-3.5 h-3.5" />
                    <span>
                      {consentCoords
                        ? `${tr('GPS Attached', 'GPS संलग्न')} (${consentCoords.lat.toFixed(3)}, ${consentCoords.lng.toFixed(3)})`
                        : tr('Attach Optional Consented GPS', 'वैकल्पिक सहमति-आधारित GPS संलग्न करें')}
                    </span>
                  </button>
                )}

                <label className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-600 dark:text-slate-300 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={consentForNotification}
                    onChange={(e) => setConsentForNotification(e.target.checked)}
                    className="rounded border-slate-300 text-[#087E8B] mt-0.5"
                  />
                  <span>
                    {tr(
                      'I consent for authorised SURAKSHA coordinators to verify identity and notify family privately.',
                      'मैं अधिकृत SURAKSHA समन्वयकों को पहचान सत्यापित करने और परिवार को निजी रूप से सूचित करने की सहमति देता/देती हूँ।'
                    )}
                  </span>
                </label>

                {errorMsg && <p className="text-xs font-semibold text-[#D94B4B]">{errorMsg}</p>}

                <button
                  type="submit"
                  className={`w-full min-h-[42px] px-5 py-2.5 rounded-xl text-white text-sm font-semibold transition-colors ${
                    mode === 'i_am_safe' ? 'bg-[#26966F] hover:bg-[#1f7d5c]' : 'bg-[#087E8B] hover:bg-[#066974]'
                  }`}
                >
                  {mode === 'i_am_safe'
                    ? tr('Save "I Am Safe" Check-In (Online / Offline)', '"मैं सुरक्षित हूँ" चेक-इन सहेजें (ऑनलाइन / ऑफ़लाइन)')
                    : tr('Submit Privacy-Protected Inquiry', 'गोपनीयता-सुरक्षित पूछताछ दर्ज करें')}
                </button>
              </form>

              {receipt && (
                <div
                  className={`p-3.5 rounded-xl border text-xs space-y-1 ${
                    receipt.offline
                      ? 'bg-amber-500/12 border-amber-500/40 text-amber-800 dark:text-amber-300'
                      : 'bg-[#26966F]/12 border-[#26966F]/30 text-[#1F7D5C] dark:text-[#3FC093]'
                  }`}
                >
                  <div className="font-bold flex items-center gap-1.5">
                    {receipt.offline && <WifiOff className="w-3.5 h-3.5" />}
                    <span>
                      {receipt.offline
                        ? tr(
                            'Pending sync — saved on this device until connection returns:',
                            'Pending sync — कनेक्शन लौटने तक इस डिवाइस पर सहेजा गया:'
                          )
                        : tr('Saved! Keep both private codes:', 'सहेजा गया! दोनों निजी कोड सुरक्षित रखें:')}
                    </span>
                  </div>
                  <div className="font-mono text-[#102A43] dark:text-white">
                    {tr('Ref:', 'संदर्भ:')} <strong>{receipt.trackingCode}</strong> ·{' '}
                    {tr('Claim Code:', 'क्लेम कोड:')} <strong>{receipt.claimCode}</strong>
                  </div>
                </div>
              )}
        </div>
      </CenteredModal>

      {/* Private Case Tracker Modal */}
      <CenteredModal
        open={trackerModalOpen}
        onClose={() => setTrackerModalOpen(false)}
        maxWidthClass="max-w-md"
        icon={<Search className="w-4 h-4" />}
        title={tr('Track FamilyLink Case', 'FamilyLink केस ट्रैक करें')}
        subtitle={tr(
          'Enter your private Reference Code and Claim Code to view verification progress.',
          'सत्यापन प्रगति देखने के लिए अपना निजी संदर्भ कोड और क्लेम कोड दर्ज करें।'
        )}
      >
        <form onSubmit={handleTrack} className="space-y-3">
          <input
            type="text"
            required
            value={trackCode}
            onChange={(e) => setTrackCode(e.target.value)}
            placeholder={tr('Reference Code (e.g. FML-123456)', 'संदर्भ कोड (उदा. FML-123456)')}
            className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm font-mono uppercase"
          />
          <input
            type="text"
            required
            value={claimCode}
            onChange={(e) => setClaimCode(e.target.value)}
            placeholder={tr('Secret Claim Code', 'गोपनीय क्लेम कोड')}
            className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm font-mono uppercase"
          />
          {trackErr && <p className="text-xs font-semibold text-[#D94B4B]">{trackErr}</p>}
          <button
            type="submit"
            className="w-full min-h-[40px] py-2 rounded-xl bg-[#087E8B] hover:bg-[#066974] text-white text-sm font-semibold"
          >
            {tr('Track Case Progress', 'केस प्रगति ट्रैक करें')}
          </button>
        </form>
      </CenteredModal>
    </div>
  );
};
