export type UserRole =
  | 'citizen'
  | 'hospital_staff'
  | 'hospital_incharge'
  | 'rescue_admin'
  | 'coordinator'
  | 'responder'
  | 'admin';

export type InternalSidebarSection =
  | 'caregraph'
  | 'rescuetrack'
  | 'familylink'
  | 'reports';

export type NavSectionId =
  | 'overview'
  | 'caregraph'
  | 'careclock'
  | 'rescuetrack'
  | 'familylink'
  | 'sources'
  | 'district-map'
  | 'reports';

export type SupportedLanguage = 'en' | 'hi';

export type RegionalLanguageStub = {
  code: string;
  name: string;
  nativeName: string;
  supported: boolean;
  note: string;
};

export type EvidenceStatus =
  | 'Verified'
  | 'Staff verified'
  | 'Official source'
  | 'Source Verified'
  | 'Official-source directory'
  | 'Live feed'
  | 'Reported'
  | 'Estimated'
  | 'Unverified'
  | 'Unknown'
  | 'Not reported'
  | 'Stale'
  | 'Not connected'
  | 'Awaiting credentials'
  | 'Awaiting Staff Entries'
  | 'Error'
  | 'Historical Reference'
  | 'Simulation';

export type FreshnessState =
  | 'live'
  | 'snapshot'
  | 'stale'
  | 'awaiting_credentials'
  | 'awaiting_staff'
  | 'error'
  | 'unavailable'
  | 'not_connected';

export type SupabaseErrorCategory =
  | 'timeout'
  | 'permission_denied'
  | 'not_found'
  | 'missing_config'
  | 'network'
  | 'upstream_error';

export type NetworkHealthMode = 'Online' | 'Weak Connection' | 'Offline' | 'Sync Pending' | 'Synced';

export type AvailabilityStatus = 'available' | 'limited' | 'unavailable' | 'unknown';

export type DisasterType =
  | 'Flood'
  | 'Landslide'
  | 'Earthquake'
  | 'Cyclone'
  | 'Road Accident'
  | 'Fire'
  | 'Medical Emergency'
  | 'Heatwave'
  | 'Drought'
  | 'Industrial Emergency'
  | 'Other';

export type IncidentSeverity = 'Low' | 'Moderate' | 'High' | 'Critical';

export type AssistanceType =
  | 'Medical'
  | 'Ambulance'
  | 'Oxygen'
  | 'Rescue'
  | 'Shelter'
  | 'Evacuation'
  | 'Other';

export interface ResolvedLocationResult {
  locationName: string;
  districtName: string;
  stateName: string;
  lat: number;
  lng: number;
  pincode?: string | null;
  formattedAddress?: string | null;
  source: 'google_geocoding' | 'places_autocomplete' | 'manual_directory' | 'browser_gps';
}

export type RadiusOptionKm = 5 | 10 | 25 | 50;

export interface IncidentContext {
  id: string;
  locationName: string;
  stateName: string;
  districtName: string;
  lat: number;
  lng: number;
  disasterType: DisasterType;
  severity?: IncidentSeverity;
  affectedPeople?: number | null;
  assistanceRequired?: AssistanceType[];
  description?: string | null;
  pincode?: string | null;
  radiusKm: RadiusOptionKm;
  isTraining: boolean;
  trainingScenarioId?: string | null;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateIncidentInput {
  locationName: string;
  stateName: string;
  districtName: string;
  lat: number;
  lng: number;
  disasterType: DisasterType;
  severity?: IncidentSeverity;
  affectedPeople?: number | null;
  assistanceRequired?: AssistanceType[];
  description?: string | null;
  pincode?: string | null;
  radiusKm: RadiusOptionKm;
}

export interface RoleProfile {
  role: UserRole;
  label: string;
  shortLabel: string;
  defaultDisplayName: string;
  organization: string;
  clearanceSummary: string;
  capabilities: string[];
  privacyBoundary: string;
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  actorRole: UserRole;
  actorName: string;
  action: string;
  note?: string;
}

export interface StaffUser {
  id: string;
  fullName: string;
  emailOrPhone: string;
  role: UserRole;
  organization: string;
  hospitalFacilityId?: string | null;
  stateName: string;
  districtName: string;
  status: 'pending' | 'active' | 'disabled';
  createdAt: string;
  approvedByName?: string | null;
  approvedAt?: string | null;
}

export interface AuthSessionState {
  hasInitialAdmin: boolean;
  hasHospitalStaff?: boolean;
  hasRescueAdmin?: boolean;
  authenticatedUser: StaffUser | null;
  activeRole: UserRole;
  sessionExpiresAt: string | null;
  adminOverrideEnvEnabled: boolean;
}

export interface SourceHealthRecord {
  id: string;
  name: string;
  authority: string;
  category: 'national_feed' | 'meteorology_hydrology' | 'satellite_hazard' | 'state_sdma' | 'health_registry';
  baseUrl: string;
  status: FreshnessState;
  evidenceLabel: EvidenceStatus;
  coverageScope: string;
  lastRetrievedAt: string;
  observationTimestamp: string | null;
  recordCount: number;
  attribution: string;
  note: string;
  errorDetail?: string;
  errorCategory?: SupabaseErrorCategory;
  isStale?: boolean;
  lastSuccessAt?: string | null;
  expiredFilteredCount?: number;
  activeAgencyBreakdown?: Record<string, number>;
}

export interface SachetCapAlert {
  identifier: string;
  severity: string;
  severityColor: string;
  severityLevel: string;
  disasterType: string;
  areaDescription: string;
  warningMessage: string;
  alertSource: string;
  effectiveStartTime: string;
  effectiveEndTime: string;
  lat: number | null;
  lng: number | null;
  distanceKmFromIncident: number | null;
  areaCoveredSqKm: string | null;
  sourceName: string;
  sourceUrl: string;
  retrievedAt: string;
  evidenceStatus: EvidenceStatus;
  feedChannel?: string;
}

export interface ImdDistrictWarning {
  id: string;
  stateName: string;
  districtName: string;
  warningColor: 'red' | 'orange' | 'yellow' | 'green' | 'unknown';
  hazardText: string;
  validFrom: string | null;
  validTo: string | null;
  dayIndex: number | null;
  sourceUrl: string;
}

export interface ExternalHazardEvent {
  id: string;
  sourceCode: 'USGS_EARTHQUAKES' | 'NASA_EONET' | 'IMD_WARNINGS' | 'NDMA_SACHET' | string;
  sourceLabel: string;
  hazardType: string;
  title: string;
  description: string;
  severity: string;
  state: string | null;
  district: string | null;
  location: string;
  lat: number | null;
  lng: number | null;
  distanceKmFromIncident: number | null;
  observedAt: string;
  sourceUrl: string | null;
  magnitude?: number | null;
  depthKm?: number | null;
  dataClassification: 'Live' | 'Archived' | 'Official Source';
}

export interface IndiaSourcesPayload {
  retrievedAt: string;
  incidentId: string | null;
  sources: SourceHealthRecord[];
  sachetAlerts: SachetCapAlert[];
  matchedIncidentAlerts: SachetCapAlert[];
  staleSnapshotNotice: string | null;
  imdWarnings?: ImdDistrictWarning[];
  externalHazards?: ExternalHazardEvent[];
}

// Google Places discovery result (ephemeral session view ONLY, separated from verified capacity)
export interface DiscoveredPlaceFacility {
  placeId: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  phoneNumber: string | null;
  businessStatus: string | null;
  isOpenNow: boolean | null;
  facilityKind: 'Hospital' | 'Clinic / Emergency' | 'Blood Bank / Pharmacy';
  distanceKm: number | null;
  googleMapsUri: string | null;
  capacityStatus: 'Unknown — Google Places listing only';
}

// Verified / Staff-Entered / Imported Hospital Directory Entry in SURAKSHA SQLite
export interface OperationalFacility {
  id: string;
  incidentId: string | null;
  name: string;
  facilityType: string;
  stateName: string;
  districtName: string;
  address: string;
  phone: string;
  lat: number;
  lng: number;
  emergencyCapable: boolean | null;
  icuBedsTotal: number | null;
  icuBedsAvailable: number | null;
  ventilatorsAvailable?: number | null;
  dialysisStations: number | null;
  dialysisStatus: AvailabilityStatus;
  oxygenAvailableHours: number | null;
  oxygenStatus: AvailabilityStatus;
  backupPowerHours: number | null;
  operationalStatus: 'operational' | 'constrained' | 'offline' | 'unknown';
  verificationStatus: 'Verified' | 'Reported' | 'Unverified';
  verificationAuthority: string | null;
  sourceNote: string;
  verifiedByName: string | null;
  verifiedAt: string | null;
  updatedAt: string;
  // Optional national directory reference fields (never live readiness)
  directoryTotalBeds?: number | null;
  directorySpecialties?: string | null;
  directoryFacilities?: string | null;
  directorySourceAsOf?: string | null;
  directorySourceFile?: string | null;
}

export type RoadDisruptionVerificationStatus =
  | 'Confirmed blocked'
  | 'Reported blocked'
  | 'Reported — awaiting verification'
  | 'Partially disrupted'
  | 'Under verification'
  | 'Reopened'
  | 'Unknown';

export type RoadDisruptionSeverity = 'blocked' | 'partial' | 'caution';

export type RoadObstructionType =
  | 'Flooding / waterlogging'
  | 'Bridge / culvert washout'
  | 'Landslide / debris'
  | 'Structural collapse'
  | 'Traffic / fallen powerline'
  | 'Other';

export interface RoadDisruption {
  id: string;
  incidentId: string | null;
  roadName: string;
  segmentLabel: string;
  fromLocation?: string;
  toLocation?: string;
  districtName: string;
  stateName: string;
  obstructionType: RoadObstructionType;
  severity?: RoadDisruptionSeverity;
  pathCoords: Array<{ lat: number; lng: number }>;
  alternateRouteLabel?: string | null;
  alternatePathCoords?: Array<{ lat: number; lng: number }>;
  verificationStatus: RoadDisruptionVerificationStatus;
  sourceName: string;
  notes: string;
  evidenceUrl?: string | null;
  photoDataUrl?: string | null;
  reportedByName: string;
  verifiedByName?: string | null;
  isSimulated?: boolean;
  reportedAt: string;
  updatedAt: string;
}

export interface CreateRoadDisruptionInput {
  incidentId?: string | null;
  roadName: string;
  segmentLabel: string;
  fromLocation?: string;
  toLocation?: string;
  districtName: string;
  stateName: string;
  obstructionType: RoadObstructionType;
  severity?: RoadDisruptionSeverity;
  pathCoords: Array<{ lat: number; lng: number }>;
  alternateRouteLabel?: string | null;
  alternatePathCoords?: Array<{ lat: number; lng: number }>;
  verificationStatus?: RoadDisruptionVerificationStatus;
  sourceName?: string;
  notes?: string;
  evidenceUrl?: string | null;
  photoDataUrl?: string | null;
}

export interface FacilityImportRowPreview {
  rowNumber: number;
  name: string;
  facilityType: string;
  stateName: string;
  districtName: string;
  address: string;
  phone: string;
  lat: number | null;
  lng: number | null;
  icuBedsAvailable: number | null;
  dialysisStations: number | null;
  oxygenAvailableHours: number | null;
  backupPowerHours: number | null;
  emergencyCapable: boolean | null;
  validationStatus: 'ready' | 'needs_correction' | 'duplicate' | 'failed';
  issues: string[];
}

export interface FacilityImportPreviewResult {
  fileName: string;
  totalRows: number;
  readyCount: number;
  needsCorrectionCount: number;
  duplicateCount: number;
  failedCount: number;
  rows: FacilityImportRowPreview[];
}

export type FacilityDependencyType =
  | 'oxygen'
  | 'power'
  | 'cold_chain'
  | 'access_corridor'
  | 'water'
  | 'staffing'
  | 'dialysis_consumables';

export interface AuthorisedFacilityDependency {
  id: string;
  incidentId: string | null;
  facilityId: string;
  facilityName: string;
  stateName: string;
  district: string;
  dependencyType: FacilityDependencyType;
  supplierOrAssetName: string;
  reserveHours: number | null;
  corridorName: string;
  status: 'verified_nominal' | 'constrained' | 'disrupted';
  evidenceStatus: 'Verified' | 'Reported';
  notes: string;
  submittedByRole: UserRole;
  submittedByName: string;
  verifiedByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateFacilityDependencyInput {
  incidentId?: string | null;
  facilityId: string;
  facilityName: string;
  stateName: string;
  district: string;
  dependencyType: FacilityDependencyType;
  supplierOrAssetName: string;
  reserveHours: number | null;
  corridorName: string;
  status: 'verified_nominal' | 'constrained' | 'disrupted';
  notes: string;
}

export type CareClockCategory =
  | 'Dialysis'
  | 'Oxygen dependency'
  | 'Insulin / Cold-chain'
  | 'Maternal & prenatal care'
  | 'Post-op / Critical follow-up';

export type CareClockPriority = 'critical' | 'urgent' | 'standard';

export type CareClockStatus =
  | 'due_now'
  | 'due_soon'
  | 'scheduled'
  | 'under_clinical_review'
  | 'completed'
  | 'interrupted';

export interface CareClockRecord {
  id: string;
  incidentId: string | null;
  maskedPatientRef: string;
  facilityId: string;
  facilityName: string;
  stateName: string;
  district: string;
  careCategory: CareClockCategory;
  priority: CareClockPriority;
  dueAt: string;
  status: CareClockStatus;
  supplyDependency: string;
  clinicianNotes: string;
  assignedClinician: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
  auditHistory: AuditEntry[];
}

export interface CreateCareClockRecordInput {
  incidentId?: string | null;
  maskedPatientRef: string;
  facilityId: string;
  facilityName: string;
  stateName: string;
  district: string;
  careCategory: CareClockCategory;
  priority: CareClockPriority;
  dueAt: string;
  supplyDependency: string;
  clinicianNotes: string;
  assignedClinician: string;
}

export interface CareClockAlert {
  id: string;
  recordId: string;
  maskedPatientRef: string;
  facilityId: string;
  facilityName: string;
  careCategory: CareClockCategory;
  severity: 'critical' | 'high' | 'warning';
  urgencyBand: 'RED' | 'ORANGE' | 'YELLOW' | 'GREY';
  isOverdue: boolean;
  hoursRemaining: number;
  dueAt: string;
  triggerReasons: string[];
  linkedDependencyIssue: string | null;
  linkedRoadRisk: string | null;
  recommendedAction: string;
  evidenceStatus: EvidenceStatus;
}

export type RescueResourceCategory = 'ambulance' | 'medical_vehicle' | 'oxygen_unit' | 'medical_supply';

export type RescueUnitStatus =
  | 'available'
  | 'assigned'
  | 'dispatched'
  | 'en_route'
  | 'on_scene'
  | 'completed'
  | 'unavailable';

export type OxygenUnitStatus = 'available' | 'reserved' | 'in_transit' | 'delivered' | 'unknown';

export interface RescueUnit {
  id: string;
  incidentId: string | null;
  callSign: string;
  resourceCategory: RescueResourceCategory;
  unitType: '108 Ambulance' | 'Oxygen Logistics' | 'Mobile Medical Team' | 'NDRF / SDRF Boat' | 'Blood / Cold-Chain Courier';
  baseDistrict: string;
  stateName: string;
  status: RescueUnitStatus;
  oxygenUnitStatus?: OxygenUnitStatus;
  gpsSharingAuthorised: boolean;
  lastLat: number | null;
  lastLng: number | null;
  lastLocationAt: string | null;
  registeredByName: string;
  updatedAt: string;
}

export interface CreateRescueUnitInput {
  incidentId?: string | null;
  callSign: string;
  resourceCategory?: RescueResourceCategory;
  unitType: RescueUnit['unitType'];
  baseDistrict: string;
  stateName: string;
  oxygenUnitStatus?: OxygenUnitStatus;
  lastLat?: number | null;
  lastLng?: number | null;
  gpsSharingAuthorised?: boolean;
}

export type RequestStatus =
  | 'submitted'
  | 'verified'
  | 'rejected'
  | 'unit_assigned'
  | 'dispatched'
  | 'en_route'
  | 'on_scene'
  | 'completed';

export type UrgencyLevel = 'critical' | 'high' | 'moderate';

export type RescueCategory =
  | 'Medical emergency'
  | 'Trapped / evacuation'
  | 'Oxygen / dialysis urgent'
  | 'Medicine / maternal care'
  | 'Food / water / shelter';

export interface RescueRequest {
  id: string;
  incidentId: string | null;
  clientTempId?: string | null;
  referenceCode: string;
  citizenAlias: string;
  contactPhoneMasked?: string;
  category: RescueCategory;
  peopleCount: number;
  stateName: string;
  district: string;
  zoneName: string;
  lat: number | null;
  lng: number | null;
  locationSource: 'browser_gps' | 'manual_map_pin' | 'zone_text_only';
  urgency: UrgencyLevel;
  status: RequestStatus;
  rejectionReason?: string | null;
  assignedUnitId?: string | null;
  targetFacilityId?: string | null;
  targetFacilityName?: string | null;
  clinicalSummaryPublic: string;
  clinicalDetailStaff: string;
  photoDataUrl?: string | null;
  possibleDuplicateOf?: string | null;
  spamFlags?: string[];
  responderLastLat: number | null;
  responderLastLng: number | null;
  responderLocationAt: string | null;
  escalatedAt?: string | null;
  escalationCount?: number;
  escalationNote?: string | null;
  escalationDeadlineAt?: string | null;
  createdAtClient?: string | null;
  createdAt: string;
  updatedAt: string;
  auditHistory: AuditEntry[];
}

export interface CreateRescueRequestInput {
  incidentId?: string | null;
  clientTempId?: string;
  createdAtClient?: string;
  citizenAlias: string;
  contactPhone?: string;
  category: RescueCategory;
  peopleCount: number;
  stateName: string;
  district: string;
  zoneName: string;
  urgency: UrgencyLevel;
  clinicalNote: string;
  lat: number | null;
  lng: number | null;
  locationSource: 'browser_gps' | 'manual_map_pin' | 'zone_text_only';
  photoDataUrl?: string | null;
}

export type FamilyLinkStatus =
  | 'submitted'
  | 'under_review'
  | 'candidate_matched'
  | 'human_verification_pending'
  | 'verified_match'
  | 'family_notified'
  | 'reunified'
  | 'closed';

export type AgeBand =
  | 'Child (0-12)'
  | 'Youth (13-17)'
  | 'Adult (18-59)'
  | 'Older Adult (60+)'
  | 'Unknown';

export interface FamilyLinkCase {
  id: string;
  incidentId: string | null;
  clientTempId?: string | null;
  trackingCode: string;
  caseType: 'missing_person' | 'rescued_person' | 'i_am_safe';
  maskedSubjectRef: string;
  ageBand: AgeBand;
  nonSensitiveDescriptors: string;
  stateName: string;
  district: string;
  lastKnownLocation: string;
  lastKnownTime: string;
  consentLat?: number | null;
  consentLng?: number | null;
  photoDataUrl?: string | null;
  shelterOrFacilityName?: string | null;
  status: FamilyLinkStatus;
  linkedCandidateCaseId?: string | null;
  candidateMatchNote?: string | null;
  humanVerifiedBy?: string | null;
  humanVerifiedAt?: string | null;
  consentForNotification: boolean;
  notificationSentAt?: string | null;
  registeredByRole: UserRole;
  registeredByName: string;
  createdAtClient?: string | null;
  createdAt: string;
  updatedAt: string;
  auditHistory: AuditEntry[];
}

export interface CreateFamilyLinkCaseInput {
  incidentId?: string | null;
  clientTempId?: string;
  createdAtClient?: string;
  caseType: 'missing_person' | 'rescued_person' | 'i_am_safe';
  maskedSubjectRef: string;
  ageBand: AgeBand;
  nonSensitiveDescriptors: string;
  stateName: string;
  district: string;
  lastKnownLocation: string;
  lastKnownTime: string;
  consentLat?: number | null;
  consentLng?: number | null;
  photoDataUrl?: string | null;
  shelterOrFacilityName?: string;
  consentForNotification: boolean;
}

export interface FamilyLinkCandidateSuggestion {
  missingCaseId: string;
  rescuedCaseId: string;
  missingTrackingCode: string;
  rescuedTrackingCode: string;
  matchReasons: string[];
  disclaimer: string;
}

export type Top10ActionState = 'open' | 'acknowledged' | 'assigned' | 'escalated' | 'closed';

export interface Top10PriorityItem {
  id: string;
  rank: number;
  entityType:
    | 'rescue_request'
    | 'careclock_alert'
    | 'facility_dependency'
    | 'road_disruption'
    | 'familylink_case'
    | 'sachet_alert';
  entityId: string;
  title: string;
  locationLabel: string;
  score: number;
  urgency: 'critical' | 'high' | 'moderate';
  reasons: string[];
  sourceLabel: string;
  responsibleTeam: string;
  recommendedAction:
    | 'dispatch_rescue'
    | 'open_careclock'
    | 'verify_facility'
    | 'inspect_road'
    | 'verify_family'
    | 'review_alert';
  actionLabel: string;
  actionState: Top10ActionState;
  assignedTeam?: string | null;
  escalationNote?: string | null;
  acknowledgedBy?: string | null;
  acknowledgedAt?: string | null;
  timestamp: string;
}

export interface UnitRecommendation {
  careClockRecordId: string;
  maskedPatientRef: string;
  careCategory: CareClockCategory;
  currentFacilityId: string;
  currentFacilityName: string;
  facilityRiskSummary: string;
  roadRisks: string[];
  suggestedHospital: {
    id: string;
    name: string;
    districtName: string;
    distanceKm: number;
    oxygenStatus: AvailabilityStatus;
    dialysisStatus: AvailabilityStatus;
    verificationStatus: OperationalFacility['verificationStatus'];
    reason: string;
    lat: number;
    lng: number;
  } | null;
  recommendedUnit: {
    id: string;
    callSign: string;
    unitType: RescueUnit['unitType'];
    resourceCategory: RescueResourceCategory;
    distanceKm: number | null;
    etaMinutesEstimated: number | null;
    gpsFreshness: 'live' | 'stale' | 'unavailable';
    explanation: string;
  } | null;
  alternateUnits: Array<{
    id: string;
    callSign: string;
    unitType: RescueUnit['unitType'];
    distanceKm: number | null;
    gpsFreshness: 'live' | 'stale' | 'unavailable';
  }>;
  requiresCoordinatorConfirmation: true;
  warnings: string[];
}

export interface PrefilledTransportPlan {
  careClockRecordId: string;
  maskedPatientRef: string;
  careCategory: CareClockCategory;
  dueAt: string | null;
  originFacilityId: string;
  originFacilityName: string;
  originCoords?: { lat: number; lng: number } | null;
  targetHospitalId: string | null;
  targetHospitalName: string | null;
  targetCoords?: { lat: number; lng: number } | null;
  recommendedUnit: UnitRecommendation['recommendedUnit'];
  facilityRiskSummary: string;
  roadRisks: string[];
  alternateRouteDisclaimer: string;
}

export interface NotificationChannelStatus {
  smsConfigured: boolean;
  whatsappConfigured: boolean;
  providerLabel: string;
  statusText: string;
  recentLogs: Array<{
    id: string;
    channel: 'sms' | 'whatsapp';
    recipientMasked: string;
    templateType: string;
    status: 'sent' | 'not_connected' | 'failed';
    messagePreview: string;
    createdAt: string;
  }>;
}

export interface TrainingScenario {
  id: string;
  title: string;
  disasterType: DisasterType;
  locationName: string;
  stateName: string;
  districtName: string;
  lat: number;
  lng: number;
  radiusKm: RadiusOptionKm;
  summary: string;
  isFeaturedDemo?: boolean;
}

export interface HandoverReportData {
  generatedAt: string;
  generatedByName: string;
  generatedByRole: UserRole;
  isTraining: boolean;
  incident: IncidentContext | null;
  activeSachetAlertsCount: number;
  roadDisruptionsCount: number;
  topRisks: Top10PriorityItem[];
  careClockSummary: {
    dueNow: number;
    dueSoon: number;
    interrupted: number;
    completed: number;
  };
  facilitySummary: {
    totalOperationalTracked: number;
    constrainedOrOffline: number;
    unverifiedImported: number;
  };
  rescueSummary: {
    openRequests: number;
    dispatchedOrEnRoute: number;
    completed: number;
    availableUnits: number;
  };
  familyLinkSummary: {
    openCases: number;
    pendingHumanVerification: number;
    reunified: number;
  };
  unverifiedOrMissingDataWarnings: string[];
  immediateNextShiftActions: string[];
}

export interface BackendHealthStatus {
  online: boolean;
  databaseEngine: string;
  uptimeSeconds: number;
  timestamp: string;
  hasInitialAdmin: boolean;
  smsConfigured: boolean;
  whatsappConfigured: boolean;
  trainingModeSupported: boolean;
}

// ---------- Supabase Curated Reference Datasets (Read-Only) ----------

export interface DailyHospitalCapacityRecord {
  id: number;
  reportDate: string;
  hospitalName: string;
  departmentOrUnit: string | null;
  bedCategory: string | null;
  totalBeds: number | null;
  occupiedBeds: number | null;
  vacantBeds: number | null;
  totalAsReported: number | null;
  occupiedAsReported: number | null;
  vacantAsReported: number | null;
  sourceFile: string | null;
  sourceNote: string | null;
  importedAt: string;
}

export interface CwcTelemetryObservation {
  sourceFile: string | null;
  recordType: string | null;
  station: string;
  agency: string | null;
  state: string;
  district: string;
  tehsil: string | null;
  block: string | null;
  river: string | null;
  basin: string | null;
  latitude: number | null;
  longitude: number | null;
  rlOfZeroGauge: number | null;
  meanSeaLevel: number | null;
  observedAt: string;
  rainfallMm: number | null;
  riverWaterLevelM: number | null;
  dischargeValue: number | null;
  dischargeUnit: string | null;
  verificationStatus: string | null;
  importedAt: string;
}

export interface CwcStationSummary {
  station: string;
  state: string;
  district: string;
  river: string | null;
  basin: string | null;
  latitude: number | null;
  longitude: number | null;
  latestObservedAt: string;
  latestRecordType: string | null;
  latestWaterLevelM: number | null;
  latestRainfallMm: number | null;
  observationCountInSample: number;
  verificationStatus: string | null;
}

export interface CwcTelemetryQueryResult {
  connected: boolean;
  error?: string;
  disclaimer: string;
  stateFilter: string | null;
  districtFilter: string | null;
  totalMatchingRows: number | null;
  limit: number;
  offset: number;
  observations: CwcTelemetryObservation[];
  stationSummaries: CwcStationSummary[];
  retrievedAt: string;
}

export interface HistoricalFloodEvent {
  uei: string;
  startDate: string | null;
  endDate: string | null;
  durationDays: number | null;
  mainCause: string | null;
  location: string | null;
  districts: string | null;
  state: string | null;
  latitude: number | null;
  longitude: number | null;
  severity: string | null;
  areaAffected: string | null;
  humanFatality: number | null;
  humanInjured: number | null;
  humanDisplaced: number | null;
  animalFatality: number | null;
  descriptionCasualties: string | null;
  extentOfDamage: string | null;
  eventSource: string | null;
  eventSourceId: string | null;
  sourceDataset: string | null;
  coverageNote: string | null;
}

export interface HistoricalFloodsResult {
  connected: boolean;
  error?: string;
  errorCategory?: SupabaseErrorCategory;
  isStale?: boolean;
  lastSuccessAt?: string | null;
  disclaimer: string;
  totalMatchingRows: number | null;
  limit: number;
  offset: number;
  events: HistoricalFloodEvent[];
  summary: {
    eventsInPage: number;
    maxDurationDays: number | null;
    totalFatalitiesReported: number | null;
    totalDisplacedReported: number | null;
  };
  retrievedAt: string;
}

export interface DistrictBoundaryRecord {
  districtCode: string | null;
  stateCode: string | null;
  districtName: string;
  stateName: string;
  sourceAgency: string | null;
  datasetName: string | null;
  geometryGeojson: unknown | null;
  verificationStatus: string | null;
  sourceSnapshotDate: string | null;
  importedAt: string;
}

export interface DistrictClimateRiskRecord {
  district: string;
  stateUt: string;
  riskLabel: string;
  sourceId: string | null;
  studyReferencePeriod: string | null;
  sourceUrl: string | null;
}

export interface DistrictFloodImpactRecord {
  districtName: string;
  humanFatality: number | null;
  humanInjured: number | null;
  population: number | null;
  meanFloodDuration: number | null;
  sourceDataset: string | null;
}

export interface DistrictFloodSeverityRecord {
  districtName: string;
  stateName: string;
  dfsi: number | null;
  sourceDataset: string | null;
  verificationStatus: string | null;
  importedAt: string;
}

export interface DistrictFloodedAreaRecord {
  districtName: string;
  percentFloodedArea: number | null;
  permanentWater: number | null;
  correctedPercentFloodedArea: number | null;
  sourceDataset: string | null;
}

export interface DistrictHealthInfraRecord {
  district: string;
  stateUt: string;
  subCentresRural: number | null;
  subCentresUrban: number | null;
  phcsRural: number | null;
  phcsUrban: number | null;
  chcsRural: number | null;
  chcsUrban: number | null;
  subDivisionalHospitals: number | null;
  standaloneDistrictHospitals: number | null;
  medicalCollegesTotal: number | null;
  standaloneMedicalColleges: number | null;
  medicalCollegesFunctioningAsDh: number | null;
  asOfDate: string | null;
  verificationStatus: string | null;
  sourceId: string | null;
  sourceUrl: string | null;
}

export interface NhmAmbulanceStateRecord {
  stateUt: string;
  alsAmbulances: number | null;
  blsAmbulances: number | null;
  patientTransportVehicles: number | null;
  boatAmbulances: number | null;
  bikeAmbulances: number | null;
  otherVehicles: number | null;
  totalNhmAmbulanceUnits: number | null;
  asOfDate: string | null;
  reportingScope: string | null;
  verificationStatus: string | null;
  liveAvailability: string | null;
  districtBreakdown: string | null;
  sourceTitle: string | null;
  sourceUrl: string | null;
  sourcePublishedDate: string | null;
  sourceId: string | null;
}

export interface DistrictReferenceContextPayload {
  connected: boolean;
  error?: string;
  stateName: string | null;
  districtName: string | null;
  retrievedAt: string;
  climateRisk: DistrictClimateRiskRecord | null;
  floodImpact: DistrictFloodImpactRecord | null;
  floodSeverityIndex: DistrictFloodSeverityRecord | null;
  floodedArea: DistrictFloodedAreaRecord | null;
  healthInfrastructure: DistrictHealthInfraRecord | null;
  boundary: DistrictBoundaryRecord | null;
  nhmAmbulanceState: NhmAmbulanceStateRecord | null;
}

export interface SupabaseDatasetStatus {
  table: string;
  label: string;
  connected: boolean;
  rowCount: number | null;
  evidenceLabel: EvidenceStatus;
  modules: string[];
  note: string;
  error?: string;
  errorCategory?: SupabaseErrorCategory;
  isStale?: boolean;
  lastSuccessAt?: string | null;
  latencyMs?: number;
  connectionMode?: string | null;
  agencyName?: string | null;
  dataClassification?: string | null;
  limitations?: string | null;
  lastSuccessfulImport?: string | null;
}

export interface SupabaseReferenceStatusPayload {
  connected: boolean;
  configured: boolean;
  retrievedAt: string;
  isStale?: boolean;
  connectedCount?: number;
  totalCount?: number;
  datasets: SupabaseDatasetStatus[];
}

export interface ExternalHealthFacilityPoint {
  sourceCode: string;
  externalId: string;
  facilityName: string;
  facilityType: string | null;
  state: string;
  district: string;
  address: string | null;
  locality: string | null;
  pincode: string | null;
  latitude: number | null;
  longitude: number | null;
  sourceUrl: string | null;
  sourceSnapshotDate: string | null;
  verificationStatus: string | null;
}

export interface ExternalHealthFacilityQueryResult {
  connected: boolean;
  error?: string;
  errorCategory?: SupabaseErrorCategory;
  isStale?: boolean;
  lastSuccessAt?: string | null;
  disclaimer: string;
  stateFilter: string | null;
  districtFilter: string | null;
  facilityTypeFilter: string | null;
  totalMatchingRows: number | null;
  limit: number;
  offset: number;
  records: ExternalHealthFacilityPoint[];
  retrievedAt: string;
}

export interface DisasterSourceRegistryEntry {
  sourceCode: string;
  agencyName: string;
  sourceName: string;
  sourceCategory: string;
  officialSourceUrl: string | null;
  connectionMode: string;
  dataClassification: string;
  isEnabled: boolean;
  lastSuccessfulImport: string | null;
  recordCount: number;
  limitations: string | null;
  updatedAt: string;
}

export interface DisasterSourceRegistryResult {
  connected: boolean;
  error?: string;
  entries: DisasterSourceRegistryEntry[];
  retrievedAt: string;
}

export interface DisasterAlertArchiveRecord {
  id: number | string;
  sourceCode: string;
  externalAlertId: string;
  alertTitle: string;
  alertDescription: string | null;
  hazardType: string | null;
  severity: string | null;
  state: string | null;
  district: string | null;
  location: string | null;
  latitude: number | null;
  longitude: number | null;
  issuedAt: string | null;
  expiresAt: string | null;
  sourceUrl: string | null;
  verificationStatus: string | null;
  importedAt: string;
}

export interface DisasterAlertArchiveResult {
  connected: boolean;
  error?: string;
  errorCategory?: SupabaseErrorCategory;
  isStale?: boolean;
  lastSuccessAt?: string | null;
  disclaimer: string;
  totalMatchingRows: number | null;
  limit: number;
  offset: number;
  records: DisasterAlertArchiveRecord[];
  retrievedAt: string;
}

export interface LiveHazardObservationRecord {
  id: number | string;
  sourceCode: string;
  externalId: string;
  hazardType: string | null;
  title: string;
  description: string | null;
  severity: string | null;
  state: string | null;
  district: string | null;
  location: string | null;
  latitude: number | null;
  longitude: number | null;
  observedAt: string | null;
  sourceUrl: string | null;
  dataClassification: string | null;
  sourceVerification: string | null;
  fetchedAt: string | null;
}

export interface LiveHazardObservationResult {
  connected: boolean;
  error?: string;
  errorCategory?: SupabaseErrorCategory;
  isStale?: boolean;
  lastSuccessAt?: string | null;
  disclaimer: string;
  totalMatchingRows: number | null;
  limit: number;
  offset: number;
  records: LiveHazardObservationRecord[];
  retrievedAt: string;
}

// ---------- Open-Meteo Weather Integration ----------

export interface WeatherCurrentData {
  time: string;
  temperatureC: number | null;
  apparentTemperatureC: number | null;
  relativeHumidityPct: number | null;
  precipitationMm: number | null;
  weatherCode: number | null;
  weatherSummary: string;
  windSpeedKmh: number | null;
  windDirectionDeg: number | null;
}

export interface WeatherDailyForecast {
  date: string;
  weatherCode: number | null;
  weatherSummary: string;
  tempMaxC: number | null;
  tempMinC: number | null;
  precipitationSumMm: number | null;
  precipitationProbabilityMaxPct: number | null;
  windSpeedMaxKmh: number | null;
  sunrise: string | null;
  sunset: string | null;
}

export interface WeatherHourlyPoint {
  time: string;
  temperatureC: number | null;
  precipitationProbabilityPct: number | null;
  precipitationMm: number | null;
  windSpeedKmh: number | null;
  relativeHumidityPct: number | null;
}

export interface WeatherForecastPayload {
  connected: boolean;
  error?: string;
  source: 'Open-Meteo';
  attribution: 'Weather data by Open-Meteo';
  attributionUrl: 'https://open-meteo.com/';
  disclaimer: string;
  locationLabel: string;
  latitude: number;
  longitude: number;
  timezone: string;
  retrievedAt: string;
  current: WeatherCurrentData | null;
  daily: WeatherDailyForecast[];
  hourly: WeatherHourlyPoint[];
}

export interface LiveHazardsBundle {
  retrievedAt: string;
  sachetAlerts: SachetCapAlert[];
  matchedIncidentAlerts: SachetCapAlert[];
  externalHazards: ExternalHazardEvent[];
  imdWarnings: ImdDistrictWarning[];
  archivedAlerts: DisasterAlertArchiveRecord[];
  supabaseLiveObservations: LiveHazardObservationRecord[];
}

// ---------- Server-Side Facility Directory, Capacity & Map Clustering ----------

export interface FacilityCapacitySummary {
  reportDate: string;
  hospitalName: string;
  sourceFile: string | null;
  sourceNote: string | null;
  unitsCount: number;
  totalBeds: number | null;
  occupiedBeds: number | null;
  vacantBeds: number | null;
  icuBedsTotal: number | null;
  icuBedsOccupied: number | null;
  icuBedsVacant: number | null;
  oxygenBedsTotal: number | null;
  isHistoricalSnapshot: true;
}

export interface ServerFacilityRecord {
  id: string;
  sourceKey: 'hospital_directory' | 'esri_external';
  name: string;
  facilityType: string;
  category: 'hospital' | 'clinic_emergency' | 'blood_pharmacy';
  ownership: 'government' | 'private' | 'other';
  stateName: string;
  districtName: string;
  subdistrict: string | null;
  address: string | null;
  locality: string | null;
  pincode: string | null;
  lat: number | null;
  lng: number | null;
  hasValidCoords: boolean;
  distanceKm?: number | null;
  phone: string;
  telephone: string | null;
  mobileNumber: string | null;
  emergencyNumber: string | null;
  ambulancePhone: string | null;
  bloodbankPhone: string | null;
  helpline: string | null;
  primaryEmail: string | null;
  secondaryEmail: string | null;
  website: string | null;
  specialties: string | null;
  facilities: string | null;
  medicineSystem: string | null;
  accreditation: string | null;
  registrationNumber: string | null;
  emergencyServices: string | null;
  directoryTotalBeds: number | null;
  sourceFile: string | null;
  sourceAsOf: string | null;
  sourceUrl: string | null;
  verificationStatus: string | null;
  importedAt: string | null;
  capacitySummary: FacilityCapacitySummary | null;
}

export interface PaginatedFacilitiesResult {
  connected: boolean;
  error?: string;
  errorCategory?: SupabaseErrorCategory;
  isStale?: boolean;
  lastSuccessAt?: string | null;
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  items: ServerFacilityRecord[];
  kpis: {
    totalMatching: number;
    withCoordsCount: number | null;
    withContactCount: number | null;
    withBedsCount: number;
  };
  retrievedAt: string;
}

export interface FacilityMapPoint {
  id: string;
  sourceKey: 'operational' | 'hospital_directory' | 'esri_external';
  name: string;
  facilityType: string;
  category: 'hospital' | 'clinic_emergency' | 'blood_pharmacy';
  stateName: string;
  districtName: string;
  lat: number;
  lng: number;
  distanceKm?: number | null;
  address: string;
  phone: string;
  hasCapacityReport: boolean;
  capacityReportDate?: string | null;
  totalBedsReported?: number | null;
  vacantBedsReported?: number | null;
  sourceLabel: string;
  sourceUrl?: string | null;
  verificationStatus?: string;
  oxygenStatus?: AvailabilityStatus;
  dialysisStatus?: AvailabilityStatus;
  icuBedsAvailable?: number | null;
}

export interface FacilityMapPointsResult {
  connected: boolean;
  error?: string;
  errorCategory?: SupabaseErrorCategory;
  sourceTableUsed: string;
  totalInBoundsApprox: number | null;
  points: FacilityMapPoint[];
  retrievedAt: string;
}

export interface StateCapacityBaselineRecord {
  stateUt: string;
  referenceDate: string | null;
  sourceScope: string | null;
  icuHduBeds: number | null;
  oxygenBeds: number | null;
  paediatricIcuHduBeds: number | null;
  ventilators: number | null;
  sourceTitle: string | null;
  sourceUrl: string | null;
}

export interface StateCapacityBaselineResult {
  connected: boolean;
  permissionDenied?: boolean;
  hint?: string;
  error?: string;
  referenceLabel: string;
  disclaimer: string;
  records: StateCapacityBaselineRecord[];
  retrievedAt: string;
}

export interface HospitalDetailResult {
  connected: boolean;
  error?: string;
  errorCategory?: SupabaseErrorCategory;
  facility: ServerFacilityRecord | null;
  capacityUnits: DailyHospitalCapacityRecord[];
  importedRowDetails: Record<string, unknown> | null;
  importedRowPermissionDenied?: boolean;
  disclaimer: string;
  retrievedAt: string;
}

// ---------- Incident Situation Report (Report Summary Redesign) ----------

export interface SupabaseLiveWeatherRow {
  id: number | string;
  sourceCode: string;
  locationCode: string | null;
  locationName: string;
  state: string | null;
  district: string | null;
  latitude: number | null;
  longitude: number | null;
  forecastDate: string;
  temperatureMaxC: number | null;
  temperatureMinC: number | null;
  precipitationSumMm: number | null;
  precipitationProbabilityMaxPct: number | null;
  windSpeedMaxKmh: number | null;
  weatherCode: number | null;
  fetchedAt: string | null;
  sourceUrl: string | null;
  dataClassification: string | null;
}

export interface SituationCwcStationTrend {
  station: string;
  river: string | null;
  basin: string | null;
  district: string;
  state: string;
  lat: number | null;
  lng: number | null;
  latestObservedAt: string;
  latestWaterLevelM: number | null;
  previousWaterLevelM: number | null;
  waterLevelDeltaM: number | null;
  trend: 'rising' | 'falling' | 'steady' | 'insufficient_data';
  latestRainfallMm: number | null;
  observationCount: number;
}

export interface SituationEarthquakeItem {
  id: string;
  title: string;
  epicentre: string;
  magnitude: number | null;
  depthKm: number | null;
  lat: number | null;
  lng: number | null;
  distanceKm: number | null;
  observedAt: string;
  severity: string;
  sourceLabel: string;
  sourceUrl: string | null;
  classification: 'Live Official Observation' | 'Synced Hazard Feed';
}

export interface SituationRescueItem {
  id: string;
  referenceCode: string;
  category: RescueCategory;
  urgency: UrgencyLevel;
  status: RequestStatus;
  peopleCount: number;
  zoneName: string;
  district: string;
  stateName: string;
  lat: number | null;
  lng: number | null;
  submittedAt: string;
  updatedAt: string;
  assignedUnitId: string | null;
  assignedUnitCallSign: string | null;
  assignedUnitType: string | null;
  targetFacilityName: string | null;
  unitGpsAuthorised: boolean;
  unitLastLat: number | null;
  unitLastLng: number | null;
  unitLastLocationAt: string | null;
  milestoneStep: 1 | 2 | 3 | 4 | 5;
  arrivalLabel: 'Arrived' | 'En Route / In Progress' | 'Assigned — Not Yet En Route' | 'Awaiting Assignment' | 'Rejected / Closed';
  timeline: Array<{
    step: 1 | 2 | 3 | 4 | 5;
    label: 'Request Received' | 'Unit Assigned' | 'En Route' | 'Arrived' | 'Completed';
    reached: boolean;
    current: boolean;
    timestamp: string | null;
  }>;
}

export type FamilyWelfareUiStage =
  | 'Received'
  | 'Awaiting response'
  | 'Match found'
  | 'Contact established'
  | 'Resolved';

export interface SituationFamilyItem {
  id: string;
  trackingCode: string;
  requestType: 'I Am Safe' | 'Find Family' | 'Rescued / Welfare Intake' | 'Medical / Family Support';
  locationLabel: string;
  district: string;
  stateName: string;
  submittedAt: string;
  updatedAt: string;
  rawStatus: FamilyLinkStatus | RequestStatus;
  stage: FamilyWelfareUiStage;
  matchFound: boolean;
  contactEstablished: boolean;
  resolved: boolean;
  reunifiedConfirmed: boolean;
  humanVerifiedAt: string | null;
}

export interface SituationReportPayload {
  generatedAt: string;
  dateRange: 'all' | '24h' | '7d';
  scope: {
    incidentId: string | null;
    locationLabel: string;
    stateName: string | null;
    districtName: string | null;
    lat: number | null;
    lng: number | null;
    radiusKm: number | null;
    createdAt: string | null;
    severity: string | null;
    isTraining: boolean;
    disasterType: string | null;
  };
  isStaffView: boolean;
  availableIncidents: Array<{
    id: string;
    label: string;
    stateName: string;
    districtName: string;
    disasterType: string;
    isTraining: boolean;
  }>;
  kpis: {
    roadDisruptions: {
      total: number;
      confirmed: number;
      partial: number;
      cleared: number;
      reportedUnverified: number;
    };
    rescueProgress: {
      total: number;
      submitted: number;
      assigned: number;
      enRoute: number;
      arrived: number;
      completed: number;
      restrictedForCitizen: boolean;
    };
    familyLink: {
      total: number;
      iAmSafe: number;
      findFamily: number;
      assistanceRequests: number;
      confirmedSafe: number;
      received: number;
      awaiting: number;
      matched: number;
      contacted: number;
      resolved: number;
      restrictedForCitizen: boolean;
    };
    activeOfficialHazards: {
      total: number;
      sachetMatched: number;
      imdWarnings: number;
      recentEarthquakes: number;
    };
  };
  roadImpact: {
    disruptions: RoadDisruption[];
    nearbyHospitals: FacilityMapPoint[];
    supabaseRoadReportsPermissionDenied: boolean;
    districtBoundaryGeojson: unknown | null;
    showFloodZoneOverlay: boolean;
    hazardMapMarkers: Array<{
      id: string;
      label: string;
      kind: 'sachet_flood' | 'cwc_station' | 'hazard_obs';
      severity: string;
      lat: number;
      lng: number;
      detail: string;
      observedAt: string | null;
    }>;
  };
  rescueOperations: {
    restrictedForCitizen: boolean;
    requests: SituationRescueItem[];
    activeGpsUnits: RescueUnit[];
  };
  hazardOutlook: {
    flood: {
      officialWarnings: SachetCapAlert[];
      imdWarnings: ImdDistrictWarning[];
      archivedOfficialAdvisories: DisasterAlertArchiveRecord[];
      liveHydroObservations: LiveHazardObservationRecord[];
      weatherForecast: WeatherForecastPayload | null;
      supabaseWeatherRows: SupabaseLiveWeatherRow[];
      cwcStationTrends: SituationCwcStationTrend[];
      affectedDistricts: string[];
      historicalDfsi: number | null;
      climateRiskLabel: string | null;
      riskStatus: {
        label: string;
        basis: 'Official Warning' | 'Official Forecast' | 'Calculated Baseline Index' | 'Insufficient Data';
        explanation: string;
      };
      forecastValidityWindow: string | null;
    };
    earthquake: {
      recentEvents: SituationEarthquakeItem[];
      officialSeismicAlerts: SachetCapAlert[];
      historicalSeismicNote: string;
      predictionDisclaimer: string;
    };
  };
  familyWelfare: {
    restrictedForCitizen: boolean;
    cases: SituationFamilyItem[];
  };
  brief: {
    currentSituation: string;
    confirmedRoadDisruptions: string;
    rescueProgressSummary: string;
    pendingEmergencyRequests: string;
    familyRequestsAwaiting: string;
    activeHazardWarnings: string;
    recommendedPriorities: string[];
  };
}

// ---------- Rescue Admin Unified Command Center ----------

export interface CommandCenterOverviewPayload {
  generatedAt: string;
  regionScope: {
    stateName: string;
    districtName: string;
    isNationalScope: boolean;
  };
  roadDisruptions: RoadDisruption[];
  supabaseRoadReportsPermissionDenied: boolean;
  rescueRequests: RescueRequest[];
  rescueUnits: RescueUnit[];
  nearbyHospitals: OperationalFacility[];
}

export interface RoadAwareAssistancePayload {
  request: RescueRequest;
  regionScope: {
    stateName: string;
    districtName: string;
    isNationalScope: boolean;
  };
  nearbyBlockages: Array<{
    disruption: RoadDisruption;
    distanceKm: number | null;
    severityStatus: 'confirmed_blocked' | 'partial_caution' | 'cleared' | 'reported_unverified';
    hasVerifiedAlternateRoute: boolean;
  }>;
  verifiedAlternateRoutes: Array<{
    disruptionId: string;
    roadName: string;
    alternateRouteLabel: string;
    alternatePathCoords: Array<{ lat: number; lng: number }>;
    verifiedByName: string;
    updatedAt: string;
  }>;
  routeVerificationAvailable: boolean;
  routeSafetyNotice: string;
  candidateUnits: Array<{
    unit: RescueUnit;
    distanceKm: number | null;
    gpsFreshness: 'live' | 'stale' | 'unavailable';
    warningNote: string | null;
  }>;
  candidateHospitals: Array<{
    facility: OperationalFacility;
    distanceKm: number | null;
  }>;
}

export interface HospitalIncomingReferral {
  requestId: string;
  referenceCode: string;
  incidentId: string | null;
  category: RescueCategory;
  urgency: UrgencyLevel;
  status: RequestStatus;
  zoneName: string;
  district: string;
  stateName: string;
  peopleCount: number;
  targetFacilityId: string | null;
  targetFacilityName: string | null;
  createdAt: string;
  updatedAt: string;
  acknowledged: boolean;
  acknowledgedAt: string | null;
  acknowledgedByName: string | null;
  linkedCareClockId: string | null;
}

export interface HospitalDirectoryCardItem {
  id: string;
  name: string;
  hospitalType: string | null;
  districtName: string;
  stateName: string;
  address: string | null;
  phone: string | null;
  distanceKm: number | null;
  facilities: string | null;
  specialties: string | null;
  verificationStatus: string | null;
  sourceLabel: string | null;
  isAssignedHospital: boolean;
}

export interface HospitalOverviewPayload {
  generatedAt: string;
  hospital: {
    facilityId: string | null;
    name: string;
    stateName: string;
    districtName: string;
    hospitalType: string | null;
    ownership: string | null;
    address: string | null;
    pincode: string | null;
    phone: string | null;
    totalBeds: number | null;
    occupiedBeds: number | null;
    vacantBeds: number | null;
    icuBedsTotal: number | null;
    icuBedsAvailable: number | null;
    ventilatorsAvailable?: number | null;
    oxygenStatus: AvailabilityStatus | null;
    oxygenAvailableHours: number | null;
    dialysisStatus: AvailabilityStatus | null;
    dialysisStations: number | null;
    backupPowerHours: number | null;
    operationalStatus: OperationalFacility['operationalStatus'] | 'not_recorded';
    emergencyCapable: boolean | null;
    specialties: string | null;
    facilities: string | null;
    verificationStatus: string | null;
    sourceLabel: string | null;
    sourceFile: string | null;
    capacityReportDate: string | null;
    isCapacityHistoricalSnapshot: boolean;
    lastUpdatedAt: string | null;
    lat: number | null;
    lng: number | null;
  };
  dependencies: AuthorisedFacilityDependency[];
  incomingReferrals?: HospitalIncomingReferral[];
  regionalHospitalsTotal?: number;
  regionalHospitals?: HospitalDirectoryCardItem[];
  districtContext: {
    connected: boolean;
    districtName: string;
    stateName: string;
    subCentresTotal: number | null;
    phcsTotal: number | null;
    chcsTotal: number | null;
    subDivisionalHospitals: number | null;
    districtHospitals: number | null;
    medicalCollegesTotal: number | null;
    nhmStateAmbulancesTotal: number | null;
    climateRiskLabel: string | null;
    asOfDate: string | null;
  } | null;
}

