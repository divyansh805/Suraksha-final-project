import type {
  AuthSessionState,
  AuthorisedFacilityDependency,
  BackendHealthStatus,
  CareClockAlert,
  CareClockRecord,
  CommandCenterOverviewPayload,
  CreateCareClockRecordInput,
  CreateFacilityDependencyInput,
  CreateFamilyLinkCaseInput,
  CreateIncidentInput,
  CreateRescueRequestInput,
  CreateRescueUnitInput,
  CreateRoadDisruptionInput,
  CwcTelemetryQueryResult,
  DailyHospitalCapacityRecord,
  DisasterAlertArchiveResult,
  DisasterSourceRegistryResult,
  DistrictReferenceContextPayload,
  ExternalHealthFacilityQueryResult,
  FacilityImportPreviewResult,
  FacilityImportRowPreview,
  FacilityMapPointsResult,
  FamilyLinkCandidateSuggestion,
  FamilyLinkCase,
  FamilyLinkStatus,
  HandoverReportData,
  HistoricalFloodsResult,
  HospitalDetailResult,
  HospitalIncomingReferral,
  HospitalOverviewPayload,
  IncidentContext,
  IndiaSourcesPayload,
  LiveHazardObservationResult,
  LiveHazardsBundle,
  NhmAmbulanceStateRecord,
  NotificationChannelStatus,
  OperationalFacility,
  PaginatedFacilitiesResult,
  RadiusOptionKm,
  RequestStatus,
  RescueRequest,
  RescueUnit,
  RescueUnitStatus,
  ResolvedLocationResult,
  RoadAwareAssistancePayload,
  RoadDisruption,
  RoadDisruptionSeverity,
  RoadDisruptionVerificationStatus,
  SituationReportPayload,
  StaffUser,
  StateCapacityBaselineResult,
  SupabaseReferenceStatusPayload,
  Top10ActionState,
  Top10PriorityItem,
  TrainingScenario,
  UnitRecommendation,
  UserRole,
  WeatherForecastPayload,
} from '../types/suraksha';
import { fetchSupabaseStateHospitals } from './supabaseReference';

// Keep staff bearer token strictly in JavaScript memory (never localStorage/sessionStorage)
let inMemoryStaffToken = '';

export function getStaffBearerToken(): string {
  return inMemoryStaffToken;
}

export function setStaffBearerToken(token: string) {
  inMemoryStaffToken = token.trim();
}

export function clearStaffBearerToken() {
  inMemoryStaffToken = '';
}

export function hasStaffBearerToken(): boolean {
  return inMemoryStaffToken.length > 0;
}

async function apiFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init.headers as Record<string, string>) || {}),
  };
  if (inMemoryStaffToken) {
    headers['Authorization'] = `Bearer ${inMemoryStaffToken}`;
  }
  const res = await fetch(url, { ...init, headers });
  const text = await res.text();
  let json: unknown = {};
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = { error: text };
    }
  }
  if (!res.ok) {
    const errMsg =
      typeof json === 'object' && json !== null && 'error' in json
        ? String((json as { error: unknown }).error)
        : `Request failed (HTTP ${res.status})`;
    throw new Error(errMsg);
  }
  return json as T;
}

// Health & Auth
export const fetchBackendHealth = () => apiFetch<BackendHealthStatus>('/api/health');

export const fetchAuthStatus = () => apiFetch<AuthSessionState>('/api/auth/status');

export async function setupInitialAdmin(input: {
  fullName: string;
  emailOrPhone: string;
  password: string;
  organization: string;
  stateName: string;
  districtName: string;
  envPasscode?: string;
}) {
  const res = await apiFetch<{ user: StaffUser; token: string; expiresAt: string }>('/api/auth/setup-admin', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  if (res.token) setStaffBearerToken(res.token);
  return res;
}

export async function setupInitialPortalAccount(input: {
  role: 'hospital_staff' | 'rescue_admin';
  fullName: string;
  emailOrPhone: string;
  password: string;
  organization: string;
  hospitalFacilityId?: string | null;
  stateName: string;
  districtName: string;
  envPasscode?: string;
}) {
  const res = await apiFetch<{ user: StaffUser; token: string; expiresAt: string }>('/api/auth/setup-portal', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  if (res.token) setStaffBearerToken(res.token);
  return res;
}

export const registerStaffAccount = (input: {
  fullName: string;
  emailOrPhone: string;
  password: string;
  requestedRole: UserRole;
  organization: string;
  hospitalFacilityId?: string | null;
  stateName: string;
  districtName: string;
}) =>
  apiFetch<{ user: StaffUser; message: string }>('/api/auth/register-staff', {
    method: 'POST',
    body: JSON.stringify(input),
  });

export async function loginStaffAccount(
  emailOrPhone: string,
  password: string,
  portal?: 'hospital_staff' | 'rescue_admin'
) {
  const res = await apiFetch<{ user: StaffUser; token: string; expiresAt: string }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ emailOrPhone, password, portal }),
  });
  if (res.token) setStaffBearerToken(res.token);
  return res;
}

export async function logoutStaffAccount() {
  try {
    await apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
  } finally {
    clearStaffBearerToken();
  }
}

export const fetchStaffUsers = () => apiFetch<{ users: StaffUser[] }>('/api/auth/users');

export const updateStaffUser = (id: string, updates: { status?: StaffUser['status']; role?: UserRole }) =>
  apiFetch<{ user: StaffUser }>(`/api/auth/users/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(updates),
  });

// Incidents & National India Sources
export const fetchIncidents = (includeTraining = false) =>
  apiFetch<{ incidents: IncidentContext[] }>(`/api/incidents?includeTraining=${includeTraining ? '1' : '0'}`);

export const createIncident = (input: CreateIncidentInput) =>
  apiFetch<{ incident: IncidentContext }>('/api/incidents', {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const updateIncidentRadiusApi = (incidentId: string, radiusKm: RadiusOptionKm) =>
  apiFetch<{ incident: IncidentContext }>(`/api/incidents/${encodeURIComponent(incidentId)}/radius`, {
    method: 'PATCH',
    body: JSON.stringify({ radiusKm }),
  });

export const resolveIndiaLocation = (query: string) =>
  apiFetch<{ resolved: ResolvedLocationResult }>(
    `/api/location/resolve?q=${encodeURIComponent(query.trim())}`
  );

export const reverseGeocodeIndiaLocation = (lat: number, lng: number) =>
  apiFetch<{ resolved: ResolvedLocationResult }>('/api/location/reverse', {
    method: 'POST',
    body: JSON.stringify({ lat, lng }),
  });

export const fetchIndiaSources = (incidentId?: string | null, refresh = false) => {
  const qs = new URLSearchParams();
  if (incidentId) qs.set('incidentId', incidentId);
  if (refresh) qs.set('refresh', '1');
  const qStr = qs.toString();
  return apiFetch<IndiaSourcesPayload>(`/api/sources/india${qStr ? `?${qStr}` : ''}`);
};

// Operational Facilities & Spreadsheet Import
export const fetchLocalOperationalFacilities = (incidentId?: string | null) =>
  apiFetch<{ facilities: OperationalFacility[] }>(
    `/api/facilities${incidentId ? `?incidentId=${encodeURIComponent(incidentId)}` : ''}`
  );

export function mergeOperationalWithDirectory(
  localFacilities: OperationalFacility[],
  referenceFacilities: OperationalFacility[]
): OperationalFacility[] {
  const localOnly = localFacilities.filter((f) => !f.id.startsWith('supabase-'));
  const localKeys = new Set(
    localOnly.map((f) => `${f.name.trim().toLowerCase()}|${f.districtName.trim().toLowerCase()}`)
  );
  const national = referenceFacilities.filter(
    (f) => !localKeys.has(`${f.name.trim().toLowerCase()}|${f.districtName.trim().toLowerCase()}`)
  );
  return [...localOnly, ...national];
}

export const fetchOperationalFacilities = async (incidentId?: string | null, stateName?: string | null) => {
  const local = await fetchLocalOperationalFacilities(incidentId);
  if (!stateName) return local;
  try {
    const reference = await fetchSupabaseStateHospitals(stateName);
    return { facilities: mergeOperationalWithDirectory(local.facilities, reference) };
  } catch {
    return local;
  }
};

export const saveOperationalFacility = (input: Partial<OperationalFacility>) =>
  apiFetch<{ facility: OperationalFacility }>('/api/facilities', {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const verifyOperationalFacility = (id: string) =>
  apiFetch<{ facility: OperationalFacility }>(`/api/facilities/${encodeURIComponent(id)}/verify`, {
    method: 'POST',
  });

export const requestFacilityCapacityUpdate = (id: string) =>
  apiFetch<{
    ok: boolean;
    facilityId: string;
    facilityName: string;
    requestedAt: string;
    requestedBy: string;
    message: string;
  }>(`/api/facilities/${encodeURIComponent(id)}/request-update`, {
    method: 'POST',
  });

export const previewFacilityImport = (fileName: string, fileBase64: string) =>
  apiFetch<FacilityImportPreviewResult>('/api/facilities/import-preview', {
    method: 'POST',
    body: JSON.stringify({ fileName, fileBase64 }),
  });

export const commitFacilityImport = (params: {
  incidentId?: string | null;
  rows: FacilityImportRowPreview[];
  markOperational?: boolean;
}) =>
  apiFetch<{ importedCount: number; facilities: OperationalFacility[] }>('/api/facilities/import', {
    method: 'POST',
    body: JSON.stringify(params),
  });

// CareGraph
export const fetchFacilityDependencies = (incidentId?: string | null) =>
  apiFetch<{ dependencies: AuthorisedFacilityDependency[] }>(
    `/api/caregraph/dependencies${incidentId ? `?incidentId=${encodeURIComponent(incidentId)}` : ''}`
  );

export const createFacilityDependency = (input: CreateFacilityDependencyInput) =>
  apiFetch<{ dependency: AuthorisedFacilityDependency }>('/api/caregraph/dependencies', {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const verifyFacilityDependency = (id: string) =>
  apiFetch<{ dependency: AuthorisedFacilityDependency }>(`/api/caregraph/dependencies/${encodeURIComponent(id)}/verify`, {
    method: 'POST',
  });

// Hospital Staff Scoped Overview & CareClock
export const fetchHospitalOverview = (incidentId?: string | null) =>
  apiFetch<HospitalOverviewPayload>(
    `/api/hospital/overview${incidentId ? `?incidentId=${encodeURIComponent(incidentId)}` : ''}`
  );

// CareClock
export const fetchCareClockData = (incidentId?: string | null) =>
  apiFetch<{ records: CareClockRecord[]; alerts: CareClockAlert[] }>(
    `/api/careclock/records${incidentId ? `?incidentId=${encodeURIComponent(incidentId)}` : ''}`
  );

export const fetchTrainingCareClockPreview = (incidentId: string) =>
  apiFetch<{ records: CareClockRecord[]; alerts: CareClockAlert[] }>(
    `/api/training/careclock-preview?incidentId=${encodeURIComponent(incidentId)}`
  );

export const createCareClockRecord = (input: CreateCareClockRecordInput) =>
  apiFetch<{ record: CareClockRecord }>('/api/careclock/records', {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const updateCareClockStatus = (id: string, status: CareClockRecord['status'], note?: string) =>
  apiFetch<{ record: CareClockRecord }>(`/api/careclock/records/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status, note }),
  });

// Road Disruptions
export const fetchRoadDisruptions = (
  incidentId?: string | null,
  scope?: { state?: string | null; district?: string | null }
) => {
  const qs = new URLSearchParams();
  if (incidentId) qs.set('incidentId', incidentId);
  if (scope?.state) qs.set('state', scope.state);
  if (scope?.district) qs.set('district', scope.district);
  const qStr = qs.toString();
  return apiFetch<{ disruptions: RoadDisruption[] }>(
    `/api/roads/disruptions${qStr ? `?${qStr}` : ''}`
  );
};

export const createRoadDisruption = (input: CreateRoadDisruptionInput) =>
  apiFetch<{ disruption: RoadDisruption }>('/api/roads/disruptions', {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const updateRoadDisruptionStatus = (
  id: string,
  verificationStatus: RoadDisruptionVerificationStatus,
  options?: {
    notes?: string;
    severity?: RoadDisruptionSeverity;
    alternateRouteLabel?: string | null;
    alternatePathCoords?: Array<{ lat: number; lng: number }>;
  }
) =>
  apiFetch<{ disruption: RoadDisruption }>(`/api/roads/disruptions/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ verificationStatus, ...(options || {}) }),
  });

// Integrated CareClock -> CareGraph -> RescueTrack Workflows
export const fetchCareClockRecommendation = (careClockId: string, incidentId?: string | null) =>
  apiFetch<{ recommendation: UnitRecommendation }>('/api/workflows/careclock-recommend', {
    method: 'POST',
    body: JSON.stringify({ careClockId, incidentId: incidentId ?? null }),
  });

export const fetchTrainingCareClockRecommendation = (careClockId: string, incidentId: string) =>
  apiFetch<{ recommendation: UnitRecommendation }>('/api/training/careclock-recommend', {
    method: 'POST',
    body: JSON.stringify({ careClockId, incidentId }),
  });

export const confirmCareClockDispatch = (params: {
  careClockId: string;
  unitId: string;
  targetFacilityId?: string | null;
  targetFacilityName?: string | null;
  incidentId?: string | null;
  note?: string;
}) =>
  apiFetch<{
    careClockRecord: CareClockRecord;
    rescueRequest: RescueRequest;
    unit: RescueUnit;
    claimCode: string;
  }>('/api/workflows/confirm-dispatch', {
    method: 'POST',
    body: JSON.stringify(params),
  });

// RescueTrack
export const fetchRescueUnits = (incidentId?: string | null) =>
  apiFetch<{ units: RescueUnit[] }>(
    `/api/rescuetrack/units${incidentId ? `?incidentId=${encodeURIComponent(incidentId)}` : ''}`
  );

export const createRescueUnit = (input: CreateRescueUnitInput) =>
  apiFetch<{ unit: RescueUnit }>('/api/rescuetrack/units', {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const updateRescueUnitGps = (
  unitId: string,
  gpsSharingAuthorised: boolean,
  lat: number | null,
  lng: number | null
) =>
  apiFetch<{ unit: RescueUnit }>(`/api/rescuetrack/units/${encodeURIComponent(unitId)}/gps`, {
    method: 'POST',
    body: JSON.stringify({ gpsSharingAuthorised, lat, lng }),
  });

export const updateRescueUnitStatus = (unitId: string, status: RescueUnitStatus) =>
  apiFetch<{ unit: RescueUnit }>(`/api/rescuetrack/units/${encodeURIComponent(unitId)}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });

export const fetchRescueRequestsForStaff = (incidentId?: string | null) =>
  apiFetch<{ requests: RescueRequest[] }>(
    `/api/rescuetrack/requests${incidentId ? `?incidentId=${encodeURIComponent(incidentId)}` : ''}`
  );

export const createRescueRequest = (input: CreateRescueRequestInput) =>
  apiFetch<{ request: RescueRequest; claimCode: string; deduplicated: boolean }>('/api/rescuetrack/requests', {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const trackRescueRequest = (referenceCode: string, claimCode: string) =>
  apiFetch<{ request: RescueRequest; assignedUnit?: RescueUnit | null }>('/api/rescuetrack/track', {
    method: 'POST',
    body: JSON.stringify({ referenceCode, claimCode }),
  });

export const escalateRescueRequestApi = (
  id: string,
  payload: { claimCode?: string; reason?: string; notifyPhone?: string }
) =>
  apiFetch<{ request: RescueRequest; notificationResult?: { delivered: boolean; status: string; detail: string } | null }>(
    `/api/rescuetrack/requests/${encodeURIComponent(id)}/escalate`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );

export const transitionRescueRequest = (
  id: string,
  updates: {
    status: RequestStatus;
    rejectionReason?: string;
    assignedUnitId?: string;
    targetFacilityId?: string;
    targetFacilityName?: string;
    responderLastLat?: number;
    responderLastLng?: number;
    notifyPhone?: string;
  }
) =>
  apiFetch<{ request: RescueRequest; notificationResult?: { delivered: boolean; status: string; detail: string } | null }>(
    `/api/rescuetrack/requests/${encodeURIComponent(id)}/transition`,
    {
      method: 'PATCH',
      body: JSON.stringify(updates),
    }
  );

// FamilyLink
export const fetchFamilyLinkForStaff = (incidentId?: string | null) =>
  apiFetch<{ cases: FamilyLinkCase[]; candidateSuggestions: FamilyLinkCandidateSuggestion[] }>(
    `/api/familylink/cases${incidentId ? `?incidentId=${encodeURIComponent(incidentId)}` : ''}`
  );

export const createFamilyLinkCase = (input: CreateFamilyLinkCaseInput) =>
  apiFetch<{ familyCase: FamilyLinkCase; claimCode: string; deduplicated?: boolean }>('/api/familylink/cases', {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const submitSafeCheckIn = (input: CreateFamilyLinkCaseInput) =>
  apiFetch<{ familyCase: FamilyLinkCase; claimCode: string; deduplicated?: boolean }>('/api/familylink/safe-checkin', {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const trackFamilyLinkCase = (trackingCode: string, claimCode: string) =>
  apiFetch<{ familyCase: FamilyLinkCase }>('/api/familylink/track', {
    method: 'POST',
    body: JSON.stringify({ trackingCode, claimCode }),
  });

export const transitionFamilyLinkCase = (
  id: string,
  updates: {
    status: FamilyLinkStatus;
    linkedCandidateCaseId?: string;
    candidateMatchNote?: string;
    notifyPhone?: string;
    channel?: 'sms' | 'whatsapp';
  }
) =>
  apiFetch<{ familyCase: FamilyLinkCase; notificationResult?: { delivered: boolean; status: string; detail: string } | null }>(
    `/api/familylink/cases/${encodeURIComponent(id)}/transition`,
    {
      method: 'PATCH',
      body: JSON.stringify(updates),
    }
  );

// Top 10 & Shift Handover & Notifications & Training & Backup
export const fetchTop10Priorities = (incidentId?: string | null) =>
  apiFetch<{ top10: Top10PriorityItem[] }>(
    `/api/priorities/top10${incidentId ? `?incidentId=${encodeURIComponent(incidentId)}` : ''}`
  );

export const acknowledgeTop10 = (entityId: string) =>
  apiFetch<{ ok: boolean }>(`/api/priorities/${encodeURIComponent(entityId)}/ack`, { method: 'POST' });

export const actOnTop10Priority = (
  entityId: string,
  actionState: Top10ActionState,
  assignedTeam?: string,
  note?: string
) =>
  apiFetch<{ ok: boolean; actionState: Top10ActionState; updatedAt: string }>(
    `/api/priorities/${encodeURIComponent(entityId)}/action`,
    {
      method: 'POST',
      body: JSON.stringify({ actionState, assignedTeam, note }),
    }
  );

export const fetchShiftHandoverReport = (incidentId?: string | null) =>
  apiFetch<{ report: HandoverReportData }>(
    `/api/reports/handover${incidentId ? `?incidentId=${encodeURIComponent(incidentId)}` : ''}`
  );

export const fetchNotificationStatus = () => apiFetch<NotificationChannelStatus>('/api/notifications/status');

export const sendTestNotification = (channel: 'sms' | 'whatsapp', recipientPhone: string, messageText: string) =>
  apiFetch<{ delivered: boolean; status: string; detail: string }>('/api/notifications/test', {
    method: 'POST',
    body: JSON.stringify({ channel, recipientPhone, messageText }),
  });

export const fetchTrainingScenarios = () => apiFetch<{ scenarios: TrainingScenario[] }>('/api/training/scenarios');

export const loadTrainingScenario = (scenarioId: string) =>
  apiFetch<{ incident: IncidentContext }>('/api/training/load-scenario', {
    method: 'POST',
    body: JSON.stringify({ scenarioId }),
  });

export type TryDemoRole = 'citizen' | 'rescue_admin' | 'hospital_staff' | 'coordinator';

export async function startGuidedDemo(role: TryDemoRole = 'citizen') {
  const res = await apiFetch<{
    incident: IncidentContext;
    user: StaffUser | null;
    token: string | null;
    activeRole: TryDemoRole;
    expiresAt: string | null;
    isDemoSession: boolean;
  }>('/api/training/start-demo', {
    method: 'POST',
    body: JSON.stringify({ role }),
  });
  if (res.token) setStaffBearerToken(res.token);
  else clearStaffBearerToken();
  return res;
}

export async function switchGuidedDemoRole(
  targetRole: TryDemoRole,
  incidentId?: string | null
) {
  const res = await apiFetch<{
    incident: IncidentContext;
    user: StaffUser | null;
    token: string | null;
    activeRole: TryDemoRole;
    expiresAt: string | null;
    isDemoSession: boolean;
  }>('/api/training/switch-role', {
    method: 'POST',
    body: JSON.stringify({ targetRole, incidentId: incidentId ?? null }),
  });
  if (res.token) setStaffBearerToken(res.token);
  else clearStaffBearerToken();
  return res;
}

export const acknowledgeHospitalReferral = (
  requestId: string,
  incidentId?: string | null
) =>
  apiFetch<{
    referral: HospitalIncomingReferral;
    careClockRecord: CareClockRecord;
    alreadyAcknowledged: boolean;
  }>(`/api/hospital/referrals/${encodeURIComponent(requestId)}/acknowledge`, {
    method: 'POST',
    body: JSON.stringify({ incidentId: incidentId ?? null }),
  });

export const exitGuidedDemo = async () => {
  const res = await apiFetch<{ ok: boolean }>('/api/training/exit-demo', { method: 'POST' });
  clearStaffBearerToken();
  return res;
};

export const resetTrainingMode = () => apiFetch<{ ok: boolean }>('/api/training/reset', { method: 'POST' });

export async function downloadDatabaseBackup(): Promise<void> {
  const headers: Record<string, string> = {};
  if (inMemoryStaffToken) {
    headers['Authorization'] = `Bearer ${inMemoryStaffToken}`;
  }
  const res = await fetch('/api/admin/backup', { headers });
  if (!res.ok) {
    throw new Error('Failed to export SQLite backup (System Administrator sign-in required).');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `suraksha-sqlite-backup-${new Date().toISOString().slice(0, 10)}.db`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// ---------- Supabase Curated Reference Datasets (Server-Paginated / Filtered) ----------

export const fetchReferenceStatus = (refresh = false) =>
  apiFetch<SupabaseReferenceStatusPayload>(`/api/reference/status${refresh ? '?refresh=1' : ''}`);

export const fetchDistrictReferenceContext = (params: {
  stateName?: string | null;
  districtName?: string | null;
  includeBoundary?: boolean;
}) => {
  const qs = new URLSearchParams();
  if (params.stateName) qs.set('state', params.stateName);
  if (params.districtName) qs.set('district', params.districtName);
  if (params.includeBoundary) qs.set('includeBoundary', '1');
  const qStr = qs.toString();
  return apiFetch<DistrictReferenceContextPayload>(`/api/reference/district-context${qStr ? `?${qStr}` : ''}`);
};

export const fetchCwcTelemetry = (params: {
  state?: string | null;
  district?: string | null;
  station?: string | null;
  recordType?: string | null;
  from?: string | null;
  to?: string | null;
  limit?: number;
  offset?: number;
}) => {
  const qs = new URLSearchParams();
  if (params.state) qs.set('state', params.state);
  if (params.district) qs.set('district', params.district);
  if (params.station) qs.set('station', params.station);
  if (params.recordType && params.recordType !== 'all') qs.set('recordType', params.recordType);
  if (params.from) qs.set('from', params.from);
  if (params.to) qs.set('to', params.to);
  if (params.limit !== undefined) qs.set('limit', String(params.limit));
  if (params.offset !== undefined) qs.set('offset', String(params.offset));
  const qStr = qs.toString();
  return apiFetch<CwcTelemetryQueryResult>(`/api/reference/cwc-telemetry${qStr ? `?${qStr}` : ''}`);
};

export const fetchHistoricalFloods = (params: {
  state?: string | null;
  district?: string | null;
  severity?: string | null;
  limit?: number;
  offset?: number;
}) => {
  const qs = new URLSearchParams();
  if (params.state) qs.set('state', params.state);
  if (params.district) qs.set('district', params.district);
  if (params.severity && params.severity !== 'all') qs.set('severity', params.severity);
  if (params.limit !== undefined) qs.set('limit', String(params.limit));
  if (params.offset !== undefined) qs.set('offset', String(params.offset));
  const qStr = qs.toString();
  return apiFetch<HistoricalFloodsResult>(`/api/reference/floods${qStr ? `?${qStr}` : ''}`);
};

export const fetchDailyHospitalCapacity = (params: {
  q?: string | null;
  limit?: number;
  offset?: number;
}) => {
  const qs = new URLSearchParams();
  if (params.q) qs.set('q', params.q);
  if (params.limit !== undefined) qs.set('limit', String(params.limit));
  if (params.offset !== undefined) qs.set('offset', String(params.offset));
  const qStr = qs.toString();
  return apiFetch<{
    connected: boolean;
    error?: string;
    disclaimer: string;
    totalMatchingRows: number | null;
    records: DailyHospitalCapacityRecord[];
    retrievedAt: string;
  }>(`/api/reference/hospital-capacity${qStr ? `?${qStr}` : ''}`);
};

export const fetchNhmAmbulances = (state?: string | null) =>
  apiFetch<{
    connected: boolean;
    error?: string;
    disclaimer: string;
    records: NhmAmbulanceStateRecord[];
    retrievedAt: string;
  }>(`/api/reference/nhm-ambulances${state ? `?state=${encodeURIComponent(state)}` : ''}`);

export const fetchEnvAudit = () =>
  apiFetch<{
    configured: Record<string, boolean>;
    timestamp: string;
  }>('/api/env-audit');

export const fetchWeatherForecast = (params: {
  lat: number;
  lng: number;
  locationName?: string;
}) => {
  const qs = new URLSearchParams({
    lat: String(params.lat),
    lng: String(params.lng),
  });
  if (params.locationName) qs.set('locationName', params.locationName);
  return apiFetch<WeatherForecastPayload>(`/api/weather/forecast?${qs.toString()}`);
};

export const fetchLiveHazards = (incidentId?: string | null) =>
  apiFetch<LiveHazardsBundle>(
    `/api/hazards/live${incidentId ? `?incidentId=${encodeURIComponent(incidentId)}` : ''}`
  );

export const fetchDisasterSourceRegistry = () =>
  apiFetch<DisasterSourceRegistryResult>('/api/reference/source-registry');

export const fetchExternalHealthFacilities = (params: {
  state?: string | null;
  district?: string | null;
  facilityType?: string | null;
  q?: string | null;
  limit?: number;
  offset?: number;
}) => {
  const qs = new URLSearchParams();
  if (params.state) qs.set('state', params.state);
  if (params.district) qs.set('district', params.district);
  if (params.facilityType && params.facilityType !== 'all') qs.set('facilityType', params.facilityType);
  if (params.q) qs.set('q', params.q);
  if (params.limit !== undefined) qs.set('limit', String(params.limit));
  if (params.offset !== undefined) qs.set('offset', String(params.offset));
  const qStr = qs.toString();
  return apiFetch<ExternalHealthFacilityQueryResult>(
    `/api/reference/external-facilities${qStr ? `?${qStr}` : ''}`
  );
};

export const fetchDisasterAlertArchive = (params: {
  state?: string | null;
  hazardType?: string | null;
  limit?: number;
  offset?: number;
}) => {
  const qs = new URLSearchParams();
  if (params.state) qs.set('state', params.state);
  if (params.hazardType && params.hazardType !== 'all') qs.set('hazardType', params.hazardType);
  if (params.limit !== undefined) qs.set('limit', String(params.limit));
  if (params.offset !== undefined) qs.set('offset', String(params.offset));
  const qStr = qs.toString();
  return apiFetch<DisasterAlertArchiveResult>(
    `/api/reference/alerts-archive${qStr ? `?${qStr}` : ''}`
  );
};

export const fetchLiveHazardObservations = (params: {
  sourceCode?: string | null;
  hazardType?: string | null;
  limit?: number;
  offset?: number;
}) => {
  const qs = new URLSearchParams();
  if (params.sourceCode && params.sourceCode !== 'all') qs.set('sourceCode', params.sourceCode);
  if (params.hazardType && params.hazardType !== 'all') qs.set('hazardType', params.hazardType);
  if (params.limit !== undefined) qs.set('limit', String(params.limit));
  if (params.offset !== undefined) qs.set('offset', String(params.offset));
  const qStr = qs.toString();
  return apiFetch<LiveHazardObservationResult>(
    `/api/reference/hazard-observations${qStr ? `?${qStr}` : ''}`
  );
};

export const fetchPaginatedFacilities = (params: {
  q?: string | null;
  state?: string | null;
  district?: string | null;
  locality?: string | null;
  lat?: number | null;
  lng?: number | null;
  radiusKm?: number | null;
  category?: string | null;
  source?: string | null;
  ownership?: string | null;
  hasCoords?: string | null;
  hasContact?: string | null;
  hasBeds?: string | null;
  page?: number;
  limit?: number;
}) => {
  const qs = new URLSearchParams();
  if (params.q) qs.set('q', params.q);
  if (params.state && params.state !== 'all') qs.set('state', params.state);
  if (params.district && params.district !== 'all') qs.set('district', params.district);
  if (params.locality) qs.set('locality', params.locality);
  if (typeof params.lat === 'number' && Number.isFinite(params.lat)) qs.set('lat', String(params.lat));
  if (typeof params.lng === 'number' && Number.isFinite(params.lng)) qs.set('lng', String(params.lng));
  if (typeof params.radiusKm === 'number' && Number.isFinite(params.radiusKm)) {
    qs.set('radiusKm', String(params.radiusKm));
  }
  if (params.category && params.category !== 'all') qs.set('category', params.category);
  if (params.source && params.source !== 'all') qs.set('source', params.source);
  if (params.ownership && params.ownership !== 'all') qs.set('ownership', params.ownership);
  if (params.hasCoords && params.hasCoords !== 'all') qs.set('hasCoords', params.hasCoords);
  if (params.hasContact && params.hasContact !== 'all') qs.set('hasContact', params.hasContact);
  if (params.hasBeds && params.hasBeds !== 'all') qs.set('hasBeds', params.hasBeds);
  if (params.page !== undefined) qs.set('page', String(params.page));
  if (params.limit !== undefined) qs.set('limit', String(params.limit));
  const qStr = qs.toString();
  return apiFetch<PaginatedFacilitiesResult>(`/api/reference/facilities${qStr ? `?${qStr}` : ''}`);
};

export const fetchFacilityMapPoints = (params: {
  south?: number | null;
  west?: number | null;
  north?: number | null;
  east?: number | null;
  centerLat?: number | null;
  centerLng?: number | null;
  radiusKm?: number | null;
  state?: string | null;
  district?: string | null;
  category?: string | null;
  source?: string | null;
  q?: string | null;
  hasContact?: string | null;
  limit?: number;
}) => {
  const qs = new URLSearchParams();
  if (typeof params.south === 'number') qs.set('south', params.south.toFixed(4));
  if (typeof params.west === 'number') qs.set('west', params.west.toFixed(4));
  if (typeof params.north === 'number') qs.set('north', params.north.toFixed(4));
  if (typeof params.east === 'number') qs.set('east', params.east.toFixed(4));
  if (typeof params.centerLat === 'number' && Number.isFinite(params.centerLat)) {
    qs.set('centerLat', String(params.centerLat));
  }
  if (typeof params.centerLng === 'number' && Number.isFinite(params.centerLng)) {
    qs.set('centerLng', String(params.centerLng));
  }
  if (typeof params.radiusKm === 'number' && Number.isFinite(params.radiusKm)) {
    qs.set('radiusKm', String(params.radiusKm));
  }
  if (params.state && params.state !== 'all') qs.set('state', params.state);
  if (params.district && params.district !== 'all') qs.set('district', params.district);
  if (params.category && params.category !== 'all') qs.set('category', params.category);
  if (params.source && params.source !== 'all') qs.set('source', params.source);
  if (params.q) qs.set('q', params.q);
  if (params.hasContact && params.hasContact !== 'all') qs.set('hasContact', params.hasContact);
  if (params.limit !== undefined) qs.set('limit', String(params.limit));
  const qStr = qs.toString();
  return apiFetch<FacilityMapPointsResult>(`/api/reference/facilities/map-points${qStr ? `?${qStr}` : ''}`);
};

export const fetchStateCapacityBaseline = (state?: string | null) =>
  apiFetch<StateCapacityBaselineResult>(
    `/api/reference/state-capacity-baseline${state && state !== 'all' ? `?state=${encodeURIComponent(state)}` : ''}`
  );

export const fetchHospitalDetail = (params: { id?: string | null; name?: string | null }) => {
  const qs = new URLSearchParams();
  if (params.id) qs.set('id', params.id);
  if (params.name) qs.set('name', params.name);
  return apiFetch<HospitalDetailResult>(`/api/reference/hospital-detail?${qs.toString()}`);
};

export const fetchSituationReport = (params: {
  incidentId?: string | null;
  state?: string | null;
  district?: string | null;
  dateRange?: 'all' | '24h' | '7d';
}) => {
  const qs = new URLSearchParams();
  if (params.incidentId) qs.set('incidentId', params.incidentId);
  if (params.state) qs.set('state', params.state);
  if (params.district) qs.set('district', params.district);
  if (params.dateRange) qs.set('dateRange', params.dateRange);
  const qStr = qs.toString();
  return apiFetch<{ report: SituationReportPayload }>(
    `/api/reports/situation${qStr ? `?${qStr}` : ''}`
  );
};

// Rescue Admin Unified Command Center
export const fetchCommandCenterOverview = (
  incidentId?: string | null,
  scope?: { state?: string | null; district?: string | null }
) => {
  const qs = new URLSearchParams();
  if (incidentId) qs.set('incidentId', incidentId);
  if (scope?.state) qs.set('state', scope.state);
  if (scope?.district) qs.set('district', scope.district);
  const qStr = qs.toString();
  return apiFetch<CommandCenterOverviewPayload>(
    `/api/command-center/overview${qStr ? `?${qStr}` : ''}`
  );
};

export const fetchRoadAwareAssistance = (requestId: string, incidentId?: string | null) =>
  apiFetch<RoadAwareAssistancePayload>(
    `/api/command-center/road-assist/${encodeURIComponent(requestId)}${
      incidentId ? `?incidentId=${encodeURIComponent(incidentId)}` : ''
    }`
  );
