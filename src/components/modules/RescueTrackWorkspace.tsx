import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Ambulance,
  ChevronDown,
  ChevronUp,
  Filter,
  MapPin,
  Radio,
  RotateCcw,
  Search,
  Send,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  ALL_INDIAN_STATES,
  getDistrictsForState,
  isValidIndiaCoordinate,
} from '../../data/indianStatesDistricts';
import { useLanguage } from '../../i18n/LanguageContext';
import { translateRescueCategory, translateRescueStatus } from '../../i18n/translations';
import {
  confirmCareClockDispatch,
  createRescueUnit,
  trackRescueRequest,
  transitionRescueRequest,
  updateRescueUnitGps,
  updateRescueUnitStatus,
} from '../../services/surakshaApi';
import type {
  CreateIncidentInput,
  DiscoveredPlaceFacility,
  ExternalHazardEvent,
  IncidentContext,
  OperationalFacility,
  PrefilledTransportPlan,
  RequestStatus,
  RescueCategory,
  RescueRequest,
  RescueUnit,
  RescueUnitStatus,
  RoadDisruption,
  SachetCapAlert,
  SupportedLanguage,
  UrgencyLevel,
  UserRole,
} from '../../types/suraksha';
import { LocationSelectorBar, type IncidentFormDraft } from '../incident/LocationSelectorBar';
import {
  EmergencyAssistancePanel,
  getRescueTrackStorageKey,
  type TrackedEmergencySession,
} from '../rescuetrack/EmergencyAssistancePanel';
import { RescueEscalationBanner } from '../rescuetrack/RescueEscalationBanner';
import {
  RescueLiveTrackingPanel,
  type RouteTrackingMetrics,
} from '../rescuetrack/RescueLiveTrackingPanel';
import { RescueMap } from '../rescuetrack/RescueMap';
import { RescueRequestDetailsBar } from '../rescuetrack/RescueRequestDetailsBar';
import { CenteredModal } from '../ui/CenteredModal';
import { RescueRequestList } from '../rescuetrack/RescueRequestList';
import { ResourceInspector } from '../rescuetrack/ResourceInspector';
import type {
  ClearResourceStatus,
  RequestTabFilter,
  RescueInspectorSelection,
  ResourceTypeFilter,
  UnifiedResourceRow,
} from '../rescuetrack/types';
import { formatTimestamp, type SurakshaStatusTone } from '../ui/EvidenceBadge';

interface RescueTrackWorkspaceProps {
  language: SupportedLanguage;
  activeIncident: IncidentContext | null;
  savedIncidents?: IncidentContext[];
  sachetAlerts?: SachetCapAlert[];
  externalHazards?: ExternalHazardEvent[];
  requests: RescueRequest[];
  units: RescueUnit[];
  operationalFacilities: OperationalFacility[];
  discoveredPlaces?: DiscoveredPlaceFacility[];
  onDiscoveredPlacesChange?: (places: DiscoveredPlaceFacility[]) => void;
  roadDisruptions?: RoadDisruption[];
  role: UserRole;
  mapsAvailable?: boolean;
  quotaExhausted?: boolean;
  pickedCoords?: { lat: number; lng: number } | null;
  prefilledTransportPlan?: PrefilledTransportPlan | null;
  onClearPrefilledPlan?: () => void;
  onSelectExistingIncident?: (inc: IncidentContext) => void;
  onCreateIncidentZone?: (input: CreateIncidentInput) => Promise<void>;
  onMoveIncidentPin?: (coords: { lat: number; lng: number }) => void;
  formDraft?: IncidentFormDraft | null;
  onFormDraftChange?: (draft: IncidentFormDraft) => void;
  onRefresh: () => Promise<void>;
  onOpenHelplines: () => void;
  onOpenAuthModal: () => void;
  onFormSubmitted?: () => void;
  onLoadDemo?: () => void;
  openRequestSignal?: number;
  openTrackerSignal?: number;
}

const RESCUE_CATEGORIES: RescueCategory[] = [
  'Medical emergency',
  'Trapped / evacuation',
  'Oxygen / dialysis urgent',
  'Medicine / maternal care',
  'Food / water / shelter',
];

function mapUnitStatusToClearStatus(unit: RescueUnit): ClearResourceStatus {
  if (unit.status === 'available' || unit.status === 'completed') return 'Available';
  if (unit.status === 'assigned' || unit.status === 'dispatched') return 'Assigned';
  if (unit.status === 'en_route') return 'En Route';
  if (unit.status === 'on_scene') return 'At Scene';
  if (unit.status === 'unavailable') return 'Offline';
  return 'Unknown';
}

function mapClearStatusToBadgeTone(st: ClearResourceStatus): SurakshaStatusTone {
  if (st === 'Available') return 'Available';
  if (st === 'Assigned' || st === 'En Route') return 'On Duty';
  if (st === 'At Scene') return 'Busy';
  if (st === 'Offline') return 'Offline';
  return 'Unknown';
}

function classifyUnitKind(unit: RescueUnit): Exclude<ResourceTypeFilter, 'all' | 'hospital'> {
  const txt = `${unit.unitType} ${unit.resourceCategory}`.toLowerCase();
  if (txt.includes('ambulance') || txt.includes('108')) return 'ambulance';
  if (txt.includes('oxygen') || txt.includes('blood') || txt.includes('cold-chain') || txt.includes('medical')) {
    return 'other_resource';
  }
  return 'rescue_team';
}

export const RescueTrackWorkspace: React.FC<RescueTrackWorkspaceProps> = ({
  language,
  activeIncident,
  savedIncidents = [],
  sachetAlerts = [],
  externalHazards = [],
  requests,
  units,
  operationalFacilities,
  discoveredPlaces = [],
  onDiscoveredPlacesChange,
  roadDisruptions = [],
  role,
  mapsAvailable = Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY),
  quotaExhausted = false,
  pickedCoords = null,
  prefilledTransportPlan = null,
  onClearPrefilledPlan,
  onSelectExistingIncident,
  onCreateIncidentZone,
  onMoveIncidentPin,
  formDraft = null,
  onFormDraftChange,
  onRefresh,
  onOpenAuthModal,
  onFormSubmitted,
  onLoadDemo,
  openRequestSignal = 0,
  openTrackerSignal = 0,
}) => {
  const { language: ctxLanguage, tr } = useLanguage();
  const activeLang = ctxLanguage || language;
  const isStaff = ['coordinator', 'hospital_incharge', 'hospital_staff', 'responder', 'admin'].includes(role);
  const canDispatch = ['coordinator', 'hospital_incharge', 'admin'].includes(role);
  const canUpdateField = ['responder', 'coordinator', 'admin'].includes(role);

  // Core Filters (State, District, Emergency Type, Severity, Request Status) + Secondary More Filters
  const [areaSearch, setAreaSearch] = useState('');
  const [stateFilter, setStateFilter] = useState<string>('all');
  const [districtFilter, setDistrictFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | RescueCategory>('all');
  const [severityFilter, setSeverityFilter] = useState<'all' | UrgencyLevel>('all');
  const [requestTabFilter, setRequestTabFilter] = useState<RequestTabFilter>('all');
  const [resourceTypeFilter, setResourceTypeFilter] = useState<ResourceTypeFilter>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ClearResourceStatus>('all');
  const [showFilterBar, setShowFilterBar] = useState(false);
  const [showMoreFilters, setShowMoreFilters] = useState(false);

  // Left List Pane & Selection
  const [paneTab, setPaneTab] = useState<'requests' | 'resources'>(
    isStaff ? 'requests' : 'resources'
  );
  const [selectedRequestId, setSelectedRequestId] = useState<string | null>(null);
  const [selectedResourceId, setSelectedResourceId] = useState<string | null>(null);
  const [activeSelectionKind, setActiveSelectionKind] = useState<'request' | 'resource' | null>(
    isStaff ? 'request' : null
  );

  // Hero Map & Drawer States
  const [mapExpanded, setMapExpanded] = useState(false);
  const [routeMetrics, setRouteMetrics] = useState<RouteTrackingMetrics | null>(null);
  const [assistanceDrawerOpen, setAssistanceDrawerOpen] = useState(false);
  const [pickPinMode, setPickPinMode] = useState(false);
  const [drawerPickedPinCoords, setDrawerPickedPinCoords] = useState<{ lat: number; lng: number } | null>(null);

  // Collapsible Panels & Modals
  const [showZoneSelector, setShowZoneSelector] = useState(false);
  const [trackerModalOpen, setTrackerModalOpen] = useState(false);
  const [registerUnitOpen, setRegisterUnitOpen] = useState(false);

  useEffect(() => {
    if (openRequestSignal > 0) {
      setAssistanceDrawerOpen(true);
    }
  }, [openRequestSignal]);

  useEffect(() => {
    if (openTrackerSignal > 0) {
      setTrackerModalOpen(true);
    }
  }, [openTrackerSignal]);

  const trackedStorageKey = getRescueTrackStorageKey(Boolean(activeIncident?.isTraining));

  // Tracked Citizen Session (persisted separately for Live vs Training Demo)
  const [trackedSession, setTrackedSession] = useState<TrackedEmergencySession | null>(() => {
    try {
      const raw = sessionStorage.getItem(getRescueTrackStorageKey(Boolean(activeIncident?.isTraining)));
      return raw ? (JSON.parse(raw) as TrackedEmergencySession) : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(trackedStorageKey);
      setTrackedSession(raw ? (JSON.parse(raw) as TrackedEmergencySession) : null);
    } catch {
      setTrackedSession(null);
    }
  }, [trackedStorageKey]);

  // Public Tracker Modal State
  const [refInput, setRefInput] = useState('');
  const [claimInput, setClaimInput] = useState('');
  const [trackedResult, setTrackedResult] = useState<RescueRequest | null>(null);
  const [trackErr, setTrackErr] = useState<string | null>(null);

  // Register Unit Form
  const [callSign, setCallSign] = useState('');
  const [unitType, setUnitType] = useState<RescueUnit['unitType']>('108 Ambulance');

  // Dispatch selections keyed by request ID
  const [unitChoiceByReq, setUnitChoiceByReq] = useState<Record<string, string>>({});
  const [facChoiceByReq, setFacChoiceByReq] = useState<Record<string, string>>({});
  const [dispatchNotice, setDispatchNotice] = useState<string | null>(null);
  const [confirmingPlan, setConfirmingPlan] = useState(false);

  const updateTrackedSession = useCallback(
    (next: TrackedEmergencySession | null) => {
      setTrackedSession(next);
      try {
        if (next) sessionStorage.setItem(trackedStorageKey, JSON.stringify(next));
        else sessionStorage.removeItem(trackedStorageKey);
      } catch {
        // Ignore storage quota errors
      }
    },
    [trackedStorageKey]
  );

  const trackedSessionRef = useRef<TrackedEmergencySession | null>(trackedSession);
  useEffect(() => {
    trackedSessionRef.current = trackedSession;
  }, [trackedSession]);

  const hasTrackedSession = Boolean(trackedSession);

  // Immediate sync on mount/mode switch + live 4s polling when tracking a citizen emergency or viewing staff operations
  useEffect(() => {
    const hasLiveFocus = hasTrackedSession || isStaff;
    if (!hasLiveFocus) return;

    const syncTrackedNow = () => {
      const currentSession = trackedSessionRef.current;
      if (currentSession) {
        trackRescueRequest(currentSession.referenceCode, currentSession.claimCode)
          .then((res) => {
            updateTrackedSession({
              referenceCode: currentSession.referenceCode,
              claimCode: currentSession.claimCode,
              request: res.request,
              assignedUnit: res.assignedUnit ?? null,
            });
          })
          .catch(() => {
            // Keep existing snapshot
          });
      }
    };

    syncTrackedNow();

    const interval = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      syncTrackedNow();
      if (isStaff) {
        void onRefresh();
      }
    }, 4_000);
    return () => window.clearInterval(interval);
  }, [hasTrackedSession, isStaff, onRefresh, updateTrackedSession, trackedStorageKey]);

  const availableStates = useMemo(() => {
    const s = new Set<string>(ALL_INDIAN_STATES);
    units.forEach((u) => {
      if (u.stateName && u.stateName !== 'India') s.add(u.stateName);
    });
    return Array.from(s).sort();
  }, [units]);

  const availableDistricts = useMemo(() => {
    const extra = units.map((u) => u.baseDistrict).filter(Boolean);
    if (stateFilter === 'all') {
      if (activeIncident?.districtName) extra.push(activeIncident.districtName);
      return Array.from(new Set(extra)).sort();
    }
    return getDistrictsForState(stateFilter, extra);
  }, [stateFilter, units, activeIncident?.districtName]);

  const filteredRequests = useMemo(() => {
    const q = areaSearch.trim().toLowerCase();
    return requests.filter((req) => {
      if (stateFilter !== 'all' && req.stateName.toLowerCase() !== stateFilter.toLowerCase()) return false;
      if (districtFilter !== 'all' && req.district.toLowerCase() !== districtFilter.toLowerCase()) return false;
      if (categoryFilter !== 'all' && req.category !== categoryFilter) return false;
      if (severityFilter !== 'all' && req.urgency !== severityFilter) return false;
      if (requestTabFilter === 'open' && req.status !== 'submitted' && req.status !== 'verified') return false;
      if (requestTabFilter === 'critical' && (req.urgency !== 'critical' || req.status === 'completed' || req.status === 'rejected')) {
        return false;
      }
      if (requestTabFilter === 'assigned' && !['unit_assigned', 'dispatched', 'en_route', 'on_scene'].includes(req.status)) {
        return false;
      }
      if (requestTabFilter === 'completed' && req.status !== 'completed') return false;
      if (!q) return true;
      return (
        req.referenceCode.toLowerCase().includes(q) ||
        req.zoneName.toLowerCase().includes(q) ||
        req.district.toLowerCase().includes(q) ||
        req.category.toLowerCase().includes(q)
      );
    });
  }, [requests, stateFilter, districtFilter, categoryFilter, severityFilter, requestTabFilter, areaSearch]);

  // Active selected request (for staff/training) and unified Hero Request
  const activeRequest = useMemo(() => {
    if (selectedRequestId) {
      return (
        filteredRequests.find((r) => r.id === selectedRequestId) ||
        requests.find((r) => r.id === selectedRequestId) ||
        null
      );
    }
    return filteredRequests[0] || null;
  }, [selectedRequestId, filteredRequests, requests]);

  const heroRequest: RescueRequest | null = useMemo(() => {
    if (isStaff) {
      return activeRequest || trackedSession?.request || null;
    }
    return trackedSession?.request || null;
  }, [isStaff, activeRequest, trackedSession]);

  // Scope relevant hospitals strictly to the selected emergency, active zone, or explicit filters
  // (Prevents 500+ unrelated national directory hospitals from flooding RescueTrack)
  const relevantFacilities = useMemo(() => {
    const scopeDistrict = (
      districtFilter !== 'all'
        ? districtFilter
        : heroRequest?.district || activeIncident?.districtName || ''
    )
      .trim()
      .toLowerCase();

    const scopeState = (
      stateFilter !== 'all'
        ? stateFilter
        : heroRequest?.stateName && heroRequest.stateName !== 'India'
          ? heroRequest.stateName
          : activeIncident?.stateName || ''
    )
      .trim()
      .toLowerCase();

    const targetFacilityId = heroRequest?.targetFacilityId || prefilledTransportPlan?.targetHospitalId || null;

    const emergencyCapable = operationalFacilities.filter((f) => f.emergencyCapable !== false);

    // If neither an active request, active zone, nor state/district filter exists,
    // show only non-directory live operational facilities (not bulk historical archives).
    if (!scopeDistrict && !scopeState) {
      return emergencyCapable.filter((f) => !f.id.startsWith('supabase-')).slice(0, 12);
    }

    const districtMatches = scopeDistrict
      ? emergencyCapable.filter((f) => f.districtName.trim().toLowerCase() === scopeDistrict)
      : [];

    const stateOperationalMatches = scopeState
      ? emergencyCapable.filter(
          (f) =>
            f.stateName.trim().toLowerCase() === scopeState &&
            (!scopeDistrict || f.districtName.trim().toLowerCase() !== scopeDistrict) &&
            (!f.id.startsWith('supabase-') || f.operationalStatus === 'operational')
        )
      : [];

    const prioritized = [...districtMatches, ...stateOperationalMatches];

    if (targetFacilityId && !prioritized.some((f) => f.id === targetFacilityId)) {
      const target = emergencyCapable.find((f) => f.id === targetFacilityId);
      if (target) prioritized.unshift(target);
    }

    // Sort live operational facilities before directory records
    return prioritized
      .sort((a, b) => {
        const aLocal = a.id.startsWith('supabase-') ? 1 : 0;
        const bLocal = b.id.startsWith('supabase-') ? 1 : 0;
        if (aLocal !== bLocal) return aLocal - bLocal;
        const aVerified = a.verificationStatus === 'Verified' ? 0 : 1;
        const bVerified = b.verificationStatus === 'Verified' ? 0 : 1;
        return aVerified - bVerified;
      })
      .slice(0, 20);
  }, [
    operationalFacilities,
    districtFilter,
    stateFilter,
    heroRequest?.district,
    heroRequest?.stateName,
    heroRequest?.targetFacilityId,
    activeIncident?.districtName,
    activeIncident?.stateName,
    prefilledTransportPlan?.targetHospitalId,
  ]);

  // Unified Relevant Resources (Units first, then scoped nearby emergency hospitals)
  const unifiedResources = useMemo<UnifiedResourceRow[]>(() => {
    const unitRows: UnifiedResourceRow[] = units.map((u) => {
      const gpsAvailable =
        isValidIndiaCoordinate(u.lastLat, u.lastLng) &&
        (u.gpsSharingAuthorised || (Boolean(activeIncident?.isTraining) && Boolean(u.incidentId?.startsWith('TRN-'))));

      const linkedReq = requests.find(
        (req) => req.assignedUnitId === u.id && req.status !== 'completed' && req.status !== 'rejected'
      );
      const isPlanUnit = prefilledTransportPlan?.recommendedUnit?.id === u.id;
      const clearStatus = mapUnitStatusToClearStatus(u);
      const etaMinutes =
        isPlanUnit && prefilledTransportPlan?.recommendedUnit?.etaMinutesEstimated != null
          ? prefilledTransportPlan.recommendedUnit.etaMinutesEstimated
          : null;

      return {
        id: `unit-${u.id}`,
        kind: 'unit',
        title: u.callSign,
        subtitle: `${u.unitType} · ${u.resourceCategory.replace(/_/g, ' ')}`,
        resourceGroup: classifyUnitKind(u),
        clearStatus,
        badgeTone: mapClearStatusToBadgeTone(clearStatus),
        district: u.baseDistrict || '',
        stateName: u.stateName || 'India',
        lat: gpsAvailable ? u.lastLat : null,
        lng: gpsAvailable ? u.lastLng : null,
        gpsAvailable,
        gpsLabel:
          gpsAvailable && u.lastLat !== null && u.lastLng !== null
            ? `${u.lastLat.toFixed(4)}, ${u.lastLng.toFixed(4)}`
            : '',
        updatedAt: u.lastLocationAt || u.updatedAt,
        assignedIncidentText: linkedReq
          ? `${linkedReq.referenceCode} · ${linkedReq.zoneName}`
          : isPlanUnit && prefilledTransportPlan
            ? `${prefilledTransportPlan.maskedPatientRef} (${prefilledTransportPlan.careCategory})`
            : '',
        assignedHospitalText:
          linkedReq?.targetFacilityName ||
          (isPlanUnit ? prefilledTransportPlan?.targetHospitalName : null) ||
          '',
        capabilityInfo: u.oxygenUnitStatus
          ? `${u.unitType} · O₂: ${u.oxygenUnitStatus}`
          : u.unitType,
        etaMinutes,
        unit: u,
      };
    });

    const facRows: UnifiedResourceRow[] = relevantFacilities.map((f) => {
      const hasCoords = isValidIndiaCoordinate(f.lat, f.lng);
      const clearStatus: ClearResourceStatus =
        f.operationalStatus === 'offline'
          ? 'Offline'
          : f.operationalStatus === 'constrained'
            ? 'At Scene'
            : f.operationalStatus === 'operational'
              ? 'Available'
              : 'Unknown';

      const capParts: string[] = [];
      if (f.icuBedsAvailable !== null) capParts.push(`ICU: ${f.icuBedsAvailable}`);
      if (f.oxygenAvailableHours !== null) capParts.push(`O₂: ${f.oxygenAvailableHours}h`);

      return {
        id: `fac-${f.id}`,
        kind: 'facility',
        title: f.name,
        subtitle: `${f.facilityType} · Hospital`,
        resourceGroup: 'hospital',
        clearStatus,
        badgeTone:
          f.operationalStatus === 'offline'
            ? 'Offline'
            : f.operationalStatus === 'constrained'
              ? 'Busy'
              : f.operationalStatus === 'operational'
                ? 'Available'
                : 'Unknown',
        district: f.districtName || '',
        stateName: f.stateName || 'India',
        lat: hasCoords ? f.lat : null,
        lng: hasCoords ? f.lng : null,
        gpsAvailable: hasCoords,
        gpsLabel: hasCoords ? `${f.lat.toFixed(4)}, ${f.lng.toFixed(4)}` : '',
        updatedAt: f.updatedAt,
        assignedIncidentText: '',
        assignedHospitalText: f.name,
        capabilityInfo: capParts.join(' · '),
        etaMinutes: null,
        facility: f,
      };
    });

    return [...unitRows, ...facRows];
  }, [units, relevantFacilities, activeIncident?.isTraining, requests, prefilledTransportPlan]);

  const filteredResources = useMemo(() => {
    const q = areaSearch.trim().toLowerCase();
    return unifiedResources.filter((r) => {
      if (stateFilter !== 'all' && r.stateName.toLowerCase() !== stateFilter.toLowerCase()) return false;
      if (districtFilter !== 'all' && r.district.toLowerCase() !== districtFilter.toLowerCase()) return false;
      if (resourceTypeFilter !== 'all' && r.resourceGroup !== resourceTypeFilter) return false;
      if (statusFilter !== 'all' && r.clearStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.subtitle.toLowerCase().includes(q) ||
        r.district.toLowerCase().includes(q) ||
        r.stateName.toLowerCase().includes(q)
      );
    });
  }, [unifiedResources, stateFilter, districtFilter, resourceTypeFilter, statusFilter, areaSearch]);

  const mapUnits = useMemo(
    () =>
      filteredResources
        .filter((r): r is UnifiedResourceRow & { unit: RescueUnit } => r.kind === 'unit' && Boolean(r.unit))
        .map((r) => r.unit),
    [filteredResources]
  );

  const mapFacilities = useMemo(
    () =>
      filteredResources
        .filter(
          (r): r is UnifiedResourceRow & { facility: OperationalFacility } =>
            r.kind === 'facility' && Boolean(r.facility)
        )
        .map((r) => r.facility),
    [filteredResources]
  );

  // Only select a resource if the user explicitly picked one (never show unrelated hospital by default)
  const activeResource = useMemo(() => {
    if (!selectedResourceId) return null;
    return (
      filteredResources.find((r) => r.id === selectedResourceId) ||
      unifiedResources.find((r) => r.id === selectedResourceId) ||
      null
    );
  }, [selectedResourceId, filteredResources, unifiedResources]);

  const heroAssignedUnit: RescueUnit | null = useMemo(() => {
    if (heroRequest?.assignedUnitId) {
      const fromStaffList = units.find((u) => u.id === heroRequest.assignedUnitId);
      if (fromStaffList) return fromStaffList;
      if (trackedSession?.assignedUnit?.id === heroRequest.assignedUnitId) {
        return trackedSession.assignedUnit;
      }
    }
    if (trackedSession && heroRequest?.id === trackedSession.request.id && trackedSession.assignedUnit) {
      return trackedSession.assignedUnit;
    }
    if (activeSelectionKind === 'resource' && activeResource?.unit) {
      return activeResource.unit;
    }
    return null;
  }, [heroRequest, units, trackedSession, activeSelectionKind, activeResource]);

  const inspectorSelection = useMemo<RescueInspectorSelection>(() => {
    if (activeSelectionKind === 'resource' && activeResource) {
      return { type: 'resource', resource: activeResource };
    }
    if (activeSelectionKind === 'request' && activeRequest && isStaff) {
      return { type: 'request', request: activeRequest };
    }
    if (activeResource) {
      return { type: 'resource', resource: activeResource };
    }
    if (activeRequest && isStaff) {
      return { type: 'request', request: activeRequest };
    }
    return null;
  }, [activeSelectionKind, activeRequest, activeResource, isStaff]);

  const handleResetFilters = () => {
    setAreaSearch('');
    setStateFilter('all');
    setDistrictFilter('all');
    setCategoryFilter('all');
    setSeverityFilter('all');
    setRequestTabFilter('all');
    setResourceTypeFilter('all');
    setStatusFilter('all');
  };

  const handleConfirmPrefilledTransport = async () => {
    if (!prefilledTransportPlan?.recommendedUnit) return;
    setConfirmingPlan(true);
    setDispatchNotice(null);
    try {
      const res = await confirmCareClockDispatch({
        careClockId: prefilledTransportPlan.careClockRecordId,
        unitId: prefilledTransportPlan.recommendedUnit.id,
        targetFacilityId: prefilledTransportPlan.targetHospitalId,
        targetFacilityName: prefilledTransportPlan.targetHospitalName,
        incidentId: activeIncident?.id ?? null,
        note: `Coordinator approved CareClock transport for ${prefilledTransportPlan.maskedPatientRef} -> ${
          prefilledTransportPlan.targetHospitalName || 'Receiving Hospital'
        }`,
      });
      setDispatchNotice(
        tr(
          `Dispatch confirmed: ${res.unit.callSign} is DISPATCHED (${res.rescueRequest.referenceCode}) for ${
            prefilledTransportPlan.maskedPatientRef
          } -> ${prefilledTransportPlan.targetHospitalName || 'Receiving Hospital'}.`,
          `डिस्पैच पुष्ट: ${res.unit.callSign} को ${res.rescueRequest.referenceCode} (${prefilledTransportPlan.maskedPatientRef}) हेतु ${
            prefilledTransportPlan.targetHospitalName || 'प्राप्तकर्ता अस्पताल'
          } के लिए रवाना किया गया।`
        )
      );
      onClearPrefilledPlan?.();
      await onRefresh();
      onFormSubmitted?.();
    } finally {
      setConfirmingPlan(false);
    }
  };

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    setTrackErr(null);
    setTrackedResult(null);
    try {
      const res = await trackRescueRequest(refInput, claimInput);
      setTrackedResult(res.request);
      updateTrackedSession({
        referenceCode: res.request.referenceCode,
        claimCode: claimInput.trim().toUpperCase(),
        request: res.request,
        assignedUnit: res.assignedUnit ?? null,
      });
      setTrackerModalOpen(false);
      onFormSubmitted?.();
    } catch (err) {
      setTrackErr(err instanceof Error ? err.message : tr('Request not found', 'अनुरोध नहीं मिला'));
    }
  };

  const handleCreateUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!callSign.trim()) return;
    await createRescueUnit({
      incidentId: activeIncident?.id ?? null,
      callSign: callSign.trim(),
      unitType,
      baseDistrict: activeIncident?.districtName || 'District EOC',
      stateName: activeIncident?.stateName || 'India',
    });
    setCallSign('');
    setRegisterUnitOpen(false);
    await onRefresh();
    onFormSubmitted?.();
  };

  const handleTransitionRequest = async (req: RescueRequest, nextStatus: RequestStatus) => {
    setDispatchNotice(null);
    const chosenUnitId = unitChoiceByReq[req.id] || req.assignedUnitId || units[0]?.id;
    const chosenFacId = facChoiceByReq[req.id] || req.targetFacilityId || '';
    const chosenFac = operationalFacilities.find((f) => f.id === chosenFacId);
    const res = await transitionRescueRequest(req.id, {
      status: nextStatus,
      assignedUnitId: nextStatus === 'unit_assigned' || nextStatus === 'dispatched' ? chosenUnitId : undefined,
      targetFacilityId: chosenFac?.id,
      targetFacilityName: chosenFac?.name,
    });
    if (res.notificationResult) {
      setDispatchNotice(
        tr(
          `Dispatch update saved · SMS: ${res.notificationResult.detail}`,
          `डिस्पैच अपडेट सहेजा गया · SMS: ${res.notificationResult.detail}`
        )
      );
    }
    await onRefresh();
  };

  const handleUpdateUnitStatus = async (unitId: string, status: RescueUnitStatus) => {
    await updateRescueUnitStatus(unitId, status);
    await onRefresh();
  };

  const handleShareUnitGps = async (unit: RescueUnit) => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(async (pos) => {
      await updateRescueUnitGps(
        unit.id,
        true,
        Math.round(pos.coords.latitude * 100000) / 100000,
        Math.round(pos.coords.longitude * 100000) / 100000
      );
      await onRefresh();
    });
  };

  const handleEscalated = async (updatedRequest: RescueRequest) => {
    if (trackedSession && trackedSession.request.id === updatedRequest.id) {
      updateTrackedSession({
        ...trackedSession,
        request: updatedRequest,
      });
    }
    await onRefresh();
  };

  const activeScopeLabel = activeIncident
    ? `${activeIncident.districtName}, ${activeIncident.stateName}`
    : stateFilter !== 'all'
      ? districtFilter !== 'all'
        ? `${districtFilter}, ${stateFilter}`
        : stateFilter
      : tr('All India Scope', 'संपूर्ण भारत क्षेत्र');

  const activeFilterCount =
    (stateFilter !== 'all' ? 1 : 0) +
    (districtFilter !== 'all' ? 1 : 0) +
    (categoryFilter !== 'all' ? 1 : 0) +
    (severityFilter !== 'all' ? 1 : 0) +
    (requestTabFilter !== 'all' ? 1 : 0) +
    (resourceTypeFilter !== 'all' ? 1 : 0) +
    (statusFilter !== 'all' ? 1 : 0);

  return (
    <div className="space-y-4">
      {/* 1. TOP COMMAND BAR — One Prominent Primary Action ("Send Rescue Request") */}
      <div className="suraksha-card px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <div className="flex items-center gap-2 text-sm text-[#102A43] dark:text-white font-bold">
            <Radio className="w-4 h-4 text-[#0B8793] shrink-0" />
            <span>{tr('Emergency Tracking & Dispatch', 'आपात ट्रैकिंग एवं डिस्पैच')}</span>
          </div>

          {onCreateIncidentZone && onSelectExistingIncident && (
            <button
              type="button"
              onClick={() => setShowZoneSelector((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                showZoneSelector
                  ? 'border-[#0B8793] bg-[#0B8793]/10 text-[#0B8793] dark:text-[#12A6A0]'
                  : 'border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-[#102A43] dark:text-slate-200 hover:border-[#0B8793]'
              }`}
            >
              <MapPin className="w-3.5 h-3.5 text-[#0B8793]" />
              <span className="max-w-[170px] truncate">{activeScopeLabel}</span>
              {showZoneSelector ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowFilterBar((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              showFilterBar || activeFilterCount > 0
                ? 'border-[#0B8793] bg-[#0B8793]/10 text-[#0B8793] dark:text-[#12A6A0]'
                : 'border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-[#102A43] dark:text-slate-200 hover:border-[#0B8793]'
            }`}
          >
            <Filter className="w-3.5 h-3.5 text-[#0B8793]" />
            <span>
              {tr('Filters', 'फ़िल्टर')}
              {activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canDispatch && (
            <button
              type="button"
              onClick={() => setRegisterUnitOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] text-xs font-semibold text-[#102A43] dark:text-slate-200 hover:border-[#0B8793] whitespace-nowrap cursor-pointer"
            >
              <Ambulance className="w-3.5 h-3.5 text-[#0B8793]" />
              <span>{tr('Register Unit', 'इकाई पंजीकृत करें')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setTrackerModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-xs font-semibold text-[#102A43] dark:text-slate-200 hover:border-[#0B8793] whitespace-nowrap cursor-pointer"
          >
            <Search className="w-3.5 h-3.5 text-[#0B8793]" />
            <span>{tr('Track Reference ID', 'रेफ़रेंस ID ट्रैक करें')}</span>
          </button>

          <button
            type="button"
            onClick={() => setAssistanceDrawerOpen(true)}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#E04444] hover:bg-[#C53030] text-white text-sm font-bold shadow-sm transition-colors whitespace-nowrap cursor-pointer"
          >
            <Send className="w-4 h-4 shrink-0" />
            <span>{tr('Send Rescue Request', 'बचाव अनुरोध भेजें')}</span>
          </button>
        </div>
      </div>

      {/* Centred Modal: Change Active Location / District */}
      <CenteredModal
        open={showZoneSelector && Boolean(onCreateIncidentZone && onSelectExistingIncident)}
        onClose={() => setShowZoneSelector(false)}
        maxWidthClass="max-w-3xl"
        icon={<MapPin className="w-5 h-5" />}
        title={tr('Change Active Location / District', 'सक्रिय स्थान / जिला बदलें')}
        subtitle={tr(
          'Switch active district scope or choose a saved emergency zone.',
          'सक्रिय जिला क्षेत्र बदलें या सहेजा गया आपातकालीन क्षेत्र चुनें।'
        )}
      >
        {onCreateIncidentZone && onSelectExistingIncident && (
          <LocationSelectorBar
            language={activeLang}
            activeIncident={activeIncident}
            savedIncidents={savedIncidents}
            mapsAvailable={mapsAvailable}
            onSelectExistingIncident={(inc) => {
              onSelectExistingIncident(inc);
              setShowZoneSelector(false);
            }}
            onAnalyseLocation={async (inp) => {
              await onCreateIncidentZone(inp);
              setShowZoneSelector(false);
            }}
            externalPickedCoords={pickedCoords}
            draftState={formDraft}
            onDraftChange={onFormDraftChange}
            compact
          />
        )}
      </CenteredModal>

      {/* Collapsible Essential Filters (State, District, Emergency Type, Severity, Status + More Filters) */}
      {showFilterBar && (
        <div className="suraksha-card p-3.5 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
            <select
              value={stateFilter}
              onChange={(e) => {
                setStateFilter(e.target.value);
                setDistrictFilter('all');
              }}
              aria-label={tr('State filter', 'राज्य फ़िल्टर')}
              className="w-full min-w-0 px-3 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-xs min-h-[38px]"
            >
              <option value="all">{tr('All States', 'सभी राज्य')}</option>
              {availableStates.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <select
              value={districtFilter}
              onChange={(e) => setDistrictFilter(e.target.value)}
              aria-label={tr('District filter', 'जिला फ़िल्टर')}
              className="w-full min-w-0 px-3 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-xs min-h-[38px]"
            >
              <option value="all">{tr('All Districts', 'सभी जिले')}</option>
              {availableDistricts.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'all' | RescueCategory)}
              aria-label={tr('Emergency type filter', 'आपातकाल प्रकार फ़िल्टर')}
              className="w-full min-w-0 px-3 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-xs min-h-[38px]"
            >
              <option value="all">{tr('All Emergency Types', 'सभी आपात प्रकार')}</option>
              {RESCUE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {translateRescueCategory(activeLang, cat)}
                </option>
              ))}
            </select>

            <select
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value as 'all' | UrgencyLevel)}
              aria-label={tr('Severity filter', 'गंभीरता फ़िल्टर')}
              className="w-full min-w-0 px-3 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-xs min-h-[38px]"
            >
              <option value="all">{tr('All Severities', 'सभी गंभीरता स्तर')}</option>
              <option value="critical">{tr('Critical', 'अति गंभीर')}</option>
              <option value="high">{tr('High', 'उच्च')}</option>
              <option value="moderate">{tr('Moderate', 'मध्यम')}</option>
            </select>

            <select
              value={requestTabFilter}
              onChange={(e) => setRequestTabFilter(e.target.value as RequestTabFilter)}
              aria-label={tr('Request status filter', 'अनुरोध स्थिति फ़िल्टर')}
              className="w-full min-w-0 px-3 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-xs min-h-[38px]"
            >
              <option value="all">{tr('All Request Statuses', 'सभी अनुरोध स्थितियाँ')}</option>
              <option value="open">{tr('Open / Submitted', 'खुले / दर्ज')}</option>
              <option value="assigned">{tr('Assigned / En Route', 'नियुक्त / रास्ते में')}</option>
              <option value="completed">{tr('Completed', 'पूर्ण')}</option>
            </select>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowMoreFilters((v) => !v)}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold min-h-[38px] whitespace-nowrap ${
                  showMoreFilters
                    ? 'border-[#087E8B] bg-[#087E8B]/10 text-[#087E8B] dark:text-[#12A6A0]'
                    : 'border-[#DCE6EE] dark:border-[#234B6E] text-slate-600 dark:text-slate-300'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>{tr('More Filters', 'अन्य फ़िल्टर')}</span>
              </button>

              <button
                type="button"
                onClick={handleResetFilters}
                aria-label={tr('Reset filters', 'फ़िल्टर रीसेट करें')}
                title={tr('Reset filters', 'फ़िल्टर रीसेट करें')}
                className="inline-flex items-center justify-center p-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] text-slate-500 hover:text-[#087E8B] min-h-[38px] min-w-[38px]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {showMoreFilters && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2.5 border-t border-[#DCE6EE] dark:border-[#234B6E]">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={areaSearch}
                  onChange={(e) => setAreaSearch(e.target.value)}
                  placeholder={tr('Keyword, ref code, call sign...', 'खोज शब्द, रेफ़ कोड, कॉल साइन...')}
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-xs min-h-[38px]"
                />
              </div>

              <select
                value={resourceTypeFilter}
                onChange={(e) => setResourceTypeFilter(e.target.value as ResourceTypeFilter)}
                className="w-full min-w-0 px-3 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-xs min-h-[38px]"
              >
                <option value="all">{tr('All Resource Types', 'सभी संसाधन प्रकार')}</option>
                <option value="ambulance">{tr('Ambulances (108 / Medical)', 'एम्बुलेंस (108 / चिकित्सीय)')}</option>
                <option value="hospital">{tr('Nearby Emergency Hospitals', 'नजदीकी आपातकालीन अस्पताल')}</option>
                <option value="rescue_team">{tr('Rescue Teams (SDRF / NDRF)', 'बचाव दल (SDRF / NDRF)')}</option>
                <option value="other_resource">{tr('Oxygen & Cold-Chain Logistics', 'ऑक्सीजन व कोल्ड-चेन लॉजिस्टिक्स')}</option>
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | ClearResourceStatus)}
                className="w-full min-w-0 px-3 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-xs min-h-[38px]"
              >
                <option value="all">{tr('All Availability Statuses', 'सभी उपलब्धता स्थितियाँ')}</option>
                <option value="Available">{tr('Available', 'उपलब्ध')}</option>
                <option value="Assigned">{tr('Assigned', 'नियुक्त')}</option>
                <option value="En Route">{tr('En Route', 'रास्ते में')}</option>
                <option value="At Scene">{tr('At Scene', 'घटनास्थल पर')}</option>
                <option value="Offline">{tr('Offline', 'ऑफ़लाइन')}</option>
              </select>
            </div>
          )}
        </div>
      )}

      {/* Centred Modal: Register Response Unit */}
      <CenteredModal
        open={Boolean(registerUnitOpen && canDispatch)}
        onClose={() => setRegisterUnitOpen(false)}
        maxWidthClass="max-w-lg"
        icon={<Ambulance className="w-5 h-5" />}
        title={tr('Register Response Unit', 'प्रतिक्रिया इकाई पंजीकृत करें')}
        subtitle={tr(
          'Add an authorised ambulance, medical team, or rescue squad to regional dispatch.',
          'क्षेत्रीय डिस्पैच के लिए अधिकृत एम्बुलेंस, मेडिकल टीम या बचाव दल जोड़ें।'
        )}
      >
        <form onSubmit={handleCreateUnit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              {tr('Unit Call Sign *', 'इकाई कॉल साइन *')}
            </label>
            <input
              type="text"
              required
              value={callSign}
              onChange={(e) => setCallSign(e.target.value)}
              placeholder={tr('Call Sign (e.g. AMB-OD-1047)', 'कॉल साइन (जैसे: AMB-OD-1047)')}
              className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              {tr('Unit Category *', 'इकाई श्रेणी *')}
            </label>
            <select
              value={unitType}
              onChange={(e) => setUnitType(e.target.value as RescueUnit['unitType'])}
              className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
            >
              <option value="108 Ambulance">{tr('108 Ambulance', '108 एम्बुलेंस')}</option>
              <option value="Oxygen Logistics">{tr('Oxygen Logistics', 'ऑक्सीजन लॉजिस्टिक्स')}</option>
              <option value="Mobile Medical Team">{tr('Mobile Medical Team', 'मोबाइल मेडिकल टीम')}</option>
              <option value="NDRF / SDRF Boat">{tr('NDRF / SDRF Boat', 'NDRF / SDRF नाव')}</option>
              <option value="Blood / Cold-Chain Courier">{tr('Blood / Cold-Chain Courier', 'ब्लड / कोल्ड-चेन कूरियर')}</option>
            </select>
          </div>
          <div className="flex justify-end gap-2.5 pt-2 border-t border-[#DCE6EE] dark:border-[#234B6E]">
            <button
              type="button"
              onClick={() => setRegisterUnitOpen(false)}
              className="h-10 px-4 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] text-xs font-semibold text-slate-600 dark:text-slate-300"
            >
              {tr('Cancel', 'रद्द करें')}
            </button>
            <button
              type="submit"
              className="h-10 px-5 rounded-xl suraksha-gradient-pill text-xs font-semibold cursor-pointer"
            >
              {tr('Register Unit', 'इकाई पंजीकृत करें')}
            </button>
          </div>
        </form>
      </CenteredModal>

      {/* 2. ACTIVE REQUEST SUMMARY BAR */}
      <RescueRequestDetailsBar
        request={heroRequest}
        assignedUnit={heroAssignedUnit}
        onOpenSendRequest={() => setAssistanceDrawerOpen(true)}
        onOpenTracker={() => setTrackerModalOpen(true)}
      />

      {/* 3. MAIN HERO: Central India Map + 6-Milestone Live Tracking & Dispatch Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className={mapExpanded ? 'lg:col-span-12' : 'lg:col-span-7'}>
          <RescueMap
            activeIncident={activeIncident}
            activeRequest={heroRequest}
            assignedUnit={heroAssignedUnit}
            sachetAlerts={sachetAlerts}
            operationalFacilities={mapFacilities}
            discoveredPlaces={
              resourceTypeFilter === 'all' || resourceTypeFilter === 'hospital' ? discoveredPlaces : []
            }
            onDiscoveredPlacesChange={onDiscoveredPlacesChange}
            rescueRequests={isStaff ? filteredRequests : []}
            rescueUnits={mapUnits}
            roadDisruptions={roadDisruptions}
            role={role}
            mapsAvailable={mapsAvailable}
            quotaExhausted={quotaExhausted}
            selectedFacilityId={
              activeResource?.kind === 'facility' ? activeResource.facility?.id || null : null
            }
            selectedUnitId={activeResource?.kind === 'unit' ? activeResource.unit?.id || null : null}
            prefilledTransportPlan={prefilledTransportPlan}
            onSelectUnit={(u) => {
              setSelectedResourceId(`unit-${u.id}`);
              setActiveSelectionKind('resource');
              setPaneTab('resources');
            }}
            onSelectFacilityId={(fid) => {
              setSelectedResourceId(`fac-${fid}`);
              setActiveSelectionKind('resource');
              setPaneTab('resources');
            }}
            onSelectRequest={(req) => {
              setSelectedRequestId(req.id);
              setActiveSelectionKind('request');
              setPaneTab('requests');
            }}
            onMoveIncidentPin={onMoveIncidentPin}
            externalHazards={externalHazards}
            pickPinMode={pickPinMode}
            onPickPinCoords={(coords) => {
              setDrawerPickedPinCoords(coords);
              setPickPinMode(false);
              setAssistanceDrawerOpen(true);
            }}
            onRouteMetricsChange={setRouteMetrics}
            heightClass={mapExpanded ? 'h-[520px] lg:h-[580px]' : 'h-[430px] sm:h-[470px] lg:h-[490px]'}
          />
        </div>

        <div className={mapExpanded ? 'lg:col-span-12' : 'lg:col-span-5'}>
          <RescueLiveTrackingPanel
            request={heroRequest}
            assignedUnit={heroAssignedUnit}
            activeIncident={activeIncident}
            routeMetrics={routeMetrics}
            mapExpanded={mapExpanded}
            onToggleExpandMap={() => setMapExpanded((v) => !v)}
            onOpenSendRequest={() => setAssistanceDrawerOpen(true)}
          />
        </div>
      </div>

      {/* 4. EMERGENCY ESCALATION STRIP (shown only when a request is active) */}
      <RescueEscalationBanner
        request={heroRequest}
        claimCode={
          trackedSession && heroRequest && trackedSession.request.id === heroRequest.id
            ? trackedSession.claimCode
            : null
        }
        onEscalated={handleEscalated}
      />

      {dispatchNotice && (
        <div className="p-3.5 rounded-xl bg-[#26966F]/12 border border-[#26966F]/35 text-xs font-semibold text-[#1F7D5C] dark:text-[#3FC093]">
          {dispatchNotice}
        </div>
      )}

      {/* 5. FOCUSED QUEUE & INSPECTOR ROW */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-5">
          <RescueRequestList
            paneTab={paneTab}
            onChangePaneTab={setPaneTab}
            requests={filteredRequests}
            units={units}
            resources={filteredResources}
            requestTabFilter={requestTabFilter}
            onRequestTabFilterChange={setRequestTabFilter}
            selectedRequestId={activeRequest?.id || null}
            selectedResourceId={activeResource?.id || null}
            onSelectRequest={(req) => {
              setSelectedRequestId(req.id);
              setActiveSelectionKind('request');
            }}
            onSelectResource={(res) => {
              setSelectedResourceId(res.id);
              setActiveSelectionKind('resource');
            }}
            isStaff={isStaff}
            onOpenSendRequest={() => setAssistanceDrawerOpen(true)}
            onOpenTracker={() => setTrackerModalOpen(true)}
            onOpenAuthModal={onOpenAuthModal}
            onLoadDemo={onLoadDemo}
            hideStaffSignIn={Boolean(activeIncident?.isTraining)}
          />
        </div>

        <div className="lg:col-span-7">
          <ResourceInspector
            selection={inspectorSelection}
            units={units}
            operationalFacilities={operationalFacilities}
            isStaff={isStaff}
            canDispatch={canDispatch}
            canUpdateField={canUpdateField}
            unitChoiceByReq={unitChoiceByReq}
            facChoiceByReq={facChoiceByReq}
            onUnitChoiceChange={(reqId, uid) => setUnitChoiceByReq((p) => ({ ...p, [reqId]: uid }))}
            onFacChoiceChange={(reqId, fid) => setFacChoiceByReq((p) => ({ ...p, [reqId]: fid }))}
            onTransitionRequest={handleTransitionRequest}
            onUpdateUnitStatus={handleUpdateUnitStatus}
            onShareUnitGps={handleShareUnitGps}
            prefilledTransportPlan={prefilledTransportPlan}
            confirmingPlan={confirmingPlan}
            onConfirmPrefilledPlan={handleConfirmPrefilledTransport}
            onClearPrefilledPlan={onClearPrefilledPlan}
            onOpenAuthModal={onOpenAuthModal}
            isTraining={Boolean(activeIncident?.isTraining)}
          />
        </div>
      </div>

      {/* 6. SUBMISSION CONFIRMATION, OFFICIAL HELPLINES & SLIDING RESCUE DRAWER */}
      <EmergencyAssistancePanel
        activeIncident={activeIncident}
        externalOpen={assistanceDrawerOpen}
        onExternalOpenChange={setAssistanceDrawerOpen}
        pickedPinCoords={drawerPickedPinCoords}
        onRequestMapPinPick={() => {
          setAssistanceDrawerOpen(false);
          setPickPinMode(true);
        }}
        trackedSession={trackedSession}
        onTrackedSessionChange={(session) => {
          updateTrackedSession(session);
          if (session) {
            setSelectedRequestId(session.request.id);
            setActiveSelectionKind('request');
          }
        }}
        onSubmitted={async () => {
          await onRefresh();
          onFormSubmitted?.();
        }}
      />

      {/* Secondary Modal: Track Reference ID */}
      <CenteredModal
        open={trackerModalOpen}
        onClose={() => setTrackerModalOpen(false)}
        maxWidthClass="max-w-md"
        icon={<Search className="w-4 h-4" />}
        title={tr('Track Reference ID', 'रेफ़रेंस ID ट्रैक करें')}
        subtitle={tr(
          'Enter your Reference ID and private Claim PIN issued at submission to view live milestone tracking.',
          'लाइव स्थिति ट्रैकिंग देखने के लिए सबमिशन के समय प्राप्त अपना रेफ़रेंस ID और गोपनीय क्लेम पिन दर्ज करें।'
        )}
      >
        <form onSubmit={handleTrack} className="space-y-3">
          <input
            type="text"
            required
            value={refInput}
            onChange={(e) => setRefInput(e.target.value)}
            placeholder={tr('Reference ID (e.g. SRK-123456)', 'रेफ़रेंस ID (जैसे: SRK-123456)')}
            className="w-full px-3 py-2.5 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-xs font-mono uppercase min-h-[40px]"
          />
          <input
            type="text"
            required
            value={claimInput}
            onChange={(e) => setClaimInput(e.target.value)}
            placeholder={tr('Secret Claim PIN', 'गोपनीय क्लेम पिन')}
            className="w-full px-3 py-2.5 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-xs font-mono uppercase min-h-[40px]"
          />
          <button
            type="submit"
            className="w-full px-4 py-2.5 rounded-xl suraksha-gradient-pill text-xs font-semibold min-h-[40px] cursor-pointer"
          >
            {tr('Load Live Tracking', 'लाइव ट्रैकिंग लोड करें')}
          </button>
          {trackErr && <p className="text-xs font-semibold text-[#D94B4B]">{trackErr}</p>}
          {trackedResult && (
            <div className="p-3.5 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] space-y-1.5 text-xs">
              <div className="font-bold text-[#087E8B]">
                {trackedResult.referenceCode} · {translateRescueStatus(activeLang, trackedResult.status)}
              </div>
              <div className="text-[#102A43] dark:text-white">{trackedResult.clinicalSummaryPublic}</div>
              {trackedResult.targetFacilityName && (
                <div className="text-[#26966F] font-semibold">
                  {tr('Receiving Hospital:', 'प्राप्तकर्ता अस्पताल:')} {trackedResult.targetFacilityName}
                </div>
              )}
              <div className="text-xs text-slate-500">
                {tr('Updated:', 'अद्यतन:')} {formatTimestamp(trackedResult.updatedAt, activeLang)}
              </div>
            </div>
          )}
        </form>
      </CenteredModal>
    </div>
  );
};
