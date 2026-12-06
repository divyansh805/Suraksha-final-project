import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Ambulance,
  Building2,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Lock,
  Plus,
  Radio,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import {
  confirmCareClockDispatch,
  createCareClockRecord,
  fetchCareClockRecommendation,
  fetchLiveHazards,
  fetchTrainingCareClockRecommendation,
  updateCareClockStatus,
} from '../../services/surakshaApi';
import type {
  CareClockAlert,
  CareClockCategory,
  CareClockPriority,
  CareClockRecord,
  CareClockStatus,
  IncidentContext,
  LiveHazardsBundle,
  NavSectionId,
  OperationalFacility,
  PrefilledTransportPlan,
  UnitRecommendation,
  UserRole,
} from '../../types/suraksha';
import { EvidenceBadge, StatusBadge, formatTimestamp, type SurakshaStatusTone } from '../ui/EvidenceBadge';
import { CenteredModal } from '../ui/CenteredModal';
import { EmptyState } from '../ui/StateViews';
import {
  SURAKSHA_CHART_COLORS,
  ChartCard,
  SurakshaBarChart,
  SurakshaDonutChart,
} from '../charts/SurakshaCharts';
import { useLanguage } from '../../i18n/LanguageContext';
import {
  translateAvailability,
  translateCareCategory,
  translateCarePriority,
  translateCareStatus,
} from '../../i18n/translations';
import type { SupportedLanguage } from '../../types/suraksha';

const CARE_CATEGORIES: CareClockCategory[] = [
  'Dialysis',
  'Oxygen dependency',
  'Insulin / Cold-chain',
  'Maternal & prenatal care',
  'Post-op / Critical follow-up',
];

export function formatLiveCountdown(
  dueAtIso: string,
  nowMs: number,
  lang: SupportedLanguage = 'en'
): {
  label: string;
  band: 'red' | 'orange' | 'yellow';
  isOverdue: boolean;
} {
  const diffMs = Date.parse(dueAtIso) - nowMs;
  if (Number.isNaN(diffMs)) {
    return { label: lang === 'hi' ? 'समय अज्ञात' : 'Time unknown', band: 'orange', isOverdue: false };
  }
  if (diffMs < 0) {
    return {
      label: lang === 'hi' ? 'अतिदेय — समीक्षा आवश्यक' : 'Overdue — Review Required',
      band: 'red',
      isOverdue: true,
    };
  }
  const totalSec = Math.floor(diffMs / 1000);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  const label =
    lang === 'hi'
      ? `${pad(hrs)}घं ${pad(mins)}मि ${pad(secs)}से`
      : `${pad(hrs)}h ${pad(mins)}m ${pad(secs)}s`;
  const band = hrs < 2 ? 'red' : hrs < 6 ? 'orange' : 'yellow';
  return { label, band, isOverdue: false };
}

type ContinuityUiStatus = 'On Track' | 'Due Soon' | 'At Risk' | 'Interrupted' | 'Needs Verification';

const CONTINUITY_STATUS_META: Record<ContinuityUiStatus, { hi: string }> = {
  'On Track': { hi: 'सही स्थिति में' },
  'Due Soon': { hi: 'शीघ्र देय' },
  'At Risk': { hi: 'जोखिम में' },
  Interrupted: { hi: 'बाधित' },
  'Needs Verification': { hi: 'सत्यापन आवश्यक' },
};

const CONTINUITY_STATUS_LIST: ContinuityUiStatus[] = [
  'On Track',
  'Due Soon',
  'At Risk',
  'Interrupted',
  'Needs Verification',
];

function mapRecordToContinuityUiStatus(rec: CareClockRecord, nowMs: number): ContinuityUiStatus {
  if (rec.status === 'interrupted') return 'Interrupted';
  if (rec.status === 'under_clinical_review') return 'Needs Verification';
  if (rec.status === 'completed') return 'On Track';
  const cd = formatLiveCountdown(rec.dueAt, nowMs);
  if (rec.status === 'due_now' || cd.band === 'red') return 'At Risk';
  if (rec.status === 'due_soon' || cd.band === 'orange') return 'Due Soon';
  return 'On Track';
}

function parseClinicianMetadata(notesRaw: string): Array<{ key: string; value: string }> {
  if (!notesRaw || !notesRaw.trim()) return [];
  return notesRaw
    .split('|')
    .map((segment) => segment.trim())
    .filter(Boolean)
    .map((segment) => {
      const idx = segment.indexOf(':');
      if (idx === -1) return { key: 'Note', value: segment };
      return {
        key: segment.slice(0, idx).trim(),
        value: segment.slice(idx + 1).trim(),
      };
    });
}

interface CareClockWorkspaceProps {
  activeIncident: IncidentContext | null;
  records: CareClockRecord[];
  alerts: CareClockAlert[];
  operationalFacilities: OperationalFacility[];
  role: UserRole;
  onRefresh: () => Promise<void>;
  onNavigate?: (sec: NavSectionId) => void;
  onOpenAuthModal: () => void;
  onFormSubmitted?: () => void;
  onInspectRecommendation?: (rec: UnitRecommendation) => void;
  onPlanTransport?: (plan: PrefilledTransportPlan) => void;
  onLoadDemo?: () => void;
}

export const CareClockWorkspace: React.FC<CareClockWorkspaceProps> = ({
  activeIncident,
  records,
  alerts,
  operationalFacilities,
  role,
  onRefresh,
  onOpenAuthModal,
  onFormSubmitted,
  onInspectRecommendation,
  onPlanTransport,
  onLoadDemo,
}) => {
  const { language, tr } = useLanguage();
  const resultsRef = useRef<HTMLDivElement | null>(null);
  const isStaffClinical = ['hospital_staff', 'hospital_incharge', 'coordinator', 'admin'].includes(role);
  const canConfirmDispatch = ['coordinator', 'hospital_incharge', 'admin'].includes(role);
  const isTrainingPreview = Boolean(activeIncident?.isTraining);
  const canView = role !== 'citizen' && (isStaffClinical || isTrainingPreview);

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [showRegisterForm, setShowRegisterForm] = useState(false);

  // Section 1 — Patient Details
  const [maskedPatientRef, setMaskedPatientRef] = useState('');
  const [ageGroup, setAgeGroup] = useState('Adult (18–59)');
  const [emergencyContactNote, setEmergencyContactNote] = useState('');

  // Section 2 — Healthcare Details
  const [facilityId, setFacilityId] = useState('');
  const [careCategory, setCareCategory] = useState<CareClockCategory>('Dialysis');
  const [departmentLabel, setDepartmentLabel] = useState('Nephrology / Critical Care');
  const [treatmentFrequency, setTreatmentFrequency] = useState('Every 48h');
  const [lastTreatmentDate, setLastTreatmentDate] = useState('');
  const [hoursUntilDue, setHoursUntilDue] = useState('1.75');
  const [priority, setPriority] = useState<CareClockPriority>('critical');
  const [assignedClinician, setAssignedClinician] = useState('');

  // Section 3 — Continuity Requirements
  const [supplyDependency, setSupplyDependency] = useState('RO Water & 3-Phase Power');
  const [electricityEquipment, setElectricityEquipment] = useState('Dialysis / Concentrator');
  const [transportNeeded, setTransportNeeded] = useState(true);
  const [alternateHospitalName, setAlternateHospitalName] = useState('');
  const [clinicianNotes, setClinicianNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Search & Filter State
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [districtFilter, setDistrictFilter] = useState<string>('all');
  const [bandFilter, setBandFilter] = useState<'all' | 'red' | 'orange' | 'completed'>('all');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');
  const [continuityFilter, setContinuityFilter] = useState<'all' | ContinuityUiStatus>('all');
  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);

  // Recommendation & Dispatch
  const [recommendation, setRecommendation] = useState<UnitRecommendation | null>(null);
  const [recLoadingId, setRecLoadingId] = useState<string | null>(null);
  const [dispatching, setDispatching] = useState(false);
  const [dispatchSuccess, setDispatchSuccess] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const scrollToResults = () => {
    window.setTimeout(() => {
      resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const districtOptions = useMemo(() => {
    const s = new Set<string>();
    records.forEach((r) => {
      if (r.district) s.add(r.district);
    });
    return Array.from(s).sort();
  }, [records]);

  const statusCounts = useMemo(() => {
    const counts: Record<ContinuityUiStatus, number> = {
      'On Track': 0,
      'Due Soon': 0,
      'At Risk': 0,
      Interrupted: 0,
      'Needs Verification': 0,
    };
    records.forEach((r) => {
      counts[mapRecordToContinuityUiStatus(r, nowMs)] += 1;
    });
    return counts;
  }, [records, nowMs]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((rec) => {
      if (categoryFilter !== 'all' && rec.careCategory !== categoryFilter) return false;
      if (districtFilter !== 'all' && rec.district !== districtFilter) return false;
      if (priorityFilter !== 'all' && rec.priority !== priorityFilter) return false;

      if (bandFilter === 'completed' && rec.status !== 'completed') return false;
      if (bandFilter === 'red' || bandFilter === 'orange') {
        const c = formatLiveCountdown(rec.dueAt, nowMs);
        if (rec.status === 'completed' || c.band !== bandFilter) return false;
      }

      if (continuityFilter !== 'all') {
        const uiStatus = mapRecordToContinuityUiStatus(rec, nowMs);
        if (uiStatus !== continuityFilter) return false;
      }

      if (!q) return true;
      return (
        rec.maskedPatientRef.toLowerCase().includes(q) ||
        rec.facilityName.toLowerCase().includes(q) ||
        rec.district.toLowerCase().includes(q) ||
        rec.supplyDependency.toLowerCase().includes(q) ||
        rec.assignedClinician.toLowerCase().includes(q)
      );
    });
  }, [records, categoryFilter, districtFilter, priorityFilter, bandFilter, continuityFilter, searchQuery, nowMs]);

  const selectedRecord = useMemo(
    () =>
      filteredRecords.find((r) => r.id === selectedRecordId) ||
      records.find((r) => r.id === selectedRecordId) ||
      filteredRecords[0] ||
      null,
    [filteredRecords, records, selectedRecordId]
  );

  const selectedMetadata = useMemo(
    () => (selectedRecord ? parseClinicianMetadata(selectedRecord.clinicianNotes) : []),
    [selectedRecord]
  );

  const boundedFacilityOptions = useMemo(() => {
    const localOps = operationalFacilities.filter((f) => !f.id.startsWith('supabase-'));
    const activeDist = (activeIncident?.districtName || '').toLowerCase();
    const activeState = (activeIncident?.stateName || '').toLowerCase();
    const directoryPool = operationalFacilities.filter((f) => f.id.startsWith('supabase-'));

    const matchedDir = directoryPool
      .filter((f) => {
        if (activeDist && f.districtName.toLowerCase().includes(activeDist)) return true;
        if (!activeDist && activeState && f.stateName.toLowerCase().includes(activeState)) return true;
        return !activeDist && !activeState;
      })
      .slice(0, 80);

    const combined = [...localOps, ...matchedDir];
    if (facilityId && !combined.some((f) => f.id === facilityId)) {
      const selectedFac = operationalFacilities.find((f) => f.id === facilityId);
      if (selectedFac) combined.unshift(selectedFac);
    }
    return combined;
  }, [operationalFacilities, activeIncident?.districtName, activeIncident?.stateName, facilityId]);

  const selectedFacilityRef = useMemo(() => {
    if (!selectedRecord) return null;
    return (
      operationalFacilities.find((f) => f.id === selectedRecord.facilityId) ||
      operationalFacilities.find(
        (f) => f.name.toLowerCase() === selectedRecord.facilityName.toLowerCase()
      ) ||
      null
    );
  }, [operationalFacilities, selectedRecord]);

  const deadlinesBucketChart = useMemo(() => {
    const counts = {
      criticalLt2h: 0,
      dueSoon2to6h: 0,
      window6to24h: 0,
      laterGt24h: 0,
      completed: 0,
    };
    records.forEach((rec) => {
      if (rec.status === 'completed') {
        counts.completed += 1;
        return;
      }
      const diffMs = Date.parse(rec.dueAt) - nowMs;
      if (Number.isNaN(diffMs) || diffMs < 2 * 3_600_000) {
        counts.criticalLt2h += 1;
      } else if (diffMs < 6 * 3_600_000) {
        counts.dueSoon2to6h += 1;
      } else if (diffMs < 24 * 3_600_000) {
        counts.window6to24h += 1;
      } else {
        counts.laterGt24h += 1;
      }
    });
    return [
      { name: tr('<2h Critical', '<2 घं गंभीर'), value: counts.criticalLt2h, color: SURAKSHA_CHART_COLORS.red },
      { name: tr('2–6h Due', '2–6 घं देय'), value: counts.dueSoon2to6h, color: SURAKSHA_CHART_COLORS.amber },
      { name: tr('6–24h', '6–24 घं'), value: counts.window6to24h, color: SURAKSHA_CHART_COLORS.teal },
      { name: tr('>24h', '>24 घं'), value: counts.laterGt24h, color: SURAKSHA_CHART_COLORS.steel },
      { name: tr('Completed', 'पूर्ण'), value: counts.completed, color: SURAKSHA_CHART_COLORS.green },
    ];
  }, [records, nowMs, tr]);

  const continuityDistributionChart = useMemo(() => {
    const colorMap: Record<ContinuityUiStatus, string> = {
      'On Track': SURAKSHA_CHART_COLORS.green,
      'Due Soon': SURAKSHA_CHART_COLORS.amber,
      'At Risk': SURAKSHA_CHART_COLORS.red,
      Interrupted: SURAKSHA_CHART_COLORS.navy,
      'Needs Verification': SURAKSHA_CHART_COLORS.teal,
    };
    return CONTINUITY_STATUS_LIST.map((st) => ({
      name: language === 'hi' ? CONTINUITY_STATUS_META[st].hi : st,
      value: statusCounts[st],
      color: colorMap[st],
    }));
  }, [statusCounts, language]);

  const categoryWorkloadChart = useMemo(() => {
    return CARE_CATEGORIES.map((cat) => ({
      name: translateCareCategory(language, cat).replace(' / ', '/'),
      value: filteredRecords.filter((r) => r.careCategory === cat).length,
      color: SURAKSHA_CHART_COLORS.teal,
    }));
  }, [filteredRecords, language]);

  if (!canView) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-[#234B6E] bg-white dark:bg-[#102A43] p-8 text-center space-y-3">
        <div className="w-12 h-12 rounded-xl bg-[#102A43]/10 dark:bg-[#173B57] text-[#102A43] dark:text-[#12A6A0] flex items-center justify-center mx-auto">
          <Lock className="w-5 h-5" />
        </div>
        <h2 className="suraksha-card-title font-display text-[#102A43] dark:text-white">
          {tr('CareClock — Authorised Clinical & Coordination Access Only', 'CareClock — केवल अधिकृत चिकित्सकीय एवं समन्वय पहुँच')}
        </h2>
        <p className="text-[14px] leading-[1.6] text-slate-600 dark:text-slate-300 max-w-md mx-auto">
          {tr(
            'Patient information is accessible only through authorised workflows. Live continuity windows (dialysis, oxygen, insulin cold-chain, maternal care) are restricted from public citizen views.',
            'रोगी जानकारी केवल अधिकृत कार्यप्रवाह से उपलब्ध है। लाइव उपचार समय-सीमाएँ (डायलिसिस, ऑक्सीजन, इंसुलिन कोल्ड-चेन, मातृ देखभाल) सार्वजनिक नागरिक दृश्य से प्रतिबंधित हैं।'
          )}
        </p>
        <button
          type="button"
          onClick={onOpenAuthModal}
          className="px-4 py-2 rounded-lg bg-[#087E8B] hover:bg-[#066974] text-white text-xs font-semibold"
        >
          {tr('Sign In as Hospital Staff / In-charge / Coordinator', 'अस्पताल स्टाफ / प्रभारी / समन्वयक के रूप में लॉगिन करें')}
        </button>
      </div>
    );
  }

  const buildPrefilledPlan = (rec: UnitRecommendation, alert?: CareClockAlert): PrefilledTransportPlan => {
    const matchedRec = records.find((r) => r.id === rec.careClockRecordId);
    const originFac =
      operationalFacilities.find(
        (f) => f.id === matchedRec?.facilityId || f.name === (alert?.facilityName || matchedRec?.facilityName)
      ) || null;
    const targetFac = rec.suggestedHospital
      ? operationalFacilities.find((f) => f.id === rec.suggestedHospital?.id) || null
      : null;

    return {
      careClockRecordId: rec.careClockRecordId,
      maskedPatientRef: rec.maskedPatientRef,
      careCategory: rec.careCategory,
      dueAt: alert?.dueAt || matchedRec?.dueAt || null,
      originFacilityId: originFac?.id || rec.currentFacilityId,
      originFacilityName: alert?.facilityName || matchedRec?.facilityName || 'Current Facility',
      originCoords: originFac ? { lat: originFac.lat, lng: originFac.lng } : null,
      targetHospitalId: rec.suggestedHospital?.id ?? null,
      targetHospitalName: rec.suggestedHospital?.name ?? null,
      targetCoords: targetFac ? { lat: targetFac.lat, lng: targetFac.lng } : null,
      recommendedUnit: rec.recommendedUnit,
      facilityRiskSummary: rec.facilityRiskSummary,
      roadRisks: rec.roadRisks,
      alternateRouteDisclaimer:
        'Estimated alternative transfer corridor shown for planning only — not a verified safe road guarantee without field clearance.',
    };
  };

  const handleEvaluateRecommendation = async (careClockId: string, openInRescueTrack = false, alert?: CareClockAlert) => {
    setRecLoadingId(careClockId);
    setErrorMsg(null);
    setDispatchSuccess(null);
    try {
      const res = isStaffClinical
        ? await fetchCareClockRecommendation(careClockId, activeIncident?.id)
        : await fetchTrainingCareClockRecommendation(careClockId, activeIncident!.id);
      setRecommendation(res.recommendation);
      onInspectRecommendation?.(res.recommendation);
      if (openInRescueTrack && onPlanTransport) {
        onPlanTransport(buildPrefilledPlan(res.recommendation, alert));
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : tr('Unable to evaluate CareGraph & RescueTrack recommendation.', 'CareGraph और RescueTrack अनुशंसा का मूल्यांकन नहीं हो सका।'));
    } finally {
      setRecLoadingId(null);
    }
  };

  const handleConfirmAssignment = async () => {
    if (!recommendation?.recommendedUnit) return;
    setDispatching(true);
    setErrorMsg(null);
    try {
      const res = await confirmCareClockDispatch({
        careClockId: recommendation.careClockRecordId,
        unitId: recommendation.recommendedUnit.id,
        targetFacilityId: recommendation.suggestedHospital?.id ?? null,
        targetFacilityName: recommendation.suggestedHospital?.name ?? null,
        incidentId: activeIncident?.id ?? null,
        note: `Coordinator confirmed dispatch after ${recommendation.facilityRiskSummary}`,
      });
      setDispatchSuccess(
        language === 'hi'
          ? `नियुक्ति पुष्ट: ${res.unit.callSign} रवाना (${res.rescueRequest.referenceCode}) · गंतव्य: ${recommendation.suggestedHospital?.name || 'प्राप्तकर्ता अस्पताल'}`
          : `Assignment Confirmed: ${res.unit.callSign} dispatched (${res.rescueRequest.referenceCode}) · Target: ${
              recommendation.suggestedHospital?.name || 'Receiving Facility'
            }`
      );
      setRecommendation(null);
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : tr('Dispatch confirmation failed.', 'डिस्पैच पुष्टि विफल रही।'));
    } finally {
      setDispatching(false);
    }
  };

  const handleClearForm = () => {
    setMaskedPatientRef('');
    setAgeGroup('Adult (18–59)');
    setEmergencyContactNote('');
    setFacilityId('');
    setDepartmentLabel('Nephrology / Critical Care');
    setTreatmentFrequency('Every 48h');
    setLastTreatmentDate('');
    setHoursUntilDue('1.75');
    setAssignedClinician('');
    setSupplyDependency('RO Water & 3-Phase Power');
    setElectricityEquipment('Dialysis / Concentrator');
    setTransportNeeded(true);
    setAlternateHospitalName('');
    setClinicianNotes('');
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!maskedPatientRef.trim()) {
      setErrorMsg(tr('Use a pseudonymous patient reference (e.g. PT-408 / Initials only).', 'कृपया छद्म रोगी संदर्भ दर्ज करें (उदा. PT-408 / केवल आद्याक्षर)।'));
      return;
    }
    const chosen = operationalFacilities.find((f) => f.id === facilityId) || operationalFacilities[0];
    const hrs = Math.max(0.25, Number(hoursUntilDue) || 4);
    const dueAt = new Date(Date.now() + hrs * 3_600_000).toISOString();

    const structuredNotesParts = [
      `Age Group: ${ageGroup}`,
      `Department: ${departmentLabel.trim() || careCategory}`,
      `Frequency: ${treatmentFrequency.trim() || 'Scheduled'}`,
      lastTreatmentDate ? `Last Treatment: ${lastTreatmentDate}` : null,
      `Transport Needed: ${transportNeeded ? 'Yes' : 'No'}`,
      transportNeeded && alternateHospitalName.trim() ? `Alternate Hospital: ${alternateHospitalName.trim()}` : null,
      electricityEquipment.trim() ? `Equipment: ${electricityEquipment.trim()}` : null,
      emergencyContactNote.trim() ? `Contact Ref: ${emergencyContactNote.trim()}` : null,
      clinicianNotes.trim() ? `Notes: ${clinicianNotes.trim()}` : null,
    ].filter(Boolean);

    setSubmitting(true);
    try {
      await createCareClockRecord({
        incidentId: activeIncident?.id ?? null,
        maskedPatientRef: maskedPatientRef.trim(),
        facilityId: chosen?.id || 'CUSTOM',
        facilityName: chosen?.name || `${activeIncident?.districtName || 'District'} Hospital`,
        stateName: chosen?.stateName || activeIncident?.stateName || 'India',
        district: chosen?.districtName || activeIncident?.districtName || 'District',
        careCategory,
        priority,
        dueAt,
        supplyDependency: [supplyDependency.trim(), electricityEquipment.trim()].filter(Boolean).join(' · ') || 'Clinical supply',
        clinicianNotes: structuredNotesParts.join(' | '),
        assignedClinician: assignedClinician.trim() || 'On-Duty Clinician',
      });
      handleClearForm();
      setShowRegisterForm(false);
      await onRefresh();
      onFormSubmitted?.();
      scrollToResults();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : tr('Unable to add continuity record.', 'उपचार निरंतरता रिकॉर्ड नहीं जोड़ा जा सका।'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleApplyFilterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onFormSubmitted?.();
    scrollToResults();
  };

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="rounded-2xl border border-slate-200 dark:border-[#234B6E] bg-white dark:bg-[#102A43] p-5 flex flex-wrap items-center justify-between gap-4 shadow-xs">
        <div className="space-y-1 max-w-2xl">
          <div className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#087E8B] dark:text-[#12A6A0]">
            <Clock className="w-4 h-4" />
            <span>{tr('CareClock · Time-Critical Continuity Desk', 'CareClock · समय-संवेदनशील उपचार निरंतरता डेस्क')}</span>
          </div>
          <h1 className="suraksha-page-title font-display text-[#102A43] dark:text-white">
            CareClock
          </h1>
          <p className="suraksha-body-text text-slate-600 dark:text-slate-300">
            {tr(
              'Track dialysis, oxygen, insulin, and maternal continuity deadlines with clinician-verified alerts.',
              'चिकित्सक-सत्यापित चेतावनियों के साथ डायलिसिस, ऑक्सीजन, इंसुलिन और मातृ देखभाल समय-सीमाओं को ट्रैक करें।'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isTrainingPreview && !isStaffClinical && (
            <span className="px-3 py-1.5 rounded-lg bg-[#E7F0F4] dark:bg-[#0D2134] border border-slate-200 dark:border-[#234B6E] text-xs font-semibold text-[#102A43] dark:text-slate-200">
              {tr('Training Drill · Coordinator Sign-In Required for Dispatch', 'प्रशिक्षण अभ्यास · डिस्पैच के लिए समन्वयक लॉगिन आवश्यक')}
            </span>
          )}
          {isStaffClinical && (
            <button
              type="button"
              onClick={() => setShowRegisterForm(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#087E8B] to-[#12A6A0] hover:opacity-95 text-white text-xs font-semibold shadow-xs whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>{tr('Register Patient Continuity Window', 'रोगी उपचार समय-सीमा पंजीकृत करें')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Privacy Notice Banner */}
      <div className="rounded-xl border border-slate-200 dark:border-[#234B6E] bg-[#E7F0F4]/60 dark:bg-[#0D2134] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-[13px]">
        <div className="flex items-center gap-2 text-[#102A43] dark:text-slate-200 font-medium">
          <ShieldCheck className="w-4 h-4 text-[#087E8B] shrink-0" />
          <span>
            {tr(
              'Authorised clinical access only. Use masked pseudonymous IDs — never enter Aadhaar numbers or unmasked names.',
              'केवल अधिकृत चिकित्सकीय पहुँच। छद्म रोगी ID का उपयोग करें — कभी भी आधार संख्या या वास्तविक नाम दर्ज न करें।'
            )}
          </span>
        </div>
        <span className="text-xs text-slate-500 dark:text-slate-400">
          {tr('Urgency bands: <2h Critical · 2–6h Due Soon · ≥6h On Track', 'तात्कालिकता स्तर: <2 घं गंभीर · 2–6 घं शीघ्र देय · ≥6 घं सही स्थिति में')}
        </span>
      </div>

      {/* TOP-FIRST SPACIOUS SEARCH & FILTER FORM */}
      <form
        onSubmit={handleApplyFilterSubmit}
        className="rounded-2xl bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E] p-5 sm:p-6 space-y-4 shadow-xs"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4 items-end">
          <div className="lg:col-span-4">
            <label className="block suraksha-label text-slate-600 dark:text-slate-300 mb-1.5">
              {tr('Patient ID / Hospital', 'रोगी ID / अस्पताल')}
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={tr('Search masked ID, hospital, clinician...', 'मास्क्ड ID, अस्पताल या चिकित्सक खोजें...')}
                className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-[14px]"
              />
            </div>
          </div>

          <div className="lg:col-span-4">
            <label className="block suraksha-label text-slate-600 dark:text-slate-300 mb-1.5">
              {tr('Treatment Category', 'उपचार श्रेणी')}
            </label>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-[14px]"
            >
              <option value="all">{tr('All Treatments', 'सभी उपचार')}</option>
              {CARE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {translateCareCategory(language, c)}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-4">
            <label className="block suraksha-label text-slate-600 dark:text-slate-300 mb-1.5">{tr('District', 'जिला')}</label>
            <select
              value={districtFilter}
              onChange={(e) => setDistrictFilter(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-[14px]"
            >
              <option value="all">{tr('All Districts', 'सभी जिले')}</option>
              {districtOptions.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4 items-end">
          <div className="lg:col-span-3">
            <label className="block suraksha-label text-slate-600 dark:text-slate-300 mb-1.5">
              {tr('Continuity Status', 'निरंतरता स्थिति')}
            </label>
            <select
              value={continuityFilter}
              onChange={(e) => setContinuityFilter(e.target.value as typeof continuityFilter)}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-[14px]"
            >
              <option value="all">{tr('All Continuity Status', 'सभी स्थितियाँ')}</option>
              {CONTINUITY_STATUS_LIST.map((st) => (
                <option key={st} value={st}>
                  {language === 'hi' ? CONTINUITY_STATUS_META[st].hi : st}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-3">
            <label className="block suraksha-label text-slate-600 dark:text-slate-300 mb-1.5">
              {tr('Clinical Priority', 'चिकित्सकीय प्राथमिकता')}
            </label>
            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-[14px]"
            >
              <option value="all">{tr('All Priorities', 'सभी प्राथमिकताएँ')}</option>
              <option value="critical">{translateCarePriority(language, 'critical')}</option>
              <option value="urgent">{translateCarePriority(language, 'urgent')}</option>
              <option value="standard">{translateCarePriority(language, 'standard')}</option>
            </select>
          </div>

          <div className="lg:col-span-6 flex flex-wrap items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setCategoryFilter('all');
                setDistrictFilter('all');
                setBandFilter('all');
                setPriorityFilter('all');
                setContinuityFilter('all');
              }}
              title={tr('Reset filters', 'फ़िल्टर रीसेट करें')}
              className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-[#234B6E] text-[13.5px] font-semibold text-slate-600 dark:text-slate-300 hover:border-[#087E8B] whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-4 h-4" />
              <span>{tr('Reset', 'रीसेट')}</span>
            </button>
            <button
              type="submit"
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#087E8B] to-[#12A6A0] hover:opacity-95 text-white text-[13.5px] font-semibold shadow-xs whitespace-nowrap shrink-0"
            >
              <Search className="w-4 h-4" />
              <span>{tr('Apply Search', 'खोज लागू करें')}</span>
            </button>
          </div>
        </div>
      </form>

      {/* Centred Modal: 3-Section Patient Continuity Registration Form */}
      <CenteredModal
        open={showRegisterForm && isStaffClinical}
        onClose={() => setShowRegisterForm(false)}
        busy={submitting}
        maxWidthClass="max-w-5xl"
        icon={<Clock className="w-5 h-5" />}
        title={tr('Register Patient Continuity Record', 'रोगी उपचार निरंतरता रिकॉर्ड पंजीकृत करें')}
        subtitle={tr(
          'Complete patient continuity profile across three clinical & transport sections.',
          'तीन चिकित्सकीय व परिवहन अनुभागों में रोगी निरंतरता प्रोफ़ाइल पूरा करें।'
        )}
      >
        <form onSubmit={handleCreate} className="space-y-5">

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="space-y-3.5 p-4 sm:p-5 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-slate-200 dark:border-[#234B6E]">
              <div className="text-[13px] font-bold text-[#087E8B] dark:text-[#12A6A0]">
                {tr('Section 1 — Patient Details', 'अनुभाग 1 — रोगी विवरण')}
              </div>
              <div>
                <label className="block text-[12.5px] font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  {tr('Pseudonymous Patient ID / Initials *', 'छद्म रोगी ID / आद्याक्षर *')}
                </label>
                <input
                  type="text"
                  required
                  value={maskedPatientRef}
                  onChange={(e) => setMaskedPatientRef(e.target.value)}
                  placeholder="e.g. PT-709 / R.S."
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-[13.5px]"
                />
              </div>
              <div>
                <label className="block text-[12.5px] font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  {tr('Age Band', 'आयु वर्ग')}
                </label>
                <select
                  value={ageGroup}
                  onChange={(e) => setAgeGroup(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-[13.5px]"
                >
                  <option value="Child (0–12)">{tr('Child (0–12)', 'बच्चा (0–12)')}</option>
                  <option value="Youth (13–17)">{tr('Youth (13–17)', 'किशोर (13–17)')}</option>
                  <option value="Adult (18–59)">{tr('Adult (18–59)', 'वयस्क (18–59)')}</option>
                  <option value="Older Adult (60+)">{tr('Older Adult (60+)', 'वरिष्ठ नागरिक (60+)')}</option>
                </select>
              </div>
              <div>
                <label className="block text-[12.5px] font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  {tr('Caregiver Contact Ref', 'देखभालकर्ता संपर्क संदर्भ')}
                </label>
                <input
                  type="text"
                  value={emergencyContactNote}
                  onChange={(e) => setEmergencyContactNote(e.target.value)}
                  placeholder={tr('Masked phone or ward desk extension', 'मास्क्ड फ़ोन या वार्ड डेस्क नंबर')}
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-[13.5px]"
                />
              </div>
            </div>

            <div className="space-y-3.5 p-4 sm:p-5 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-slate-200 dark:border-[#234B6E]">
              <div className="text-[13px] font-bold text-[#087E8B] dark:text-[#12A6A0]">
                {tr('Section 2 — Clinical Window', 'अनुभाग 2 — चिकित्सकीय समय-सीमा')}
              </div>
              <div>
                <label className="block text-[12.5px] font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  {tr('Current Hospital / Facility', 'वर्तमान अस्पताल / केंद्र')}
                </label>
                <select
                  value={facilityId}
                  onChange={(e) => setFacilityId(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-[13.5px]"
                >
                  <option value="">
                    {boundedFacilityOptions.length > 0
                      ? tr('Select hospital...', 'अस्पताल चुनें...')
                      : tr('Default active district hospital', 'डिफ़ॉल्ट सक्रिय जिला अस्पताल')}
                  </option>
                  {boundedFacilityOptions.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name} ({f.districtName})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12.5px] font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                    {tr('Care Category', 'देखभाल श्रेणी')}
                  </label>
                  <select
                    value={careCategory}
                    onChange={(e) => setCareCategory(e.target.value as CareClockCategory)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-[13.5px]"
                  >
                    {CARE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {translateCareCategory(language, c)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[12.5px] font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                    {tr('Priority', 'प्राथमिकता')}
                  </label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as CareClockPriority)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-[13.5px]"
                  >
                    <option value="critical">{translateCarePriority(language, 'critical')}</option>
                    <option value="urgent">{translateCarePriority(language, 'urgent')}</option>
                    <option value="standard">{translateCarePriority(language, 'standard')}</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12.5px] font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                    {tr('Department', 'विभाग')}
                  </label>
                  <input
                    type="text"
                    value={departmentLabel}
                    onChange={(e) => setDepartmentLabel(e.target.value)}
                    placeholder={tr('Department', 'विभाग')}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-[13.5px]"
                  />
                </div>
                <div>
                  <label className="block text-[12.5px] font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                    {tr('Frequency', 'आवृत्ति')}
                  </label>
                  <input
                    type="text"
                    value={treatmentFrequency}
                    onChange={(e) => setTreatmentFrequency(e.target.value)}
                    placeholder={tr('e.g. Every 48h', 'उदा. हर 48 घंटे')}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-[13.5px]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12.5px] font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                    {tr('Last Treatment Date', 'पिछले उपचार की तिथि')}
                  </label>
                  <input
                    type="date"
                    value={lastTreatmentDate}
                    onChange={(e) => setLastTreatmentDate(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-[13.5px]"
                  />
                </div>
                <div>
                  <label className="block text-[12.5px] font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                    {tr('Hours Until Due *', 'अगले उपचार तक घंटे *')}
                  </label>
                  <input
                    type="number"
                    step="0.25"
                    min="0.25"
                    value={hoursUntilDue}
                    onChange={(e) => setHoursUntilDue(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-[13.5px] tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[12.5px] font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  {tr('Responsible Clinician', 'ज़िम्मेदार चिकित्सक')}
                </label>
                <input
                  type="text"
                  value={assignedClinician}
                  onChange={(e) => setAssignedClinician(e.target.value)}
                  placeholder={tr('On-duty physician / nursing officer', 'ड्यूटी चिकित्सक / नर्सिंग अधिकारी')}
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-[13.5px]"
                />
              </div>
            </div>

            <div className="space-y-3.5 p-4 sm:p-5 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-slate-200 dark:border-[#234B6E]">
              <div className="text-[13px] font-bold text-[#087E8B] dark:text-[#12A6A0]">
                {tr('Section 3 — Continuity Requirements', 'अनुभाग 3 — निरंतरता आवश्यकताएँ')}
              </div>
              <div>
                <label className="block text-[12.5px] font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  {tr('Supply / Infrastructure Dependency', 'आपूर्ति / बुनियादी ढांचा निर्भरता')}
                </label>
                <input
                  type="text"
                  value={supplyDependency}
                  onChange={(e) => setSupplyDependency(e.target.value)}
                  placeholder={tr('e.g. Medical Oxygen / RO Water', 'उदा. मेडिकल ऑक्सीजन / RO पानी')}
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-[13.5px]"
                />
              </div>
              <div>
                <label className="block text-[12.5px] font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  {tr('Power-Dependent Equipment', 'बिजली-आधारित उपकरण')}
                </label>
                <input
                  type="text"
                  value={electricityEquipment}
                  onChange={(e) => setElectricityEquipment(e.target.value)}
                  placeholder={tr('e.g. Ventilator / Cold-chain fridge', 'उदा. वेंटिलेटर / कोल्ड-चेन फ्रिज')}
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-[13.5px]"
                />
              </div>
              <label className="flex items-center gap-2 text-[13px] font-medium text-[#102A43] dark:text-slate-200 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={transportNeeded}
                  onChange={(e) => setTransportNeeded(e.target.checked)}
                  className="rounded border-slate-300 text-[#087E8B]"
                />
                <span>{tr('Alternate hospital transfer / ambulance may be needed', 'वैकल्पिक अस्पताल स्थानांतरण / एम्बुलेंस आवश्यक हो सकती है')}</span>
              </label>
              {transportNeeded && (
                <div>
                  <label className="block text-[12.5px] font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                    {tr('Preferred Alternate Hospital', 'पसंदीदा वैकल्पिक अस्पताल')}
                  </label>
                  <input
                    type="text"
                    value={alternateHospitalName}
                    onChange={(e) => setAlternateHospitalName(e.target.value)}
                    placeholder={tr('e.g. Base Hospital Srinagar / AIIMS Rishikesh', 'उदा. बेस अस्पताल श्रीनगर / एम्स ऋषिकेश')}
                    className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-[13.5px]"
                  />
                </div>
              )}
              <div>
                <label className="block text-[12.5px] font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  {tr('Special Assistance / Clinical Notes', 'विशेष सहायता / चिकित्सकीय नोट्स')}
                </label>
                <textarea
                  rows={2}
                  value={clinicianNotes}
                  onChange={(e) => setClinicianNotes(e.target.value)}
                  placeholder={tr('Mobility support, stretcher/oxygen requirements...', 'मोबिलिटी सहायता, स्ट्रेचर/ऑक्सीजन आवश्यकताएँ...')}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-[13.5px]"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-[#234B6E]">
            <button
              type="button"
              onClick={handleClearForm}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-[#234B6E] text-[13px] font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap"
            >
              {tr('Clear Form', 'फ़ॉर्म साफ़ करें')}
            </button>
            <button
              type="button"
              onClick={() => setShowRegisterForm(false)}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-[#234B6E] text-[13px] font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap"
            >
              {tr('Cancel', 'रद्द करें')}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-[#087E8B] hover:bg-[#066974] text-white text-[13px] font-semibold whitespace-nowrap"
            >
              {submitting ? tr('Saving Record...', 'रिकॉर्ड सहेजा जा रहा है...') : tr('Save Patient Record', 'रोगी रिकॉर्ड सहेजें')}
            </button>
          </div>
        </form>
      </CenteredModal>

      {/* IMMEDIATE 5-STATUS CONTINUITY SUMMARY STRIP */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {CONTINUITY_STATUS_LIST.map((st) => {
          const active = continuityFilter === st;
          return (
            <button
              key={st}
              type="button"
              onClick={() => setContinuityFilter(active ? 'all' : st)}
              className={`text-left rounded-xl border p-3.5 transition-all ${
                active
                  ? 'border-[#087E8B] bg-[#E7F0F4] dark:bg-[#173B57] ring-1 ring-[#087E8B]/30'
                  : 'border-slate-200 dark:border-[#234B6E] bg-white dark:bg-[#102A43] hover:border-[#087E8B]/60'
              }`}
            >
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {language === 'hi' ? CONTINUITY_STATUS_META[st].hi : st}
              </div>
              <div className="font-display text-[22px] font-semibold text-[#102A43] dark:text-white tabular-nums mt-0.5">
                {statusCounts[st]}
              </div>
              <div className="text-xs text-[#087E8B] dark:text-[#12A6A0] font-medium mt-0.5">
                {active ? tr('Click to clear filter', 'फ़िल्टर हटाएँ') : tr('Filter queue', 'सूची फ़िल्टर करें')}
              </div>
            </button>
          );
        })}
      </div>

      {dispatchSuccess && (
        <div className="p-3.5 rounded-xl bg-[#26966F]/12 border border-[#26966F]/40 text-xs font-semibold text-[#26966F] dark:text-[#3FC093] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{dispatchSuccess}</span>
        </div>
      )}

      {/* Explainable At-Risk Treatment Alerts */}
      {alerts.length > 0 && (
        <div className="rounded-2xl border border-slate-200 dark:border-[#234B6E] bg-white dark:bg-[#102A43] p-4 space-y-3 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[15px] font-semibold text-[#102A43] dark:text-white">
              <AlertCircle className="w-4 h-4 text-[#D94B4B]" />
              <span>{tr('At-Risk Treatment Windows', 'जोखिम में उपचार समय-सीमाएँ')} ({alerts.length})</span>
            </div>
            <span className="suraksha-meta-label text-slate-500 dark:text-slate-400">
              {tr('Clinician & Coordinator confirmation required before dispatch', 'डिस्पैच से पहले चिकित्सक व समन्वयक की पुष्टि आवश्यक है')}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {alerts.map((alr) => {
              const countdown = formatLiveCountdown(alr.dueAt, nowMs, language);
              return (
                <div
                  key={alr.id}
                  className="p-4 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-slate-200 dark:border-[#234B6E] space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[15px] font-semibold text-[#102A43] dark:text-white truncate">
                        {alr.maskedPatientRef} · {translateCareCategory(language, alr.careCategory)}
                      </div>
                      <div className="text-[13px] text-slate-600 dark:text-slate-300 truncate">{alr.facilityName}</div>
                    </div>
                    <span
                      className={`font-mono text-[13px] font-semibold tabular-nums shrink-0 ${
                        countdown.band === 'red' ? 'text-[#D94B4B]' : 'text-[#087E8B] dark:text-[#12A6A0]'
                      }`}
                    >
                      {countdown.label}
                    </span>
                  </div>

                  <div className="text-[13px] text-slate-700 dark:text-slate-200 leading-[1.5]">
                    {alr.triggerReasons.join(' · ')}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-[#234B6E]">
                    <span className="text-xs font-medium text-[#087E8B] dark:text-[#12A6A0]">
                      {alr.recommendedAction}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={recLoadingId === alr.recordId}
                        onClick={() => void handleEvaluateRecommendation(alr.recordId, false, alr)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-[#102A43] dark:text-white text-xs font-semibold hover:border-[#087E8B] whitespace-nowrap"
                      >
                        {tr('Check Risk', 'जोखिम जाँचें')}
                      </button>
                      <button
                        type="button"
                        disabled={recLoadingId === alr.recordId}
                        onClick={() => void handleEvaluateRecommendation(alr.recordId, true, alr)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#087E8B] hover:bg-[#066974] text-white text-xs font-semibold whitespace-nowrap"
                      >
                        <Ambulance className="w-3.5 h-3.5" />
                        <span>{recLoadingId === alr.recordId ? tr('Preparing...', 'तैयार हो रहा है...') : tr('Plan Transport', 'परिवहन योजना बनाएँ')}</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* CareClock -> CareGraph -> RescueTrack Unit Recommendation Card */}
      {recommendation && (
        <div className="rounded-2xl border border-[#087E8B] bg-[#E7F0F4]/70 dark:bg-[#0D2134] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-[#102A43] dark:text-white">
              <ShieldCheck className="w-4 h-4 text-[#087E8B]" />
              <span>
                {tr('Integrated Transfer Recommendation', 'एकीकृत स्थानांतरण अनुशंसा')} · {recommendation.maskedPatientRef} ({translateCareCategory(language, recommendation.careCategory)})
              </span>
            </div>
            <button
              type="button"
              onClick={() => setRecommendation(null)}
              className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-white"
            >
              {tr('Dismiss', 'बंद करें')}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E] space-y-1">
              <div className="font-bold text-[#D94B4B]">{tr('1. CareGraph Risk Check', '1. CareGraph जोखिम जाँच')}</div>
              <div className="text-slate-700 dark:text-slate-200">{recommendation.facilityRiskSummary}</div>
              {recommendation.roadRisks.length > 0 && (
                <div className="font-semibold text-[#D94B4B]">{recommendation.roadRisks.join(' · ')}</div>
              )}
            </div>

            <div className="p-3 rounded-lg bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E] space-y-1">
              <div className="font-bold text-[#26966F] flex items-center gap-1">
                <Building2 className="w-3.5 h-3.5" />
                <span>{tr('2. Nearest Verified Hospital', '2. निकटतम सत्यापित अस्पताल')}</span>
              </div>
              {recommendation.suggestedHospital ? (
                <>
                  <div className="font-bold text-[#102A43] dark:text-white">
                    {recommendation.suggestedHospital.name}
                  </div>
                  <div className="text-slate-600 dark:text-slate-300 tabular-nums">
                    ~{recommendation.suggestedHospital.distanceKm} {tr('km (Estimated)', 'किमी (अनुमानित)')} · {tr('Oxygen:', 'ऑक्सीजन:')}{' '}
                    {translateAvailability(language, recommendation.suggestedHospital.oxygenStatus)} · {tr('Dialysis:', 'डायलिसिस:')}{' '}
                    {translateAvailability(language, recommendation.suggestedHospital.dialysisStatus)}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {recommendation.suggestedHospital.reason}
                  </div>
                </>
              ) : (
                <div className="text-slate-600 dark:text-slate-300">
                  {tr(
                    'No alternate verified operational facility within range — verify receiving ward manually.',
                    'सीमा के भीतर कोई वैकल्पिक सत्यापित अस्पताल नहीं मिला — प्राप्तकर्ता वार्ड की मैन्युअल पुष्टि करें।'
                  )}
                </div>
              )}
            </div>

            <div className="p-3 rounded-lg bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E] space-y-1">
              <div className="font-bold text-[#087E8B] flex items-center gap-1">
                <Ambulance className="w-3.5 h-3.5" />
                <span>{tr('3. Suggested RescueTrack Unit', '3. सुझाई गई RescueTrack इकाई')}</span>
              </div>
              {recommendation.recommendedUnit ? (
                <>
                  <div className="font-bold text-[#102A43] dark:text-white">
                    {recommendation.recommendedUnit.callSign} ({recommendation.recommendedUnit.unitType})
                  </div>
                  <div className="text-slate-600 dark:text-slate-300 tabular-nums">
                    {recommendation.recommendedUnit.distanceKm !== null
                      ? `~${recommendation.recommendedUnit.distanceKm} ${tr('km away · ', 'किमी दूर · ')}`
                      : ''}
                    GPS: {recommendation.recommendedUnit.gpsFreshness.toUpperCase()}
                    {activeIncident?.isTraining ? ` · ${tr('SIMULATION', 'अभ्यास')}` : ''}
                  </div>
                </>
              ) : (
                <div className="text-slate-600 dark:text-slate-300">
                  {tr(
                    'No available unit found — dial 108 or register unit in RescueTrack.',
                    'कोई उपलब्ध इकाई नहीं मिली — 108 पर कॉल करें या RescueTrack में इकाई दर्ज करें।'
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-[#234B6E]">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              {tr('No ambulance is auto-dispatched. Human coordinator confirmation is required.', 'कोई भी एम्बुलेंस स्वतः डिस्पैच नहीं होती। मानवीय समन्वयक पुष्टि आवश्यक है।')}
            </span>
            {recommendation.recommendedUnit &&
              (canConfirmDispatch ? (
                <button
                  type="button"
                  disabled={dispatching}
                  onClick={() => void handleConfirmAssignment()}
                  className="px-4 py-2 rounded-lg bg-[#26966F] hover:bg-[#1f7d5c] text-white text-xs font-bold"
                >
                  {dispatching ? tr('Confirming Dispatch...', 'डिस्पैच पुष्ट हो रहा है...') : tr('Confirm Assignment & Dispatch Unit', 'नियुक्ति पुष्ट करें व इकाई भेजें')}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onOpenAuthModal}
                  className="px-4 py-2 rounded-lg bg-[#102A43] text-white text-xs font-bold"
                >
                  {tr('Sign In as Coordinator to Confirm Assignment', 'नियुक्ति की पुष्टि के लिए समन्वयक के रूप में लॉगिन करें')}
                </button>
              ))}
          </div>
        </div>
      )}

      {errorMsg && <p className="text-xs font-semibold text-[#D94B4B]">{errorMsg}</p>}

      {/* PRIMARY WORKSPACE: Patient Continuity Queue + Side Treatment Timeline Panel */}
      <div ref={resultsRef} className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start scroll-mt-20">
        {/* Left: Readable Patient Table / Structured Continuity Queue */}
        <div className="lg:col-span-7">
          <div className="rounded-2xl bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E] p-4 space-y-3 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="suraksha-card-title text-[#102A43] dark:text-white flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#087E8B]" />
                <span>{tr('Patient Continuity Queue', 'रोगी उपचार निरंतरता कतार')} ({filteredRecords.length})</span>
              </h2>
              <div className="flex flex-wrap gap-1 bg-[#F4F7FA] dark:bg-[#0D2134] p-1 rounded-lg border border-slate-200 dark:border-[#234B6E] text-xs font-medium">
                {(
                  [
                    { id: 'all', label: tr('All', 'सभी') },
                    { id: 'red', label: tr('Critical (<2h)', 'गंभीर (<2 घं)') },
                    { id: 'orange', label: tr('Due (2-6h)', 'देय (2-6 घं)') },
                    { id: 'completed', label: tr('Completed', 'पूर्ण') },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setBandFilter(tab.id)}
                    className={`px-2 py-1 rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      bandFilter === tab.id
                        ? 'bg-[#087E8B] text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:text-[#102A43]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredRecords.length === 0 ? (
              <EmptyState
                title={tr('No CareClock treatment deadlines match', 'कोई CareClock उपचार समय-सीमा मेल नहीं खाती')}
                description={tr(
                  'Patients requiring time-critical dialysis, oxygen support, insulin cold-chain, or maternal care appear here with live countdowns.',
                  'डायलिसिस, ऑक्सीजन सहायता, इंसुलिन कोल्ड-चेन या मातृ देखभाल वाले रोगी यहाँ लाइव काउंटडाउन के साथ दिखते हैं।'
                )}
                reason={tr('No active treatment windows match the current filters or location.', 'वर्तमान फ़िल्टर या स्थान से कोई सक्रिय उपचार समय-सीमा मेल नहीं खाती।')}
                nextAction={
                  isStaffClinical
                    ? tr('Click "Register Patient Continuity Window" above or adjust your active filters.', 'ऊपर "रोगी उपचार समय-सीमा पंजीकृत करें" पर क्लिक करें या फ़िल्टर बदलें।')
                    : tr('Clear active filters or select another operational location.', 'फ़िल्टर साफ़ करें या कोई अन्य सक्रिय स्थान चुनें।')
                }
              />
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-[#234B6E]">
                {filteredRecords.map((rec) => {
                  const countdown = formatLiveCountdown(rec.dueAt, nowMs, language);
                  const uiStatus = mapRecordToContinuityUiStatus(rec, nowMs);
                  const isSelected = selectedRecord?.id === rec.id;
                  const meta = parseClinicianMetadata(rec.clinicianNotes);
                  const frequency = meta.find((m) => m.key.toLowerCase() === 'frequency')?.value;

                  return (
                    <div
                      key={rec.id}
                      onClick={() => setSelectedRecordId(rec.id)}
                      className={`py-3.5 px-3 rounded-xl cursor-pointer transition-colors space-y-2 ${
                        isSelected
                          ? 'bg-[#E7F0F4]/60 dark:bg-[#0D2134] ring-1 ring-[#087E8B]/40'
                          : 'hover:bg-[#F4F7FA]/70 dark:hover:bg-[#0D2134]/60'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[15px] font-semibold text-[#102A43] dark:text-white">
                              {rec.maskedPatientRef}
                            </span>
                            <span className="text-[13px] font-medium text-[#087E8B] dark:text-[#12A6A0]">
                              {translateCareCategory(language, rec.careCategory)}
                              {frequency ? ` · ${frequency}` : ''}
                            </span>
                            <StatusBadge status={uiStatus as SurakshaStatusTone} />
                          </div>
                          <div className="text-[12.5px] text-slate-600 dark:text-slate-300">
                            {rec.facilityName} ({rec.district}) · {tr('Scheduled:', 'निर्धारित समय:')}{' '}
                            <strong className="tabular-nums">{formatTimestamp(rec.dueAt, language)}</strong>
                          </div>
                        </div>

                        <span
                          className={`font-mono text-[13px] font-semibold tabular-nums shrink-0 ${
                            rec.status === 'completed'
                              ? 'text-[#26966F]'
                              : countdown.band === 'red'
                                ? 'text-[#D94B4B]'
                                : 'text-[#087E8B] dark:text-[#12A6A0]'
                          }`}
                        >
                          {rec.status === 'completed' ? translateCareStatus(language, 'completed') : countdown.label}
                        </span>
                      </div>

                      <div className="text-[12.5px] text-slate-600 dark:text-slate-300">
                        {tr('Dependency:', 'निर्भरता:')} <strong>{rec.supplyDependency}</strong> · {tr('Clinician:', 'चिकित्सक:')} {rec.assignedClinician}
                      </div>

                      {isStaffClinical && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          {(['due_now', 'under_clinical_review', 'completed', 'interrupted'] as CareClockStatus[]).map((st) => (
                            <button
                              key={st}
                              type="button"
                              disabled={rec.status === st}
                              onClick={async (e) => {
                                e.stopPropagation();
                                await updateCareClockStatus(rec.id, st);
                                await onRefresh();
                              }}
                              className={`px-2.5 py-1 rounded text-xs font-semibold border transition-colors ${
                                rec.status === st
                                  ? 'bg-[#102A43] text-white border-[#102A43]'
                                  : 'bg-white dark:bg-[#0D2134] border-slate-300 dark:border-[#234B6E] text-slate-700 dark:text-slate-200 hover:border-[#087E8B]'
                              }`}
                            >
                              {translateCareStatus(language, st)}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right: Dedicated Patient Detail & Treatment Timeline Panel */}
        <div className="lg:col-span-5">
          <div className="rounded-2xl bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E] p-5 space-y-4 shadow-xs">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-[#234B6E] pb-3">
              <div className="flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-[#087E8B]" />
                <h2 className="suraksha-card-title text-[#102A43] dark:text-white">
                  {tr('Patient Detail & Treatment Timeline', 'रोगी विवरण एवं उपचार समयरेखा')}
                </h2>
              </div>
              {selectedRecord && (
                <StatusBadge status={mapRecordToContinuityUiStatus(selectedRecord, nowMs) as SurakshaStatusTone} />
              )}
            </div>

            {!selectedRecord ? (
              <p className="text-[13.5px] text-slate-500 dark:text-slate-400 py-6 text-center">
                {tr(
                  'Select a patient record on the left to inspect treatment frequency, milestones, equipment needs, and authorised audit history.',
                  'उपचार आवृत्ति, चरण, उपकरण आवश्यकताएँ और ऑडिट इतिहास देखने के लिए बाईं ओर किसी रोगी रिकॉर्ड का चयन करें।'
                )}
              </p>
            ) : (
              <div className="space-y-4">
                <div className="p-3.5 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-slate-200 dark:border-[#234B6E] space-y-1">
                  <div className="text-[15px] font-semibold text-[#102A43] dark:text-white">
                    {selectedRecord.maskedPatientRef} · {translateCareCategory(language, selectedRecord.careCategory)}
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-300">
                    {selectedRecord.facilityName} · {selectedRecord.district}, {selectedRecord.stateName}
                  </div>
                  <div className="text-xs text-slate-500">
                    {tr('Priority:', 'प्राथमिकता:')} <strong>{translateCarePriority(language, selectedRecord.priority)}</strong> · {tr('Clinician:', 'चिकित्सक:')}{' '}
                    {selectedRecord.assignedClinician}
                  </div>
                  {selectedFacilityRef &&
                    (selectedFacilityRef.directoryTotalBeds != null || selectedFacilityRef.directorySpecialties) && (
                      <div className="pt-1.5 mt-1.5 border-t border-slate-200 dark:border-[#234B6E] text-xs text-slate-600 dark:text-slate-300">
                        <span className="font-semibold text-[#087E8B] dark:text-[#12A6A0]">{tr('Directory Ref:', 'निर्देशिका संदर्भ:')}</span>{' '}
                        {selectedFacilityRef.directoryTotalBeds != null
                          ? `${selectedFacilityRef.directoryTotalBeds} ${tr('declared total beds', 'घोषित कुल बेड')}`
                          : tr('Beds not reported', 'बेड दर्ज नहीं')}
                        {selectedFacilityRef.directorySpecialties
                          ? ` · ${tr('Specialties:', 'विशेषताएँ:')} ${selectedFacilityRef.directorySpecialties}`
                          : ''}
                        {' · '}
                        <span className="text-slate-500 dark:text-slate-400">
                          {tr('Reference only — never used for deadlines or O₂ readiness', 'केवल संदर्भ — समय-सीमा या ऑक्सीजन तैयारी हेतु उपयोग नहीं')}
                        </span>
                      </div>
                    )}
                </div>

                {/* Structured Treatment Schedule & Clinical Fields */}
                {selectedMetadata.length > 0 && (
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    {selectedMetadata.map((item) => (
                      <div
                        key={`${item.key}-${item.value}`}
                        className="p-2.5 rounded-lg bg-[#F4F7FA] dark:bg-[#0D2134] border border-slate-200 dark:border-[#234B6E]"
                      >
                        <div className="text-xs text-slate-500 dark:text-slate-400">{item.key}</div>
                        <div className="font-semibold text-[#102A43] dark:text-white mt-0.5">{item.value}</div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Vertical Milestone Timeline */}
                <ol className="space-y-3 text-xs border-t border-slate-200 dark:border-[#234B6E] pt-3">
                  <li className="flex items-start gap-2.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#087E8B] mt-1 shrink-0" />
                    <div>
                      <div className="font-semibold text-[#102A43] dark:text-white">
                        {tr('1. Continuity Window Logged', '1. उपचार समय-सीमा दर्ज')}
                      </div>
                      <div className="text-slate-500 dark:text-slate-400 tabular-nums">
                        {formatTimestamp(selectedRecord.createdAt, language)}
                      </div>
                    </div>
                  </li>

                  <li className="flex items-start gap-2.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#102A43] dark:bg-[#12A6A0] mt-1 shrink-0" />
                    <div>
                      <div className="font-semibold text-[#102A43] dark:text-white">
                        {tr('2. Next Scheduled Treatment', '2. अगला निर्धारित उपचार')}
                      </div>
                      <div className="font-mono font-semibold text-[#087E8B] dark:text-[#12A6A0] tabular-nums">
                        {formatTimestamp(selectedRecord.dueAt, language)} ({formatLiveCountdown(selectedRecord.dueAt, nowMs, language).label})
                      </div>
                    </div>
                  </li>

                  <li className="flex items-start gap-2.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-slate-400 mt-1 shrink-0" />
                    <div>
                      <div className="font-semibold text-[#102A43] dark:text-white">
                        {tr('3. Critical Dependencies', '3. महत्वपूर्ण निर्भरताएँ')}
                      </div>
                      <div className="text-slate-600 dark:text-slate-300 mt-0.5">{selectedRecord.supplyDependency}</div>
                    </div>
                  </li>

                  <li className="flex items-start gap-2.5">
                    <span
                      className={`w-2.5 h-2.5 rounded-full mt-1 shrink-0 ${
                        selectedRecord.status === 'interrupted'
                          ? 'bg-[#D94B4B]'
                          : selectedRecord.status === 'completed'
                            ? 'bg-[#26966F]'
                            : 'bg-[#087E8B]'
                      }`}
                    />
                    <div>
                      <div className="font-semibold text-[#102A43] dark:text-white">
                        {tr('4. Operational State', '4. परिचालन स्थिति')} ({translateCareStatus(language, selectedRecord.status)})
                      </div>
                      {selectedRecord.auditHistory && selectedRecord.auditHistory.length > 0 ? (
                        <div className="mt-1 space-y-1">
                          {selectedRecord.auditHistory.slice(-3).map((entry) => (
                            <div key={entry.id} className="text-xs text-slate-500 dark:text-slate-400">
                              <UserCheck className="w-3 h-3 inline mr-1 text-[#087E8B]" />
                              {entry.action} · {entry.actorName} ({formatTimestamp(entry.timestamp, language)})
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="text-xs text-slate-500">
                          {tr('Last updated:', 'अंतिम अपडेट:')} {formatTimestamp(selectedRecord.updatedAt, language)}
                        </div>
                      )}
                    </div>
                  </li>
                </ol>

                {/* Cross-Module Actions */}
                <div className="pt-3 border-t border-slate-200 dark:border-[#234B6E] flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={recLoadingId === selectedRecord.id}
                    onClick={() => void handleEvaluateRecommendation(selectedRecord.id, false)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-[#234B6E] text-xs font-semibold text-[#102A43] dark:text-white hover:border-[#087E8B]"
                  >
                    <ShieldAlert className="w-3.5 h-3.5 text-[#087E8B]" />
                    <span>{tr('Evaluate CareGraph Risk', 'CareGraph जोखिम जाँचें')}</span>
                  </button>
                  <button
                    type="button"
                    disabled={recLoadingId === selectedRecord.id}
                    onClick={() => void handleEvaluateRecommendation(selectedRecord.id, true)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#087E8B] hover:bg-[#066974] text-white text-xs font-semibold"
                  >
                    <Ambulance className="w-3.5 h-3.5" />
                    <span>{recLoadingId === selectedRecord.id ? tr('Preparing...', 'तैयार हो रहा है...') : tr('Plan Transport', 'परिवहन योजना बनाएँ')}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* CareClock Continuity Analytics (3 Real-Data Charts, No Map) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <ChartCard
          title={tr('Upcoming Treatment Deadlines', 'आगामी उपचार समय-सीमाएँ')}
          subtitle={tr('Live countdown windows by urgency band', 'तात्कालिकता स्तर के अनुसार लाइव काउंटडाउन')}
          rightMeta={`${records.length} ${tr('logged', 'दर्ज')}`}
        >
          <SurakshaBarChart
            data={deadlinesBucketChart}
            primaryLabel={tr('Patients', 'रोगी')}
            emptyMessage={tr('No treatment deadlines logged', 'कोई उपचार समय-सीमा दर्ज नहीं')}
            emptyDetail={tr('Register a patient continuity window or load the Chamoli scenario.', 'रोगी उपचार समय-सीमा दर्ज करें या चमोली परिदृश्य लोड करें।')}
          />
        </ChartCard>

        <ChartCard
          title={tr('Continuity Status Distribution', 'निरंतरता स्थिति वितरण')}
          subtitle={tr('Clinical status across active continuity records', 'सक्रिय उपचार रिकॉर्ड में चिकित्सकीय स्थिति')}
          rightMeta={`${statusCounts['At Risk']} ${tr('at risk', 'जोखिम में')}`}
        >
          <SurakshaDonutChart
            data={continuityDistributionChart}
            centerLabel={tr('Records', 'रिकॉर्ड')}
            emptyMessage={tr('No continuity records', 'कोई निरंतरता रिकॉर्ड नहीं')}
            emptyDetail={tr('Continuity statuses populate as clinical records are tracked.', 'रिकॉर्ड ट्रैक होने पर स्थिति यहाँ दिखेगी।')}
          />
        </ChartCard>

        <ChartCard
          title={tr('Treatment Category Workload', 'उपचार श्रेणी कार्यभार')}
          subtitle={tr('Filtered patients by critical dependency', 'मुख्य निर्भरता के अनुसार फ़िल्टर किए गए रोगी')}
          rightMeta={`${filteredRecords.length} ${tr('shown', 'प्रदर्शित')}`}
        >
          <SurakshaBarChart
            data={categoryWorkloadChart}
            horizontal
            primaryLabel={tr('Patients', 'रोगी')}
            emptyMessage={tr('No category records match', 'कोई श्रेणी रिकॉर्ड मेल नहीं खाता')}
            emptyDetail={tr('Adjust filters above to inspect workload across treatment lines.', 'उपचार श्रेणियों का कार्यभार देखने के लिए ऊपर फ़िल्टर बदलें।')}
          />
        </ChartCard>
      </div>

      {/* Collapsible Official Hazard & Alert Archive Context */}
      <CareClockHazardContextPanel activeIncidentId={activeIncident?.id ?? null} />
    </div>
  );
};

const CareClockHazardContextPanel: React.FC<{ activeIncidentId: string | null }> = ({
  activeIncidentId,
}) => {
  const { language, tr } = useLanguage();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [bundle, setBundle] = useState<LiveHazardsBundle | null>(null);

  useEffect(() => {
    if (!open || bundle || loading) return;
    let cancelled = false;
    setLoading(true);
    fetchLiveHazards(activeIncidentId)
      .then((res) => {
        if (!cancelled) setBundle(res);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, bundle, loading, activeIncidentId]);

  useEffect(() => {
    setBundle(null);
  }, [activeIncidentId]);

  return (
    <div className="rounded-2xl bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E] overflow-hidden shadow-xs">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-left hover:bg-[#F4F7FA]/70 dark:hover:bg-[#0D2134] transition-colors"
      >
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[#102A43] dark:text-white">
          <Radio className="w-4 h-4 text-[#087E8B]" />
          <span>{tr('Official Hazard & Alert Archive Context (NDMA SACHET, USGS, NASA, IMD)', 'आधिकारिक आपदा व चेतावनी अभिलेख संदर्भ (NDMA SACHET, USGS, NASA, IMD)')}</span>
          <EvidenceBadge status="Official source" />
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <span>{open ? tr('Hide', 'छुपाएँ') : tr('Inspect hazard context', 'आपदा संदर्भ देखें')}</span>
          {open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </div>
      </button>

      {open && (
        <div className="p-4 pt-2 border-t border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA]/60 dark:bg-[#0D2134]/70 space-y-3 text-xs">
          {loading && !bundle ? (
            <div className="py-3 text-slate-500">{tr('Loading official hazard feeds & archived alerts…', 'आधिकारिक आपदा फ़ीड व अभिलेख चेतावनियाँ लोड हो रही हैं…')}</div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="p-3 rounded-xl bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E] space-y-1.5">
                <div className="font-bold text-[#102A43] dark:text-white">
                  NDMA SACHET ({bundle?.sachetAlerts.length ?? 0} {tr('active', 'सक्रिय')})
                </div>
                {(bundle?.matchedIncidentAlerts.length ? bundle.matchedIncidentAlerts : bundle?.sachetAlerts || [])
                  .slice(0, 3)
                  .map((a) => (
                    <div key={a.identifier} className="p-2 rounded-lg bg-[#F4F7FA] dark:bg-[#0D2134]">
                      <div className="font-semibold text-[#102A43] dark:text-white truncate">{a.disasterType}</div>
                      <div className="text-xs text-slate-500 truncate">{a.areaDescription}</div>
                    </div>
                  ))}
              </div>

              <div className="p-3 rounded-xl bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E] space-y-1.5">
                <div className="font-bold text-[#102A43] dark:text-white">
                  USGS &amp; NASA EONET ({bundle?.externalHazards.length ?? 0})
                </div>
                {(bundle?.externalHazards || []).length === 0 ? (
                  <p className="text-xs text-slate-500">
                    {tr(
                      'Zero active M2.5+ USGS earthquakes or open NASA EONET events in India bbox.',
                      'भारत क्षेत्र में कोई सक्रिय M2.5+ USGS भूकंप या NASA EONET घटना नहीं है।'
                    )}
                  </p>
                ) : (
                  (bundle?.externalHazards || []).slice(0, 3).map((hz) => (
                    <div key={hz.id} className="p-2 rounded-lg bg-[#F4F7FA] dark:bg-[#0D2134] flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-[#102A43] dark:text-white truncate">{hz.title}</div>
                        <div className="text-xs text-slate-500">{formatTimestamp(hz.observedAt, language)}</div>
                      </div>
                      {hz.sourceUrl && (
                        <a href={hz.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-[#087E8B] shrink-0">
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  ))
                )}
                <div className="text-xs text-slate-500 pt-1">
                  {tr('IMD Warnings:', 'IMD चेतावनियाँ:')}{' '}
                  {(bundle?.imdWarnings || []).length > 0
                    ? `${bundle?.imdWarnings.length} ${tr('active', 'सक्रिय')}`
                    : tr('Awaiting Credentials', 'प्रमाणीकरण शेष')}
                </div>
              </div>

              <div className="p-3 rounded-xl bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E] space-y-1.5">
                <div className="font-bold text-[#102A43] dark:text-white">
                  {tr('Archived SACHET & Observations', 'संग्रहीत SACHET व अवलोकन')} ({(bundle?.archivedAlerts.length ?? 0) + (bundle?.supabaseLiveObservations.length ?? 0)})
                </div>
                {(bundle?.archivedAlerts || []).slice(0, 3).map((al) => (
                  <div key={String(al.id)} className="p-2 rounded-lg bg-[#F4F7FA] dark:bg-[#0D2134]">
                    <div className="font-semibold text-[#102A43] dark:text-white truncate">
                      {al.hazardType || al.alertTitle}
                    </div>
                    <div className="text-xs text-slate-500 truncate">
                      {al.location || al.state || 'India'} · {formatTimestamp(al.issuedAt, language)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
