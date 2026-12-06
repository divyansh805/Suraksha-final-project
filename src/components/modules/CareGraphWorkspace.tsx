import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  Database,
  FileSpreadsheet,
  GitBranch,
  MapPin,
  Plus,
  Search,
} from 'lucide-react';
import {
  ALL_INDIAN_STATES,
  classifyFacilityCategory,
  classifyFacilityOwnership,
  getDistrictsForState,
  isValidIndiaCoordinate,
} from '../../data/indianStatesDistricts';
import {
  createFacilityDependency,
  fetchCwcTelemetry,
  fetchDistrictReferenceContext,
  fetchExternalHealthFacilities,
  fetchFacilityMapPoints,
  fetchHistoricalFloods,
  fetchPaginatedFacilities,
  saveOperationalFacility,
  verifyFacilityDependency,
  verifyOperationalFacility,
} from '../../services/surakshaApi';
import type {
  AuthorisedFacilityDependency,
  CareClockAlert,
  CareClockRecord,
  CreateIncidentInput,
  CwcTelemetryQueryResult,
  DiscoveredPlaceFacility,
  DistrictReferenceContextPayload,
  ExternalHazardEvent,
  ExternalHealthFacilityPoint,
  FacilityDependencyType,
  FacilityMapPoint,
  HistoricalFloodsResult,
  IncidentContext,
  OperationalFacility,
  PaginatedFacilitiesResult,
  PrefilledTransportPlan,
  RescueUnit,
  RoadDisruption,
  SachetCapAlert,
  ServerFacilityRecord,
  SupportedLanguage,
  UserRole,
} from '../../types/suraksha';
import { HistoricalContextPanel } from '../caregraph/HistoricalContextPanel';
import { HospitalDirectory } from '../caregraph/HospitalDirectory';
import type { CareGraphFiltersState, UnifiedHospitalItem } from '../caregraph/types';
import { LocationSelectorBar } from '../incident/LocationSelectorBar';
import { EvidenceBadge } from '../ui/EvidenceBadge';
import { CenteredModal } from '../ui/CenteredModal';
import { DistrictDataReadiness } from '../ui/DistrictDataReadiness';
import { EmptyState } from '../ui/StateViews';
import { WeatherHazardOutlook } from '../weather/WeatherHazardOutlook';
import { getFacilityTrustPresentation } from '../../utils/trustLabels';
import { CareClockWorkspace } from './CareClockWorkspace';
import { FacilityImportModal } from './FacilityImportModal';
import { CitizenCareGraphView } from '../caregraph/citizen/CitizenCareGraphView';
import { useLanguage } from '../../i18n/LanguageContext';

interface CareGraphWorkspaceProps {
  activeIncident: IncidentContext | null;
  savedIncidents?: IncidentContext[];
  sachetAlerts: SachetCapAlert[];
  externalHazards?: ExternalHazardEvent[];
  operationalFacilities: OperationalFacility[];
  discoveredPlaces: DiscoveredPlaceFacility[];
  onDiscoveredPlacesChange?: (places: DiscoveredPlaceFacility[]) => void;
  dependencies: AuthorisedFacilityDependency[];
  roadDisruptions?: RoadDisruption[];
  rescueUnits?: RescueUnit[];
  careClockRecords?: CareClockRecord[];
  careClockAlerts?: CareClockAlert[];
  initialCareClockView?: boolean;
  directoryLoading?: boolean;
  directoryError?: string | null;
  onRetryDirectory?: () => void;
  role: UserRole;
  language?: SupportedLanguage;
  mapsAvailable?: boolean;
  quotaExhausted?: boolean;
  onSelectExistingIncident?: (inc: IncidentContext) => void;
  onAnalyseLocation?: (input: CreateIncidentInput) => Promise<void>;
  onMoveIncidentPin?: (coords: { lat: number; lng: number }) => void;
  onPlanTransport?: (plan: PrefilledTransportPlan) => void;
  onRefresh: () => Promise<void>;
  onOpenAuthModal: () => void;
  onFormSubmitted?: () => void;
  onLoadDemo?: () => void;
}

const DEPENDENCY_TYPES: Array<{ value: FacilityDependencyType; labelEn: string; labelHi: string }> = [
  { value: 'oxygen', labelEn: 'Medical Oxygen Supply / Manifold', labelHi: 'चिकित्सीय ऑक्सीजन आपूर्ति / मैनिफोल्ड' },
  { value: 'power', labelEn: 'Power Grid & Diesel Generator', labelHi: 'विद्युत ग्रिड एवं डीज़ल जनरेटर' },
  { value: 'cold_chain', labelEn: 'Cold-Chain (Insulin / Vaccines)', labelHi: 'कोल्ड-चेन (इंसुलिन / टीके)' },
  { value: 'dialysis_consumables', labelEn: 'Dialysis Water / RO & Consumables', labelHi: 'डायलिसिस जल / RO एवं सामग्री' },
  { value: 'access_corridor', labelEn: 'Ambulance / Highway Access Corridor', labelHi: 'एम्बुलेंस / राजमार्ग पहुँच मार्ग' },
  { value: 'water', labelEn: 'Hospital Potable / Process Water', labelHi: 'अस्पताल पेयजल / उपयोग जल' },
  { value: 'staffing', labelEn: 'On-Duty Clinical Staffing', labelHi: 'ड्यूटी पर चिकित्सकीय स्टाफ' },
];

type CareGraphTab = 'directory' | 'dependencies' | 'reference' | 'careclock';

const INITIAL_FILTERS: CareGraphFiltersState = {
  searchQuery: '',
  stateFilter: 'all',
  districtFilter: 'all',
  ownershipFilter: 'all',
  categoryFilter: 'all',
  sourceFilter: 'all',
  coordsFilter: 'all',
  icuFilter: 'all',
  capacityFilter: 'all',
  contactFilter: 'all',
};

export const CareGraphWorkspace: React.FC<CareGraphWorkspaceProps> = ({
  activeIncident,
  savedIncidents = [],
  sachetAlerts,
  externalHazards = [],
  operationalFacilities,
  discoveredPlaces,
  onDiscoveredPlacesChange,
  dependencies,
  roadDisruptions = [],
  rescueUnits = [],
  careClockRecords = [],
  careClockAlerts = [],
  initialCareClockView = false,
  directoryLoading = false,
  directoryError = null,
  onRetryDirectory,
  role,
  language = 'en',
  mapsAvailable = Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY),
  quotaExhausted = false,
  onSelectExistingIncident,
  onAnalyseLocation,
  onMoveIncidentPin,
  onPlanTransport,
  onRefresh,
  onOpenAuthModal,
  onFormSubmitted,
  onLoadDemo,
}) => {
  const { language: ctxLanguage, tr } = useLanguage();
  const activeLang = ctxLanguage || language;
  const isCitizen = role === 'citizen';
  const canWrite = ['hospital_staff', 'hospital_incharge', 'coordinator', 'admin'].includes(role);
  const canVerify = ['hospital_incharge', 'coordinator', 'admin'].includes(role);

  const [activeTab, setActiveTab] = useState<CareGraphTab>(
    initialCareClockView && !isCitizen ? 'careclock' : 'directory'
  );
  const [importOpen, setImportOpen] = useState(false);
  const [showRegisterFacility, setShowRegisterFacility] = useState(false);
  const [showDepModal, setShowDepModal] = useState(false);
  const [showZoneSelector, setShowZoneSelector] = useState(false);

  useEffect(() => {
    if (initialCareClockView && !isCitizen) {
      setActiveTab('careclock');
    } else if (isCitizen && activeTab === 'careclock') {
      setActiveTab('directory');
    }
  }, [initialCareClockView, isCitizen, activeTab]);

  // Directory Filter, Server Pagination & Map Viewport State
  const [filters, setFilters] = useState<CareGraphFiltersState>(() => ({
    ...INITIAL_FILTERS,
    stateFilter: activeIncident?.stateName || 'all',
    districtFilter: activeIncident?.districtName || 'all',
  }));
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 25;

  const [serverDirectory, setServerDirectory] = useState<PaginatedFacilitiesResult | null>(null);
  const [serverDirLoading, setServerDirLoading] = useState(true);
  const [serverDirError, setServerDirError] = useState<string | null>(null);
  const [dirRetryTick, setDirRetryTick] = useState(0);

  const [viewportBounds, setViewportBounds] = useState<google.maps.LatLngBoundsLiteral | null>(null);
  const [viewportPoints, setViewportPoints] = useState<FacilityMapPoint[]>([]);
  const [viewportTotalApprox, setViewportTotalApprox] = useState<number | null>(null);

  const [selectedHospitalId, setSelectedHospitalId] = useState<string | null>(null);
  const [inspectedHospital, setInspectedHospital] = useState<UnifiedHospitalItem | null>(null);
  const [selectedRoadId, setSelectedRoadId] = useState<string | null>(null);
  const [autoExpandRoadSignal, setAutoExpandRoadSignal] = useState(0);

  const lastSyncedIncidentRef = useRef<string | null>(activeIncident?.id ?? null);
  useEffect(() => {
    const nextId = activeIncident?.id ?? null;
    if (lastSyncedIncidentRef.current !== nextId) {
      lastSyncedIncidentRef.current = nextId;
      setFilters({
        ...INITIAL_FILTERS,
        stateFilter: activeIncident?.stateName || 'all',
        districtFilter: activeIncident?.districtName || 'all',
      });
      setDebouncedSearch('');
      setPage(1);
      setServerDirectory(null);
      setViewportPoints([]);
      setViewportBounds(null);
      setSelectedHospitalId(null);
      setInspectedHospital(null);
      setSelectedRoadId(null);
    }
  }, [activeIncident?.id, activeIncident?.stateName, activeIncident?.districtName]);

  // Debounce facility search input (300ms)
  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedSearch(filters.searchQuery.trim());
    }, 300);
    return () => window.clearTimeout(t);
  }, [filters.searchQuery]);

  const handleFiltersChange = useCallback((next: CareGraphFiltersState) => {
    setFilters(next);
    setPage(1);
  }, []);

  // Register Facility form state
  const [newFacName, setNewFacName] = useState('');
  const [newFacType, setNewFacType] = useState('District Hospital (Government)');
  const [newFacState, setNewFacState] = useState(activeIncident?.stateName || 'Uttarakhand');
  const [newFacDistrict, setNewFacDistrict] = useState(activeIncident?.districtName || 'Chamoli');
  const [newFacAddress, setNewFacAddress] = useState('');
  const [newFacPhone, setNewFacPhone] = useState('');
  const [newFacIcu, setNewFacIcu] = useState('');
  const [newFacDialysis, setNewFacDialysis] = useState('');
  const [newFacOxygenHrs, setNewFacOxygenHrs] = useState('');
  const [newFacPowerHrs, setNewFacPowerHrs] = useState('');
  const [newFacStatus, setNewFacStatus] = useState<'operational' | 'constrained' | 'offline'>('operational');
  const [savingFac, setSavingFac] = useState(false);

  // Dependencies sub-view state
  const [depSearch, setDepSearch] = useState('');
  const [depStatusFilter, setDepStatusFilter] = useState<'all' | 'constrained' | 'disrupted' | 'verified_nominal'>('all');
  const [selectedFacilityForDep, setSelectedFacilityForDep] = useState('');
  const [dependencyType, setDependencyType] = useState<FacilityDependencyType>('oxygen');
  const [supplierOrAssetName, setSupplierOrAssetName] = useState('');
  const [reserveHours, setReserveHours] = useState('12');
  const [corridorName, setCorridorName] = useState('');
  const [depStatus, setDepStatus] = useState<'verified_nominal' | 'constrained' | 'disrupted'>('constrained');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [registeringPlaceId, setRegisteringPlaceId] = useState<string | null>(null);

  // Supabase District, CWC & Historical Flood Context State
  const [districtContext, setDistrictContext] = useState<DistrictReferenceContextPayload | null>(null);
  const [contextLoading, setContextLoading] = useState(false);
  const [cwcResult, setCwcResult] = useState<CwcTelemetryQueryResult | null>(null);
  const [cwcLoading, setCwcLoading] = useState(false);
  const [floodsResult, setFloodsResult] = useState<HistoricalFloodsResult | null>(null);
  const [floodsLoading, setFloodsLoading] = useState(false);
  const [externalFacilities, setExternalFacilities] = useState<ExternalHealthFacilityPoint[]>([]);

  const activeContextState =
    filters.stateFilter !== 'all' ? filters.stateFilter : activeIncident?.stateName || null;
  const activeContextDistrict =
    filters.districtFilter !== 'all' ? filters.districtFilter : activeIncident?.districtName || null;

  const handleQueryCwc = async (params: {
    state?: string | null;
    district?: string | null;
    station?: string | null;
    recordType?: string | null;
    from?: string | null;
    to?: string | null;
    limit?: number;
    offset?: number;
  }) => {
    setCwcLoading(true);
    try {
      const res = await fetchCwcTelemetry(params);
      setCwcResult(res);
    } finally {
      setCwcLoading(false);
    }
  };

  const handleQueryFloods = async (params: {
    state?: string | null;
    district?: string | null;
    severity?: string | null;
    limit?: number;
    offset?: number;
  }) => {
    setFloodsLoading(true);
    try {
      const res = await fetchHistoricalFloods(params);
      setFloodsResult(res);
    } finally {
      setFloodsLoading(false);
    }
  };

  useEffect(() => {
    if (isCitizen) return;
    let cancelled = false;

    if (!activeContextState && !activeContextDistrict) {
      setDistrictContext(null);
      void fetchExternalHealthFacilities({ limit: 120, offset: 0 })
        .then((res) => {
          if (!cancelled && res.connected) setExternalFacilities(res.records);
        })
        .catch(() => {});
      return () => {
        cancelled = true;
      };
    }

    setContextLoading(true);
    setCwcLoading(true);
    setFloodsLoading(true);

    Promise.all([
      fetchDistrictReferenceContext({
        stateName: activeContextState,
        districtName: activeContextDistrict,
        includeBoundary: true,
      }).catch(() => null),
      fetchCwcTelemetry({
        state: activeContextState,
        district: activeContextDistrict,
        limit: 15,
        offset: 0,
      }).catch(() => null),
      fetchHistoricalFloods({
        state: activeContextState,
        district: activeContextDistrict,
        limit: 15,
        offset: 0,
      }).catch(() => null),
    ]).then(([ctx, cwc, floods]) => {
      if (cancelled) return;
      if (ctx) setDistrictContext(ctx);
      if (cwc) setCwcResult(cwc);
      if (floods) setFloodsResult(floods);
      setContextLoading(false);
      setCwcLoading(false);
      setFloodsLoading(false);
    });

    if (activeContextState) {
      void fetchExternalHealthFacilities({
        state: activeContextState,
        district: activeContextDistrict,
        limit: 250,
        offset: 0,
      })
        .then((res) => {
          if (!cancelled && res.connected) setExternalFacilities(res.records);
        })
        .catch(() => {});
    } else {
      void fetchExternalHealthFacilities({ limit: 120, offset: 0 })
        .then((res) => {
          if (!cancelled && res.connected) setExternalFacilities(res.records);
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
    };
  }, [activeContextState, activeContextDistrict]);

  const constrainedDeps = useMemo(
    () => dependencies.filter((d) => d.status !== 'verified_nominal'),
    [dependencies]
  );

  const boundedDepFacilityOptions = useMemo(() => {
    const localOps = operationalFacilities.filter((f) => !f.id.startsWith('supabase-'));
    const matchingSupa = operationalFacilities
      .filter(
        (f) =>
          f.id.startsWith('supabase-') &&
          (!activeContextDistrict ||
            f.districtName.toLowerCase() === activeContextDistrict.toLowerCase() ||
            (activeContextState && f.stateName.toLowerCase() === activeContextState.toLowerCase()))
      )
      .slice(0, 80);
    return [...localOps, ...matchingSupa];
  }, [operationalFacilities, activeContextDistrict, activeContextState]);

  // Server-side paginated facility directory fetch
  const dirSeqRef = useRef(0);
  useEffect(() => {
    if (isCitizen) return;
    if (filters.sourceFilter === 'operational' || filters.sourceFilter === 'google_places') {
      setServerDirLoading(false);
      setServerDirError(null);
      setServerDirectory(null);
      return;
    }

    let cancelled = false;
    const seq = ++dirSeqRef.current;
    setServerDirLoading(true);
    setServerDirError(null);

    fetchPaginatedFacilities({
      q: debouncedSearch || null,
      state: filters.stateFilter,
      district: filters.districtFilter,
      category: filters.categoryFilter,
      source: filters.sourceFilter,
      ownership: filters.ownershipFilter,
      hasCoords: filters.coordsFilter,
      hasContact: filters.contactFilter,
      hasBeds: filters.capacityFilter,
      page,
      limit: PAGE_SIZE,
    })
      .then((res) => {
        if (cancelled || seq !== dirSeqRef.current) return;
        setServerDirectory(res);
        if (!res.connected && res.error) {
          setServerDirError(res.error);
        }
      })
      .catch((err) => {
        if (cancelled || seq !== dirSeqRef.current) return;
        setServerDirError(
          err instanceof Error ? err.message : 'Unable to reach facility directory endpoint.'
        );
      })
      .finally(() => {
        if (!cancelled && seq === dirSeqRef.current) setServerDirLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    debouncedSearch,
    filters.stateFilter,
    filters.districtFilter,
    filters.categoryFilter,
    filters.sourceFilter,
    filters.ownershipFilter,
    filters.coordsFilter,
    filters.contactFilter,
    filters.capacityFilter,
    page,
    dirRetryTick,
  ]);

  // Viewport-bounded clustered map pins fetch (debounced slightly on pan/zoom)
  useEffect(() => {
    if (isCitizen) return;
    if (filters.sourceFilter === 'operational' || filters.sourceFilter === 'google_places') {
      setViewportPoints([]);
      setViewportTotalApprox(null);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      fetchFacilityMapPoints({
        south: viewportBounds?.south ?? (activeIncident ? activeIncident.lat - 1.8 : 6.5),
        west: viewportBounds?.west ?? (activeIncident ? activeIncident.lng - 2.2 : 68.0),
        north: viewportBounds?.north ?? (activeIncident ? activeIncident.lat + 1.8 : 37.5),
        east: viewportBounds?.east ?? (activeIncident ? activeIncident.lng + 2.2 : 97.5),
        state: filters.stateFilter,
        district: filters.districtFilter,
        category: filters.categoryFilter,
        source: filters.sourceFilter,
        q: debouncedSearch || null,
        hasContact: filters.contactFilter,
        limit: 320,
      })
        .then((res) => {
          if (cancelled || !res.connected) return;
          setViewportPoints(res.points);
          setViewportTotalApprox(res.totalInBoundsApprox);
        })
        .catch(() => {});
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    viewportBounds,
    activeIncident?.lat,
    activeIncident?.lng,
    debouncedSearch,
    filters.stateFilter,
    filters.districtFilter,
    filters.categoryFilter,
    filters.sourceFilter,
    filters.contactFilter,
  ]);

  // Map local SQLite operational facilities + Google Places into UnifiedHospitalItem[]
  const localAndPlacesItems = useMemo<UnifiedHospitalItem[]>(() => {
    const localOps = operationalFacilities
      .filter((f) => !f.id.startsWith('supabase-'))
      .map((f): UnifiedHospitalItem => {
        const hasValidCoords = isValidIndiaCoordinate(f.lat, f.lng);
        const hasCapacityData =
          f.icuBedsAvailable !== null ||
          f.dialysisStations !== null ||
          f.oxygenAvailableHours !== null ||
          f.backupPowerHours !== null;
        const trust = getFacilityTrustPresentation(f);
        return {
          id: f.id,
          kind: 'operational',
          sourceKey: 'operational',
          name: f.name,
          facilityType: f.facilityType,
          ownership: classifyFacilityOwnership(f.facilityType, f.name),
          category: classifyFacilityCategory(f.facilityType, f.name),
          stateName: f.stateName || 'India',
          districtName: f.districtName || 'Not reported',
          address: f.address || `${f.districtName}, ${f.stateName}`,
          phone: f.phone || '',
          lat: hasValidCoords ? f.lat : null,
          lng: hasValidCoords ? f.lng : null,
          hasValidCoords,
          icuBeds: f.icuBedsAvailable,
          dialysisStations: f.dialysisStations,
          oxygenHours: f.oxygenAvailableHours,
          backupPowerHours: f.backupPowerHours,
          emergencyCapable: f.emergencyCapable,
          hasCapacityData,
          statusTone: trust.statusTone,
          verificationLabel: trust.trustLabel,
          readinessLabel: trust.readinessLabel,
          updatedAt: f.updatedAt,
          sourceLabel: f.sourceNote || 'SURAKSHA Operational Directory',
          sourceUrl: null,
          directoryTotalBeds: f.directoryTotalBeds ?? null,
          directorySpecialties: f.directorySpecialties ?? null,
          directoryFacilities: f.directoryFacilities ?? null,
          directorySourceAsOf: f.directorySourceAsOf ?? null,
          directorySourceFile: f.directorySourceFile ?? null,
          operationalRecord: f,
        };
      });

    const existingNames = new Set(localOps.map((o) => o.name.toLowerCase()));
    const places: UnifiedHospitalItem[] = discoveredPlaces
      .filter((p) => !existingNames.has(p.name.toLowerCase()))
      .map((p) => {
        const hasValidCoords = isValidIndiaCoordinate(p.lat, p.lng);
        return {
          id: `place-${p.placeId}`,
          kind: 'discovered',
          sourceKey: 'google_places',
          name: p.name,
          facilityType: p.facilityKind || 'Hospital',
          ownership: classifyFacilityOwnership(p.facilityKind, p.name),
          category: classifyFacilityCategory(p.facilityKind, p.name),
          stateName: activeIncident?.stateName || 'India',
          districtName: activeIncident?.districtName || 'Selected Zone',
          address: p.address,
          phone: p.phoneNumber || '',
          lat: hasValidCoords ? p.lat : null,
          lng: hasValidCoords ? p.lng : null,
          hasValidCoords,
          icuBeds: null,
          dialysisStations: null,
          oxygenHours: null,
          backupPowerHours: null,
          emergencyCapable: null,
          hasCapacityData: false,
          statusTone: 'Not Reported',
          verificationLabel: 'Directory listing',
          readinessLabel: tr(
            'Operational capacity: Not reported (Google Places listing only)',
            'परिचालन क्षमता: दर्ज नहीं (केवल Google Places सूची)'
          ),
          updatedAt: null,
          sourceLabel: 'Google Places Discovery',
          sourceUrl: p.googleMapsUri,
          discoveredRecord: p,
        };
      });

    const q = debouncedSearch.toLowerCase();
    const stateMatch = (recordState: string, filterState: string) =>
      recordState.trim().toLowerCase().replace(/&/g, 'and') ===
      filterState.trim().toLowerCase().replace(/&/g, 'and');

    return [...localOps, ...places].filter((h) => {
      if (filters.stateFilter !== 'all' && !stateMatch(h.stateName, filters.stateFilter)) return false;
      if (
        filters.districtFilter !== 'all' &&
        h.districtName.toLowerCase() !== filters.districtFilter.toLowerCase()
      )
        return false;
      if (filters.ownershipFilter !== 'all' && h.ownership !== filters.ownershipFilter) return false;
      if (filters.categoryFilter !== 'all' && h.category !== filters.categoryFilter) return false;
      if (filters.sourceFilter !== 'all' && h.sourceKey !== filters.sourceFilter) return false;
      if (filters.coordsFilter === 'with_coords' && !h.hasValidCoords) return false;
      if (filters.coordsFilter === 'without_coords' && h.hasValidCoords) return false;
      if (filters.capacityFilter === 'reported' && !h.hasCapacityData) return false;
      if (filters.capacityFilter === 'not_reported' && h.hasCapacityData) return false;
      if (filters.contactFilter === 'available' && !h.phone.trim()) return false;
      if (!q) return true;
      return (
        h.name.toLowerCase().includes(q) ||
        h.districtName.toLowerCase().includes(q) ||
        h.stateName.toLowerCase().includes(q) ||
        h.address.toLowerCase().includes(q) ||
        h.facilityType.toLowerCase().includes(q)
      );
    });
  }, [operationalFacilities, discoveredPlaces, activeIncident, debouncedSearch, filters]);

  const mapServerRecordToUnified = useCallback((rec: ServerFacilityRecord): UnifiedHospitalItem => {
    const hasCap = Boolean(rec.capacitySummary);
    const sourceLabel =
      rec.sourceKey === 'esri_external'
        ? 'ESRI India Health Facilities'
        : hasCap && rec.id.startsWith('capacity-')
          ? tr('Daily Hospital Capacity Report', 'दैनिक अस्पताल क्षमता रिपोर्ट')
          : tr('National Hospital Directory', 'राष्ट्रीय अस्पताल निर्देशिका');
    return {
      id: rec.id,
      kind: rec.sourceKey === 'esri_external' ? 'external' : 'directory',
      sourceKey: rec.sourceKey,
      name: rec.name,
      facilityType: rec.facilityType,
      ownership: rec.ownership,
      category: rec.category,
      stateName: rec.stateName,
      districtName: rec.districtName,
      address: rec.address || `${rec.districtName}, ${rec.stateName}`,
      phone: rec.phone || '',
      lat: rec.lat,
      lng: rec.lng,
      hasValidCoords: rec.hasValidCoords,
      icuBeds: null,
      dialysisStations: null,
      oxygenHours: null,
      backupPowerHours: null,
      emergencyCapable: rec.emergencyServices?.toLowerCase().includes('yes') ? true : null,
      hasCapacityData: hasCap,
      statusTone: hasCap ? 'Historical' : 'Not Reported',
      verificationLabel:
        rec.verificationStatus ||
        (hasCap
          ? `${tr('Capacity Snapshot', 'क्षमता स्नैपशॉट')} (${rec.capacitySummary?.reportDate || '2026-11-26'})`
          : rec.sourceKey === 'esri_external'
            ? tr('ESRI Geocoded Reference', 'ESRI जियोकोडेड संदर्भ')
            : tr('Directory Listing', 'निर्देशिका सूची')),
      readinessLabel: hasCap
        ? `${tr('Historical bed snapshot', 'ऐतिहासिक बेड स्नैपशॉट')} (${rec.capacitySummary?.reportDate}) — ${tr('Not live availability', 'लाइव उपलब्धता नहीं')}`
        : tr('Hospital capacity data not reported by source.', 'स्रोत द्वारा अस्पताल क्षमता डेटा दर्ज नहीं किया गया है।'),
      updatedAt: rec.capacitySummary?.reportDate || rec.sourceAsOf || rec.importedAt || null,
      sourceLabel,
      sourceUrl: rec.sourceUrl,
      directoryTotalBeds: rec.directoryTotalBeds,
      directorySpecialties: rec.specialties,
      directoryFacilities: rec.facilities,
      directorySourceAsOf: rec.sourceAsOf,
      directorySourceFile: rec.sourceFile,
      capacitySummary: rec.capacitySummary,
      serverRecord: rec,
    };
  }, [tr]);

  const displayedHospitals = useMemo<UnifiedHospitalItem[]>(() => {
    const serverItems = (serverDirectory?.items || []).map(mapServerRecordToUnified);
    if (filters.sourceFilter === 'operational' || filters.sourceFilter === 'google_places') {
      const start = (page - 1) * PAGE_SIZE;
      return localAndPlacesItems.slice(start, start + PAGE_SIZE);
    }
    if (page === 1) {
      const seenNames = new Set(localAndPlacesItems.map((i) => i.name.toLowerCase()));
      return [
        ...localAndPlacesItems,
        ...serverItems.filter((s) => !seenNames.has(s.name.toLowerCase())),
      ];
    }
    return serverItems;
  }, [serverDirectory, mapServerRecordToUnified, localAndPlacesItems, page, filters.sourceFilter]);

  const totalMatchingCount = useMemo(() => {
    if (filters.sourceFilter === 'operational' || filters.sourceFilter === 'google_places') {
      return localAndPlacesItems.length;
    }
    const serverTotal = serverDirectory?.totalCount ?? 0;
    return serverTotal + (filters.sourceFilter === 'all' ? localAndPlacesItems.length : 0);
  }, [filters.sourceFilter, localAndPlacesItems.length, serverDirectory?.totalCount]);

  const totalPages = useMemo(() => {
    if (filters.sourceFilter === 'operational' || filters.sourceFilter === 'google_places') {
      return Math.max(1, Math.ceil(localAndPlacesItems.length / PAGE_SIZE));
    }
    return Math.max(1, serverDirectory?.totalPages ?? 1);
  }, [filters.sourceFilter, localAndPlacesItems.length, serverDirectory?.totalPages]);

  const capacityReportedCount = useMemo(() => {
    const localCap = localAndPlacesItems.filter((h) => h.hasCapacityData).length;
    const serverCap = serverDirectory?.kpis.withBedsCount ?? 0;
    return localCap + (filters.sourceFilter === 'operational' || filters.sourceFilter === 'google_places' ? 0 : serverCap);
  }, [localAndPlacesItems, serverDirectory?.kpis.withBedsCount, filters.sourceFilter]);

  const availableStates = useMemo(() => ALL_INDIAN_STATES, []);

  const availableDistricts = useMemo(() => {
    const extra = operationalFacilities
      .filter(
        (h) =>
          filters.stateFilter === 'all' ||
          h.stateName.toLowerCase() === filters.stateFilter.toLowerCase()
      )
      .map((h) => h.districtName);
    if (filters.stateFilter === 'all') {
      return Array.from(new Set(extra.filter((d) => d && d !== 'Not reported'))).sort();
    }
    return getDistrictsForState(filters.stateFilter, extra);
  }, [filters.stateFilter, operationalFacilities]);

  const mapExternalFacilities = useMemo(() => {
    if (filters.sourceFilter !== 'all' && filters.sourceFilter !== 'esri_external') return [];
    return externalFacilities;
  }, [externalFacilities, filters.sourceFilter]);

  const filteredDependencies = useMemo(() => {
    const q = depSearch.trim().toLowerCase();
    return dependencies.filter((d) => {
      if (depStatusFilter !== 'all' && d.status !== depStatusFilter) return false;
      if (!q) return true;
      return (
        d.facilityName.toLowerCase().includes(q) ||
        d.supplierOrAssetName.toLowerCase().includes(q) ||
        d.corridorName.toLowerCase().includes(q) ||
        d.dependencyType.toLowerCase().includes(q)
      );
    });
  }, [dependencies, depSearch, depStatusFilter]);

  const handleSaveNewFacility = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite) {
      onOpenAuthModal();
      return;
    }
    if (!newFacName.trim() || !newFacDistrict.trim()) {
      setErrorMsg(tr('Hospital name and district are required.', 'अस्पताल का नाम और जिला आवश्यक है।'));
      return;
    }
    setSavingFac(true);
    setErrorMsg(null);
    try {
      await saveOperationalFacility({
        incidentId: activeIncident?.id ?? null,
        name: newFacName.trim(),
        facilityType: newFacType,
        stateName: newFacState,
        districtName: newFacDistrict.trim(),
        address: newFacAddress.trim() || `${newFacDistrict.trim()}, ${newFacState}`,
        phone: newFacPhone.trim(),
        lat: activeIncident?.lat ?? undefined,
        lng: activeIncident?.lng ?? undefined,
        emergencyCapable: true,
        icuBedsAvailable: newFacIcu ? Number(newFacIcu) : null,
        dialysisStations: newFacDialysis ? Number(newFacDialysis) : null,
        oxygenAvailableHours: newFacOxygenHrs ? Number(newFacOxygenHrs) : null,
        backupPowerHours: newFacPowerHrs ? Number(newFacPowerHrs) : null,
        operationalStatus: newFacStatus,
        verificationStatus: 'Reported',
        sourceNote: 'Registered via CareGraph Operational Desk',
      });
      setNewFacName('');
      setNewFacAddress('');
      setNewFacPhone('');
      setNewFacIcu('');
      setNewFacDialysis('');
      setNewFacOxygenHrs('');
      setNewFacPowerHrs('');
      setShowRegisterFacility(false);
      await onRefresh();
      onFormSubmitted?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : tr('Unable to register facility.', 'अस्पताल पंजीकृत नहीं हो सका।'));
    } finally {
      setSavingFac(false);
    }
  };

  const handleOnboardPlace = async (hospital: UnifiedHospitalItem) => {
    if (!hospital.discoveredRecord) return;
    if (!canWrite) {
      onOpenAuthModal();
      return;
    }
    const place = hospital.discoveredRecord;
    setRegisteringPlaceId(place.placeId);
    setErrorMsg(null);
    try {
      await saveOperationalFacility({
        incidentId: activeIncident?.id ?? null,
        name: place.name,
        facilityType: place.facilityKind,
        stateName: activeIncident?.stateName || 'India',
        districtName: activeIncident?.districtName || 'Selected Zone',
        address: place.address,
        phone: place.phoneNumber || '',
        lat: place.lat,
        lng: place.lng,
        emergencyCapable: null,
        icuBedsAvailable: null,
        dialysisStations: null,
        oxygenAvailableHours: null,
        backupPowerHours: null,
        operationalStatus: 'unknown',
        verificationStatus: 'Reported',
        sourceNote: 'Onboarded from Google Places discovery — capacity pending verification',
      });
      await onRefresh();
      setInspectedHospital(null);
      onFormSubmitted?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to register facility.');
    } finally {
      setRegisteringPlaceId(null);
    }
  };

  const handleVerifyFacility = async (facilityId: string) => {
    await verifyOperationalFacility(facilityId);
    await onRefresh();
    setInspectedHospital(null);
  };

  const handleSubmitDependency = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite) {
      onOpenAuthModal();
      return;
    }
    const chosen =
      operationalFacilities.find((f) => f.id === selectedFacilityForDep) ||
      operationalFacilities[0];
    if (!chosen && !supplierOrAssetName.trim()) {
      setErrorMsg(tr('Register or import a hospital first, or select an existing facility.', 'पहले कोई अस्पताल पंजीकृत/आयात करें या किसी मौजूदा अस्पताल का चयन करें।'));
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await createFacilityDependency({
        incidentId: activeIncident?.id ?? null,
        facilityId: chosen?.id || 'CUSTOM',
        facilityName: chosen?.name || activeIncident?.locationName || 'District Hospital',
        stateName: chosen?.stateName || activeIncident?.stateName || 'India',
        district: chosen?.districtName || activeIncident?.districtName || 'District',
        dependencyType,
        supplierOrAssetName: supplierOrAssetName.trim() || 'Primary Facility Asset',
        reserveHours: reserveHours ? Number(reserveHours) : null,
        corridorName: corridorName.trim() || 'Primary Access Road',
        status: depStatus,
        notes: notes.trim() || 'Reported in CareGraph dependency desk.',
      });
      setSupplierOrAssetName('');
      setNotes('');
      setShowDepModal(false);
      await onRefresh();
      onFormSubmitted?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : tr('Failed to save dependency.', 'निर्भरता सहेजी नहीं जा सकी।'));
    } finally {
      setSubmitting(false);
    }
  };

  if (isCitizen) {
    return (
      <div className="space-y-4">
        <CitizenCareGraphView
          activeIncident={activeIncident}
          sachetAlerts={sachetAlerts}
          externalHazards={externalHazards}
          operationalFacilities={operationalFacilities}
          discoveredPlaces={discoveredPlaces}
          dependencies={dependencies}
          roadDisruptions={roadDisruptions}
          mapsAvailable={mapsAvailable}
          quotaExhausted={quotaExhausted}
          onAnalyseLocation={onAnalyseLocation}
          onSelectExistingIncident={onSelectExistingIncident}
          onRefresh={onRefresh}
        />
        <DistrictDataReadiness
          compact
          scopeLabel={
            activeIncident
              ? `${activeIncident.districtName}, ${activeIncident.stateName}`
              : tr('Active Indian Scope', 'सक्रिय भारतीय क्षेत्र')
          }
          facilities={operationalFacilities}
          roadDisruptions={roadDisruptions}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Compact Workspace Toolbar */}
      <div className="suraksha-card px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setActiveTab('directory')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                activeTab === 'directory'
                  ? 'suraksha-gradient-pill'
                  : 'text-slate-600 dark:text-slate-300 hover:text-[#102A43] dark:hover:text-white'
              }`}
            >
              <Activity className="w-3.5 h-3.5" />
              <span>
                {tr('Hospital Directory', 'अस्पताल निर्देशिका')} ({totalMatchingCount.toLocaleString(activeLang === 'hi' ? 'hi-IN' : 'en-IN')})
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('dependencies')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                activeTab === 'dependencies'
                  ? 'suraksha-gradient-pill'
                  : 'text-slate-600 dark:text-slate-300 hover:text-[#102A43] dark:hover:text-white'
              }`}
            >
              <GitBranch className="w-3.5 h-3.5" />
              <span>{tr('Utility Risks', 'संसाधन जोखिम')} ({dependencies.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('reference')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                activeTab === 'reference'
                  ? 'suraksha-gradient-pill'
                  : 'text-slate-600 dark:text-slate-300 hover:text-[#102A43] dark:hover:text-white'
              }`}
            >
              <Database className="w-3.5 h-3.5" />
              <span>{tr('Flood & CWC Archive', 'बाढ़ एवं CWC अभिलेख')}</span>
            </button>
            {!isCitizen && (
              <button
                type="button"
                onClick={() => setActiveTab('careclock')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                  activeTab === 'careclock'
                    ? 'suraksha-gradient-pill'
                    : 'text-slate-600 dark:text-slate-300 hover:text-[#102A43] dark:hover:text-white'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>CareClock ({careClockRecords.length})</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onAnalyseLocation && (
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
              <span>
                {activeIncident
                  ? `${activeIncident.districtName}, ${activeIncident.stateName} (${activeIncident.radiusKm}${tr('km', ' किमी')})`
                  : tr('Select Indian Zone', 'भारतीय क्षेत्र चुनें')}
              </span>
            </button>
          )}

          {canWrite && (
            <button
              type="button"
              onClick={() => setShowRegisterFacility(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#0B8793] text-[#0B8793] dark:text-[#12A6A0] hover:bg-[#0B8793]/10 text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{tr('Register Facility', 'अस्पताल पंजीकृत करें')}</span>
            </button>
          )}

          {canVerify && (
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl suraksha-gradient-pill text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>{tr('Import CSV / Excel', 'CSV / Excel आयात करें')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Centred Modal: Change Active Location / District */}
      <CenteredModal
        open={showZoneSelector && Boolean(onAnalyseLocation && onSelectExistingIncident)}
        onClose={() => setShowZoneSelector(false)}
        maxWidthClass="max-w-3xl"
        icon={<MapPin className="w-5 h-5" />}
        title={tr('Change Active Location / District', 'सक्रिय स्थान / जिला बदलें')}
        subtitle={tr(
          'Select an Indian district, search a town/hospital, or inspect a saved incident zone.',
          'भारतीय जिला चुनें, कस्बा/अस्पताल खोजें, या सहेजे गए आपदा क्षेत्र की समीक्षा करें।'
        )}
      >
        {onAnalyseLocation && onSelectExistingIncident && (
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
              await onAnalyseLocation(inp);
              setShowZoneSelector(false);
            }}
          />
        )}
      </CenteredModal>

      {/* Centred Modal: Register Healthcare Facility */}
      <CenteredModal
        open={showRegisterFacility && canWrite}
        onClose={() => setShowRegisterFacility(false)}
        busy={savingFac}
        maxWidthClass="max-w-3xl"
        icon={<Building2 className="w-5 h-5" />}
        title={tr('Register Healthcare Facility', 'स्वास्थ्य केंद्र पंजीकृत करें')}
        subtitle={tr(
          'Leave unknown bed, dialysis, oxygen, or power counts blank so they display as Not reported.',
          'अज्ञात बेड, डायलिसिस, ऑक्सीजन या बिजली संख्याएँ खाली छोड़ें ताकि वे "दर्ज नहीं" के रूप में दिखें।'
        )}
      >
        <form onSubmit={handleSaveNewFacility} className="space-y-4">

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block suraksha-label text-slate-700 dark:text-slate-200 mb-1">
                {tr('Hospital Name *', 'अस्पताल का नाम *')}
              </label>
              <input
                type="text"
                required
                value={newFacName}
                onChange={(e) => setNewFacName(e.target.value)}
                placeholder={tr('e.g. District Hospital Gopeshwar', 'उदा. जिला अस्पताल गोपेश्वर')}
                className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-[13px]"
              />
            </div>
            <div>
              <label className="block suraksha-label text-slate-700 dark:text-slate-200 mb-1">
                {tr('Facility Type', 'सुविधा का प्रकार')}
              </label>
              <input
                type="text"
                value={newFacType}
                onChange={(e) => setNewFacType(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-[13px]"
              />
            </div>
            <div>
              <label className="block suraksha-label text-slate-700 dark:text-slate-200 mb-1">
                {tr('State / UT', 'राज्य / केंद्र शासित प्रदेश')}
              </label>
              <select
                value={newFacState}
                onChange={(e) => setNewFacState(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-[13px]"
              >
                {ALL_INDIAN_STATES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block suraksha-label text-slate-700 dark:text-slate-200 mb-1">
                {tr('District *', 'जिला *')}
              </label>
              <input
                type="text"
                required
                value={newFacDistrict}
                onChange={(e) => setNewFacDistrict(e.target.value)}
                placeholder={tr('e.g. Chamoli', 'उदा. चमोली')}
                className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-[13px]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block suraksha-label text-slate-700 dark:text-slate-200 mb-1">
                {tr('Street Address', 'पता')}
              </label>
              <input
                type="text"
                value={newFacAddress}
                onChange={(e) => setNewFacAddress(e.target.value)}
                placeholder={tr('Hospital road, town, PIN', 'अस्पताल रोड, शहर, पिन')}
                className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-[13px]"
              />
            </div>
            <div>
              <label className="block suraksha-label text-slate-700 dark:text-slate-200 mb-1">
                {tr('Emergency Phone', 'आपातकालीन फ़ोन')}
              </label>
              <input
                type="text"
                value={newFacPhone}
                onChange={(e) => setNewFacPhone(e.target.value)}
                placeholder="+91-..."
                className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-[13px]"
              />
            </div>
            <div>
              <label className="block suraksha-label text-slate-700 dark:text-slate-200 mb-1">
                {tr('Operational Status', 'परिचालन स्थिति')}
              </label>
              <select
                value={newFacStatus}
                onChange={(e) => setNewFacStatus(e.target.value as typeof newFacStatus)}
                className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-[13px]"
              >
                <option value="operational">{tr('Operational', 'सक्रिय')}</option>
                <option value="constrained">{tr('Limited / Constrained', 'सीमित क्षमता')}</option>
                <option value="offline">{tr('Offline', 'ऑफ़लाइन / बंद')}</option>
              </select>
            </div>
            <div>
              <label className="block suraksha-label text-slate-700 dark:text-slate-200 mb-1">
                {tr('ICU Beds Available', 'उपलब्ध ICU बेड')}
              </label>
              <input
                type="number"
                min="0"
                value={newFacIcu}
                onChange={(e) => setNewFacIcu(e.target.value)}
                placeholder={tr('Not reported', 'दर्ज नहीं')}
                className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-[13px] tabular-nums"
              />
            </div>
            <div>
              <label className="block suraksha-label text-slate-700 dark:text-slate-200 mb-1">
                {tr('Dialysis Stations', 'डायलिसिस स्टेशन')}
              </label>
              <input
                type="number"
                min="0"
                value={newFacDialysis}
                onChange={(e) => setNewFacDialysis(e.target.value)}
                placeholder={tr('Not reported', 'दर्ज नहीं')}
                className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-[13px] tabular-nums"
              />
            </div>
            <div>
              <label className="block suraksha-label text-slate-700 dark:text-slate-200 mb-1">
                {tr('Oxygen Reserve (hrs)', 'ऑक्सीजन बैकअप (घंटे)')}
              </label>
              <input
                type="number"
                min="0"
                step="0.5"
                value={newFacOxygenHrs}
                onChange={(e) => setNewFacOxygenHrs(e.target.value)}
                placeholder={tr('Not reported', 'दर्ज नहीं')}
                className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-[13px] tabular-nums"
              />
            </div>
            <div>
              <label className="block suraksha-label text-slate-700 dark:text-slate-200 mb-1">
                {tr('Backup Power (hrs)', 'पावर बैकअप (घंटे)')}
              </label>
              <input
                type="number"
                min="0"
                step="0.5"
                value={newFacPowerHrs}
                onChange={(e) => setNewFacPowerHrs(e.target.value)}
                placeholder={tr('Not reported', 'दर्ज नहीं')}
                className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-[13px] tabular-nums"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#DCE6EE] dark:border-[#234B6E]">
            <button
              type="button"
              onClick={() => setShowRegisterFacility(false)}
              className="px-4 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] text-xs font-semibold text-slate-600 dark:text-slate-300"
            >
              {tr('Cancel', 'रद्द करें')}
            </button>
            <button
              type="submit"
              disabled={savingFac}
              className="px-5 py-2 rounded-xl bg-[#087E8B] hover:bg-[#066974] text-white text-xs font-semibold"
            >
              {savingFac ? tr('Saving...', 'सहेजा जा रहा है...') : tr('Save Facility', 'अस्पताल सहेजें')}
            </button>
          </div>
        </form>
      </CenteredModal>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-[#D94B4B]/10 border border-[#D94B4B]/30 text-xs font-semibold text-[#D94B4B]">
          {errorMsg}
        </div>
      )}

      {activeTab === 'directory' && (
        <div className="space-y-4">
          {(activeContextDistrict || activeContextState) && (
            <div className="rounded-xl bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2 text-slate-600 dark:text-slate-300">
                <EvidenceBadge status="Historical Reference" />
                <span>
                  <strong className="text-[#102A43] dark:text-white">
                    {activeContextDistrict || activeContextState}:
                  </strong>{' '}
                  {tr('DFSI', 'DFSI')}{' '}
                  <strong>
                    {districtContext?.floodSeverityIndex?.dfsi != null
                      ? districtContext.floodSeverityIndex.dfsi.toFixed(2)
                      : tr('Not reported', 'दर्ज नहीं')}
                  </strong>{' '}
                  · {tr('Flooded Area', 'बाढ़ क्षेत्र')}{' '}
                  <strong>
                    {districtContext?.floodedArea?.percentFloodedArea != null
                      ? `${districtContext.floodedArea.percentFloodedArea.toFixed(2)}%`
                      : tr('Not reported', 'दर्ज नहीं')}
                  </strong>{' '}
                  · {tr('CWC Archive Stations', 'CWC अभिलेख स्टेशन')}{' '}
                  <strong>
                    {cwcLoading && !cwcResult
                      ? tr('Loading...', 'लोड हो रहा है...')
                      : cwcResult?.connected
                        ? cwcResult.stationSummaries.length
                        : tr('Not reported', 'दर्ज नहीं')}
                  </strong>{' '}
                  · {tr('Past Floods', 'पिछली बाढ़ घटनाएँ')}{' '}
                  <strong>
                    {floodsLoading && !floodsResult
                      ? tr('Loading...', 'लोड हो रहा है...')
                      : floodsResult?.connected
                        ? (floodsResult.totalMatchingRows ?? floodsResult.events.length)
                        : tr('Not reported', 'दर्ज नहीं')}
                  </strong>
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('reference')}
                className="text-[#087E8B] dark:text-[#12A6A0] font-semibold hover:underline shrink-0"
              >
                {tr('Open District & CWC Archive →', 'जिला एवं CWC अभिलेख खोलें →')}
              </button>
            </div>
          )}

          <WeatherHazardOutlook activeIncident={activeIncident} compact />

          <DistrictDataReadiness
            compact
            scopeLabel={
              activeContextDistrict
                ? `${activeContextDistrict}${activeContextState ? `, ${activeContextState}` : ''}`
                : activeContextState || tr('India Scope', 'भारतीय क्षेत्र')
            }
            facilities={operationalFacilities}
            roadDisruptions={roadDisruptions}
          />

          <HospitalDirectory
            activeIncident={activeIncident}
            sachetAlerts={sachetAlerts}
            operationalFacilities={operationalFacilities}
            discoveredPlaces={discoveredPlaces}
            onDiscoveredPlacesChange={onDiscoveredPlacesChange}
            dependencies={dependencies}
            roadDisruptions={roadDisruptions}
            selectedRoadId={selectedRoadId}
            onSelectRoad={(road) => {
              setSelectedRoadId(road.id);
              setSelectedHospitalId(null);
            }}
            onRoadCreated={onRefresh}
            autoExpandRoadSignal={autoExpandRoadSignal}
            rescueUnits={rescueUnits}
            role={role}
            mapsAvailable={mapsAvailable}
            quotaExhausted={quotaExhausted}
            hospitals={displayedHospitals}
            totalMatchingCount={totalMatchingCount}
            capacityReportedCount={capacityReportedCount}
            page={page}
            pageSize={PAGE_SIZE}
            totalPages={totalPages}
            onPageChange={setPage}
            filters={filters}
            onFiltersChange={handleFiltersChange}
            onResetFilters={() => {
              setFilters(INITIAL_FILTERS);
              setPage(1);
              setSelectedHospitalId(null);
              setSelectedRoadId(null);
            }}
            availableStates={availableStates}
            availableDistricts={availableDistricts}
            activeContextState={activeContextState}
            selectedHospitalId={selectedHospitalId}
            inspectedHospital={inspectedHospital}
            onSelectHospital={(h) => {
              setSelectedRoadId(null);
              setSelectedHospitalId(
                h.kind === 'discovered' ? h.discoveredRecord?.placeId || h.id : h.id
              );
              setInspectedHospital(h);
            }}
            onCloseInspector={() => setInspectedHospital(null)}
            onSelectFacilityIdFromMap={(id) => {
              setSelectedRoadId(null);
              setSelectedHospitalId(id);
              const matched = displayedHospitals.find((x) => x.id === id);
              if (matched) {
                setInspectedHospital(matched);
                return;
              }
              const vp = viewportPoints.find((p) => p.id === id);
              if (vp) {
                setInspectedHospital({
                  id: vp.id,
                  kind: vp.sourceKey === 'esri_external' ? 'external' : 'directory',
                  sourceKey: vp.sourceKey,
                  name: vp.name,
                  facilityType: vp.facilityType,
                  ownership: classifyFacilityOwnership(vp.facilityType, vp.name),
                  category: vp.category,
                  stateName: vp.stateName,
                  districtName: vp.districtName,
                  address: vp.address || `${vp.districtName}, ${vp.stateName}`,
                  phone: vp.phone || '',
                  lat: vp.lat,
                  lng: vp.lng,
                  hasValidCoords: true,
                  icuBeds: null,
                  dialysisStations: null,
                  oxygenHours: null,
                  backupPowerHours: null,
                  emergencyCapable: null,
                  hasCapacityData: vp.hasCapacityReport,
                  statusTone: vp.hasCapacityReport ? 'Historical' : 'Not Reported',
                  verificationLabel: vp.hasCapacityReport
                    ? `Capacity Snapshot (${vp.capacityReportDate || '2026-11-26'})`
                    : vp.sourceLabel,
                  updatedAt: vp.capacityReportDate || null,
                  sourceLabel: vp.sourceLabel,
                  sourceUrl: vp.sourceUrl || null,
                });
              }
            }}
            onSelectPlaceFromMap={(pl) => {
              setSelectedRoadId(null);
              setSelectedHospitalId(pl.placeId);
              const matched = localAndPlacesItems.find((x) => x.id === `place-${pl.placeId}`);
              if (matched) setInspectedHospital(matched);
            }}
            onMoveIncidentPin={onMoveIncidentPin}
            onVerifyHospital={handleVerifyFacility}
            onOnboardPlace={handleOnboardPlace}
            registeringPlaceId={registeringPlaceId}
            directoryLoading={serverDirLoading || directoryLoading}
            directoryError={serverDirError || directoryError}
            onRetryDirectory={() => {
              setDirRetryTick((t) => t + 1);
              onRetryDirectory?.();
            }}
            canWrite={canWrite}
            canVerify={canVerify}
            onLoadDemo={!isCitizen ? onLoadDemo : undefined}
            cwcStations={cwcResult?.stationSummaries || []}
            historicalFloods={floodsResult?.events || []}
            districtBoundary={districtContext?.boundary || null}
            externalFacilities={mapExternalFacilities}
            externalHazards={externalHazards}
            viewportFacilities={viewportPoints}
            viewportTotalApprox={viewportTotalApprox}
            onViewportBoundsChange={setViewportBounds}
          />
        </div>
      )}

      {activeTab === 'dependencies' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#087E8B] dark:text-[#12A6A0] mb-3">
              <GitBranch className="w-4 h-4" />
              <span>{tr('Active Disruption Dependency Chain', 'सक्रिय बाधा निर्भरता श्रृंखला')}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-3 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs text-slate-500">{tr('1. Hazard Advisories', '1. आपदा सलाह')}</div>
                  <div className="text-lg font-bold text-[#102A43] dark:text-white tabular-nums">
                    {sachetAlerts.length}
                  </div>
                  <div className="text-xs text-slate-500">NDMA SACHET CAP</div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 hidden lg:block" />
              </div>

              <div className="p-3 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs text-slate-500">{tr('2. Constrained Utilities', '2. सीमित संसाधन')}</div>
                  <div className="text-lg font-bold text-[#D94B4B] tabular-nums">
                    {constrainedDeps.length}
                  </div>
                  <div className="text-xs text-slate-500">{tr('O₂ / Power / Roads', 'ऑक्सीजन / बिजली / सड़क')}</div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 hidden lg:block" />
              </div>

              <div className="p-3 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs text-slate-500">{tr('3. Operational Hospitals', '3. सक्रिय अस्पताल')}</div>
                  <div className="text-lg font-bold text-[#102A43] dark:text-white tabular-nums">
                    {operationalFacilities.length}
                  </div>
                  <div className="text-xs text-slate-500">
                    {tr('Verified:', 'सत्यापित:')}{' '}
                    {operationalFacilities.filter((f) => f.verificationStatus === 'Verified').length}
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 hidden lg:block" />
              </div>

              <div className="p-3 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E]">
                <div className="text-xs text-slate-500">{tr('4. Places Directory Only', '4. केवल स्थान निर्देशिका')}</div>
                <div className="text-lg font-bold text-[#087E8B] dark:text-[#12A6A0] tabular-nums">
                  {discoveredPlaces.length}
                </div>
                <div className="text-xs text-slate-500">{tr('Capacity not reported', 'क्षमता दर्ज नहीं')}</div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={depSearch}
                onChange={(e) => setDepSearch(e.target.value)}
                placeholder={tr('Filter hospitals, assets, or road corridors...', 'अस्पताल, संसाधन या सड़क मार्ग खोजें...')}
                className="w-full h-9 pl-9 pr-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-xs text-[#102A43] dark:text-white"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold">
              {(
                [
                  { id: 'all', label: tr('All', 'सभी') },
                  { id: 'disrupted', label: tr('Disrupted', 'बाधित') },
                  { id: 'constrained', label: tr('Constrained', 'सीमित') },
                  { id: 'verified_nominal', label: tr('Nominal', 'सामान्य') },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setDepStatusFilter(f.id)}
                  className={`px-3 py-1.5 rounded-lg border transition-colors ${
                    depStatusFilter === f.id
                      ? 'bg-[#087E8B] text-white border-[#087E8B]'
                      : 'bg-white dark:bg-[#102A43] text-slate-600 dark:text-slate-300 border-[#DCE6EE] dark:border-[#234B6E]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-12">
              <div className="rounded-2xl bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="suraksha-card-title text-[#102A43] dark:text-white flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-[#087E8B]" />
                    <span>{tr('Facility Utility & Corridor Dependencies', 'अस्पताल संसाधन एवं मार्ग निर्भरताएँ')}</span>
                  </h3>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="text-xs text-slate-500 tabular-nums">
                      {filteredDependencies.length} {tr('shown', 'प्रदर्शित')}
                    </span>
                    {canWrite && (
                      <button
                        type="button"
                        onClick={() => setShowDepModal(true)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#087E8B] hover:bg-[#066974] text-white text-xs font-semibold shadow-xs"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{tr('Report Facility Dependency', 'अस्पताल संसाधन / बाधा रिपोर्ट करें')}</span>
                      </button>
                    )}
                  </div>
                </div>

                {filteredDependencies.length === 0 ? (
                  <EmptyState
                    title={tr('No matching facility dependencies', 'कोई मिलान अस्पताल निर्भरता नहीं मिली')}
                    description={tr(
                      'Utility assets such as oxygen manifolds, backup generators, dialysis water, and access corridors appear here.',
                      'ऑक्सीजन मैनिफोल्ड, बैकअप जनरेटर, डायलिसिस जल और पहुँच मार्ग जैसी निर्भरताएँ यहाँ दिखती हैं।'
                    )}
                    reason={tr('No dependencies match the active filter or location yet.', 'सक्रिय फ़िल्टर या स्थान से कोई निर्भरता मेल नहीं खाती।')}
                    nextAction={
                      canWrite
                        ? tr('Log an oxygen or power dependency on the right, or import a hospital CSV.', 'दाईं ओर ऑक्सीजन या बिजली निर्भरता दर्ज करें या अस्पताल CSV आयात करें।')
                        : tr('Select another Indian district or inspect Hospital Directory.', 'कोई अन्य भारतीय जिला चुनें या अस्पताल निर्देशिका देखें।')
                    }
                    onLoadDemo={!isCitizen ? onLoadDemo : undefined}
                  />
                ) : (
                  <div className="overflow-x-auto border border-[#DCE6EE] dark:border-[#234B6E] rounded-xl">
                    <table className="w-full text-left text-[13px] border-collapse">
                      <thead className="bg-[#F4F7FA] dark:bg-[#0D2134] border-b border-[#DCE6EE] dark:border-[#234B6E] text-slate-600 dark:text-slate-300 text-xs">
                        <tr>
                          <th className="py-2.5 px-3 font-semibold">{tr('Facility & System', 'अस्पताल एवं प्रणाली')}</th>
                          <th className="py-2.5 px-3 font-semibold">{tr('Corridor', 'मार्ग')}</th>
                          <th className="py-2.5 px-3 font-semibold text-right">{tr('Reserve', 'बैकअप')}</th>
                          <th className="py-2.5 px-3 font-semibold">{tr('Status', 'स्थिति')}</th>
                          <th className="py-2.5 px-3 font-semibold">{tr('Verification', 'सत्यापन')}</th>
                          {canVerify && <th className="py-2.5 px-3 font-semibold">{tr('Action', 'कार्रवाई')}</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#DCE6EE] dark:divide-[#234B6E]">
                        {filteredDependencies.map((dep) => (
                          <tr key={dep.id} className="hover:bg-[#F4F7FA]/60 dark:hover:bg-[#0D2134]">
                            <td className="py-2.5 px-3">
                              <div className="font-semibold text-[#102A43] dark:text-white">
                                {dep.facilityName}
                              </div>
                              <div className="text-xs text-[#087E8B] dark:text-[#12A6A0] capitalize">
                                {dep.dependencyType.replace(/_/g, ' ')} · {dep.supplierOrAssetName}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                              {dep.corridorName}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">
                              {dep.reserveHours !== null ? `${dep.reserveHours}${tr('h', ' घंटे')}` : tr('Not reported', 'दर्ज नहीं')}
                            </td>
                            <td className="py-2.5 px-3">
                              <span
                                className={`px-2 py-0.5 rounded text-xs font-semibold capitalize ${
                                  dep.status === 'disrupted'
                                    ? 'bg-[#D94B4B]/12 text-[#B91C1C]'
                                    : dep.status === 'constrained'
                                      ? 'bg-[#F28C38]/15 text-[#C26518]'
                                      : 'bg-[#26966F]/12 text-[#26966F]'
                                }`}
                              >
                                {dep.status === 'disrupted'
                                  ? tr('Disrupted', 'बाधित')
                                  : dep.status === 'constrained'
                                    ? tr('Constrained', 'सीमित')
                                    : tr('Verified Nominal', 'सत्यापित सामान्य')}
                              </span>
                            </td>
                            <td className="py-2.5 px-3">
                              <EvidenceBadge status={dep.evidenceStatus} />
                            </td>
                            {canVerify && (
                              <td className="py-2.5 px-3">
                                {dep.evidenceStatus !== 'Verified' ? (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await verifyFacilityDependency(dep.id);
                                      await onRefresh();
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#26966F] text-white text-xs font-semibold"
                                  >
                                    <CheckCircle2 className="w-3 h-3" />
                                    <span>{tr('Verify', 'सत्यापित करें')}</span>
                                  </button>
                                ) : (
                                  <span className="text-xs text-slate-400">{tr('Verified', 'सत्यापित')}</span>
                                )}
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

          </div>

          <CenteredModal
            open={showDepModal && canWrite}
            onClose={() => setShowDepModal(false)}
            busy={submitting}
            maxWidthClass="max-w-lg"
            icon={<GitBranch className="w-5 h-5" />}
            title={tr('Report Facility Dependency / Disruption', 'अस्पताल संसाधन / बाधा रिपोर्ट करें')}
            subtitle={tr(
              'Log oxygen, power, cold-chain, dialysis RO, or access corridor constraints for an operational hospital.',
              'किसी सक्रिय अस्पताल के लिए ऑक्सीजन, बिजली, कोल्ड-चेन, डायलिसिस RO या पहुँच मार्ग की बाधा दर्ज करें।'
            )}
          >
            <form onSubmit={handleSubmitDependency} className="space-y-3.5">
              <div>
                <label className="block suraksha-label text-slate-700 dark:text-slate-200 mb-1">
                  {tr('Hospital / Facility *', 'अस्पताल / केंद्र *')}
                </label>
                <select
                  value={selectedFacilityForDep}
                  onChange={(e) => setSelectedFacilityForDep(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-xs"
                >
                  <option value="">
                    {operationalFacilities.length > 0
                      ? tr('Select tracked hospital...', 'ट्रैक किया गया अस्पताल चुनें...')
                      : tr('No hospitals registered — onboard or import', 'कोई अस्पताल पंजीकृत नहीं — ऑनबोर्ड या आयात करें')}
                  </option>
                  {boundedDepFacilityOptions.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name} ({f.districtName})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block suraksha-label text-slate-700 dark:text-slate-200 mb-1">
                  {tr('Dependency Type', 'निर्भरता प्रकार')}
                </label>
                <select
                  value={dependencyType}
                  onChange={(e) => setDependencyType(e.target.value as FacilityDependencyType)}
                  className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-xs"
                >
                  {DEPENDENCY_TYPES.map((dt) => (
                    <option key={dt.value} value={dt.value}>
                      {activeLang === 'hi' ? dt.labelHi : dt.labelEn}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block suraksha-label text-slate-700 dark:text-slate-200 mb-1">
                    {tr('Asset / Supplier *', 'संसाधन / आपूर्तिकर्ता *')}
                  </label>
                  <input
                    type="text"
                    required
                    value={supplierOrAssetName}
                    onChange={(e) => setSupplierOrAssetName(e.target.value)}
                    placeholder={tr('Asset / Supplier name', 'संसाधन / आपूर्तिकर्ता का नाम')}
                    className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-xs"
                  />
                </div>
                <div>
                  <label className="block suraksha-label text-slate-700 dark:text-slate-200 mb-1">
                    {tr('Reserve Hours', 'बैकअप घंटे')}
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={reserveHours}
                    onChange={(e) => setReserveHours(e.target.value)}
                    placeholder={tr('Reserve hours', 'बैकअप घंटे')}
                    className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-xs tabular-nums"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block suraksha-label text-slate-700 dark:text-slate-200 mb-1">
                    {tr('Access Corridor / NH', 'पहुँच मार्ग / NH रूट')}
                  </label>
                  <input
                    type="text"
                    value={corridorName}
                    onChange={(e) => setCorridorName(e.target.value)}
                    placeholder={tr('Access corridor / NH route', 'पहुँच मार्ग / NH रूट')}
                    className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-xs"
                  />
                </div>
                <div>
                  <label className="block suraksha-label text-slate-700 dark:text-slate-200 mb-1">
                    {tr('Status', 'स्थिति')}
                  </label>
                  <select
                    value={depStatus}
                    onChange={(e) => setDepStatus(e.target.value as typeof depStatus)}
                    className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-xs"
                  >
                    <option value="constrained">{tr('Constrained', 'सीमित')}</option>
                    <option value="disrupted">{tr('Disrupted', 'बाधित')}</option>
                    <option value="verified_nominal">{tr('Verified Nominal', 'सत्यापित सामान्य')}</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block suraksha-label text-slate-700 dark:text-slate-200 mb-1">
                  {tr('Operational Impact Notes', 'परिचालन प्रभाव विवरण')}
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={tr('Operational impact notes', 'परिचालन प्रभाव विवरण')}
                  className="w-full p-2.5 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-[#DCE6EE] dark:border-[#234B6E]">
                <button
                  type="button"
                  onClick={() => setShowDepModal(false)}
                  className="px-4 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] text-xs font-semibold text-slate-600 dark:text-slate-300"
                >
                  {tr('Cancel', 'रद्द करें')}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-xl bg-[#087E8B] hover:bg-[#066974] text-white text-xs font-semibold"
                >
                  {submitting ? tr('Saving...', 'सहेजा जा रहा है...') : tr('Save CareGraph Dependency', 'CareGraph निर्भरता सहेजें')}
                </button>
              </div>
            </form>
          </CenteredModal>
        </div>
      )}

      {activeTab === 'reference' && (
        <HistoricalContextPanel
          activeState={activeContextState}
          activeDistrict={activeContextDistrict}
          districtContext={districtContext}
          contextLoading={contextLoading}
          cwcResult={cwcResult}
          cwcLoading={cwcLoading}
          onQueryCwc={handleQueryCwc}
          floodsResult={floodsResult}
          floodsLoading={floodsLoading}
          onQueryFloods={handleQueryFloods}
          onExternalFacilitiesLoaded={setExternalFacilities}
        />
      )}

      {activeTab === 'careclock' && !isCitizen && (
        <CareClockWorkspace
          activeIncident={activeIncident}
          records={careClockRecords}
          alerts={careClockAlerts}
          operationalFacilities={operationalFacilities}
          role={role}
          onRefresh={onRefresh}
          onOpenAuthModal={onOpenAuthModal}
          onFormSubmitted={onFormSubmitted}
          onPlanTransport={onPlanTransport}
          onLoadDemo={onLoadDemo}
        />
      )}

      <FacilityImportModal
        open={importOpen}
        activeIncident={activeIncident}
        onClose={() => setImportOpen(false)}
        onImported={onRefresh}
      />
    </div>
  );
};
