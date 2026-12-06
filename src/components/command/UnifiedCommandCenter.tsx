import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  FileText,
  FlaskConical,
  GitBranch,
  Navigation,
  Plus,
  RotateCcw,
  Route,
} from 'lucide-react';
import {
  t,
  translateCareCategory,
  translateOperationalStatus,
  translateRescueCategory,
  translateRescueUnitStatus,
  translateRoadObstruction,
  translateRoadVerification,
  translateDisasterType,
  formatLocalizedNumber,
} from '../../i18n/translations';
import { getEnglishAlertSummary } from '../../utils/alertText';
import {
  confirmCareClockDispatch,
  createRoadDisruption,
  fetchCareClockRecommendation,
  fetchTrainingCareClockRecommendation,
  updateRescueUnitStatus,
  updateRoadDisruptionStatus,
  verifyOperationalFacility,
} from '../../services/surakshaApi';
import type {
  AuthSessionState,
  AuthorisedFacilityDependency,
  CareClockAlert,
  CareClockRecord,
  CreateIncidentInput,
  DiscoveredPlaceFacility,
  FamilyLinkCandidateSuggestion,
  FamilyLinkCase,
  IncidentContext,
  IndiaSourcesPayload,
  OperationalFacility,
  PrefilledTransportPlan,
  RescueRequest,
  RescueUnit,
  RescueUnitStatus,
  RoadDisruption,
  RoadObstructionType,
  SupportedLanguage,
  Top10PriorityItem,
  UnitRecommendation,
  UserRole,
} from '../../types/suraksha';
import { LocationSelectorBar, type IncidentFormDraft } from '../incident/LocationSelectorBar';
import {
  SURAKSHA_CHART_COLORS,
  ChartCard,
  SurakshaBarChart,
  SurakshaDonutChart,
} from '../charts/SurakshaCharts';
import { GoogleSurakshaMap } from '../map/GoogleSurakshaMap';
import { CareClockWorkspace, formatLiveCountdown } from '../modules/CareClockWorkspace';
import { CareGraphWorkspace } from '../modules/CareGraphWorkspace';
import { CitizenQuickRequest } from '../modules/CitizenQuickRequest';
import { FamilyLinkWorkspace } from '../modules/FamilyLinkWorkspace';
import { RescueTrackWorkspace } from '../modules/RescueTrackWorkspace';
import { ReportsAnalyticsPage } from '../app/ReportsAnalyticsPage';
import { Top10PriorityPanel } from '../app/Top10PriorityPanel';
import { formatTimestamp } from '../ui/EvidenceBadge';
import { getFacilityTrustPresentation } from '../../utils/trustLabels';
import { DataFlowStrip, type DataFlowStageItem, type WorkflowStageTarget } from './DataFlowStrip';
import { GuidedDemoStepper } from './GuidedDemoStepper';

type LeftPaneTab = 'alerts' | 'careclock' | 'hospitals' | 'citizen';
type CommandOverlayView = 'command' | 'caregraph' | 'careclock' | 'rescuetrack' | 'familylink' | 'reports';

type SelectedEntity =
  | { kind: 'facility'; facility: OperationalFacility }
  | { kind: 'place'; place: DiscoveredPlaceFacility }
  | { kind: 'careclock'; alert: CareClockAlert }
  | { kind: 'road'; road: RoadDisruption }
  | { kind: 'unit'; unit: RescueUnit }
  | { kind: 'request'; request: RescueRequest }
  | null;

interface UnifiedCommandCenterProps {
  language: SupportedLanguage;
  role: UserRole;
  authSession: AuthSessionState;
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
  familyCandidates: FamilyLinkCandidateSuggestion[];
  roadDisruptions: RoadDisruption[];
  top10: Top10PriorityItem[];
  mapsAvailable: boolean;
  quotaExhausted: boolean;
  onSelectExistingIncident: (inc: IncidentContext) => void;
  onAnalyseLocation: (input: CreateIncidentInput) => Promise<void>;
  onMoveIncidentPin: (coords: { lat: number; lng: number }) => Promise<void>;
  onStartTrainingScenario: (scenarioId: string) => Promise<void>;
  onExitTrainingMode: () => Promise<void>;
  onRefresh: () => Promise<void>;
  onOpenAuthModal: () => void;
  onOpenHelplines: () => void;
  initialOverlay?: CommandOverlayView;
  onOverlayChange?: (overlay: CommandOverlayView) => void;
  guidedDemoActive: boolean;
  guidedDemoStep: number;
  onGuidedDemoStepChange: (step: number) => void;
  onSkipGuidedDemo: () => void;
  onStartGuidedDemo: () => Promise<void>;
  onReportGenerated: () => void;
  handoverGenerated: boolean;
  formDraft?: IncidentFormDraft | null;
  onFormDraftChange?: (draft: IncidentFormDraft) => void;
  onFormSubmitted?: () => void;
}

export const UnifiedCommandCenter: React.FC<UnifiedCommandCenterProps> = ({
  language,
  role,
  authSession,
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
  familyCases,
  familyCandidates,
  roadDisruptions,
  top10,
  mapsAvailable,
  quotaExhausted,
  onSelectExistingIncident,
  onAnalyseLocation,
  onMoveIncidentPin,
  onStartTrainingScenario,
  onExitTrainingMode,
  onRefresh,
  onOpenAuthModal,
  onOpenHelplines,
  initialOverlay = 'command',
  onOverlayChange,
  guidedDemoActive,
  guidedDemoStep,
  onGuidedDemoStepChange,
  onSkipGuidedDemo,
  onStartGuidedDemo,
  onReportGenerated,
  handoverGenerated,
  formDraft = null,
  onFormDraftChange,
  onFormSubmitted,
}) => {
  const [overlayView, setOverlayView] = useState<CommandOverlayView>(initialOverlay);

  const selectOverlay = (next: CommandOverlayView) => {
    setOverlayView(next);
    onOverlayChange?.(next);
  };
  const [leftTab, setLeftTab] = useState<LeftPaneTab>('alerts');
  const [citizenSubMode, setCitizenSubMode] = useState<'help' | 'family' | 'units'>('help');
  const [selectedEntity, setSelectedEntity] = useState<SelectedEntity>(null);
  const [roadblockSimulated, setRoadblockSimulated] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [prefilledTransportPlan, setPrefilledTransportPlan] = useState<PrefilledTransportPlan | null>(null);
  const [showWorkflowStrip, setShowWorkflowStrip] = useState(false);
  const resultsRegionRef = useRef<HTMLDivElement | null>(null);
  const inspectorRef = useRef<HTMLDivElement | null>(null);

  // Integrated workflow recommendation state inside Right Detail Panel
  const [recommendation, setRecommendation] = useState<UnitRecommendation | null>(null);
  const [recBusy, setRecBusy] = useState(false);
  const [dispatchBusy, setDispatchBusy] = useState(false);
  const [workflowNote, setWorkflowNote] = useState<string | null>(null);

  // Road disruption creation form
  const [showRoadForm, setShowRoadForm] = useState(false);
  const [roadName, setRoadName] = useState('');
  const [roadSegment, setRoadSegment] = useState('');
  const isHi = language === 'hi';
  const [roadNotes, setRoadNotes] = useState('Monsoon waterlogging / bridge closure');
  const [roadObstruction, setRoadObstruction] = useState<RoadObstructionType>('Flooding / waterlogging');
  const [roadSubmitting, setRoadSubmitting] = useState(false);

  const isCitizen = role === 'citizen';
  const isStaff = role !== 'citizen';
  const isStaffClinical = ['hospital_staff', 'hospital_incharge', 'coordinator', 'admin'].includes(role);
  const canConfirmGate = ['coordinator', 'hospital_incharge', 'admin'].includes(role);

  useEffect(() => {
    if (isCitizen && initialOverlay === 'careclock') {
      setOverlayView('command');
    } else {
      setOverlayView(initialOverlay);
    }
  }, [initialOverlay, isCitizen]);

  useEffect(() => {
    if (isCitizen && leftTab === 'careclock') {
      setLeftTab('alerts');
    }
  }, [isCitizen, leftTab]);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const matchedSachet = indiaSources?.matchedIncidentAlerts?.length
    ? indiaSources.matchedIncidentAlerts
    : indiaSources?.sachetAlerts || [];

  // Derive simulation route origin -> primary constrained/at-risk hospital -> alternate verified operational hospital
  const simulationAnchors = useMemo(() => {
    if (!activeIncident) {
      return { origin: null, primary: null, alternate: null };
    }
    const atRiskFac =
      operationalFacilities.find(
        (f) => f.operationalStatus === 'offline' || f.oxygenStatus === 'unavailable' || f.operationalStatus === 'constrained'
      ) || operationalFacilities[0];
    const verifiedAlt = operationalFacilities.find(
      (f) => f.id !== atRiskFac?.id && f.verificationStatus === 'Verified' && f.operationalStatus === 'operational'
    );
    const availableUnit = rescueUnits.find((u) => u.lastLat !== null && u.lastLng !== null);

    const origin = availableUnit
      ? { lat: availableUnit.lastLat!, lng: availableUnit.lastLng!, label: availableUnit.callSign }
      : { lat: activeIncident.lat, lng: activeIncident.lng, label: activeIncident.locationName };

    const primary = atRiskFac
      ? { lat: atRiskFac.lat, lng: atRiskFac.lng, label: atRiskFac.name, facilityId: atRiskFac.id }
      : null;

    const alternate = verifiedAlt
      ? { lat: verifiedAlt.lat, lng: verifiedAlt.lng, label: verifiedAlt.name, facilityId: verifiedAlt.id }
      : null;

    return { origin, primary, alternate };
  }, [activeIncident, operationalFacilities, rescueUnits]);

  const buildPlanFromRecommendation = (rec: UnitRecommendation, alert?: CareClockAlert): PrefilledTransportPlan => {
    const originFac =
      operationalFacilities.find(
        (f) => f.id === rec.careClockRecordId || f.name === alert?.facilityName
      ) ||
      operationalFacilities.find((f) => f.operationalStatus === 'offline' || f.operationalStatus === 'constrained') ||
      null;
    const targetFac = rec.suggestedHospital
      ? operationalFacilities.find((f) => f.id === rec.suggestedHospital?.id) || null
      : null;

    return {
      careClockRecordId: rec.careClockRecordId,
      maskedPatientRef: rec.maskedPatientRef,
      careCategory: rec.careCategory,
      dueAt: alert?.dueAt || null,
      originFacilityId: originFac?.id || rec.currentFacilityId,
      originFacilityName: alert?.facilityName || originFac?.name || 'Origin Referral Hospital',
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

  const handleEvaluateRecommendation = async (alert: CareClockAlert, openInRescueTrack = false) => {
    setRecBusy(true);
    setWorkflowNote(null);
    try {
      const res = isStaffClinical
        ? await fetchCareClockRecommendation(alert.recordId, activeIncident?.id)
        : await fetchTrainingCareClockRecommendation(alert.recordId, activeIncident!.id);
      setRecommendation(res.recommendation);
      setSelectedEntity({ kind: 'careclock', alert });
      if (openInRescueTrack) {
        setPrefilledTransportPlan(buildPlanFromRecommendation(res.recommendation, alert));
        setRoadblockSimulated(true);
        selectOverlay('rescuetrack');
      }
    } catch (err) {
      setWorkflowNote(err instanceof Error ? err.message : 'Unable to evaluate CareGraph recommendation.');
    } finally {
      setRecBusy(false);
    }
  };

  const handleConfirmAssignment = async () => {
    if (!recommendation?.recommendedUnit) return;
    setDispatchBusy(true);
    setWorkflowNote(null);
    try {
      const res = await confirmCareClockDispatch({
        careClockId: recommendation.careClockRecordId,
        unitId: recommendation.recommendedUnit.id,
        targetFacilityId: recommendation.suggestedHospital?.id ?? null,
        targetFacilityName: recommendation.suggestedHospital?.name ?? null,
        incidentId: activeIncident?.id ?? null,
        note: `Coordinator confirmed dispatch after ${recommendation.facilityRiskSummary}`,
      });
      setWorkflowNote(
        `Confirmed: ${res.unit.callSign} assigned (${res.rescueRequest.referenceCode}) -> ${
          recommendation.suggestedHospital?.name || 'Receiving Hospital'
        }`
      );
      setRecommendation(null);
      await onRefresh();
    } catch (err) {
      setWorkflowNote(err instanceof Error ? err.message : 'Coordinator confirmation failed.');
    } finally {
      setDispatchBusy(false);
    }
  };

  const handleAddRoadDisruption = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeIncident || !roadName.trim()) return;
    setRoadSubmitting(true);
    try {
      const start = { lat: activeIncident.lat - 0.006, lng: activeIncident.lng - 0.006 };
      const mid = { lat: activeIncident.lat, lng: activeIncident.lng + 0.002 };
      const end = { lat: activeIncident.lat + 0.007, lng: activeIncident.lng + 0.009 };
      const res = await createRoadDisruption({
        incidentId: activeIncident.id,
        roadName: roadName.trim(),
        segmentLabel: roadSegment.trim() || roadName.trim(),
        stateName: activeIncident.stateName,
        districtName: activeIncident.districtName,
        obstructionType: roadObstruction,
        notes: roadNotes.trim(),
        pathCoords: [start, mid, end],
        sourceName: `${authSession.authenticatedUser?.fullName || 'Responder'} Field Report`,
      });
      setRoadName('');
      setRoadSegment('');
      setShowRoadForm(false);
      setSelectedEntity({ kind: 'road', road: res.disruption });
      await onRefresh();
    } finally {
      setRoadSubmitting(false);
    }
  };

  // Sync 5-Step Guided Story Mode with panels, map overlays, and prefilled RescueTrack transport
  useEffect(() => {
    if (!guidedDemoActive) return;
    if (guidedDemoStep === 1) {
      setOverlayView('command');
      setLeftTab('alerts');
      setRoadblockSimulated(false);
      if (roadDisruptions[0]) {
        setSelectedEntity({ kind: 'road', road: roadDisruptions[0] });
      }
    } else if (guidedDemoStep === 2) {
      setOverlayView('caregraph');
    } else if (guidedDemoStep === 3) {
      setOverlayView('command');
      setLeftTab('alerts');
      if (careClockAlerts[0]) {
        setSelectedEntity({ kind: 'careclock', alert: careClockAlerts[0] });
      }
    } else if (guidedDemoStep === 4) {
      setRoadblockSimulated(true);
      setOverlayView('rescuetrack');
      if (careClockAlerts[0] && (!prefilledTransportPlan || prefilledTransportPlan.careClockRecordId !== careClockAlerts[0].recordId)) {
        void handleEvaluateRecommendation(careClockAlerts[0], true);
      }
    } else if (guidedDemoStep === 5) {
      setOverlayView('familylink');
    }
  }, [guidedDemoActive, guidedDemoStep, careClockAlerts.length, roadDisruptions.length]);

  const dataFlowStages: DataFlowStageItem[] = useMemo(() => {
    const hasCoordinatorApproval =
      rescueRequests.some((r) => ['dispatched', 'en_route', 'on_scene', 'completed'].includes(r.status)) ||
      rescueUnits.some((u) => ['dispatched', 'en_route', 'on_scene', 'completed'].includes(u.status));
    const hasResponderMission =
      rescueRequests.some((r) => ['en_route', 'on_scene', 'completed'].includes(r.status)) ||
      rescueUnits.some((u) => ['en_route', 'on_scene', 'completed'].includes(u.status));
    const hasVerifiedFamily = familyCases.some((c) =>
      ['verified_match', 'family_notified', 'reunified'].includes(c.status)
    );
    const hasPendingFamily =
      familyCases.some((c) => ['candidate_matched', 'human_verification_pending'].includes(c.status)) ||
      familyCandidates.length > 0;

    return [
      {
        id: 'incident',
        label: isHi ? 'आपदा घटना' : 'Incident',
        status: activeIncident ? 'completed' : 'active',
        target: 'command_alerts',
      },
      {
        id: 'alerts',
        label: isHi ? 'सड़क / अलर्ट' : 'Road / Alerts',
        status: roadDisruptions.length > 0 || matchedSachet.length > 0 ? 'completed' : 'pending',
        target: 'command_alerts',
      },
      {
        id: 'caregraph',
        label: isHi ? 'CareGraph जोखिम' : 'CareGraph Risk',
        status: dependencies.some((d) => d.status !== 'verified_nominal') ? 'completed' : dependencies.length > 0 ? 'active' : 'pending',
        target: 'caregraph',
      },
      {
        id: 'careclock',
        label: isHi ? 'CareClock समय सीमा' : 'CareClock Deadline',
        status: careClockAlerts.length > 0 || careClockRecords.length > 0 ? 'completed' : 'pending',
        target: 'careclock',
      },
      {
        id: 'top10',
        label: isHi ? 'शीर्ष 10 प्राथमिकता' : 'Top 10 Needs Attention',
        status: top10.length > 0 ? 'completed' : 'pending',
        target: 'command_alerts',
      },
      {
        id: 'approval',
        label: isHi ? 'समन्वयक स्वीकृति' : 'Coordinator Approval',
        status: hasCoordinatorApproval ? 'completed' : prefilledTransportPlan || careClockAlerts.length > 0 ? 'active' : 'pending',
        target: 'rescuetrack',
      },
      {
        id: 'mission',
        label: isHi ? 'रेस्क्यू मिशन' : 'Responder Mission',
        status: hasResponderMission ? 'completed' : hasCoordinatorApproval ? 'active' : 'pending',
        target: 'rescuetrack',
      },
      {
        id: 'citizen',
        label: isHi ? 'नागरिक स्थिति' : 'Citizen Status',
        status: rescueRequests.length > 0 ? 'completed' : 'pending',
        target: 'rescuetrack',
      },
      {
        id: 'family',
        label: isHi ? 'FamilyLink सत्यापन' : 'FamilyLink Verification',
        status: hasVerifiedFamily ? 'completed' : hasPendingFamily ? 'active' : 'pending',
        target: 'familylink',
      },
      {
        id: 'handover',
        label: isHi ? 'हैंडओवर रिपोर्ट' : 'Handover Report',
        status: handoverGenerated ? 'completed' : 'pending',
        target: 'reports',
      },
    ];
  }, [
    isHi,
    activeIncident,
    roadDisruptions.length,
    matchedSachet.length,
    dependencies,
    careClockAlerts.length,
    careClockRecords.length,
    top10.length,
    rescueRequests,
    rescueUnits,
    prefilledTransportPlan,
    familyCases,
    familyCandidates.length,
    handoverGenerated,
  ]);

  const handleSelectFlowStage = (target: WorkflowStageTarget) => {
    if (target === 'command_alerts') {
      selectOverlay('command');
      setLeftTab('alerts');
    } else if (target === 'caregraph') {
      selectOverlay('caregraph');
    } else if (target === 'careclock') {
      selectOverlay('careclock');
    } else if (target === 'rescuetrack') {
      selectOverlay('rescuetrack');
    } else if (target === 'familylink') {
      selectOverlay('familylink');
    } else if (target === 'reports') {
      selectOverlay('reports');
    }
  };

  const leftTabs: Array<{ id: LeftPaneTab; label: string }> = isCitizen
    ? [
        { id: 'alerts', label: isHi ? 'अलर्ट' : 'Alerts' },
        { id: 'hospitals', label: isHi ? 'अस्पताल' : 'Hospitals' },
        { id: 'citizen', label: isHi ? 'नागरिक सहायता' : 'Citizen Help' },
      ]
    : [
        { id: 'alerts', label: isHi ? 'अलर्ट' : 'Alerts' },
        { id: 'careclock', label: 'CareClock' },
        { id: 'hospitals', label: isHi ? 'अस्पताल' : 'Hospitals' },
        { id: 'citizen', label: isHi ? 'नागरिक' : 'Citizen' },
      ];

  const verifiedFacilitiesCount = operationalFacilities.filter((f) => f.verificationStatus === 'Verified').length;
  const criticalCareCount = careClockAlerts.filter((a) => a.urgencyBand === 'RED').length;
  const confirmedRoadCount = roadDisruptions.filter((r) => r.verificationStatus === 'Confirmed blocked').length;

  const decisionBanner = useMemo(() => {
    const criticalKeys = new Set<string>();
    const highKeys = new Set<string>();

    for (const item of top10) {
      if (item.actionState === 'closed') continue;
      if (item.urgency === 'critical') criticalKeys.add(item.entityId);
      else if (item.urgency === 'high') highKeys.add(item.entityId);
    }

    if (!isCitizen) {
      for (const al of careClockAlerts) {
        if (al.urgencyBand === 'RED') criticalKeys.add(al.recordId);
        else if (al.urgencyBand === 'ORANGE' && !criticalKeys.has(al.recordId)) highKeys.add(al.recordId);
      }
      for (const rq of rescueRequests) {
        if (rq.status === 'completed' || rq.status === 'rejected') continue;
        if (rq.urgency === 'critical') criticalKeys.add(rq.id);
        else if (rq.urgency === 'high' && !criticalKeys.has(rq.id)) highKeys.add(rq.id);
      }
    }

    for (const rd of roadDisruptions) {
      if (rd.verificationStatus === 'Reopened') continue;
      if (rd.verificationStatus === 'Confirmed blocked') criticalKeys.add(rd.id);
      else if (!criticalKeys.has(rd.id)) highKeys.add(rd.id);
    }

    for (const dep of dependencies) {
      if (dep.status === 'disrupted') criticalKeys.add(dep.id);
      else if (dep.status === 'constrained' && !criticalKeys.has(dep.id)) highKeys.add(dep.id);
    }

    type ResolvedTop = {
      title: string;
      reason: string;
      onStart: () => void;
    };

    const resolveTopItem = (): ResolvedTop | null => {
      const topOpen = top10.filter((item) => item.actionState !== 'closed');
      for (const item of topOpen) {
        if (!isCitizen && item.entityType === 'careclock_alert') {
          const alr = careClockAlerts.find((a) => a.recordId === item.entityId || a.id === item.entityId);
          if (alr) {
            return {
              title: item.title,
              reason: item.reasons[0] || item.locationLabel,
              onStart: () => {
                setLeftTab('careclock');
                setSelectedEntity({ kind: 'careclock', alert: alr });
                inspectorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
              },
            };
          }
        }
        if (!isCitizen && item.entityType === 'rescue_request') {
          const rq = rescueRequests.find((r) => r.id === item.entityId);
          if (rq) {
            return {
              title: item.title,
              reason: item.reasons[0] || item.locationLabel,
              onStart: () => {
                setLeftTab('alerts');
                setSelectedEntity({ kind: 'request', request: rq });
                inspectorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
              },
            };
          }
        }
        if (item.entityType === 'road_disruption') {
          const rd = roadDisruptions.find((r) => r.id === item.entityId);
          if (rd) {
            return {
              title: item.title,
              reason: item.reasons[0] || item.locationLabel,
              onStart: () => {
                setLeftTab('hospitals');
                setSelectedEntity({ kind: 'road', road: rd });
                inspectorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
              },
            };
          }
        }
        if (item.entityType === 'facility_dependency') {
          const dep = dependencies.find((d) => d.id === item.entityId);
          const fac = operationalFacilities.find(
            (f) => f.id === dep?.facilityId || f.name === dep?.facilityName
          );
          if (fac) {
            return {
              title: item.title,
              reason: item.reasons[0] || item.locationLabel,
              onStart: () => {
                setLeftTab('hospitals');
                setSelectedEntity({ kind: 'facility', facility: fac });
                inspectorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
              },
            };
          }
        }
      }

      if (!isCitizen && careClockAlerts[0]) {
        const alr = careClockAlerts[0];
        return {
          title: `${alr.maskedPatientRef} · ${translateCareCategory(language, alr.careCategory)} (${alr.facilityName})`,
          reason: alr.triggerReasons[0] || alr.recommendedAction,
          onStart: () => {
            setLeftTab('careclock');
            setSelectedEntity({ kind: 'careclock', alert: alr });
            inspectorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          },
        };
      }

      const openReq = !isCitizen
        ? rescueRequests.find((r) => r.status !== 'completed' && r.status !== 'rejected')
        : undefined;
      if (openReq) {
        return {
          title: `${openReq.referenceCode} · ${translateRescueCategory(language, openReq.category)}`,
          reason: `${openReq.zoneName}, ${openReq.district}`,
          onStart: () => {
            setLeftTab('alerts');
            setSelectedEntity({ kind: 'request', request: openReq });
            inspectorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          },
        };
      }

      const activeRoad = roadDisruptions.find((r) => r.verificationStatus !== 'Reopened');
      if (activeRoad) {
        return {
          title: activeRoad.roadName,
          reason: activeRoad.notes || translateRoadObstruction(language, activeRoad.obstructionType),
          onStart: () => {
            setLeftTab('hospitals');
            setSelectedEntity({ kind: 'road', road: activeRoad });
            inspectorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          },
        };
      }

      const atRiskFac = operationalFacilities.find(
        (f) => f.operationalStatus === 'offline' || f.operationalStatus === 'constrained'
      );
      if (atRiskFac) {
        return {
          title: atRiskFac.name,
          reason: atRiskFac.sourceNote || translateOperationalStatus(language, atRiskFac.operationalStatus),
          onStart: () => {
            setLeftTab('hospitals');
            setSelectedEntity({ kind: 'facility', facility: atRiskFac });
            inspectorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          },
        };
      }

      return null;
    };

    const criticalCount = criticalKeys.size;
    const highCount = highKeys.size;
    const tone: 'critical' | 'high' | 'normal' =
      criticalCount > 0 ? 'critical' : highCount > 0 ? 'high' : 'normal';

    return {
      tone,
      criticalCount,
      highCount,
      topItem: resolveTopItem(),
    };
  }, [
    top10,
    careClockAlerts,
    rescueRequests,
    roadDisruptions,
    dependencies,
    operationalFacilities,
    isCitizen,
    language,
  ]);

  const facilityReadinessChart = useMemo(() => {
    const counts = { Operational: 0, Constrained: 0, Offline: 0, 'Places (Not Reported)': discoveredPlaces.length };
    operationalFacilities.forEach((f) => {
      if (f.operationalStatus === 'offline') counts.Offline += 1;
      else if (f.operationalStatus === 'constrained') counts.Constrained += 1;
      else if (f.operationalStatus === 'operational') counts.Operational += 1;
      else counts['Places (Not Reported)'] += 1;
    });
    return [
      { name: isHi ? 'सक्रिय' : 'Operational', value: counts.Operational, color: SURAKSHA_CHART_COLORS.green },
      { name: isHi ? 'सीमित क्षमता' : 'Constrained', value: counts.Constrained, color: SURAKSHA_CHART_COLORS.amber },
      { name: isHi ? 'ऑफ़लाइन / बाधित' : 'Offline / Disrupted', value: counts.Offline, color: SURAKSHA_CHART_COLORS.red },
      { name: isHi ? 'जाँच शेष / Places' : 'Pending Check / Places', value: counts['Places (Not Reported)'], color: SURAKSHA_CHART_COLORS.slate },
    ];
  }, [operationalFacilities, discoveredPlaces.length, isHi]);

  const priorityQueueChart = useMemo(() => {
    const map: Record<string, { name: string; count: number; color: string }> = {
      careclock_alert: { name: 'CareClock', count: 0, color: SURAKSHA_CHART_COLORS.red },
      rescue_request: { name: 'RescueTrack', count: 0, color: SURAKSHA_CHART_COLORS.teal },
      facility_dependency: { name: 'CareGraph', count: 0, color: SURAKSHA_CHART_COLORS.amber },
      road_disruption: { name: isHi ? 'सड़क जोखिम' : 'Road Risk', count: 0, color: SURAKSHA_CHART_COLORS.navy },
      familylink_case: { name: 'FamilyLink', count: 0, color: SURAKSHA_CHART_COLORS.steel },
      sachet_alert: { name: 'SACHET CAP', count: 0, color: SURAKSHA_CHART_COLORS.green },
    };
    top10.forEach((item) => {
      if (map[item.entityType]) {
        map[item.entityType].count += 1;
      }
    });
    return Object.values(map).map((x) => ({ name: x.name, value: x.count, color: x.color }));
  }, [top10, isHi]);

  const handleAnalyseFromTopForm = async (input: CreateIncidentInput) => {
    await onAnalyseLocation(input);
    onFormSubmitted?.();
    window.requestAnimationFrame(() => {
      resultsRegionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  };

  const handleSelectSavedFromTopForm = (inc: IncidentContext) => {
    onSelectExistingIncident(inc);
    onFormSubmitted?.();
    window.requestAnimationFrame(() => {
      resultsRegionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  };

  return (
    <div className="space-y-3.5">
      {!isCitizen && (
        <GuidedDemoStepper
          active={guidedDemoActive}
          currentStep={guidedDemoStep}
          onStepChange={onGuidedDemoStepChange}
          onSkip={onSkipGuidedDemo}
          onExitDemo={() => {
            setRoadblockSimulated(false);
            setPrefilledTransportPlan(null);
            void onExitTrainingMode();
          }}
        />
      )}

      {/* TOP-FIRST UNIFIED COMMAND HEADER + HORIZONTAL INPUT FORM */}
      {overlayView === 'command' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-baseline gap-2.5">
              <h1 className="suraksha-page-title font-display text-[#102A43] dark:text-white">
                {t(language, 'commandCenterTitle')}
              </h1>
              <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
                {activeIncident
                  ? `${activeIncident.locationName} · ${activeIncident.districtName}, ${activeIncident.stateName} (${translateDisasterType(language, activeIncident.disasterType)}, ${formatLocalizedNumber(activeIncident.radiusKm, language)} ${isHi ? 'किमी' : 'km'})`
                  : isHi
                    ? 'अखिल भारतीय आपातकालीन स्वास्थ्य समन्वय'
                    : 'Pan-India Emergency Healthcare Coordination'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {!isCitizen && (
                <>
                  <button
                    type="button"
                    onClick={() => selectOverlay('reports')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-sm font-semibold text-[#102A43] dark:text-slate-200 hover:border-[#087E8B] whitespace-nowrap"
                  >
                    <FileText className="w-3.5 h-3.5 text-[#087E8B]" />
                    <span>{isHi ? 'हैंडओवर रिपोर्ट' : 'Handover Report'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowWorkflowStrip((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-sm font-semibold text-[#102A43] dark:text-slate-200 hover:border-[#087E8B] whitespace-nowrap"
                  >
                    <GitBranch className="w-3.5 h-3.5 text-[#087E8B]" />
                    <span>{isHi ? 'कार्यप्रवाह श्रृंखला' : 'Workflow Chain'}</span>
                    {showWorkflowStrip ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                </>
              )}

              {activeIncident?.isTraining ? (
                <button
                  type="button"
                  onClick={() => {
                    setRoadblockSimulated(false);
                    setPrefilledTransportPlan(null);
                    void onExitTrainingMode();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#102A43] text-white text-sm font-semibold whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{isHi ? 'प्रशिक्षण डेमो बंद करें' : 'Exit Training Demo'}</span>
                </button>
              ) : !isCitizen ? (
                <button
                  type="button"
                  onClick={() => void onStartGuidedDemo()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#087E8B]/40 bg-[#E7F0F4]/60 dark:bg-[#102A43] text-[#102A43] dark:text-white hover:border-[#087E8B] text-sm font-semibold whitespace-nowrap"
                >
                  <FlaskConical className="w-3.5 h-3.5 text-[#087E8B]" />
                  <span>{isHi ? 'चमोली प्रशिक्षण डेमो' : 'Chamoli Training Demo'}</span>
                </button>
              ) : null}
            </div>
          </div>

          {/* 1. FORM BEFORE INFORMATION */}
          <LocationSelectorBar
            language={language}
            activeIncident={activeIncident}
            savedIncidents={savedIncidents}
            mapsAvailable={mapsAvailable}
            onSelectExistingIncident={handleSelectSavedFromTopForm}
            onAnalyseLocation={handleAnalyseFromTopForm}
            draftState={formDraft}
            onDraftChange={onFormDraftChange}
            compact
          />

          {/* Optional Collapsible Workflow Strip */}
          {!isCitizen && showWorkflowStrip && (
            <DataFlowStrip stages={dataFlowStages} onSelectStage={handleSelectFlowStage} />
          )}

          {/* 2. IMMEDIATE RESULTS REGION DIRECTLY BELOW FORM */}
          <div ref={resultsRegionRef} className="space-y-3.5">
            {/* Key Real-DB Operational KPI Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <button
                type="button"
                onClick={() => setLeftTab('hospitals')}
                className="text-left rounded-xl border border-slate-200 dark:border-[#234B6E] bg-white dark:bg-[#102A43] px-4 py-3 hover:border-[#087E8B] transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="suraksha-meta-label text-slate-600 dark:text-slate-300">
                    {isHi ? 'चिकित्सा सुविधाएँ' : 'Medical Facilities'}
                  </span>
                  <Building2 className="w-4 h-4 text-[#087E8B] shrink-0" />
                </div>
                <div className="mt-1 flex items-baseline justify-between gap-2">
                  <span className="text-[22px] font-bold font-display tabular-nums text-[#102A43] dark:text-white leading-tight">
                    {operationalFacilities.length > 0 ? formatLocalizedNumber(operationalFacilities.length, language) : '0'}
                  </span>
                  <span className="text-xs font-semibold text-[#26966F] dark:text-[#3FC093]">
                    {operationalFacilities.length > 0
                      ? `${formatLocalizedNumber(verifiedFacilitiesCount, language)} ${isHi ? 'सत्यापित' : 'Verified'}`
                      : discoveredPlaces.length > 0
                        ? `${formatLocalizedNumber(discoveredPlaces.length, language)} ${isHi ? 'स्थान (क्षमता दर्ज नहीं)' : 'Places (Not Reported)'}`
                        : isHi
                          ? 'दर्ज नहीं'
                          : 'Not Reported'}
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setLeftTab(isCitizen ? 'alerts' : 'careclock')}
                className="text-left rounded-xl border border-slate-200 dark:border-[#234B6E] bg-white dark:bg-[#102A43] px-4 py-3 hover:border-[#087E8B] transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="suraksha-meta-label text-slate-600 dark:text-slate-300">
                    {isCitizen ? (isHi ? 'प्राथमिक कार्रवाई' : 'Priority Actions') : isHi ? 'CareClock अलर्ट' : 'CareClock Alerts'}
                  </span>
                  <Clock className="w-4 h-4 text-[#D94B4B] shrink-0" />
                </div>
                <div className="mt-1 flex items-baseline justify-between gap-2">
                  <span className="text-[22px] font-bold font-display tabular-nums text-[#102A43] dark:text-white leading-tight">
                    {formatLocalizedNumber(isCitizen ? top10.length : careClockAlerts.length, language)}
                  </span>
                  <span
                    className={`text-xs font-semibold ${
                      (isCitizen ? top10.length : criticalCareCount) > 0
                        ? 'text-[#D94B4B]'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {isCitizen
                      ? top10.length > 0
                        ? isHi
                          ? 'ध्यान आवश्यक'
                          : 'Needs Attention'
                        : isHi
                          ? 'कोई सक्रिय आइटम नहीं'
                          : 'No Active Items'
                      : criticalCareCount > 0
                        ? `${formatLocalizedNumber(criticalCareCount, language)} ${isHi ? 'लाल (<2 घंटे)' : 'RED (<2h)'}`
                        : careClockAlerts.length > 0
                          ? isHi
                            ? 'सक्रिय टाइमर'
                            : 'Active Timers'
                          : isHi
                            ? 'कोई कतारबद्ध नहीं'
                            : 'None Queued'}
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setLeftTab('hospitals')}
                className="text-left rounded-xl border border-slate-200 dark:border-[#234B6E] bg-white dark:bg-[#102A43] px-4 py-3 hover:border-[#087E8B] transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="suraksha-meta-label text-slate-600 dark:text-slate-300">
                    {isHi ? 'सड़क अवरोध' : 'Road Disruptions'}
                  </span>
                  <Route className="w-4 h-4 text-[#087E8B] shrink-0" />
                </div>
                <div className="mt-1 flex items-baseline justify-between gap-2">
                  <span className="text-[22px] font-bold font-display tabular-nums text-[#102A43] dark:text-white leading-tight">
                    {formatLocalizedNumber(roadDisruptions.length, language)}
                  </span>
                  <span
                    className={`text-xs font-semibold ${
                      confirmedRoadCount > 0 ? 'text-[#D94B4B]' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {roadDisruptions.length > 0
                      ? `${formatLocalizedNumber(confirmedRoadCount, language)} ${isHi ? 'पुष्ट' : 'Confirmed'}`
                      : isHi
                        ? 'कोई रिपोर्ट नहीं'
                        : 'None Reported'}
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setLeftTab('alerts')}
                className="text-left rounded-xl border border-slate-200 dark:border-[#234B6E] bg-white dark:bg-[#102A43] px-4 py-3 hover:border-[#087E8B] transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="suraksha-meta-label text-slate-600 dark:text-slate-300">
                    {isHi ? 'NDMA SACHET अलर्ट' : 'NDMA SACHET CAP'}
                  </span>
                  <AlertTriangle className="w-4 h-4 text-[#087E8B] shrink-0" />
                </div>
                <div className="mt-1 flex items-baseline justify-between gap-2">
                  <span className="text-[22px] font-bold font-display tabular-nums text-[#102A43] dark:text-white leading-tight">
                    {formatLocalizedNumber(matchedSachet.length, language)}
                  </span>
                  <span className="text-xs font-semibold text-[#087E8B] dark:text-[#12A6A0]">
                    {matchedSachet.length > 0
                      ? isHi
                        ? 'आधिकारिक फ़ीड'
                        : 'Official Feed'
                      : indiaSources
                        ? isHi
                          ? 'कोई चेतावनी नहीं'
                          : 'No Warnings'
                        : isHi
                          ? 'अनुपलब्ध'
                          : 'Unavailable'}
                  </span>
                </div>
              </button>
            </div>
          </div>
        </>
      )}

      {/* 3. BALANCED 2-COLUMN VIEWPORT-FITTED COMMAND WORKSPACE */}
      {overlayView === 'command' ? (
        <div className="space-y-4">
        {/* Decision Now Operational Banner */}
        <div
          role="status"
          aria-live="polite"
          className={`px-4 py-3 rounded-2xl border flex flex-wrap items-center justify-between gap-3 ${
            decisionBanner.tone === 'critical'
              ? 'border-[#D94B4B]/45 bg-[#FDF2F2] dark:bg-[#3A161A]/80'
              : decisionBanner.tone === 'high'
                ? 'border-[#F28C38]/45 bg-[#FEF6EB] dark:bg-[#2C1B0D]/80'
                : 'border-[#26966F]/40 bg-[#E8F6F0]/80 dark:bg-[#12382B]/70'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl text-white flex items-center justify-center shrink-0 ${
                decisionBanner.tone === 'critical'
                  ? 'bg-[#D94B4B]'
                  : decisionBanner.tone === 'high'
                    ? 'bg-[#F28C38]'
                    : 'bg-[#26966F]'
              }`}
            >
              {decisionBanner.tone === 'normal' ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : (
                <AlertTriangle className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-[#102A43] dark:text-white">
                {decisionBanner.tone === 'critical'
                  ? isHi
                    ? `तत्काल निर्णय: ${formatLocalizedNumber(decisionBanner.criticalCount, language)} गंभीर मामले तुरंत कार्रवाई की प्रतीक्षा में`
                    : `Decision Now: ${decisionBanner.criticalCount} critical item(s) requiring immediate attention`
                  : decisionBanner.tone === 'high'
                    ? isHi
                      ? `उच्च प्राथमिकता: ${formatLocalizedNumber(decisionBanner.highCount, language)} महत्वपूर्ण लंबित मामले`
                      : `Decision Now: ${decisionBanner.highCount} high-priority item(s) pending action`
                    : isHi
                      ? 'परिचालन स्थिति सामान्य — कोई गंभीर या लंबित मामला नहीं'
                      : 'Operational status steady — no active critical or high-priority items pending'}
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300 truncate">
                {decisionBanner.topItem
                  ? isHi
                    ? `शीर्ष #1: ${decisionBanner.topItem.title} — ${decisionBanner.topItem.reason}`
                    : `#1 Priority: ${decisionBanner.topItem.title} — ${decisionBanner.topItem.reason}`
                  : isHi
                    ? 'सभी सक्रिय स्वास्थ्य सुविधाएं, मार्ग और CareClock टाइमर सामान्य निगरानी में हैं।'
                    : 'Regional facilities, corridors, and continuity queues are currently clear.'}
              </div>
            </div>
          </div>

          {decisionBanner.tone !== 'normal' && decisionBanner.topItem && (
            <button
              type="button"
              onClick={decisionBanner.topItem.onStart}
              className={`min-h-[40px] px-4 py-2 rounded-xl text-white text-xs font-bold transition-colors shrink-0 cursor-pointer ${
                decisionBanner.tone === 'critical'
                  ? 'bg-[#D94B4B] hover:bg-[#B91C1C]'
                  : 'bg-[#D97706] hover:bg-[#B45309]'
              }`}
            >
              {isHi ? '#1 से शुरू करें' : 'Start with #1'}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {/* LEFT COLUMN: TABBED OPERATIONAL FEED */}
          <div
            className={`lg:col-span-5 rounded-xl border border-slate-200 dark:border-[#234B6E] bg-white dark:bg-[#102A43] overflow-hidden flex flex-col lg:h-[536px] ${
              guidedDemoActive && guidedDemoStep === 3 && !isCitizen ? 'ring-2 ring-[#087E8B] shadow-md' : ''
            }`}
          >
            <div
              className={`grid ${isCitizen ? 'grid-cols-3' : 'grid-cols-4'} border-b border-slate-200 dark:border-[#234B6E] text-[13.5px] font-semibold shrink-0`}
            >
              {leftTabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setLeftTab(tab.id)}
                  className={`py-2.5 px-2 text-center transition-colors border-b-2 whitespace-nowrap ${
                    leftTab === tab.id
                      ? 'border-[#087E8B] text-[#087E8B] dark:text-[#12A6A0] bg-[#F4F7FA] dark:bg-[#0D2134]'
                      : 'border-transparent text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#173B57]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="p-3.5 space-y-3 flex-1 overflow-y-auto">
              {leftTab === 'alerts' && (
                <>
                  <Top10PriorityPanel
                    items={top10}
                    role={role}
                    compact
                    onRefresh={onRefresh}
                    onInspectItem={(item) => {
                      if (item.entityType === 'careclock_alert') {
                        const alr = careClockAlerts.find((a) => a.id === item.entityId || a.recordId === item.entityId);
                        if (alr) setSelectedEntity({ kind: 'careclock', alert: alr });
                      } else if (item.entityType === 'road_disruption') {
                        const rd = roadDisruptions.find((r) => r.id === item.entityId);
                        if (rd) setSelectedEntity({ kind: 'road', road: rd });
                      } else if (item.entityType === 'rescue_request') {
                        const rq = rescueRequests.find((r) => r.id === item.entityId);
                        if (rq) setSelectedEntity({ kind: 'request', request: rq });
                      } else if (item.entityType === 'facility_dependency') {
                        const dep = dependencies.find((d) => d.id === item.entityId);
                        const fac = operationalFacilities.find((f) => f.id === dep?.facilityId || f.name === dep?.facilityName);
                        if (fac) setSelectedEntity({ kind: 'facility', facility: fac });
                      }
                    }}
                  />

                  <div className="rounded-xl border border-slate-200 dark:border-[#234B6E] p-3.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-[#102A43] dark:text-white">
                        {isHi ? `NDMA SACHET CAP अलर्ट (${matchedSachet.length})` : `NDMA SACHET CAP Alerts (${matchedSachet.length})`}
                      </span>
                      <span className="text-xs font-semibold text-[#087E8B]">
                        {isHi ? 'आधिकारिक लाइव फ़ीड' : 'Official Live Feed'}
                      </span>
                    </div>
                    {matchedSachet.length === 0 ? (
                      <p className="text-sm text-slate-500">
                        {isHi ? 'इस क्षेत्र में अभी कोई SACHET चेतावनी सक्रिय नहीं है।' : 'No SACHET warnings overlapping this zone right now.'}
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-200 dark:divide-[#234B6E]">
                        {matchedSachet.slice(0, 4).map((a) => {
                          const normalized = getEnglishAlertSummary(a, language);
                          const displayWarning = normalized.summary;
                          return (
                            <div key={a.identifier} className="py-2.5 text-sm space-y-1">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-bold text-[#F28C38]">
                                  {normalized.disasterType} · {a.severity}
                                </span>
                                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                                  {normalized.alertSource}
                                </span>
                              </div>
                              <div className="text-slate-800 dark:text-slate-100 font-medium">
                                {normalized.areaDescription}
                              </div>
                              <div className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                                {displayWarning}
                              </div>
                              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                                <span>{isHi ? 'मान्य:' : 'Valid until:'} {formatTimestamp(a.effectiveEndTime)}</span>
                                {a.sourceUrl && a.sourceUrl.startsWith('https://') && (
                                  <a
                                    href={a.sourceUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-[#087E8B] dark:text-[#12A6A0] font-semibold hover:underline"
                                  >
                                    <span>{isHi ? 'आधिकारिक CAP' : 'Official CAP'}</span>
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                )}
                              </div>
                              {normalized.hasRegionalOriginal && normalized.originalText && (
                                <details className="text-xs text-slate-500 dark:text-slate-400">
                                  <summary className="cursor-pointer font-medium text-[#087E8B] dark:text-[#12A6A0] hover:underline">
                                    {isHi ? 'मूल क्षेत्रीय बुलेटिन देखें' : 'Original regional bulletin'}
                                  </summary>
                                  <p className="mt-1 p-2 rounded bg-[#F4F7FA] dark:bg-[#0D2134] border border-slate-200 dark:border-[#234B6E]">
                                    {normalized.originalText}
                                  </p>
                                </details>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </>
              )}

              {leftTab === 'careclock' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-[#102A43] dark:text-white">
                      {isHi ? `CareClock गंभीर टाइमर (${careClockAlerts.length})` : `CareClock Critical Timers (${careClockAlerts.length})`}
                    </span>
                    <button
                      type="button"
                      onClick={() => selectOverlay('careclock')}
                      className="text-sm font-semibold text-[#087E8B] hover:underline"
                    >
                      {isHi ? 'पूर्ण क्लिनिकल दृश्य खोलें' : 'Open Full Clinical View'}
                    </button>
                  </div>

                  {!isStaffClinical && !activeIncident?.isTraining ? (
                    <div className="p-4 rounded-xl border border-slate-200 dark:border-[#234B6E] text-center space-y-2">
                      <p className="text-sm text-slate-600 dark:text-slate-300">
                        {isHi
                          ? 'लाइव रोगी निरंतरता टाइमर देखने के लिए अस्पताल स्टाफ या समन्वयक लॉगिन आवश्यक है।'
                          : 'Live patient continuity timers require Clinical Staff or Coordinator authentication.'}
                      </p>
                      <button
                        type="button"
                        onClick={onOpenAuthModal}
                        className="px-3.5 py-2 rounded-lg bg-[#087E8B] text-white text-sm font-semibold"
                      >
                        {isHi ? 'स्टाफ साइन-इन' : 'Staff Sign-In'}
                      </button>
                    </div>
                  ) : careClockAlerts.length === 0 ? (
                    <p className="text-sm text-slate-500 py-4 text-center">
                      {isHi ? 'इस सक्रिय क्षेत्र में कोई जोखिमग्रस्त CareClock समय सीमा नहीं है।' : 'No at-risk CareClock windows in this active incident scope.'}
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-200 dark:divide-[#234B6E] border border-slate-200 dark:border-[#234B6E] rounded-xl">
                      {careClockAlerts.map((alr) => {
                        const cd = formatLiveCountdown(alr.dueAt, nowMs, language);
                        return (
                          <div key={alr.id} className="p-3 space-y-2">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-sm font-semibold text-[#102A43] dark:text-white truncate">
                                  {alr.maskedPatientRef} · {translateCareCategory(language, alr.careCategory)}
                                </div>
                                <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                  {alr.facilityName}
                                </div>
                              </div>
                              <span
                                className={`font-mono text-xs font-extrabold tabular-nums shrink-0 ${
                                  cd.band === 'red'
                                    ? 'text-[#D94B4B]'
                                    : cd.band === 'orange'
                                      ? 'text-[#F28C38]'
                                      : 'text-[#CA8A04]'
                                }`}
                              >
                                {cd.label}
                              </span>
                            </div>
                            <div className="text-xs text-slate-600 dark:text-slate-300">
                              {alr.triggerReasons.join(' · ')}
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                disabled={recBusy}
                                onClick={() => void handleEvaluateRecommendation(alr, true)}
                                className="px-3 py-1.5 rounded-lg bg-[#087E8B] hover:bg-[#066974] text-white text-xs font-semibold whitespace-nowrap shrink-0"
                              >
                                {recBusy ? (isHi ? 'तैयारी जारी...' : 'Preparing...') : isHi ? 'स्थानांतरण योजना' : 'Plan Transport'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setSelectedEntity({ kind: 'careclock', alert: alr })}
                                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-[#234B6E] text-xs font-semibold"
                              >
                                {isHi ? 'जाँचें' : 'Inspect'}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {leftTab === 'hospitals' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-[#102A43] dark:text-white">
                      {isHi
                        ? `अस्पताल (${operationalFacilities.length}) एवं स्थान (${discoveredPlaces.length})`
                        : `Hospitals (${operationalFacilities.length}) & Places (${discoveredPlaces.length})`}
                    </span>
                    <button
                      type="button"
                      onClick={() => selectOverlay('caregraph')}
                      className="text-sm font-semibold text-[#087E8B] hover:underline"
                    >
                      {isHi ? 'CSV आयात' : 'CSV Import'}
                    </button>
                  </div>

                  <div className="divide-y divide-slate-200 dark:divide-[#234B6E] border border-slate-200 dark:border-[#234B6E] rounded-xl">
                    {operationalFacilities.map((fac) => {
                      const statusColor =
                        fac.operationalStatus === 'offline' || fac.oxygenStatus === 'unavailable'
                          ? 'text-[#D94B4B]'
                          : fac.operationalStatus === 'constrained'
                            ? 'text-[#CA8A04]'
                            : fac.verificationStatus === 'Verified'
                              ? 'text-[#26966F]'
                              : 'text-slate-500';
                      return (
                        <button
                          key={fac.id}
                          type="button"
                          onClick={() => setSelectedEntity({ kind: 'facility', facility: fac })}
                          className="w-full text-left p-3 hover:bg-[#F4F7FA] dark:hover:bg-[#0D2134] space-y-1 transition-colors"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-[#102A43] dark:text-white truncate">{fac.name}</span>
                            <span className={`text-xs font-bold uppercase shrink-0 ${statusColor}`}>
                              {translateOperationalStatus(language, fac.operationalStatus)}
                            </span>
                          </div>
                          <div className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                            {isHi ? 'ऑक्सीजन:' : 'Oxygen:'}{' '}
                            <strong>{fac.oxygenAvailableHours !== null ? `${fac.oxygenAvailableHours}h` : isHi ? 'दर्ज नहीं' : 'Not recorded'}</strong> ·{' '}
                            {isHi ? 'डायलिसिस:' : 'Dialysis:'}{' '}
                            <strong>{fac.dialysisStations ?? (isHi ? 'दर्ज नहीं' : 'Not recorded')}</strong>
                          </div>
                        </button>
                      );
                    })}
                    {discoveredPlaces.slice(0, 6).map((pl) => (
                      <button
                        key={pl.placeId}
                        type="button"
                        onClick={() => setSelectedEntity({ kind: 'place', place: pl })}
                        className="w-full text-left p-3 hover:bg-[#F4F7FA] dark:hover:bg-[#0D2134] space-y-0.5 transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-[#102A43] dark:text-white truncate">{pl.name}</span>
                          <span className="text-xs font-bold text-slate-500 shrink-0">{isHi ? 'निर्देशिका' : 'DIRECTORY'}</span>
                        </div>
                        <div className="text-xs text-slate-500 truncate">
                          {isHi
                            ? `केवल Google Places सूची · ${pl.distanceKm ?? '?'} किमी`
                            : `Google Places listing only · ${pl.distanceKm ?? '?'} km`}
                        </div>
                      </button>
                    ))}
                  </div>

                  {/* Road Disruptions */}
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-[#D94B4B]">
                        {isHi ? `सड़क अवरोध (${roadDisruptions.length})` : `Road Disruptions (${roadDisruptions.length})`}
                      </span>
                      {isStaff && (
                        <button
                          type="button"
                          onClick={() => setShowRoadForm((v) => !v)}
                          className="inline-flex items-center gap-1 text-sm font-semibold text-[#087E8B] hover:underline"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>{t(language, 'reportRoadblock')}</span>
                        </button>
                      )}
                    </div>

                    {showRoadForm && (
                      <form onSubmit={handleAddRoadDisruption} className="p-3 rounded-lg border border-slate-200 dark:border-[#234B6E] space-y-2">
                        <input
                          type="text"
                          required
                          value={roadName}
                          onChange={(e) => setRoadName(e.target.value)}
                          placeholder={isHi ? 'सड़क / पुल / मार्ग का नाम' : 'Road / Bridge / Corridor name'}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-sm"
                        />
                        <input
                          type="text"
                          value={roadSegment}
                          onChange={(e) => setRoadSegment(e.target.value)}
                          placeholder={isHi ? 'खंड / लैंडमार्क (वैकल्पिक)' : 'Segment / landmark (optional)'}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-sm"
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <select
                            value={roadObstruction}
                            onChange={(e) => setRoadObstruction(e.target.value as RoadObstructionType)}
                            className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-sm"
                          >
                            {(
                              [
                                'Flooding / waterlogging',
                                'Bridge / culvert washout',
                                'Landslide / debris',
                                'Structural collapse',
                                'Traffic / fallen powerline',
                                'Other',
                              ] as RoadObstructionType[]
                            ).map((obs) => (
                              <option key={obs} value={obs}>
                                {translateRoadObstruction(language, obs)}
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            value={roadNotes}
                            onChange={(e) => setRoadNotes(e.target.value)}
                            placeholder={isHi ? 'टिप्पणी' : 'Notes'}
                            className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-sm"
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={roadSubmitting}
                          className="w-full py-2 rounded-lg bg-[#D94B4B] text-white text-sm font-semibold"
                        >
                          {roadSubmitting
                            ? isHi
                              ? 'दर्ज किया जा रहा है...'
                              : 'Logging...'
                            : isHi
                              ? 'मानचित्र पर अवरुद्ध मार्ग पिन करें'
                              : 'Pin Disrupted Corridor on Map'}
                        </button>
                      </form>
                    )}

                    <div className="divide-y divide-slate-200 dark:divide-[#234B6E] border border-slate-200 dark:border-[#234B6E] rounded-xl">
                      {roadDisruptions.length === 0 ? (
                        <p className="p-3 text-sm text-slate-500">
                          {isHi ? 'इस क्षेत्र में कोई सड़क अवरोध दर्ज नहीं है।' : 'No road disruptions logged in this zone.'}
                        </p>
                      ) : (
                        roadDisruptions.map((rd) => (
                          <button
                            key={rd.id}
                            type="button"
                            onClick={() => setSelectedEntity({ kind: 'road', road: rd })}
                            className="w-full text-left p-3 hover:bg-[#F4F7FA] dark:hover:bg-[#0D2134] space-y-0.5"
                          >
                            <div className="flex items-center justify-between gap-2 text-sm">
                              <span className="font-semibold text-[#102A43] dark:text-white truncate">{rd.roadName}</span>
                              <span className="text-xs font-bold text-[#D94B4B] uppercase shrink-0">
                                {translateRoadVerification(language, rd.verificationStatus)}
                              </span>
                            </div>
                            <div className="text-xs text-slate-500 truncate">{rd.notes || translateRoadObstruction(language, rd.obstructionType)}</div>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              )}

              {leftTab === 'citizen' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#F4F7FA] dark:bg-[#0D2134] border border-slate-200 dark:border-[#234B6E] text-sm font-semibold">
                    <button
                      type="button"
                      onClick={() => setCitizenSubMode('help')}
                      className={`py-1.5 rounded ${
                        citizenSubMode === 'help' ? 'bg-[#087E8B] text-white' : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {isHi ? '30 सेकंड मदद' : '30s Help'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setCitizenSubMode('family')}
                      className={`py-1.5 rounded ${
                        citizenSubMode === 'family' ? 'bg-[#26966F] text-white' : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {t(language, 'iAmSafe')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setCitizenSubMode('units')}
                      className={`py-1.5 rounded ${
                        citizenSubMode === 'units' ? 'bg-[#102A43] text-white' : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {isHi ? `इकाइयाँ (${rescueUnits.length})` : `Units (${rescueUnits.length})`}
                    </button>
                  </div>

                  {citizenSubMode === 'help' && (
                    <CitizenQuickRequest
                      language={language}
                      activeIncident={activeIncident}
                      onSubmitted={onRefresh}
                      onOpenHelplines={onOpenHelplines}
                    />
                  )}

                  {citizenSubMode === 'family' && (
                    <div className="space-y-2">
                      <button
                        type="button"
                        onClick={() => selectOverlay('familylink')}
                        className="w-full py-2.5 rounded-lg bg-[#26966F] text-white text-sm font-semibold"
                      >
                        {isHi ? 'पूर्ण FamilyLink खोलें ("मैं सुरक्षित हूँ" एवं "परिवार खोजें")' : 'Open Full FamilyLink ("I Am Safe" & "Find My Family")'}
                      </button>
                      <p className="text-sm text-slate-600 dark:text-slate-300">
                        {isHi
                          ? 'ऑफ़लाइन कतार, सहमति आधारित GPS चेक-इन, गोपनीय खोज विवरण और मानवीय सत्यापन का समर्थन करता है।'
                          : 'Supports offline IndexedDB queuing, consented GPS check-in, masked search descriptors, and human verification before family notification.'}
                      </p>
                    </div>
                  )}

                  {citizenSubMode === 'units' && (
                    <div className="divide-y divide-slate-200 dark:divide-[#234B6E] border border-slate-200 dark:border-[#234B6E] rounded-xl">
                      {rescueUnits.length === 0 ? (
                        <p className="p-3 text-sm text-slate-500">
                          {role === 'citizen' && !activeIncident?.isTraining
                            ? isHi
                              ? 'लाइव रिस्पॉन्डर GPS केवल अधिकृत स्टाफ के लिए है।'
                              : 'Live responder GPS is restricted to authorised staff.'
                            : isHi
                              ? 'इस क्षेत्र में अभी कोई 108/O2 इकाई पंजीकृत नहीं है।'
                              : 'No 108/O2 units registered in this scope yet.'}
                        </p>
                      ) : (
                        rescueUnits.map((u) => (
                          <button
                            key={u.id}
                            type="button"
                            onClick={() => setSelectedEntity({ kind: 'unit', unit: u })}
                            className="w-full text-left p-3 hover:bg-[#F4F7FA] dark:hover:bg-[#0D2134] space-y-0.5"
                          >
                            <div className="flex items-center justify-between text-sm">
                              <span className="font-semibold text-[#102A43] dark:text-white">{u.callSign}</span>
                              <span className="text-xs font-bold uppercase text-[#087E8B]">
                                {translateRescueUnitStatus(language, u.status)}
                              </span>
                            </div>
                            <div className="text-xs text-slate-500">
                              {u.unitType} ·{' '}
                              {activeIncident?.isTraining && u.incidentId?.startsWith('TRN-')
                                ? isHi
                                  ? 'अभ्यास इकाई'
                                  : 'SIMULATION UNIT'
                                : u.gpsSharingAuthorised
                                  ? isHi
                                    ? 'GPS साझा'
                                    : 'GPS Shared'
                                  : t(language, 'liveTrackingUnavailable')}
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* RIGHT COLUMN: GENEROUS MAP + OPERATIONAL DETAIL INSPECTOR */}
          <div className="lg:col-span-7 flex flex-col gap-3">
            <div
              className={`rounded-2xl ${
                guidedDemoActive && guidedDemoStep === 1 ? 'ring-2 ring-[#087E8B] p-0.5' : ''
              }`}
            >
              <GoogleSurakshaMap
                activeIncident={activeIncident}
                sachetAlerts={matchedSachet}
                operationalFacilities={operationalFacilities}
                discoveredPlaces={discoveredPlaces}
                onDiscoveredPlacesChange={onDiscoveredPlacesChange}
                rescueRequests={rescueRequests}
                rescueUnits={rescueUnits}
                roadDisruptions={roadDisruptions}
                role={role}
                heightClass="h-[340px]"
                mapsKeyConfigured={mapsAvailable}
                quotaExhausted={quotaExhausted}
                onMoveIncidentPin={(coords) => void onMoveIncidentPin(coords)}
                onSelectFacilityId={(id) => {
                  const found = operationalFacilities.find((f) => f.id === id);
                  if (found) setSelectedEntity({ kind: 'facility', facility: found });
                }}
                onSelectPlace={(pl) => setSelectedEntity({ kind: 'place', place: pl })}
                onSelectRoadDisruption={(rd) => setSelectedEntity({ kind: 'road', road: rd })}
                onSelectUnit={(u) => setSelectedEntity({ kind: 'unit', unit: u })}
                onSelectRequest={(rq) => setSelectedEntity({ kind: 'request', request: rq })}
                selectedFacilityId={selectedEntity?.kind === 'facility' ? selectedEntity.facility.id : null}
                selectedRoadDisruptionId={selectedEntity?.kind === 'road' ? selectedEntity.road.id : null}
                simulationRouteOrigin={simulationAnchors.origin}
                simulationPrimaryDest={simulationAnchors.primary}
                simulationAltDest={simulationAnchors.alternate}
                roadblockSimulated={roadblockSimulated}
                onSimulateRoadblock={() => setRoadblockSimulated(true)}
                onResetSimulation={() => setRoadblockSimulated(false)}
                showSimulationControls={Boolean(simulationAnchors.origin && simulationAnchors.primary)}
              />
            </div>

            {/* COMPACT OPERATIONAL DETAIL INSPECTOR BELOW MAP */}
            <div
              ref={inspectorRef}
              className="rounded-xl border border-slate-200 dark:border-[#234B6E] bg-white dark:bg-[#102A43] p-4 space-y-3 lg:min-h-[204px] lg:max-h-[240px] overflow-y-auto"
            >
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-[#234B6E] pb-2">
                <h2 className="suraksha-section-title font-display text-[#102A43] dark:text-white">
                  {isHi ? 'परिचालन विवरण निरीक्षक' : 'Operational Detail Inspector'}
                </h2>
                {selectedEntity && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedEntity(null);
                      setRecommendation(null);
                    }}
                    className="text-sm font-semibold text-[#087E8B] hover:underline"
                  >
                    {isHi ? 'चयन साफ़ करें' : 'Clear Selection'}
                  </button>
                )}
              </div>

              {workflowNote && (
                <div className="p-2.5 rounded-lg bg-[#26966F]/12 border border-[#26966F]/30 text-sm font-semibold text-[#26966F] flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{workflowNote}</span>
                </div>
              )}

              {!selectedEntity && (
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                  <div className="md:col-span-8 space-y-1.5">
                    <p className="suraksha-body-text text-slate-600 dark:text-slate-300">
                      {isHi
                        ? 'सत्यापित क्षमता और डिस्पैच कार्रवाई देखने के लिए मानचित्र या बाएँ पैनल पर किसी भी अस्पताल पिन, सड़क अवरोध, CareClock टाइमर या रेस्क्यू इकाई को चुनें।'
                        : 'Select any hospital pin, road disruption corridor, CareClock timer, or rescue unit on the map or left panel to inspect verified capacity and dispatch actions.'}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600 dark:text-slate-300 tabular-nums">
                      <span>
                        {isHi ? 'सत्यापित अस्पताल:' : 'Verified Hospitals:'}{' '}
                        <strong>{formatLocalizedNumber(verifiedFacilitiesCount, language)}</strong>
                      </span>
                      {!isCitizen && (
                        <span>
                          {isHi ? 'CareClock लाल (<2 घंटे):' : 'CareClock RED (<2h):'}{' '}
                          <strong className="text-[#D94B4B]">{formatLocalizedNumber(criticalCareCount, language)}</strong>
                        </span>
                      )}
                      <span>
                        {isHi ? 'सड़क अवरोध:' : 'Road Disruptions:'}{' '}
                        <strong className="text-[#D94B4B]">{formatLocalizedNumber(roadDisruptions.length, language)}</strong>
                      </span>
                    </div>
                  </div>
                  {!isCitizen && careClockAlerts[0] && (
                    <div className="md:col-span-4 flex md:justify-end">
                      <button
                        type="button"
                        onClick={() => void handleEvaluateRecommendation(careClockAlerts[0])}
                        className="w-full md:w-auto px-4 py-2.5 rounded-xl bg-[#087E8B] hover:bg-[#066974] text-white text-sm font-semibold whitespace-nowrap"
                      >
                        {isHi
                          ? `प्राथमिक अलर्ट जाँचें (${careClockAlerts[0].maskedPatientRef})`
                          : `Inspect Priority Alert (${careClockAlerts[0].maskedPatientRef})`}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {selectedEntity?.kind === 'facility' && (
                <div className="space-y-3 text-sm">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold text-[#087E8B]">
                        {activeIncident?.isTraining && selectedEntity.facility.incidentId?.startsWith('TRN-')
                          ? isHi
                            ? 'अभ्यास सुविधा'
                            : 'Simulation Facility'
                          : getFacilityTrustPresentation(selectedEntity.facility, language).trustLabel}
                      </div>
                      <h4 className="suraksha-card-title text-[#102A43] dark:text-white">
                        {selectedEntity.facility.name}
                      </h4>
                      <p className="text-sm text-slate-600 dark:text-slate-300">
                        {selectedEntity.facility.districtName}, {selectedEntity.facility.stateName}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {selectedEntity.facility.verificationStatus !== 'Verified' && (
                        canConfirmGate ? (
                          <button
                            type="button"
                            onClick={async () => {
                              await verifyOperationalFacility(selectedEntity.facility.id);
                              await onRefresh();
                            }}
                            className="px-3 py-1.5 rounded-lg bg-[#26966F] text-white text-sm font-semibold"
                          >
                            {isHi ? 'क्षमता सत्यापित करें' : 'Verify Capacity'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={onOpenAuthModal}
                            className="px-3 py-1.5 rounded-lg bg-[#102A43] text-white text-sm font-semibold"
                          >
                            {isHi ? 'सत्यापन हेतु लॉगिन करें' : 'Sign In to Verify'}
                          </button>
                        )
                      )}
                      <a
                        href={`https://www.google.com/maps/dir/?api=1&destination=${selectedEntity.facility.lat},${selectedEntity.facility.lng}&travelmode=driving`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#234B6E] text-sm font-semibold text-[#087E8B] hover:border-[#087E8B]"
                      >
                        <Navigation className="w-3.5 h-3.5" />
                        <span>{isHi ? 'दिशा-निर्देश' : 'Directions'}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div className="p-2 rounded-lg border border-slate-200 dark:border-[#234B6E]">
                      <div className="text-slate-500">{isHi ? 'ऑक्सीजन आपूर्ति' : 'Oxygen Supply'}</div>
                      <strong className={selectedEntity.facility.oxygenStatus === 'unavailable' ? 'text-[#D94B4B]' : 'text-[#102A43] dark:text-white'}>
                        {selectedEntity.facility.oxygenAvailableHours !== null ? `${selectedEntity.facility.oxygenAvailableHours}h` : isHi ? 'दर्ज नहीं' : 'Not recorded'}
                      </strong>
                    </div>
                    <div className="p-2 rounded-lg border border-slate-200 dark:border-[#234B6E]">
                      <div className="text-slate-500">{isHi ? 'डायलिसिस' : 'Dialysis'}</div>
                      <strong className={selectedEntity.facility.dialysisStatus === 'unavailable' ? 'text-[#D94B4B]' : 'text-[#102A43] dark:text-white'}>
                        {selectedEntity.facility.dialysisStations ?? (isHi ? 'दर्ज नहीं' : 'Not recorded')}
                      </strong>
                    </div>
                    <div className="p-2 rounded-lg border border-slate-200 dark:border-[#234B6E]">
                      <div className="text-slate-500">{isHi ? 'ICU बेड' : 'ICU Beds'}</div>
                      <strong className="tabular-nums">
                        {selectedEntity.facility.icuBedsAvailable ?? (isHi ? 'दर्ज नहीं' : 'Not recorded')}
                      </strong>
                    </div>
                    <div className="p-2 rounded-lg border border-slate-200 dark:border-[#234B6E]">
                      <div className="text-slate-500">{isHi ? 'बैकअप बिजली' : 'Backup Power'}</div>
                      <strong className="tabular-nums">
                        {selectedEntity.facility.backupPowerHours !== null ? `${selectedEntity.facility.backupPowerHours}h` : isHi ? 'दर्ज नहीं' : 'Not recorded'}
                      </strong>
                    </div>
                  </div>
                </div>
              )}

              {selectedEntity?.kind === 'place' && (
                <div className="space-y-2 text-sm">
                  <div className="text-xs font-bold text-slate-500 uppercase">
                    {isHi ? 'Google Places · क्षमता दर्ज नहीं' : 'GOOGLE PLACES · CAPACITY NOT REPORTED'}
                  </div>
                  <h4 className="suraksha-card-title text-[#102A43] dark:text-white">{selectedEntity.place.name}</h4>
                  <p className="text-sm text-slate-600 dark:text-slate-300">{selectedEntity.place.address}</p>
                  <div className="p-3 rounded-lg bg-[#F4F7FA] dark:bg-[#0D2134] border border-slate-200 dark:border-[#234B6E] text-sm font-medium text-slate-700 dark:text-slate-200">
                    {isHi
                      ? 'क्षमता दर्ज नहीं — यह केवल Google Places सूची है। ऑक्सीजन, डायलिसिस और ICU उपलब्धता के लिए SURAKSHA अस्पताल स्टाफ द्वारा पुष्टि आवश्यक है।'
                      : 'Not reported — Google Places listing only. Oxygen, dialysis, and ICU availability require confirmation by SURAKSHA hospital staff.'}
                  </div>
                  {selectedEntity.place.phoneNumber && (
                    <div className="text-sm">{isHi ? 'फ़ोन:' : 'Phone:'} {selectedEntity.place.phoneNumber}</div>
                  )}
                </div>
              )}

              {selectedEntity?.kind === 'careclock' && (
                <div className="space-y-2.5 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-bold uppercase text-[#D94B4B]">
                        {isHi ? 'CareClock उपचार निरंतरता' : 'CARECLOCK CONTINUITY'}
                      </span>
                      <h4 className="suraksha-card-title text-[#102A43] dark:text-white">
                        {selectedEntity.alert.maskedPatientRef} · {translateCareCategory(language, selectedEntity.alert.careCategory)} ({selectedEntity.alert.facilityName})
                      </h4>
                    </div>
                    <span className="font-mono font-extrabold text-sm text-[#D94B4B] tabular-nums">
                      {formatLiveCountdown(selectedEntity.alert.dueAt, nowMs, language).label}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[#D94B4B]/8 border border-[#D94B4B]/30 text-sm space-y-0.5">
                    {selectedEntity.alert.triggerReasons.map((r, i) => (
                      <div key={i}>• {r}</div>
                    ))}
                  </div>

                  {!recommendation || recommendation.careClockRecordId !== selectedEntity.alert.recordId ? (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={recBusy}
                        onClick={() => void handleEvaluateRecommendation(selectedEntity.alert, true)}
                        className="px-4 py-2 rounded-lg bg-[#087E8B] hover:bg-[#066974] text-white text-sm font-semibold"
                      >
                        {recBusy
                          ? isHi
                            ? 'स्थानांतरण तैयार हो रहा है...'
                            : 'Preparing Transport...'
                          : isHi
                            ? 'RescueTrack में स्थानांतरण योजना बनाएँ'
                            : 'Plan Transport in RescueTrack'}
                      </button>
                      <button
                        type="button"
                        disabled={recBusy}
                        onClick={() => void handleEvaluateRecommendation(selectedEntity.alert, false)}
                        className="px-4 py-2 rounded-lg border border-slate-300 dark:border-[#234B6E] text-[#102A43] dark:text-white text-sm font-semibold"
                      >
                        {isHi ? 'यहीं CareGraph जोखिम जाँचें' : 'Evaluate CareGraph Risk Here'}
                      </button>
                    </div>
                  ) : (
                    <div className="p-3 rounded-lg border border-[#087E8B] bg-[#E7F0F4]/60 dark:bg-[#0D2134] space-y-2 text-sm">
                      <div className="font-bold text-[#087E8B]">
                        {isHi ? 'इकाई और स्थानांतरण अनुशंसा' : 'Unit & Transfer Recommendation'}
                      </div>
                      <div>
                        {isHi ? 'वैकल्पिक अस्पताल:' : 'Alternate Hospital:'}{' '}
                        <strong>{recommendation.suggestedHospital?.name || (isHi ? 'मैनुअल जाँच आवश्यक' : 'Manual check required')}</strong> ·{' '}
                        {isHi ? 'इकाई:' : 'Unit:'}{' '}
                        <strong>
                          {recommendation.recommendedUnit
                            ? `${recommendation.recommendedUnit.callSign} (~${recommendation.recommendedUnit.distanceKm ?? '?'} km · GPS ${recommendation.recommendedUnit.gpsFreshness})`
                            : isHi
                              ? 'कोई इकाई उपलब्ध नहीं'
                              : 'No unit available'}
                        </strong>
                      </div>
                      {recommendation.roadRisks.length > 0 && (
                        <div className="font-semibold text-[#D94B4B]">{recommendation.roadRisks.join(' · ')}</div>
                      )}
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setPrefilledTransportPlan(buildPlanFromRecommendation(recommendation, selectedEntity.alert));
                            setRoadblockSimulated(true);
                            selectOverlay('rescuetrack');
                          }}
                          className="px-3.5 py-1.5 rounded-lg bg-[#087E8B] text-white text-sm font-semibold"
                        >
                          {isHi ? 'RescueTrack में खोलें' : 'Open in RescueTrack'}
                        </button>
                        {recommendation.recommendedUnit && (
                          canConfirmGate ? (
                            <button
                              type="button"
                              disabled={dispatchBusy}
                              onClick={() => void handleConfirmAssignment()}
                              className="px-3.5 py-1.5 rounded-lg bg-[#26966F] text-white text-sm font-semibold"
                            >
                              {dispatchBusy
                                ? isHi
                                  ? 'पुष्टि जारी...'
                                  : 'Confirming...'
                                : isHi
                                  ? 'डिस्पैच की पुष्टि करें (समन्वयक)'
                                  : 'Confirm Dispatch (Coordinator)'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={onOpenAuthModal}
                              className="px-3.5 py-1.5 rounded-lg bg-[#102A43] text-white text-sm font-semibold"
                            >
                              {isHi ? 'समन्वयक के रूप में लॉगिन करें' : 'Sign In as Coordinator'}
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {selectedEntity?.kind === 'road' && (
                <div className="space-y-2.5 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold uppercase text-[#D94B4B]">
                        {isHi ? 'अवरुद्ध सड़क मार्ग' : 'ROAD DISRUPTION CORRIDOR'}
                      </div>
                      <h4 className="suraksha-card-title text-[#102A43] dark:text-white">{selectedEntity.road.roadName}</h4>
                    </div>
                    {canConfirmGate && (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            await updateRoadDisruptionStatus(selectedEntity.road.id, 'Confirmed blocked');
                            await onRefresh();
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[#D94B4B] text-white text-sm font-semibold"
                        >
                          {isHi ? 'अवरुद्ध पुष्ट करें' : 'Confirm Blocked'}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await updateRoadDisruptionStatus(selectedEntity.road.id, 'Reopened');
                            await onRefresh();
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[#26966F] text-white text-sm font-semibold"
                        >
                          {isHi ? 'पुनः खुला चिह्नित करें' : 'Mark Reopened'}
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="text-sm">
                    {isHi ? 'बाधा:' : 'Obstruction:'}{' '}
                    <strong>{translateRoadObstruction(language, selectedEntity.road.obstructionType)}</strong> ·{' '}
                    {isHi ? 'स्थिति:' : 'Status:'}{' '}
                    <strong>{translateRoadVerification(language, selectedEntity.road.verificationStatus)}</strong>
                  </div>
                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    {selectedEntity.road.notes || selectedEntity.road.segmentLabel}
                  </p>
                  <div className="text-xs text-slate-500">
                    {isHi ? 'स्रोत:' : 'Source:'} {selectedEntity.road.sourceName} ·{' '}
                    {isHi ? 'अद्यतन:' : 'Updated'} {formatTimestamp(selectedEntity.road.updatedAt)}
                  </div>
                </div>
              )}

              {selectedEntity?.kind === 'unit' && (
                <div className="space-y-2.5 text-sm">
                  <div className="text-xs font-bold uppercase text-[#087E8B]">
                    {activeIncident?.isTraining && selectedEntity.unit.incidentId?.startsWith('TRN-')
                      ? isHi
                        ? 'अभ्यास इकाई'
                        : 'SIMULATION UNIT'
                      : isHi
                        ? 'RescueTrack इकाई'
                        : 'RESCUETRACK UNIT'}
                  </div>
                  <h4 className="suraksha-card-title text-[#102A43] dark:text-white">{selectedEntity.unit.callSign}</h4>
                  <div className="text-sm">
                    {selectedEntity.unit.unitType} ·{' '}
                    {isHi ? 'स्थिति:' : 'Status:'}{' '}
                    <strong className="uppercase">{translateRescueUnitStatus(language, selectedEntity.unit.status)}</strong> ·{' '}
                    {isHi ? 'अंतिम GPS:' : 'Last GPS:'}{' '}
                    {selectedEntity.unit.gpsSharingAuthorised
                      ? formatTimestamp(selectedEntity.unit.lastLocationAt)
                      : t(language, 'liveTrackingUnavailable')}
                  </div>
                  {selectedEntity.unit.oxygenUnitStatus && (
                    <div className="text-sm font-semibold text-[#087E8B]">
                      {isHi ? 'ऑक्सीजन इकाई क्षमता:' : 'Oxygen Unit Capacity:'} {selectedEntity.unit.oxygenUnitStatus}
                    </div>
                  )}
                  {isStaff && (
                    <div className="flex flex-wrap gap-1.5">
                      {(['available', 'dispatched', 'en_route', 'on_scene', 'completed'] as RescueUnitStatus[]).map((st) => (
                        <button
                          key={st}
                          type="button"
                          disabled={selectedEntity.unit.status === st}
                          onClick={async () => {
                            await updateRescueUnitStatus(selectedEntity.unit.id, st);
                            await onRefresh();
                          }}
                          className={`px-2.5 py-1 rounded-md border text-xs font-semibold ${
                            selectedEntity.unit.status === st
                              ? 'bg-[#102A43] text-white border-[#102A43]'
                              : 'border-slate-300 dark:border-[#234B6E]'
                          }`}
                        >
                          {translateRescueUnitStatus(language, st)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {selectedEntity?.kind === 'request' && (
                <div className="space-y-2 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold uppercase text-[#F28C38]">
                        {isHi ? 'RescueTrack अनुरोध' : 'RESCUETRACK REQUEST'}
                      </div>
                      <h4 className="suraksha-card-title text-[#102A43] dark:text-white">
                        {selectedEntity.request.referenceCode} · {translateRescueCategory(language, selectedEntity.request.category)}
                      </h4>
                    </div>
                    <button
                      type="button"
                      onClick={() => selectOverlay('rescuetrack')}
                      className="px-4 py-2 rounded-lg bg-[#087E8B] text-white text-sm font-semibold"
                    >
                      {isHi ? 'डिस्पैच बोर्ड खोलें' : 'Open Dispatch Board'}
                    </button>
                  </div>
                  <p className="text-sm">
                    {selectedEntity.request.zoneName}, {selectedEntity.request.district} ·{' '}
                    {isHi ? 'लोग:' : 'People:'}{' '}
                    <strong>{formatLocalizedNumber(selectedEntity.request.peopleCount, language)}</strong>
                  </p>
                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    {selectedEntity.request.clinicalDetailStaff || selectedEntity.request.clinicalSummaryPublic}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

          {/* 4. REAL-DATA COMMAND OVERVIEW ANALYTICS */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
            <ChartCard
              title={isHi ? 'अस्पताल परिचालन तैयारी' : 'Facility Operational Readiness'}
              subtitle={isHi
                ? 'स्टाफ-सत्यापित परिचालन रिकॉर्ड एवं निर्देशिका / Google Places प्रविष्टियों की स्थिति'
                : 'Hospital status across staff-verified operational records and directory / Google Places listings'}
              rightMeta={`${formatLocalizedNumber(operationalFacilities.length + discoveredPlaces.length, language)} ${isHi ? 'कुल' : 'total'}`}
            >
              <SurakshaDonutChart
                data={facilityReadinessChart}
                centerLabel={isHi ? 'सुविधाएँ' : 'Facilities'}
                emptyMessage={isHi ? 'इस क्षेत्र में अभी कोई सुविधा मानचित्र पर नहीं है' : 'No facilities mapped in this zone yet'}
              />
            </ChartCard>

            <ChartCard
              title={isHi ? 'मॉड्यूल के अनुसार सक्रिय प्राथमिकता कतार' : 'Active Priority Queue by Module'}
              subtitle={isHi
                ? 'SURAKSHA मॉड्यूल में मानवीय ध्यान की आवश्यकता वाली शीर्ष प्राथमिकताएँ'
                : 'Top triage items needing human attention across SURAKSHA modules'}
              rightMeta={`${formatLocalizedNumber(top10.length, language)} ${isHi ? 'कतारबद्ध' : 'queued'}`}
            >
              <SurakshaBarChart
                data={priorityQueueChart}
                primaryLabel={isHi ? 'प्राथमिक आइटम' : 'Priority Items'}
                emptyMessage={isHi ? 'कोई सक्रिय प्राथमिकता अलर्ट कतारबद्ध नहीं' : 'No active priority alerts queued'}
                emptyDetail={isHi
                  ? 'लाइव CareClock, RescueTrack, CareGraph और SACHET प्राथमिकता संख्याएँ स्वतः अपडेट होती हैं।'
                  : 'Live CareClock, RescueTrack, CareGraph, and SACHET priority counts populate automatically.'}
              />
            </ChartCard>
          </div>
        </div>
      ) : overlayView === 'caregraph' ? (
        <div className={guidedDemoActive && guidedDemoStep === 2 ? 'rounded-2xl ring-2 ring-[#087E8B] p-1' : ''}>
          <CareGraphWorkspace
            activeIncident={activeIncident}
            sachetAlerts={matchedSachet}
            operationalFacilities={operationalFacilities}
            discoveredPlaces={discoveredPlaces}
            onDiscoveredPlacesChange={onDiscoveredPlacesChange}
            dependencies={dependencies}
            roadDisruptions={roadDisruptions}
            rescueUnits={rescueUnits}
            role={role}
            mapsAvailable={mapsAvailable}
            quotaExhausted={quotaExhausted}
            onRefresh={onRefresh}
            onOpenAuthModal={onOpenAuthModal}
            onFormSubmitted={onFormSubmitted}
            onLoadDemo={() => void onStartGuidedDemo()}
          />
        </div>
      ) : overlayView === 'careclock' && !isCitizen ? (
        <div className={guidedDemoActive && guidedDemoStep === 3 ? 'rounded-2xl ring-2 ring-[#087E8B] p-1' : ''}>
          <CareClockWorkspace
            activeIncident={activeIncident}
            records={careClockRecords}
            alerts={careClockAlerts}
            operationalFacilities={operationalFacilities}
            role={role}
            onRefresh={onRefresh}
            onOpenAuthModal={onOpenAuthModal}
            onFormSubmitted={onFormSubmitted}
            onPlanTransport={(plan) => {
              setPrefilledTransportPlan(plan);
              setRoadblockSimulated(true);
              selectOverlay('rescuetrack');
            }}
            onLoadDemo={() => void onStartGuidedDemo()}
          />
        </div>
      ) : overlayView === 'rescuetrack' ? (
        <div className={guidedDemoActive && guidedDemoStep === 4 ? 'rounded-2xl ring-2 ring-[#087E8B] p-1' : ''}>
          <RescueTrackWorkspace
            language={language}
            activeIncident={activeIncident}
            sachetAlerts={matchedSachet}
            operationalFacilities={operationalFacilities}
            discoveredPlaces={discoveredPlaces}
            onDiscoveredPlacesChange={onDiscoveredPlacesChange}
            roadDisruptions={roadDisruptions}
            requests={rescueRequests}
            units={rescueUnits}
            role={role}
            mapsAvailable={mapsAvailable}
            quotaExhausted={quotaExhausted}
            prefilledTransportPlan={prefilledTransportPlan}
            onClearPrefilledPlan={() => setPrefilledTransportPlan(null)}
            onCreateIncidentZone={handleAnalyseFromTopForm}
            onRefresh={onRefresh}
            onOpenAuthModal={onOpenAuthModal}
            onOpenHelplines={onOpenHelplines}
            onFormSubmitted={onFormSubmitted}
            onLoadDemo={() => void onStartGuidedDemo()}
          />
        </div>
      ) : overlayView === 'familylink' ? (
        <div className={guidedDemoActive && guidedDemoStep === 5 ? 'rounded-2xl ring-2 ring-[#087E8B] p-1' : ''}>
          <FamilyLinkWorkspace
            activeIncident={activeIncident}
            cases={familyCases}
            candidateSuggestions={familyCandidates}
            role={role}
            onRefresh={onRefresh}
            onOpenAuthModal={onOpenAuthModal}
            onFormSubmitted={onFormSubmitted}
          />
        </div>
      ) : (
        <ReportsAnalyticsPage
          role={role}
          activeIncident={activeIncident}
          indiaSources={indiaSources}
          onRefresh={onRefresh}
          onOpenAuthModal={onOpenAuthModal}
          onReportGenerated={onReportGenerated}
        />
      )}
    </div>
  );
};
