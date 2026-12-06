import type {
  CwcStationSummary,
  CwcTelemetryObservation,
  CwcTelemetryQueryResult,
  DailyHospitalCapacityRecord,
  DisasterAlertArchiveRecord,
  DisasterAlertArchiveResult,
  DisasterSourceRegistryEntry,
  DisasterSourceRegistryResult,
  DistrictBoundaryRecord,
  DistrictClimateRiskRecord,
  DistrictFloodImpactRecord,
  DistrictFloodSeverityRecord,
  DistrictFloodedAreaRecord,
  DistrictHealthInfraRecord,
  DistrictReferenceContextPayload,
  ExternalHealthFacilityPoint,
  ExternalHealthFacilityQueryResult,
  FacilityCapacitySummary,
  FacilityMapPoint,
  FacilityMapPointsResult,
  HistoricalFloodEvent,
  HistoricalFloodsResult,
  HospitalDetailResult,
  LiveHazardObservationRecord,
  LiveHazardObservationResult,
  NhmAmbulanceStateRecord,
  PaginatedFacilitiesResult,
  ServerFacilityRecord,
  StateCapacityBaselineRecord,
  StateCapacityBaselineResult,
  SupabaseDatasetStatus,
  SupabaseErrorCategory,
  SupabaseLiveWeatherRow,
  SupabaseReferenceStatusPayload,
} from '../src/types/suraksha';

import {
  normalizeSupabaseKey,
  normalizeSupabaseUrl,
} from '../src/config/supabaseConfig';

function getSupabaseConfig(): { url: string; key: string } {
  const rawUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const rawKey =
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_ANON_KEY;
  return {
    url: normalizeSupabaseUrl(rawUrl),
    key: normalizeSupabaseKey(rawKey),
  };
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const ttlCache = new Map<string, CacheEntry<unknown>>();
const staleFallbackCache = new Map<string, { value: unknown; savedAt: string }>();
const staleDatasetFallback = new Map<string, { rowCount: number | null; lastSuccessAt: string }>();
let inFlightStatusPromise: Promise<SupabaseReferenceStatusPayload> | null = null;

function getCached<T>(key: string): T | null {
  const hit = ttlCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    ttlCache.delete(key);
    return null;
  }
  return hit.value as T;
}

function setCached<T>(key: string, value: T, ttlMs: number): T {
  ttlCache.set(key, { value, expiresAt: Date.now() + ttlMs });
  staleFallbackCache.set(key, { value, savedAt: new Date().toISOString() });
  return value;
}

function getStaleFallback<T>(key: string): { value: T; savedAt: string } | null {
  const hit = staleFallbackCache.get(key);
  if (!hit) return null;
  return { value: hit.value as T, savedAt: hit.savedAt };
}

export function classifySupabaseError(err: unknown): {
  category: SupabaseErrorCategory;
  message: string;
} {
  const raw = err instanceof Error ? err.message : String(err || 'Query failed');
  const status = typeof err === 'object' && err !== null && 'status' in err
    ? Number((err as { status?: number }).status)
    : NaN;
  const lower = raw.toLowerCase();

  if (
    lower.includes('vite_supabase_publishable_key') ||
    lower.includes('not configured')
  ) {
    return {
      category: 'missing_config',
      message: 'Supabase public key is not configured on the server.',
    };
  }
  if (
    status === 401 ||
    status === 403 ||
    lower.includes('permission denied') ||
    lower.includes('rls')
  ) {
    return {
      category: 'permission_denied',
      message: 'Access restricted by Supabase RLS for public key.',
    };
  }
  if (
    lower.includes('timed out') ||
    lower.includes('timeout') ||
    lower.includes('aborterror') ||
    status === 504 ||
    lower.includes('57014')
  ) {
    return {
      category: 'timeout',
      message: 'Query timed out against upstream Supabase REST endpoint.',
    };
  }
  if (
    status === 404 ||
    lower.includes('does not exist') ||
    lower.includes('could not find the')
  ) {
    return {
      category: 'not_found',
      message: 'Dataset table or view not available in current schema.',
    };
  }
  if (
    lower.includes('fetch failed') ||
    lower.includes('econnrefused') ||
    lower.includes('enotfound') ||
    lower.includes('network')
  ) {
    return {
      category: 'network',
      message: 'Network connectivity error reaching Supabase.',
    };
  }
  return {
    category: 'upstream_error',
    message: raw.length > 140 ? `${raw.slice(0, 137)}...` : raw,
  };
}

function sanitizeFilterTerm(raw: string | undefined | null, maxLen = 100): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw
    .trim()
    .replace(/[\r\n\t]/g, ' ')
    .replace(/[()*"\\,;]/g, '')
    .slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : null;
}

function parseContentRangeTotal(header: string | null): number | null {
  if (!header) return null;
  const slashIdx = header.indexOf('/');
  if (slashIdx === -1) return null;
  const totalPart = header.slice(slashIdx + 1).trim();
  if (!totalPart || totalPart === '*') return null;
  const n = Number(totalPart);
  return Number.isFinite(n) ? n : null;
}

function normalizeTextVariants(term: string): string[] {
  const trimmed = term.trim();
  const title = trimmed.replace(/\b\w/g, (ch) => ch.toUpperCase());
  const upper = trimmed.toUpperCase();
  return Array.from(new Set([trimmed, title, upper]));
}

function normalizeDistrictCompare(name: string | null | undefined): string {
  if (!name) return '';
  return name
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]/g, '');
}

async function supabaseGet<T>(
  table: string,
  params: URLSearchParams,
  options: { countMode?: 'exact' | 'estimated'; timeoutMs?: number } = {}
): Promise<{ rows: T[]; total: number | null }> {
  const { url, key } = getSupabaseConfig();
  if (!key) {
    throw new Error('VITE_SUPABASE_PUBLISHABLE_KEY is not configured on the server.');
  }

  const endpoint = `${url}/rest/v1/${encodeURIComponent(table)}?${params.toString()}`;
  const headers: Record<string, string> = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    Accept: 'application/json',
  };
  if (options.countMode) {
    headers['Prefer'] = `count=${options.countMode}`;
  }

  const res = await fetch(endpoint, {
    method: 'GET',
    headers,
    signal: AbortSignal.timeout(options.timeoutMs ?? 8000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    let msg = `Supabase ${table} returned HTTP ${res.status}`;
    let hint = '';
    try {
      const parsed = JSON.parse(errText) as { message?: string; code?: string; hint?: string };
      if (parsed?.message) msg = `${msg}: ${parsed.message}`;
      if (parsed?.hint) hint = parsed.hint;
    } catch {
      if (errText) msg = `${msg}: ${errText.slice(0, 180)}`;
    }
    const err = new Error(msg) as Error & { status?: number; hint?: string };
    err.status = res.status;
    if (hint) err.hint = hint;
    throw err;
  }

  const rows = (await res.json()) as T[];
  const total = parseContentRangeTotal(res.headers.get('content-range'));
  return { rows: Array.isArray(rows) ? rows : [], total };
}

// ---------- Reference Dataset Status Matrix (Dynamic Counts, Cached) ----------

const DATASET_DESCRIPTORS: Array<{
  table: string;
  label: string;
  evidenceLabel: SupabaseDatasetStatus['evidenceLabel'];
  modules: string[];
  note: string;
  countMode: 'exact' | 'estimated';
  sampleCol: string;
}> = [
  {
    table: 'hospital_directory',
    label: 'National Hospital Directory',
    evidenceLabel: 'Official-source directory',
    modules: ['CareGraph', 'RescueTrack', 'Reports'],
    note: 'Official-source reference directory (name, coordinates, contacts, declared beds). Live operational readiness is Not reported until staff update.',
    countMode: 'estimated',
    sampleCol: 'hospital_id',
  },
  {
    table: 'daily_hospital_capacity',
    label: 'Daily Hospital Capacity Snapshots',
    evidenceLabel: 'Historical Reference',
    modules: ['CareGraph', 'Reports'],
    note: 'Historical Reference bed & ICU snapshots. Never used as live hospital bed availability.',
    countMode: 'exact',
    sampleCol: 'id',
  },
  {
    table: 'cwc_telemetry_observations_import',
    label: 'CWC River Water Level & Rainfall Archive',
    evidenceLabel: 'Historical Reference',
    modules: ['CareGraph', 'Reports'],
    note: 'Server-side filtered & paginated CWC telemetry archive. Historical observations only — NOT live flood warnings.',
    countMode: 'estimated',
    sampleCol: 'station',
  },
  {
    table: 'historical_flood_events',
    label: 'India Historical Flood Events Inventory',
    evidenceLabel: 'Historical Reference',
    modules: ['CareGraph', 'Reports'],
    note: 'Historical flood records with dates, duration, affected districts & reported casualties where documented.',
    countMode: 'estimated',
    sampleCol: 'uei',
  },
  {
    table: 'district_boundaries',
    label: 'Survey of India District Boundaries',
    evidenceLabel: 'Official source',
    modules: ['CareGraph', 'RescueTrack', 'FamilyLink'],
    note: 'Official-source district administrative GeoJSON boundary references where available in current snapshot.',
    countMode: 'exact',
    sampleCol: 'district_code',
  },
  {
    table: 'district_climate_risk',
    label: 'District Climate Risk Profiles',
    evidenceLabel: 'Historical Reference',
    modules: ['CareGraph', 'RescueTrack', 'Reports'],
    note: 'Multi-decadal climate hazard classifications (flood/drought risk labels) for covered districts.',
    countMode: 'exact',
    sampleCol: 'district',
  },
  {
    table: 'district_flood_impact',
    label: 'District Historical Flood Impact',
    evidenceLabel: 'Historical Reference',
    modules: ['CareGraph', 'Reports'],
    note: 'District-level historical fatalities, injuries, population & mean flood duration.',
    countMode: 'exact',
    sampleCol: 'district_name',
  },
  {
    table: 'district_flood_severity_index',
    label: 'District Flood Severity Index (DFSI)',
    evidenceLabel: 'Historical Reference',
    modules: ['CareGraph', 'RescueTrack', 'Reports'],
    note: 'Historical district flood severity scores for risk context.',
    countMode: 'exact',
    sampleCol: 'district_name',
  },
  {
    table: 'district_flooded_area',
    label: 'District Historical Flooded Area',
    evidenceLabel: 'Historical Reference',
    modules: ['CareGraph', 'Reports'],
    note: 'Satellite-derived historical percentage flooded area & permanent water baseline.',
    countMode: 'exact',
    sampleCol: 'district_name',
  },
  {
    table: 'district_health_infrastructure',
    label: 'District Public Health Infrastructure',
    evidenceLabel: 'Official source',
    modules: ['CareGraph', 'RescueTrack', 'Reports'],
    note: 'Baseline PHC, CHC, sub-divisional, district hospital & medical college counts for covered districts.',
    countMode: 'exact',
    sampleCol: 'district',
  },
  {
    table: 'nhm_ambulance_state_ut',
    label: 'NHM State/UT Ambulance Fleet Aggregates',
    evidenceLabel: 'Official source',
    modules: ['RescueTrack', 'Reports'],
    note: 'State/UT ALS, BLS, PTV, boat & bike ambulance baseline counts (live_availability: not_provided).',
    countMode: 'exact',
    sampleCol: 'state_ut',
  },
  {
    table: 'external_health_facility_map_points',
    label: 'External Geocoded Health Facilities (ESRI India Map Points)',
    evidenceLabel: 'Official-source directory',
    modules: ['CareGraph', 'Map', 'Reports'],
    note: 'Geocoded health facility map points (ESRI India district dataset). Kept separate from hospital_directory; operational capacity: Not reported.',
    countMode: 'estimated',
    sampleCol: 'external_id',
  },
  {
    table: 'external_health_facility_points',
    label: 'External Health Facility Registry Records (ESRI India Full)',
    evidenceLabel: 'Official-source directory',
    modules: ['CareGraph', 'Reports'],
    note: 'Full ESRI India health facility point records matching external_health_facility_map_points (kept separate from hospital_directory).',
    countMode: 'estimated',
    sampleCol: 'external_id',
  },
  {
    table: 'disaster_source_registry',
    label: 'Disaster & Health Data Source Registry',
    evidenceLabel: 'Official source',
    modules: ['DataProvenance', 'Reports'],
    note: 'Authoritative source-level registry documenting agencies, connection modes, coverage, and limitations.',
    countMode: 'exact',
    sampleCol: 'source_code',
  },
  {
    table: 'disaster_alert_archive',
    label: 'Official Disaster Alert Archive (NDMA SACHET)',
    evidenceLabel: 'Historical Reference',
    modules: ['CareClock', 'CareGraph', 'Reports'],
    note: 'Archived official NDMA SACHET alerts with hazard type, severity, state/district, and validity timestamps.',
    countMode: 'estimated',
    sampleCol: 'id',
  },
  {
    table: 'hospital_capacity_latest_by_facility',
    label: 'Latest Hospital Capacity by Facility',
    evidenceLabel: 'Historical Reference',
    modules: ['CareGraph', 'Reports'],
    note: 'Latest facility-level bed & ICU report snapshot (dated 2026-11-26) matched by hospital name. Not live bed availability.',
    countMode: 'exact',
    sampleCol: 'hospital_name',
  },
  {
    table: 'hospital_map_points',
    label: 'Geocoded Hospital Map Points View',
    evidenceLabel: 'Official-source directory',
    modules: ['CareGraph', 'Map'],
    note: 'Curated geocoded hospital map view (falls back to geocoded hospital_directory when anon SELECT permission is restricted).',
    countMode: 'estimated',
    sampleCol: 'hospital_id',
  },
  {
    table: 'state_health_capacity_baseline',
    label: 'State Healthcare Capacity Baseline (March 2022)',
    evidenceLabel: 'Historical Reference',
    modules: ['CareGraph', 'Reports'],
    note: 'Historical state-level approved ICU/HDU, Oxygen, Paediatric & Ventilator baseline (March 2022). Never assigned to individual hospitals.',
    countMode: 'estimated',
    sampleCol: 'state_ut',
  },
  {
    table: 'imported_dataset_rows',
    label: 'Supplementary Health Facility & RHS Rows',
    evidenceLabel: 'Official source',
    modules: ['CareGraph', 'Reports'],
    note: 'Supplementary imported dataset rows (RHS 2021–22 & facility aggregates) governed by Supabase row permissions.',
    countMode: 'estimated',
    sampleCol: 'id',
  },
  {
    table: 'live_hazard_observations',
    label: 'Live Hazard Observations (NDMA SACHET & USGS)',
    evidenceLabel: 'Official source',
    modules: ['CareGraph', 'CareClock', 'Map', 'Reports'],
    note: 'Recent multi-agency hazard observations synced from NDMA SACHET and USGS Earthquakes with observed_at timestamps.',
    countMode: 'exact',
    sampleCol: 'id',
  },
];

async function runBoundedQueue<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx]);
    }
  });
  await Promise.all(runners);
  return results;
}

export async function getSupabaseReferenceStatusSummary(
  forceRefresh = false
): Promise<SupabaseReferenceStatusPayload> {
  if (!forceRefresh) {
    const cached = getCached<SupabaseReferenceStatusPayload>('ref_status_summary');
    if (cached) return cached;
  }

  if (inFlightStatusPromise) {
    return inFlightStatusPromise;
  }

  inFlightStatusPromise = (async (): Promise<SupabaseReferenceStatusPayload> => {
    const { key } = getSupabaseConfig();
    const retrievedAt = new Date().toISOString();
    if (!key) {
      return {
        connected: false,
        configured: false,
        retrievedAt,
        connectedCount: 0,
        totalCount: DATASET_DESCRIPTORS.length,
        datasets: DATASET_DESCRIPTORS.map((d) => ({
          table: d.table,
          label: d.label,
          connected: false,
          rowCount: null,
          evidenceLabel: d.evidenceLabel,
          modules: d.modules,
          note: d.note,
          errorCategory: 'missing_config',
          error: 'VITE_SUPABASE_PUBLISHABLE_KEY not configured.',
        })),
      };
    }

    const datasets = await runBoundedQueue(
      DATASET_DESCRIPTORS,
      4,
      async (d): Promise<SupabaseDatasetStatus> => {
        const t0 = Date.now();
        try {
          const params = new URLSearchParams({ select: d.sampleCol, limit: '1' });
          const { total, rows } = await supabaseGet<Record<string, unknown>>(d.table, params, {
            countMode: d.countMode,
            timeoutMs: 12000,
          });
          const count = total ?? rows.length;
          staleDatasetFallback.set(d.table, {
            rowCount: count,
            lastSuccessAt: retrievedAt,
          });
          return {
            table: d.table,
            label: d.label,
            connected: true,
            rowCount: count,
            evidenceLabel: d.evidenceLabel,
            modules: d.modules,
            note: d.note,
            isStale: false,
            lastSuccessAt: retrievedAt,
            latencyMs: Date.now() - t0,
          };
        } catch (err) {
          const classified = classifySupabaseError(err);
          const prev = staleDatasetFallback.get(d.table);
          const canUseStaleSnapshot =
            Boolean(prev) &&
            (classified.category === 'timeout' || classified.category === 'network');

          return {
            table: d.table,
            label: d.label,
            connected: false,
            rowCount: canUseStaleSnapshot && prev ? prev.rowCount : null,
            evidenceLabel: canUseStaleSnapshot ? 'Stale' : d.evidenceLabel,
            modules: d.modules,
            note: d.note,
            errorCategory: classified.category,
            error: classified.message,
            isStale: canUseStaleSnapshot,
            lastSuccessAt: prev?.lastSuccessAt ?? null,
            latencyMs: Date.now() - t0,
          };
        }
      }
    );

    const connectedCount = datasets.filter((d) => d.connected).length;
    const payload: SupabaseReferenceStatusPayload = {
      connected: connectedCount > 0,
      configured: true,
      retrievedAt,
      isStale: datasets.some((d) => Boolean(d.isStale)),
      connectedCount,
      totalCount: datasets.length,
      datasets,
    };

    return setCached('ref_status_summary', payload, 5 * 60_000);
  })().finally(() => {
    inFlightStatusPromise = null;
  });

  return inFlightStatusPromise;
}

// ---------- Cached Small Reference Catalogues ----------

async function loadClimateRiskAll(): Promise<DistrictClimateRiskRecord[]> {
  const cached = getCached<DistrictClimateRiskRecord[]>('climate_risk_all');
  if (cached) return cached;
  const { rows } = await supabaseGet<Record<string, unknown>>(
    'district_climate_risk',
    new URLSearchParams({ select: '*', limit: '200' })
  );
  const mapped: DistrictClimateRiskRecord[] = rows.map((r) => ({
    district: String(r.district || ''),
    stateUt: String(r.state_ut || ''),
    riskLabel: String(r.risk_label || ''),
    sourceId: r.source_id ? String(r.source_id) : null,
    studyReferencePeriod: r.study_reference_period ? String(r.study_reference_period) : null,
    sourceUrl: r.source_url ? String(r.source_url) : null,
  }));
  return setCached('climate_risk_all', mapped, 15 * 60_000);
}

async function loadHealthInfraAll(): Promise<DistrictHealthInfraRecord[]> {
  const cached = getCached<DistrictHealthInfraRecord[]>('health_infra_all');
  if (cached) return cached;
  const { rows } = await supabaseGet<Record<string, unknown>>(
    'district_health_infrastructure',
    new URLSearchParams({ select: '*', limit: '200' })
  );
  const mapped: DistrictHealthInfraRecord[] = rows.map((r) => ({
    district: String(r.district || ''),
    stateUt: String(r.state_ut || ''),
    subCentresRural: typeof r.sub_centres_rural === 'number' ? r.sub_centres_rural : null,
    subCentresUrban: typeof r.sub_centres_urban === 'number' ? r.sub_centres_urban : null,
    phcsRural: typeof r.phcs_rural === 'number' ? r.phcs_rural : null,
    phcsUrban: typeof r.phcs_urban === 'number' ? r.phcs_urban : null,
    chcsRural: typeof r.chcs_rural === 'number' ? r.chcs_rural : null,
    chcsUrban: typeof r.chcs_urban === 'number' ? r.chcs_urban : null,
    subDivisionalHospitals: typeof r.sub_divisional_hospitals === 'number' ? r.sub_divisional_hospitals : null,
    standaloneDistrictHospitals:
      typeof r.standalone_district_hospitals === 'number' ? r.standalone_district_hospitals : null,
    medicalCollegesTotal: typeof r.medical_colleges_total === 'number' ? r.medical_colleges_total : null,
    standaloneMedicalColleges:
      typeof r.standalone_medical_colleges === 'number' ? r.standalone_medical_colleges : null,
    medicalCollegesFunctioningAsDh:
      typeof r.medical_colleges_functioning_as_dh === 'number' ? r.medical_colleges_functioning_as_dh : null,
    asOfDate: r.as_of_date ? String(r.as_of_date) : null,
    verificationStatus: r.verification_status ? String(r.verification_status) : null,
    sourceId: r.source_id ? String(r.source_id) : null,
    sourceUrl: r.source_url ? String(r.source_url) : null,
  }));
  return setCached('health_infra_all', mapped, 15 * 60_000);
}

export async function listNhmAmbulances(stateFilter?: string | null): Promise<{
  connected: boolean;
  error?: string;
  disclaimer: string;
  records: NhmAmbulanceStateRecord[];
  retrievedAt: string;
}> {
  const retrievedAt = new Date().toISOString();
  const cleanState = sanitizeFilterTerm(stateFilter);
  const disclaimer =
    'Official NHM state/UT baseline ambulance fleet counts only. live_availability: not_provided · district_breakdown: not_provided. Does NOT reflect live GPS or dispatch availability.';

  try {
    let all = getCached<NhmAmbulanceStateRecord[]>('nhm_ambulance_all');
    if (!all) {
      const { rows } = await supabaseGet<Record<string, unknown>>(
        'nhm_ambulance_state_ut',
        new URLSearchParams({ select: '*', order: 'state_ut.asc', limit: '100' })
      );
      all = rows.map((r) => ({
        stateUt: String(r.state_ut || ''),
        alsAmbulances: typeof r.als_ambulances === 'number' ? r.als_ambulances : null,
        blsAmbulances: typeof r.bls_ambulances === 'number' ? r.bls_ambulances : null,
        patientTransportVehicles:
          typeof r.patient_transport_vehicles === 'number' ? r.patient_transport_vehicles : null,
        boatAmbulances: typeof r.boat_ambulances === 'number' ? r.boat_ambulances : null,
        bikeAmbulances: typeof r.bike_ambulances === 'number' ? r.bike_ambulances : null,
        otherVehicles: typeof r.other_vehicles === 'number' ? r.other_vehicles : null,
        totalNhmAmbulanceUnits:
          typeof r.total_nhm_ambulance_units === 'number' ? r.total_nhm_ambulance_units : null,
        asOfDate: r.as_of_date ? String(r.as_of_date) : null,
        reportingScope: r.reporting_scope ? String(r.reporting_scope) : null,
        verificationStatus: r.verification_status ? String(r.verification_status) : null,
        liveAvailability: r.live_availability ? String(r.live_availability) : null,
        districtBreakdown: r.district_breakdown ? String(r.district_breakdown) : null,
        sourceTitle: r.source_title ? String(r.source_title) : null,
        sourceUrl: r.source_url ? String(r.source_url) : null,
        sourcePublishedDate: r.source_published_date ? String(r.source_published_date) : null,
        sourceId: r.source_id ? String(r.source_id) : null,
      }));
      setCached('nhm_ambulance_all', all, 15 * 60_000);
    }

    const filtered = cleanState
      ? all.filter(
          (r) =>
            normalizeDistrictCompare(r.stateUt) === normalizeDistrictCompare(cleanState) ||
            r.stateUt.toLowerCase().includes(cleanState.toLowerCase())
        )
      : all;

    return { connected: true, disclaimer, records: filtered, retrievedAt };
  } catch (err) {
    return {
      connected: false,
      error: err instanceof Error ? err.message : 'Unable to fetch NHM ambulance data.',
      disclaimer,
      records: [],
      retrievedAt,
    };
  }
}

export async function queryDailyHospitalCapacity(params: {
  q?: string | null;
  limit?: number;
  offset?: number;
}): Promise<{
  connected: boolean;
  error?: string;
  disclaimer: string;
  totalMatchingRows: number | null;
  records: DailyHospitalCapacityRecord[];
  retrievedAt: string;
}> {
  const retrievedAt = new Date().toISOString();
  const q = sanitizeFilterTerm(params.q);
  const limit = Math.min(Math.max(Number(params.limit) || 34, 1), 100);
  const offset = Math.max(Number(params.offset) || 0, 0);
  const cacheKey = `daily_cap:${q || 'all'}:${limit}:${offset}`;
  const cached = getCached<{
    connected: boolean;
    disclaimer: string;
    totalMatchingRows: number | null;
    records: DailyHospitalCapacityRecord[];
    retrievedAt: string;
  }>(cacheKey);
  if (cached) return cached;

  const disclaimer =
    'Historical Reference capacity snapshot only. Does NOT represent current live hospital bed or ICU availability.';

  try {
    const sp = new URLSearchParams({
      select: '*',
      order: 'report_date.desc,id.asc',
      limit: String(limit),
      offset: String(offset),
    });
    if (q) {
      sp.set('or', `(hospital_name.ilike.*${q}*,department_or_unit.ilike.*${q}*,bed_category.ilike.*${q}*)`);
    }
    const { rows, total } = await supabaseGet<Record<string, unknown>>('daily_hospital_capacity', sp, {
      countMode: 'exact',
    });
    const records: DailyHospitalCapacityRecord[] = rows.map((r) => ({
      id: Number(r.id),
      reportDate: String(r.report_date || ''),
      hospitalName: String(r.hospital_name || ''),
      departmentOrUnit: r.department_or_unit ? String(r.department_or_unit) : null,
      bedCategory: r.bed_category ? String(r.bed_category) : null,
      totalBeds: typeof r.total_beds === 'number' ? r.total_beds : null,
      occupiedBeds: typeof r.occupied_beds === 'number' ? r.occupied_beds : null,
      vacantBeds: typeof r.vacant_beds === 'number' ? r.vacant_beds : null,
      totalAsReported: typeof r.total_as_reported === 'number' ? r.total_as_reported : null,
      occupiedAsReported: typeof r.occupied_as_reported === 'number' ? r.occupied_as_reported : null,
      vacantAsReported: typeof r.vacant_as_reported === 'number' ? r.vacant_as_reported : null,
      sourceFile: r.source_file ? String(r.source_file) : null,
      sourceNote: r.source_note ? String(r.source_note) : null,
      importedAt: String(r.imported_at || ''),
    }));

    return setCached(cacheKey, { connected: true, disclaimer, totalMatchingRows: total, records, retrievedAt }, 5 * 60_000);
  } catch (err) {
    return {
      connected: false,
      error: err instanceof Error ? err.message : 'Unable to fetch daily hospital capacity reference.',
      disclaimer,
      totalMatchingRows: null,
      records: [],
      retrievedAt,
    };
  }
}

// ---------- District Reference Context Bundle ----------

export async function getDistrictReferenceContext(params: {
  stateName?: string | null;
  districtName?: string | null;
  includeBoundary?: boolean;
}): Promise<DistrictReferenceContextPayload> {
  const retrievedAt = new Date().toISOString();
  const stateName = sanitizeFilterTerm(params.stateName);
  const districtName = sanitizeFilterTerm(params.districtName);
  const includeBoundary = Boolean(params.includeBoundary);
  const cacheKey = `dist_ctx:${stateName || ''}:${districtName || ''}:${includeBoundary ? '1' : '0'}`;
  const cached = getCached<DistrictReferenceContextPayload>(cacheKey);
  if (cached) return cached;

  const normDist = normalizeDistrictCompare(districtName);
  const normState = normalizeDistrictCompare(stateName);

  try {
    const [climateAll, healthAll, nhmRes, impactRes, dfsiRes, floodedRes, boundaryRes] = await Promise.all([
      loadClimateRiskAll().catch(() => [] as DistrictClimateRiskRecord[]),
      loadHealthInfraAll().catch(() => [] as DistrictHealthInfraRecord[]),
      listNhmAmbulances(stateName).catch(() => ({ connected: false, records: [] as NhmAmbulanceStateRecord[] })),
      districtName
        ? supabaseGet<Record<string, unknown>>(
            'district_flood_impact',
            new URLSearchParams({ select: '*', district_name: `ilike.${districtName}`, limit: '5' })
          ).catch(() => ({ rows: [], total: null }))
        : Promise.resolve({ rows: [], total: null }),
      districtName
        ? supabaseGet<Record<string, unknown>>(
            'district_flood_severity_index',
            new URLSearchParams({ select: '*', district_name: `ilike.${districtName}`, limit: '10' })
          ).catch(() => ({ rows: [], total: null }))
        : Promise.resolve({ rows: [], total: null }),
      districtName
        ? supabaseGet<Record<string, unknown>>(
            'district_flooded_area',
            new URLSearchParams({ select: '*', district_name: `ilike.${districtName}`, limit: '5' })
          ).catch(() => ({ rows: [], total: null }))
        : Promise.resolve({ rows: [], total: null }),
      districtName
        ? supabaseGet<Record<string, unknown>>(
            'district_boundaries',
            new URLSearchParams({
              select: includeBoundary
                ? 'district_code,state_code,district_name,state_name,source_agency,dataset_name,geometry_geojson,verification_status,source_snapshot_date,imported_at'
                : 'district_code,state_code,district_name,state_name,source_agency,dataset_name,verification_status,source_snapshot_date,imported_at',
              district_name: `ilike.${districtName}`,
              limit: '5',
            })
          ).catch(() => ({ rows: [], total: null }))
        : Promise.resolve({ rows: [], total: null }),
    ]);

    const climateRisk =
      climateAll.find(
        (c) =>
          normalizeDistrictCompare(c.district) === normDist &&
          (!normState || normalizeDistrictCompare(c.stateUt) === normState)
      ) ||
      climateAll.find((c) => normalizeDistrictCompare(c.district) === normDist) ||
      null;

    const healthInfrastructure =
      healthAll.find(
        (h) =>
          normalizeDistrictCompare(h.district) === normDist &&
          (!normState || normalizeDistrictCompare(h.stateUt) === normState)
      ) ||
      healthAll.find((h) => normalizeDistrictCompare(h.district) === normDist) ||
      null;

    const impactRow = impactRes.rows[0] || null;
    const floodImpact: DistrictFloodImpactRecord | null = impactRow
      ? {
          districtName: String(impactRow.district_name || ''),
          humanFatality: typeof impactRow.human_fatality === 'number' ? impactRow.human_fatality : null,
          humanInjured: typeof impactRow.human_injured === 'number' ? impactRow.human_injured : null,
          population: typeof impactRow.population === 'number' ? impactRow.population : null,
          meanFloodDuration: typeof impactRow.mean_flood_duration === 'number' ? impactRow.mean_flood_duration : null,
          sourceDataset: impactRow.source_dataset ? String(impactRow.source_dataset) : null,
        }
      : null;

    const dfsiRow =
      dfsiRes.rows.find((r) => normState && normalizeDistrictCompare(String(r.state_name || '')) === normState) ||
      dfsiRes.rows[0] ||
      null;
    const floodSeverityIndex: DistrictFloodSeverityRecord | null = dfsiRow
      ? {
          districtName: String(dfsiRow.district_name || ''),
          stateName: String(dfsiRow.state_name || ''),
          dfsi: typeof dfsiRow.dfsi === 'number' ? dfsiRow.dfsi : null,
          sourceDataset: dfsiRow.source_dataset ? String(dfsiRow.source_dataset) : null,
          verificationStatus: dfsiRow.verification_status ? String(dfsiRow.verification_status) : null,
          importedAt: String(dfsiRow.imported_at || ''),
        }
      : null;

    const floodedRow = floodedRes.rows[0] || null;
    const floodedArea: DistrictFloodedAreaRecord | null = floodedRow
      ? {
          districtName: String(floodedRow.district_name || ''),
          percentFloodedArea:
            typeof floodedRow.percent_flooded_area === 'number' ? floodedRow.percent_flooded_area : null,
          permanentWater: typeof floodedRow.permanent_water === 'number' ? floodedRow.permanent_water : null,
          correctedPercentFloodedArea:
            typeof floodedRow.corrected_percent_flooded_area === 'number'
              ? floodedRow.corrected_percent_flooded_area
              : null,
          sourceDataset: floodedRow.source_dataset ? String(floodedRow.source_dataset) : null,
        }
      : null;

    const boundaryRow =
      boundaryRes.rows.find((r) => normState && normalizeDistrictCompare(String(r.state_name || '')) === normState) ||
      boundaryRes.rows[0] ||
      null;
    const boundary: DistrictBoundaryRecord | null = boundaryRow
      ? {
          districtCode: boundaryRow.district_code ? String(boundaryRow.district_code) : null,
          stateCode: boundaryRow.state_code ? String(boundaryRow.state_code) : null,
          districtName: String(boundaryRow.district_name || ''),
          stateName: String(boundaryRow.state_name || ''),
          sourceAgency: boundaryRow.source_agency ? String(boundaryRow.source_agency) : null,
          datasetName: boundaryRow.dataset_name ? String(boundaryRow.dataset_name) : null,
          geometryGeojson: includeBoundary ? boundaryRow.geometry_geojson ?? null : null,
          verificationStatus: boundaryRow.verification_status ? String(boundaryRow.verification_status) : null,
          sourceSnapshotDate: boundaryRow.source_snapshot_date ? String(boundaryRow.source_snapshot_date) : null,
          importedAt: String(boundaryRow.imported_at || ''),
        }
      : null;

    const payload: DistrictReferenceContextPayload = {
      connected: true,
      stateName,
      districtName,
      retrievedAt,
      climateRisk,
      floodImpact,
      floodSeverityIndex,
      floodedArea,
      healthInfrastructure,
      boundary,
      nhmAmbulanceState: nhmRes.records[0] || null,
    };

    return setCached(cacheKey, payload, 5 * 60_000);
  } catch (err) {
    return {
      connected: false,
      error: err instanceof Error ? err.message : 'Unable to fetch district reference context.',
      stateName,
      districtName,
      retrievedAt,
      climateRisk: null,
      floodImpact: null,
      floodSeverityIndex: null,
      floodedArea: null,
      healthInfrastructure: null,
      boundary: null,
      nhmAmbulanceState: null,
    };
  }
}

// ---------- Server-Side Filtered & Paginated CWC Telemetry Archive ----------

function mapCwcRow(r: Record<string, unknown>): CwcTelemetryObservation {
  return {
    sourceFile: r.source_file ? String(r.source_file) : null,
    recordType: r.record_type ? String(r.record_type) : null,
    station: String(r.station || 'Unknown Station'),
    agency: r.agency ? String(r.agency) : null,
    state: String(r.state || ''),
    district: String(r.district || ''),
    tehsil: r.tehsil ? String(r.tehsil) : null,
    block: r.block ? String(r.block) : null,
    river: r.river ? String(r.river) : null,
    basin: r.basin ? String(r.basin) : null,
    latitude: typeof r.latitude === 'number' ? r.latitude : null,
    longitude: typeof r.longitude === 'number' ? r.longitude : null,
    rlOfZeroGauge: typeof r.rl_of_zero_gauge === 'number' ? r.rl_of_zero_gauge : null,
    meanSeaLevel: typeof r.mean_sea_level === 'number' ? r.mean_sea_level : null,
    observedAt: String(r.observed_at || ''),
    rainfallMm: typeof r.rainfall_mm === 'number' ? r.rainfall_mm : null,
    riverWaterLevelM: typeof r.river_water_level_m === 'number' ? r.river_water_level_m : null,
    dischargeValue: typeof r.discharge_value === 'number' ? r.discharge_value : null,
    dischargeUnit: r.discharge_unit ? String(r.discharge_unit) : null,
    verificationStatus: r.verification_status ? String(r.verification_status) : null,
    importedAt: String(r.imported_at || ''),
  };
}

function summarizeCwcStations(rows: CwcTelemetryObservation[]): CwcStationSummary[] {
  const map = new Map<string, CwcStationSummary>();
  for (const obs of rows) {
    const key = `${obs.station.toLowerCase()}|${obs.district.toLowerCase()}`;
    const existing = map.get(key);
    if (!existing) {
      map.set(key, {
        station: obs.station,
        state: obs.state,
        district: obs.district,
        river: obs.river,
        basin: obs.basin,
        latitude: obs.latitude,
        longitude: obs.longitude,
        latestObservedAt: obs.observedAt,
        latestRecordType: obs.recordType,
        latestWaterLevelM: obs.riverWaterLevelM,
        latestRainfallMm: obs.rainfallMm,
        observationCountInSample: 1,
        verificationStatus: obs.verificationStatus,
      });
    } else {
      existing.observationCountInSample += 1;
      if (obs.riverWaterLevelM !== null && existing.latestWaterLevelM === null) {
        existing.latestWaterLevelM = obs.riverWaterLevelM;
      }
      if (obs.rainfallMm !== null && existing.latestRainfallMm === null) {
        existing.latestRainfallMm = obs.rainfallMm;
      }
    }
  }
  return Array.from(map.values());
}

export async function queryCwcTelemetry(params: {
  state?: string | null;
  district?: string | null;
  station?: string | null;
  recordType?: string | null;
  from?: string | null;
  to?: string | null;
  limit?: number;
  offset?: number;
}): Promise<CwcTelemetryQueryResult> {
  const retrievedAt = new Date().toISOString();
  const stateFilter = sanitizeFilterTerm(params.state);
  const districtFilter = sanitizeFilterTerm(params.district);
  const stationFilter = sanitizeFilterTerm(params.station);
  const recordTypeFilter = sanitizeFilterTerm(params.recordType);
  const fromDate = sanitizeFilterTerm(params.from, 40);
  const toDate = sanitizeFilterTerm(params.to, 40);
  const limit = Math.min(Math.max(Number(params.limit) || 25, 1), 100);
  const offset = Math.max(Number(params.offset) || 0, 0);

  const disclaimer =
    'Historical Reference CWC river-level & rainfall archive (server-filtered & paginated). Does NOT provide real-time flood danger warnings or live danger-level crossings.';

  const cacheKey = `cwc:${stateFilter || ''}:${districtFilter || ''}:${stationFilter || ''}:${
    recordTypeFilter || ''
  }:${fromDate || ''}:${toDate || ''}:${limit}:${offset}`;
  const cached = getCached<CwcTelemetryQueryResult>(cacheKey);
  if (cached) return cached;

  try {
    const selectCols =
      'source_file,record_type,station,agency,state,district,tehsil,block,river,basin,latitude,longitude,rl_of_zero_gauge,mean_sea_level,observed_at,rainfall_mm,river_water_level_m,discharge_value,discharge_unit,verification_status,imported_at';

    const buildParams = (lim: number, off: number, withCount: boolean) => {
      const sp = new URLSearchParams({
        select: selectCols,
        order: 'observed_at.desc',
        limit: String(lim),
        offset: String(off),
      });
      // Always use index-friendly equality / in-list filters (avoid leading-wildcard ilike on 468k+ rows)
      if (stateFilter) {
        const variants = normalizeTextVariants(stateFilter).map((v) => `"${v}"`).join(',');
        sp.set('state', `in.(${variants})`);
      }
      if (districtFilter) {
        const variants = normalizeTextVariants(districtFilter).map((v) => `"${v}"`).join(',');
        sp.set('district', `in.(${variants})`);
      }
      if (stationFilter) {
        const variants = normalizeTextVariants(stationFilter).map((v) => `"${v}"`).join(',');
        sp.set('station', `in.(${variants})`);
      }
      if (recordTypeFilter && recordTypeFilter !== 'all') {
        sp.set('record_type', `eq.${recordTypeFilter}`);
      }
      if (fromDate) {
        sp.append('observed_at', `gte.${fromDate}`);
      }
      if (toDate) {
        sp.append('observed_at', `lte.${toDate}`);
      }
      return { sp, withCount };
    };

    // Fetch requested page (estimated count keeps PG fast on large tables)
    const mainReq = buildParams(limit, offset, true);
    const { rows: rawObs, total } = await supabaseGet<Record<string, unknown>>(
      'cwc_telemetry_observations_import',
      mainReq.sp,
      { countMode: 'estimated', timeoutMs: 8500 }
    );
    const observations = rawObs.map(mapCwcRow);

    // Fetch a bounded window of recent rows for station-level summary when filtering by state/district
    let summaryRows = observations;
    if ((stateFilter || districtFilter) && offset === 0 && limit < 120) {
      try {
        const sumReq = buildParams(120, 0, false);
        const { rows: bounded } = await supabaseGet<Record<string, unknown>>(
          'cwc_telemetry_observations_import',
          sumReq.sp,
          { timeoutMs: 6000 }
        );
        if (bounded.length > 0) summaryRows = bounded.map(mapCwcRow);
      } catch {
        summaryRows = observations;
      }
    }

    const result: CwcTelemetryQueryResult = {
      connected: true,
      disclaimer,
      stateFilter,
      districtFilter,
      totalMatchingRows: total,
      limit,
      offset,
      observations,
      stationSummaries: summarizeCwcStations(summaryRows),
      retrievedAt,
    };
    return setCached(cacheKey, result, 2 * 60_000);
  } catch (err) {
    return {
      connected: false,
      error: err instanceof Error ? err.message : 'Unable to query CWC telemetry observations.',
      disclaimer,
      stateFilter,
      districtFilter,
      totalMatchingRows: null,
      limit,
      offset,
      observations: [],
      stationSummaries: [],
      retrievedAt,
    };
  }
}

// ---------- Server-Side Filtered & Paginated Historical Flood Events ----------

export async function queryHistoricalFloodEvents(params: {
  state?: string | null;
  district?: string | null;
  severity?: string | null;
  limit?: number;
  offset?: number;
}): Promise<HistoricalFloodsResult> {
  const retrievedAt = new Date().toISOString();
  const stateFilter = sanitizeFilterTerm(params.state);
  const districtFilter = sanitizeFilterTerm(params.district);
  const severityFilter = sanitizeFilterTerm(params.severity);
  const limit = Math.min(Math.max(Number(params.limit) || 20, 1), 100);
  const offset = Math.max(Number(params.offset) || 0, 0);

  const disclaimer =
    'Historical Flood Inventory records (India Flood Inventory). Represents past documented events — NOT active flood advisories.';

  const cacheKey = `floods:${stateFilter || ''}:${districtFilter || ''}:${severityFilter || ''}:${limit}:${offset}`;
  const cached = getCached<HistoricalFloodsResult>(cacheKey);
  if (cached) return cached;

  try {
    const sp = new URLSearchParams({
      select:
        'uei,start_date,end_date,duration_days,main_cause,location,districts,state,latitude,longitude,severity,area_affected,human_fatality,human_injured,human_displaced,animal_fatality,description_casualties,extent_of_damage,event_source,event_source_id,source_dataset,coverage_note',
      order: 'uei.desc',
      limit: String(limit),
      offset: String(offset),
    });
    if (stateFilter) {
      sp.set('state', `ilike.*${stateFilter}*`);
    }
    if (districtFilter) {
      sp.set('districts', `ilike.*${districtFilter}*`);
    }
    if (severityFilter && severityFilter !== 'all') {
      sp.set('severity', `ilike.*${severityFilter}*`);
    }

    const hasNarrowFilter = Boolean(stateFilter || districtFilter || (severityFilter && severityFilter !== 'all'));
    const { rows, total } = await supabaseGet<Record<string, unknown>>('historical_flood_events', sp, {
      countMode: hasNarrowFilter ? 'exact' : 'estimated',
      timeoutMs: 11500,
    });

    const events: HistoricalFloodEvent[] = rows.map((r) => ({
      uei: String(r.uei || ''),
      startDate: r.start_date ? String(r.start_date) : null,
      endDate: r.end_date ? String(r.end_date) : null,
      durationDays: typeof r.duration_days === 'number' ? r.duration_days : null,
      mainCause: r.main_cause ? String(r.main_cause) : null,
      location: r.location ? String(r.location) : null,
      districts: r.districts ? String(r.districts) : null,
      state: r.state ? String(r.state) : null,
      latitude: typeof r.latitude === 'number' ? r.latitude : null,
      longitude: typeof r.longitude === 'number' ? r.longitude : null,
      severity: r.severity ? String(r.severity) : null,
      areaAffected: r.area_affected ? String(r.area_affected) : null,
      humanFatality: typeof r.human_fatality === 'number' ? r.human_fatality : null,
      humanInjured: typeof r.human_injured === 'number' ? r.human_injured : null,
      humanDisplaced: typeof r.human_displaced === 'number' ? r.human_displaced : null,
      animalFatality: typeof r.animal_fatality === 'number' ? r.animal_fatality : null,
      descriptionCasualties: r.description_casualties ? String(r.description_casualties) : null,
      extentOfDamage: r.extent_of_damage ? String(r.extent_of_damage) : null,
      eventSource: r.event_source ? String(r.event_source) : null,
      eventSourceId: r.event_source_id ? String(r.event_source_id) : null,
      sourceDataset: r.source_dataset ? String(r.source_dataset) : null,
      coverageNote: r.coverage_note ? String(r.coverage_note) : null,
    }));

    const durations = events.map((e) => e.durationDays).filter((v): v is number => v !== null);
    const fatalities = events.map((e) => e.humanFatality).filter((v): v is number => v !== null);
    const displaced = events.map((e) => e.humanDisplaced).filter((v): v is number => v !== null);

    const result: HistoricalFloodsResult = {
      connected: true,
      disclaimer,
      totalMatchingRows: total,
      limit,
      offset,
      events,
      summary: {
        eventsInPage: events.length,
        maxDurationDays: durations.length > 0 ? Math.max(...durations) : null,
        totalFatalitiesReported: fatalities.length > 0 ? fatalities.reduce((a, b) => a + b, 0) : null,
        totalDisplacedReported: displaced.length > 0 ? displaced.reduce((a, b) => a + b, 0) : null,
      },
      retrievedAt,
    };
    return setCached(cacheKey, result, 5 * 60_000);
  } catch (err) {
    const classified = classifySupabaseError(err);
    const stale = getStaleFallback<HistoricalFloodsResult>(cacheKey);
    if (stale && (classified.category === 'timeout' || classified.category === 'network')) {
      return {
        ...stale.value,
        isStale: true,
        lastSuccessAt: stale.savedAt,
        errorCategory: classified.category,
        error: `Showing cached snapshot (${classified.message})`,
      };
    }
    return {
      connected: false,
      error: classified.message,
      disclaimer,
      totalMatchingRows: null,
      limit,
      offset,
      events: [],
      summary: {
        eventsInPage: 0,
        maxDurationDays: null,
        totalFatalitiesReported: null,
        totalDisplacedReported: null,
      },
      retrievedAt,
    };
  }
}

// ---------- Disaster Source Registry (Authoritative Metadata) ----------

export async function fetchDisasterSourceRegistry(): Promise<DisasterSourceRegistryResult> {
  const retrievedAt = new Date().toISOString();
  const cached = getCached<DisasterSourceRegistryResult>('disaster_source_registry_all');
  if (cached) return cached;

  try {
    const sp = new URLSearchParams({
      select:
        'source_code,agency_name,source_name,source_category,official_source_url,connection_mode,data_classification,is_enabled,last_successful_import,record_count,limitations,updated_at',
      order: 'record_count.desc,source_code.asc',
      limit: '100',
    });
    const { rows } = await supabaseGet<Record<string, unknown>>('disaster_source_registry', sp, {
      timeoutMs: 6500,
    });
    const entries: DisasterSourceRegistryEntry[] = rows.map((r) => ({
      sourceCode: String(r.source_code || ''),
      agencyName: String(r.agency_name || ''),
      sourceName: String(r.source_name || ''),
      sourceCategory: String(r.source_category || ''),
      officialSourceUrl: r.official_source_url ? String(r.official_source_url) : null,
      connectionMode: String(r.connection_mode || 'unknown'),
      dataClassification: String(r.data_classification || 'Reference'),
      isEnabled: Boolean(r.is_enabled),
      lastSuccessfulImport: r.last_successful_import ? String(r.last_successful_import) : null,
      recordCount: typeof r.record_count === 'number' ? r.record_count : 0,
      limitations: r.limitations ? String(r.limitations) : null,
      updatedAt: String(r.updated_at || ''),
    }));
    const result: DisasterSourceRegistryResult = { connected: true, entries, retrievedAt };
    return setCached('disaster_source_registry_all', result, 5 * 60_000);
  } catch (err) {
    return {
      connected: false,
      error: err instanceof Error ? err.message : 'Unable to fetch disaster source registry.',
      entries: [],
      retrievedAt,
    };
  }
}

// ---------- External Geocoded Health Facilities (ESRI India — Separate from hospital_directory) ----------

export async function queryExternalHealthFacilities(params: {
  state?: string | null;
  district?: string | null;
  facilityType?: string | null;
  q?: string | null;
  limit?: number;
  offset?: number;
}): Promise<ExternalHealthFacilityQueryResult> {
  const retrievedAt = new Date().toISOString();
  const stateFilter = sanitizeFilterTerm(params.state);
  const districtFilter = sanitizeFilterTerm(params.district);
  const facilityTypeFilter = sanitizeFilterTerm(params.facilityType);
  const q = sanitizeFilterTerm(params.q);
  const limit = Math.min(Math.max(Number(params.limit) || 25, 1), 300);
  const offset = Math.max(Number(params.offset) || 0, 0);

  const disclaimer =
    'Geocoded external health facility map points (ESRI India dataset). Kept strictly separate from National Hospital Directory and live staff capacity. Operational ICU/oxygen/bed readiness: Not reported.';

  const cacheKey = `ext_fac:${stateFilter || ''}:${districtFilter || ''}:${facilityTypeFilter || ''}:${
    q || ''
  }:${limit}:${offset}`;
  const cached = getCached<ExternalHealthFacilityQueryResult>(cacheKey);
  if (cached) return cached;

  try {
    const sp = new URLSearchParams({
      select:
        'source_code,external_id,facility_name,facility_type,state,district,address,locality,pincode,latitude,longitude,source_url,source_snapshot_date,verification_status',
      order: 'state.asc,district.asc,facility_name.asc',
      limit: String(limit),
      offset: String(offset),
    });
    if (stateFilter) {
      const normalizedState = stateFilter.toLowerCase();
      if (normalizedState.includes('jammu') && normalizedState.includes('kashmir')) {
        sp.set('state', 'ilike.*Jammu*');
      } else {
        sp.set('state', `ilike.*${stateFilter}*`);
      }
    }
    if (districtFilter) {
      sp.set('district', `ilike.*${districtFilter}*`);
    }
    if (facilityTypeFilter && facilityTypeFilter !== 'all') {
      sp.set('facility_type', `ilike.*${facilityTypeFilter}*`);
    }
    if (q) {
      sp.set('or', `(facility_name.ilike.*${q}*,district.ilike.*${q}*,locality.ilike.*${q}*,address.ilike.*${q}*)`);
    }

    const hasNarrowFilter = Boolean(stateFilter || districtFilter || (facilityTypeFilter && facilityTypeFilter !== 'all') || q);
    const { rows, total } = await supabaseGet<Record<string, unknown>>('external_health_facility_map_points', sp, {
      countMode: hasNarrowFilter ? 'exact' : 'estimated',
      timeoutMs: 11500,
    });

    const records: ExternalHealthFacilityPoint[] = rows.map((r) => ({
      sourceCode: String(r.source_code || 'ESRI_IND_HEALTH_FACILITY'),
      externalId: String(r.external_id || ''),
      facilityName: String(r.facility_name || 'Unnamed Health Facility'),
      facilityType: r.facility_type ? String(r.facility_type) : null,
      state: String(r.state || ''),
      district: String(r.district || ''),
      address: r.address ? String(r.address) : null,
      locality: r.locality ? String(r.locality) : null,
      pincode: r.pincode ? String(r.pincode) : null,
      latitude: typeof r.latitude === 'number' ? r.latitude : null,
      longitude: typeof r.longitude === 'number' ? r.longitude : null,
      sourceUrl: r.source_url ? String(r.source_url) : null,
      sourceSnapshotDate: r.source_snapshot_date ? String(r.source_snapshot_date) : null,
      verificationStatus: r.verification_status ? String(r.verification_status) : null,
    }));

    const result: ExternalHealthFacilityQueryResult = {
      connected: true,
      disclaimer,
      stateFilter,
      districtFilter,
      facilityTypeFilter,
      totalMatchingRows: total,
      limit,
      offset,
      records,
      retrievedAt,
    };
    return setCached(cacheKey, result, 5 * 60_000);
  } catch (err) {
    const classified = classifySupabaseError(err);
    const stale = getStaleFallback<ExternalHealthFacilityQueryResult>(cacheKey);
    if (stale && (classified.category === 'timeout' || classified.category === 'network')) {
      return {
        ...stale.value,
        isStale: true,
        lastSuccessAt: stale.savedAt,
        errorCategory: classified.category,
        error: `Showing cached snapshot (${classified.message})`,
      };
    }
    return {
      connected: false,
      error: classified.message,
      errorCategory: classified.category,
      disclaimer,
      stateFilter,
      districtFilter,
      facilityTypeFilter,
      totalMatchingRows: null,
      limit,
      offset,
      records: [],
      retrievedAt,
    };
  }
}

// ---------- Official Disaster Alert Archive (Supabase Read-Only) ----------

export async function queryDisasterAlertArchive(params: {
  state?: string | null;
  hazardType?: string | null;
  limit?: number;
  offset?: number;
}): Promise<DisasterAlertArchiveResult> {
  const retrievedAt = new Date().toISOString();
  const stateFilter = sanitizeFilterTerm(params.state);
  const hazardFilter = sanitizeFilterTerm(params.hazardType);
  const limit = Math.min(Math.max(Number(params.limit) || 25, 1), 100);
  const offset = Math.max(Number(params.offset) || 0, 0);

  const disclaimer =
    'Archived official NDMA SACHET alerts stored in Supabase disaster_alert_archive. Past/archived advisories are separated from live active feeds.';

  const cacheKey = `alert_arch:${stateFilter || ''}:${hazardFilter || ''}:${limit}:${offset}`;
  const cached = getCached<DisasterAlertArchiveResult>(cacheKey);
  if (cached) return cached;

  try {
    const sp = new URLSearchParams({
      select:
        'id,source_code,external_alert_id,alert_title,alert_description,hazard_type,severity,state,district,location,latitude,longitude,issued_at,expires_at,source_url,verification_status,imported_at',
      order: 'issued_at.desc.nullslast,id.desc',
      limit: String(limit),
      offset: String(offset),
    });
    if (stateFilter) {
      sp.set('or', `(state.ilike.*${stateFilter}*,location.ilike.*${stateFilter}*,district.ilike.*${stateFilter}*)`);
    }
    if (hazardFilter && hazardFilter !== 'all') {
      sp.set('hazard_type', `ilike.*${hazardFilter}*`);
    }

    const hasNarrowFilter = Boolean(stateFilter || (hazardFilter && hazardFilter !== 'all'));
    const { rows, total } = await supabaseGet<Record<string, unknown>>('disaster_alert_archive', sp, {
      countMode: hasNarrowFilter ? 'exact' : 'estimated',
      timeoutMs: 11500,
    });

    const records: DisasterAlertArchiveRecord[] = rows.map((r) => ({
      id: typeof r.id === 'number' || typeof r.id === 'string' ? r.id : String(r.external_alert_id || ''),
      sourceCode: String(r.source_code || 'NDMA_SACHET'),
      externalAlertId: String(r.external_alert_id || ''),
      alertTitle: String(r.alert_title || 'Archived Official Alert'),
      alertDescription: r.alert_description ? String(r.alert_description) : null,
      hazardType: r.hazard_type ? String(r.hazard_type) : null,
      severity: r.severity ? String(r.severity) : null,
      state: r.state ? String(r.state) : null,
      district: r.district ? String(r.district) : null,
      location: r.location ? String(r.location) : null,
      latitude: typeof r.latitude === 'number' ? r.latitude : null,
      longitude: typeof r.longitude === 'number' ? r.longitude : null,
      issuedAt: r.issued_at ? String(r.issued_at) : null,
      expiresAt: r.expires_at ? String(r.expires_at) : null,
      sourceUrl: r.source_url ? String(r.source_url) : null,
      verificationStatus: r.verification_status ? String(r.verification_status) : null,
      importedAt: String(r.imported_at || ''),
    }));

    const result: DisasterAlertArchiveResult = {
      connected: true,
      disclaimer,
      totalMatchingRows: total,
      limit,
      offset,
      records,
      retrievedAt,
    };
    return setCached(cacheKey, result, 3 * 60_000);
  } catch (err) {
    const classified = classifySupabaseError(err);
    const stale = getStaleFallback<DisasterAlertArchiveResult>(cacheKey);
    if (stale && (classified.category === 'timeout' || classified.category === 'network')) {
      return {
        ...stale.value,
        isStale: true,
        lastSuccessAt: stale.savedAt,
        errorCategory: classified.category,
        error: `Showing cached snapshot (${classified.message})`,
      };
    }
    return {
      connected: false,
      error: classified.message,
      errorCategory: classified.category,
      disclaimer,
      totalMatchingRows: null,
      limit,
      offset,
      records: [],
      retrievedAt,
    };
  }
}

// ---------- Live Hazard Observations (Supabase Read-Only Synced Feed) ----------

export async function queryLiveHazardObservations(params: {
  sourceCode?: string | null;
  hazardType?: string | null;
  limit?: number;
  offset?: number;
}): Promise<LiveHazardObservationResult> {
  const retrievedAt = new Date().toISOString();
  const sourceFilter = sanitizeFilterTerm(params.sourceCode);
  const hazardFilter = sanitizeFilterTerm(params.hazardType);
  const limit = Math.min(Math.max(Number(params.limit) || 25, 1), 100);
  const offset = Math.max(Number(params.offset) || 0, 0);

  const disclaimer =
    'Recent hazard observations recorded in Supabase live_hazard_observations (NDMA SACHET & USGS Earthquakes). Check observed_at timestamps before acting.';

  const cacheKey = `live_haz_obs:${sourceFilter || ''}:${hazardFilter || ''}:${limit}:${offset}`;
  const cached = getCached<LiveHazardObservationResult>(cacheKey);
  if (cached) return cached;

  try {
    const sp = new URLSearchParams({
      select:
        'id,source_code,external_id,hazard_type,title,description,severity,state,district,location,latitude,longitude,observed_at,source_url,data_classification,source_verification,fetched_at',
      order: 'observed_at.desc.nullslast,id.desc',
      limit: String(limit),
      offset: String(offset),
    });
    if (sourceFilter && sourceFilter !== 'all') {
      sp.set('source_code', `eq.${sourceFilter}`);
    }
    if (hazardFilter && hazardFilter !== 'all') {
      sp.set('hazard_type', `ilike.*${hazardFilter}*`);
    }

    const hasNarrowFilter = Boolean((sourceFilter && sourceFilter !== 'all') || (hazardFilter && hazardFilter !== 'all'));
    const { rows, total } = await supabaseGet<Record<string, unknown>>('live_hazard_observations', sp, {
      countMode: hasNarrowFilter ? 'exact' : 'estimated',
      timeoutMs: 11500,
    });

    const records: LiveHazardObservationRecord[] = rows.map((r) => ({
      id: typeof r.id === 'number' || typeof r.id === 'string' ? r.id : String(r.external_id || ''),
      sourceCode: String(r.source_code || ''),
      externalId: String(r.external_id || ''),
      hazardType: r.hazard_type ? String(r.hazard_type) : null,
      title: String(r.title || 'Hazard Observation'),
      description: r.description ? String(r.description) : null,
      severity: r.severity ? String(r.severity) : null,
      state: r.state ? String(r.state) : null,
      district: r.district ? String(r.district) : null,
      location: r.location ? String(r.location) : null,
      latitude: typeof r.latitude === 'number' ? r.latitude : null,
      longitude: typeof r.longitude === 'number' ? r.longitude : null,
      observedAt: r.observed_at ? String(r.observed_at) : null,
      sourceUrl: r.source_url ? String(r.source_url) : null,
      dataClassification: r.data_classification ? String(r.data_classification) : null,
      sourceVerification: r.source_verification ? String(r.source_verification) : null,
      fetchedAt: r.fetched_at ? String(r.fetched_at) : null,
    }));

    const result: LiveHazardObservationResult = {
      connected: true,
      disclaimer,
      totalMatchingRows: total,
      limit,
      offset,
      records,
      retrievedAt,
    };
    return setCached(cacheKey, result, 2 * 60_000);
  } catch (err) {
    const classified = classifySupabaseError(err);
    const stale = getStaleFallback<LiveHazardObservationResult>(cacheKey);
    if (stale && (classified.category === 'timeout' || classified.category === 'network')) {
      return {
        ...stale.value,
        isStale: true,
        lastSuccessAt: stale.savedAt,
        errorCategory: classified.category,
        error: `Showing cached snapshot (${classified.message})`,
      };
    }
    return {
      connected: false,
      error: classified.message,
      errorCategory: classified.category,
      disclaimer,
      totalMatchingRows: null,
      limit,
      offset,
      records: [],
      retrievedAt,
    };
  }
}

// ---------- Server-Side Facility Directory, Map Points, Capacity & Baseline ----------

function isValidIndiaCoord(lat: unknown, lng: unknown): boolean {
  if (typeof lat !== 'number' || typeof lng !== 'number') return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat === 0 && lng === 0) return false;
  return lat >= 6.0 && lat <= 38.5 && lng >= 68.0 && lng <= 98.5;
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function districtVariantsForQuery(district: string): string[] {
  const clean = district.trim();
  const title = clean.replace(/\b\w/g, (ch) => ch.toUpperCase());
  const lower = clean.toLowerCase();
  const upper = clean.toUpperCase();
  const variants = new Set<string>([clean, title, lower, upper]);
  for (const v of [clean, title, upper]) {
    if (v.toLowerCase().includes(' and ')) variants.add(v.replace(/ and /gi, ' & '));
    if (v.includes(' & ')) variants.add(v.replace(/ & /g, ' and '));
  }
  return Array.from(variants);
}

function statesContradict(expectedState: string | null | undefined, actualState: string | null | undefined): boolean {
  if (!expectedState || expectedState === 'all') return false;
  if (!actualState) return false;
  const normActual = actualState.trim().toLowerCase().replace(/&/g, 'and');
  if (!normActual || normActual === 'india' || normActual === 'unknown' || normActual === 'not reported') {
    return false;
  }
  const expectedVariants = stateVariantsForQuery(expectedState).map((v) =>
    v.trim().toLowerCase().replace(/&/g, 'and')
  );
  return !expectedVariants.includes(normActual);
}

function applyGeoGuardAndDistance(
  rec: ServerFacilityRecord,
  centerLat: number | null,
  centerLng: number | null,
  radiusKm: number | null,
  expectedState: string | null
): ServerFacilityRecord | null {
  if (statesContradict(expectedState, rec.stateName)) {
    return null;
  }
  if (centerLat !== null && centerLng !== null && rec.hasValidCoords && rec.lat !== null && rec.lng !== null) {
    const dist = haversineKm(centerLat, centerLng, rec.lat, rec.lng);
    const maxPlausibleKm = Math.max((radiusKm || 25) * 3, 150);
    if (dist > maxPlausibleKm) {
      return {
        ...rec,
        lat: null,
        lng: null,
        hasValidCoords: false,
        distanceKm: null,
      };
    }
    return {
      ...rec,
      distanceKm: Math.round(dist * 10) / 10,
    };
  }
  return {
    ...rec,
    distanceKm: null,
  };
}

function classifyServerCategory(
  facilityType: string,
  name: string
): 'hospital' | 'clinic_emergency' | 'blood_pharmacy' {
  const hay = `${facilityType} ${name}`.toLowerCase();
  if (/\b(blood|pharmacy|chemist|drug|medical store|red cross blood)\b/.test(hay)) {
    return 'blood_pharmacy';
  }
  if (
    /\b(clinic|phc|chc|sub[\s-]?cent(re|er)|subcentre|primary health|community health|first aid|relief post|dispensary|emergency post|trauma post|health post|health centre|health facility)\b/.test(
      hay
    )
  ) {
    return 'clinic_emergency';
  }
  return 'hospital';
}

function classifyServerOwnership(
  facilityType: string,
  name: string
): 'government' | 'private' | 'other' {
  const hay = `${facilityType} ${name}`.toLowerCase();
  if (
    /\b(govt|government|district|sub-district|sub-divisional|chc|phc|aiims|esic|railway|defence|military|municipal|mcgm|bmc|medical college|state|public|civil|referral|nitrd|safdarjung|vmmc)\b/.test(
      hay
    )
  ) {
    return 'government';
  }
  if (
    /\b(private|trust|charity|mission|apollo|fortis|max|medanta|narayana|manipal|kims|care|clinic|nursing home|multispecialty|multispeciality)\b/.test(
      hay
    )
  ) {
    return 'private';
  }
  return 'other';
}

function inferServerHospitalType(row: Record<string, unknown>): string {
  const explicit = String(row.hospital_care_type || row.hospital_category || '').trim();
  if (explicit) return explicit;
  const n = String(row.hospital_name || '').toLowerCase();
  if (/\b(sub[\s-]?cent(re|er)|sc\b)\b/.test(n)) return 'Sub-Centre';
  if (/\b(phc|primary health\s*(cent(re|er)|cetre|unit))\b/.test(n)) return 'Primary Health Centre';
  if (/\b(chc|community health\s*(cent(re|er)))\b/.test(n)) return 'Community Health Centre';
  if (/\b(sub[\s-]?(district|divisional)\s*hospital|sdh)\b/.test(n)) return 'Sub-District Hospital';
  if (/\b(district hospital|dh\b|civil hospital|general hospital)\b/.test(n)) return 'District Hospital';
  if (/\b(medical college|aiims|vmmc|nitrd)\b/.test(n)) return 'Medical College / Tertiary Hospital';
  if (/\b(maternity|nursing home)\b/.test(n)) return 'Maternity / Nursing Home';
  if (/\b(blood bank)\b/.test(n)) return 'Blood Bank';
  if (/\b(dispensary|clinic|arogya|kendra|health post|first aid)\b/.test(n)) return 'Clinic / Health Centre';
  if (/\b(hospital|instit|sanatorium)\b/.test(n)) return 'Hospital';
  return 'Health Facility';
}

function normalizeHospitalMatchKey(name: string | null | undefined): string {
  if (!name) return '';
  return name
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/&/g, 'and')
    .replace(/new delhi|delhi/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function stateVariantsForQuery(state: string): string[] {
  const clean = state.trim();
  const lower = clean.toLowerCase();
  const variants = new Set<string>([clean]);
  if (lower.includes(' and ')) variants.add(clean.replace(/ and /gi, ' & '));
  if (lower.includes(' & ')) variants.add(clean.replace(/ & /g, ' and '));
  if (lower === 'delhi' || lower === 'nct of delhi' || lower === 'new delhi') {
    variants.add('Delhi');
    variants.add('NCT of Delhi');
    variants.add('New Delhi');
  }
  if (lower.includes('jammu') && lower.includes('kashmir')) {
    variants.add('Jammu and Kashmir');
    variants.add('Jammu & Kashmir');
  }
  if (lower.includes('andaman') && lower.includes('nicobar')) {
    variants.add('Andaman and Nicobar Islands');
    variants.add('Andaman & Nicobar Islands');
  }
  if (lower.includes('dadra') || lower.includes('daman')) {
    variants.add('Dadra and Nagar Haveli and Daman and Diu');
    variants.add('Dadra & Nagar Haveli and Daman & Diu');
  }
  return Array.from(variants);
}

interface CachedCapacityBundle {
  byHospitalKey: Map<
    string,
    {
      summary: FacilityCapacitySummary;
      units: DailyHospitalCapacityRecord[];
    }
  >;
  syntheticHospitalRecords: ServerFacilityRecord[];
}

function inferCapacityHospitalLocation(name: string): { state: string; district: string; address: string } {
  const lower = name.toLowerCase();
  if (lower.includes('aiims') && lower.includes('delhi')) {
    return {
      state: 'Delhi',
      district: 'South Delhi',
      address: 'Sri Aurobindo Marg, Ansari Nagar, New Delhi',
    };
  }
  if (lower.includes('safdarjung') || lower.includes('vmmc')) {
    return {
      state: 'Delhi',
      district: 'South Delhi',
      address: 'Ansari Nagar West, New Delhi',
    };
  }
  if (lower.includes('nitrd') || lower.includes('tb & respiratory')) {
    return {
      state: 'Delhi',
      district: 'South Delhi',
      address: 'Sri Aurobindo Marg, Mehrauli, New Delhi',
    };
  }
  return {
    state: 'Delhi',
    district: 'New Delhi',
    address: 'New Delhi',
  };
}

async function loadLatestCapacityBundle(): Promise<CachedCapacityBundle> {
  const cached = getCached<CachedCapacityBundle>('latest_capacity_bundle_v1');
  if (cached) return cached;

  let rows: Record<string, unknown>[] = [];
  try {
    const res = await supabaseGet<Record<string, unknown>>(
      'hospital_capacity_latest_by_facility',
      new URLSearchParams({ select: '*', order: 'hospital_name.asc', limit: '200' }),
      { timeoutMs: 7000 }
    );
    rows = res.rows;
  } catch {
    rows = [];
  }

  if (rows.length === 0) {
    try {
      const res = await supabaseGet<Record<string, unknown>>(
        'daily_hospital_capacity',
        new URLSearchParams({ select: '*', order: 'report_date.desc,id.asc', limit: '200' }),
        { timeoutMs: 7000 }
      );
      rows = res.rows;
    } catch {
      rows = [];
    }
  }

  const byExactName = new Map<string, DailyHospitalCapacityRecord[]>();
  rows.forEach((r, idx) => {
    const rec: DailyHospitalCapacityRecord = {
      id: typeof r.id === 'number' ? r.id : idx + 1,
      reportDate: String(r.report_date || ''),
      hospitalName: String(r.hospital_name || ''),
      departmentOrUnit: r.department_or_unit ? String(r.department_or_unit) : null,
      bedCategory: r.bed_category ? String(r.bed_category) : null,
      totalBeds: typeof r.total_beds === 'number' ? r.total_beds : null,
      occupiedBeds: typeof r.occupied_beds === 'number' ? r.occupied_beds : null,
      vacantBeds: typeof r.vacant_beds === 'number' ? r.vacant_beds : null,
      totalAsReported: typeof r.total_as_reported === 'number' ? r.total_as_reported : null,
      occupiedAsReported: typeof r.occupied_as_reported === 'number' ? r.occupied_as_reported : null,
      vacantAsReported: typeof r.vacant_as_reported === 'number' ? r.vacant_as_reported : null,
      sourceFile: r.source_file ? String(r.source_file) : null,
      sourceNote: r.source_note ? String(r.source_note) : null,
      importedAt: String(r.imported_at || ''),
    };
    if (!rec.hospitalName) return;
    const list = byExactName.get(rec.hospitalName) || [];
    list.push(rec);
    byExactName.set(rec.hospitalName, list);
  });

  const byHospitalKey = new Map<
    string,
    { summary: FacilityCapacitySummary; units: DailyHospitalCapacityRecord[] }
  >();
  const syntheticHospitalRecords: ServerFacilityRecord[] = [];

  for (const [hospitalName, units] of byExactName.entries()) {
    const sumNum = (vals: Array<number | null>) => {
      const valid = vals.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
      return valid.length > 0 ? valid.reduce((a, b) => a + b, 0) : null;
    };
    const icuUnits = units.filter((u) =>
      `${u.bedCategory || ''} ${u.departmentOrUnit || ''}`.toLowerCase().includes('icu')
    );
    const oxygenUnits = units.filter((u) =>
      `${u.bedCategory || ''} ${u.departmentOrUnit || ''}`.toLowerCase().includes('oxygen')
    );
    const first = units[0];
    const summary: FacilityCapacitySummary = {
      reportDate: first.reportDate || '2026-11-26',
      hospitalName,
      sourceFile: first.sourceFile,
      sourceNote: first.sourceNote,
      unitsCount: units.length,
      totalBeds: sumNum(units.map((u) => u.totalBeds)),
      occupiedBeds: sumNum(units.map((u) => u.occupiedBeds)),
      vacantBeds: sumNum(units.map((u) => u.vacantBeds)),
      icuBedsTotal: sumNum(icuUnits.map((u) => u.totalBeds)),
      icuBedsOccupied: sumNum(icuUnits.map((u) => u.occupiedBeds)),
      icuBedsVacant: sumNum(icuUnits.map((u) => u.vacantBeds)),
      oxygenBedsTotal: sumNum(oxygenUnits.map((u) => u.totalBeds)),
      isHistoricalSnapshot: true,
    };

    const key = normalizeHospitalMatchKey(hospitalName);
    if (key) {
      byHospitalKey.set(key, { summary, units });
    }
    const slug = hospitalName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48);
    const loc = inferCapacityHospitalLocation(hospitalName);
    syntheticHospitalRecords.push({
      id: `capacity-${slug}`,
      sourceKey: 'hospital_directory',
      name: hospitalName,
      facilityType: 'Medical College / Tertiary Hospital',
      category: 'hospital',
      ownership: 'government',
      stateName: loc.state,
      districtName: loc.district,
      subdistrict: null,
      address: loc.address,
      locality: null,
      pincode: null,
      lat: null,
      lng: null,
      hasValidCoords: false,
      phone: '',
      telephone: null,
      mobileNumber: null,
      emergencyNumber: null,
      ambulancePhone: null,
      bloodbankPhone: null,
      helpline: null,
      primaryEmail: null,
      secondaryEmail: null,
      website: null,
      specialties: units
        .map((u) => u.departmentOrUnit)
        .filter((v): v is string => Boolean(v))
        .slice(0, 6)
        .join(', '),
      facilities: 'Reported ICU / Specialty Units (Snapshot Report)',
      medicineSystem: 'Allopathy',
      accreditation: null,
      registrationNumber: null,
      emergencyServices: null,
      directoryTotalBeds: summary.totalBeds,
      sourceFile: summary.sourceFile,
      sourceAsOf: summary.reportDate,
      sourceUrl: null,
      verificationStatus: 'Official capacity snapshot',
      importedAt: first.importedAt || null,
      capacitySummary: summary,
    });
  }

  return setCached('latest_capacity_bundle_v1', { byHospitalKey, syntheticHospitalRecords }, 5 * 60_000);
}

function findMatchingCapacity(
  hospitalName: string,
  bundle: CachedCapacityBundle
): { summary: FacilityCapacitySummary; units: DailyHospitalCapacityRecord[] } | null {
  const key = normalizeHospitalMatchKey(hospitalName);
  if (!key) return null;
  const direct = bundle.byHospitalKey.get(key);
  if (direct) return direct;
  for (const [capKey, entry] of bundle.byHospitalKey.entries()) {
    if (key.length >= 8 && (capKey.includes(key) || key.includes(capKey))) {
      return entry;
    }
  }
  return null;
}

function mapHospitalDirectoryRow(
  r: Record<string, unknown>,
  capBundle: CachedCapacityBundle
): ServerFacilityRecord {
  const name = String(r.hospital_name || 'Unnamed Facility');
  const facilityType = inferServerHospitalType(r);
  const lat = typeof r.latitude === 'number' ? r.latitude : null;
  const lng = typeof r.longitude === 'number' ? r.longitude : null;
  const hasValidCoords = isValidIndiaCoord(lat, lng);
  const emergencyNumber = r.emergency_number ? String(r.emergency_number) : null;
  const mobileNumber = r.mobile_number ? String(r.mobile_number) : null;
  const telephone = r.telephone ? String(r.telephone) : null;
  const ambulancePhone = r.ambulance_phone ? String(r.ambulance_phone) : null;
  const bloodbankPhone = r.bloodbank_phone ? String(r.bloodbank_phone) : null;
  const helpline = r.helpline ? String(r.helpline) : null;
  const phone = emergencyNumber || mobileNumber || telephone || ambulancePhone || helpline || '';
  const matchedCap = findMatchingCapacity(name, capBundle);

  return {
    id: `supabase-${String(r.hospital_id || '')}`,
    sourceKey: 'hospital_directory',
    name,
    facilityType,
    category: classifyServerCategory(facilityType, name),
    ownership: classifyServerOwnership(facilityType, name),
    stateName: String(r.state || 'India'),
    districtName: String(r.district || 'Not reported'),
    subdistrict: r.subdistrict ? String(r.subdistrict) : null,
    address: r.address ? String(r.address) : r.location_description ? String(r.location_description) : null,
    locality: r.location_description ? String(r.location_description) : null,
    pincode: r.pincode ? String(r.pincode) : null,
    lat: hasValidCoords ? lat : null,
    lng: hasValidCoords ? lng : null,
    hasValidCoords,
    phone,
    telephone,
    mobileNumber,
    emergencyNumber,
    ambulancePhone,
    bloodbankPhone,
    helpline,
    primaryEmail: r.primary_email ? String(r.primary_email) : null,
    secondaryEmail: r.secondary_email ? String(r.secondary_email) : null,
    website: r.website ? String(r.website) : null,
    specialties: r.specialties ? String(r.specialties) : null,
    facilities: r.facilities ? String(r.facilities) : null,
    medicineSystem: r.medicine_system ? String(r.medicine_system) : null,
    accreditation: r.accreditation ? String(r.accreditation) : null,
    registrationNumber: r.registration_number ? String(r.registration_number) : null,
    emergencyServices: r.emergency_services ? String(r.emergency_services) : null,
    directoryTotalBeds:
      typeof r.total_beds === 'number'
        ? r.total_beds
        : matchedCap?.summary.totalBeds ?? null,
    sourceFile: r.source_file ? String(r.source_file) : null,
    sourceAsOf: r.source_as_of ? String(r.source_as_of) : null,
    sourceUrl: null,
    verificationStatus: r.verification_status ? String(r.verification_status) : null,
    importedAt: r.imported_at ? String(r.imported_at) : null,
    capacitySummary: matchedCap?.summary ?? null,
  };
}

function mapEsriFacilityRow(r: Record<string, unknown>): ServerFacilityRecord {
  const name = String(r.facility_name || 'Unnamed Health Facility');
  const facilityType = r.facility_type ? String(r.facility_type) : 'Health Facility';
  const lat = typeof r.latitude === 'number' ? r.latitude : null;
  const lng = typeof r.longitude === 'number' ? r.longitude : null;
  const hasValidCoords = isValidIndiaCoord(lat, lng);
  const sourceCode = String(r.source_code || 'ESRI_IND_HEALTH_FACILITY');
  const externalId = String(r.external_id || '');
  return {
    id: `esri-${sourceCode}-${externalId}`,
    sourceKey: 'esri_external',
    name,
    facilityType,
    category: classifyServerCategory(facilityType, name),
    ownership: classifyServerOwnership(facilityType, name),
    stateName: String(r.state || 'India'),
    districtName: String(r.district || 'Not reported'),
    subdistrict: null,
    address: r.address ? String(r.address) : r.locality ? String(r.locality) : null,
    locality: r.locality ? String(r.locality) : null,
    pincode: r.pincode ? String(r.pincode) : null,
    lat: hasValidCoords ? lat : null,
    lng: hasValidCoords ? lng : null,
    hasValidCoords,
    phone: '',
    telephone: null,
    mobileNumber: null,
    emergencyNumber: null,
    ambulancePhone: null,
    bloodbankPhone: null,
    helpline: null,
    primaryEmail: null,
    secondaryEmail: null,
    website: null,
    specialties: null,
    facilities: null,
    medicineSystem: null,
    accreditation: null,
    registrationNumber: null,
    emergencyServices: null,
    directoryTotalBeds: null,
    sourceFile: sourceCode,
    sourceAsOf: r.source_snapshot_date ? String(r.source_snapshot_date) : null,
    sourceUrl: r.source_url ? String(r.source_url) : null,
    verificationStatus: r.verification_status ? String(r.verification_status) : null,
    importedAt: null,
    capacitySummary: null,
  };
}

function buildHospitalDirectorySearchParams(params: {
  q: string | null;
  state: string | null;
  district: string | null;
  category: string | null;
  ownership: string | null;
  hasCoords: string | null;
  hasContact: string | null;
}): URLSearchParams {
  const sp = new URLSearchParams();
  const andConditions: string[] = [];

  if (params.state && params.state !== 'all') {
    const variants = stateVariantsForQuery(params.state).map((v) => `"${v}"`).join(',');
    sp.set('state', `in.(${variants})`);
  }
  if (params.district && params.district !== 'all') {
    const variants = districtVariantsForQuery(params.district).map((v) => `"${v}"`).join(',');
    sp.set('district', `in.(${variants})`);
  }
  if (params.q) {
    andConditions.push(
      `or(hospital_name.ilike.*${params.q}*,district.ilike.*${params.q}*,address.ilike.*${params.q}*,hospital_category.ilike.*${params.q}*,hospital_care_type.ilike.*${params.q}*)`
    );
  }
  if (params.category === 'clinic_emergency') {
    andConditions.push(
      'or(hospital_care_type.ilike.*PHC*,hospital_care_type.ilike.*CHC*,hospital_care_type.ilike.*Clinic*,hospital_care_type.ilike.*Primary Health*,hospital_care_type.ilike.*Community Health*,hospital_name.ilike.*PHC*,hospital_name.ilike.*CHC*,hospital_name.ilike.*Sub Cent*,hospital_name.ilike.*Sub-Cent*,hospital_name.ilike.*Subcent*,hospital_name.ilike.*Primary Health*,hospital_name.ilike.*Community Health*,hospital_name.ilike.*Dispensary*,hospital_name.ilike.*Clinic*)'
    );
  } else if (params.category === 'blood_pharmacy') {
    andConditions.push(
      'or(hospital_name.ilike.*Blood*,hospital_name.ilike.*Pharmacy*,hospital_category.ilike.*Blood*,hospital_care_type.ilike.*Blood*)'
    );
  } else if (params.category === 'hospital') {
    andConditions.push(
      'and(hospital_name.not.ilike.*Sub Cent*,hospital_name.not.ilike.*Sub-Cent*,hospital_name.not.ilike.*PHC*,hospital_name.not.ilike.*Primary Health*,hospital_name.not.ilike.*Dispensary*,hospital_name.not.ilike.*Blood Bank*)'
    );
  }

  if (params.ownership === 'government') {
    andConditions.push(
      'or(hospital_category.ilike.*Government*,hospital_category.ilike.*Public*,hospital_name.ilike.*District Hospital*,hospital_name.ilike.*CHC*,hospital_name.ilike.*PHC*,hospital_name.ilike.*Civil Hospital*,hospital_name.ilike.*Medical College*,hospital_name.ilike.*AIIMS*)'
    );
  } else if (params.ownership === 'private') {
    andConditions.push(
      'or(hospital_category.ilike.*Private*,hospital_category.ilike.*Trust*,hospital_name.ilike.*Nursing Home*,hospital_name.ilike.*Clinic*,hospital_name.ilike.*Apollo*,hospital_name.ilike.*Fortis*,hospital_name.ilike.*Max*)'
    );
  }

  if (params.hasCoords === 'with_coords') {
    andConditions.push('and(latitude.not.is.null,longitude.not.is.null,latitude.gte.6,latitude.lte.38.5,longitude.gte.68,longitude.lte.98.5)');
  } else if (params.hasCoords === 'without_coords') {
    andConditions.push('or(latitude.is.null,longitude.is.null)');
  }

  if (params.hasContact === 'available') {
    andConditions.push(
      'or(telephone.not.is.null,mobile_number.not.is.null,emergency_number.not.is.null,ambulance_phone.not.is.null,helpline.not.is.null)'
    );
  }

  if (andConditions.length === 1 && andConditions[0].startsWith('or(')) {
    sp.set('or', `(${andConditions[0].slice(3, -1)})`);
  } else if (andConditions.length === 1 && andConditions[0].startsWith('and(')) {
    sp.set('and', `(${andConditions[0].slice(4, -1)})`);
  } else if (andConditions.length > 0) {
    sp.set('and', `(${andConditions.join(',')})`);
  }

  return sp;
}

function buildEsriSearchParams(params: {
  q: string | null;
  state: string | null;
  district: string | null;
  category: string | null;
  hasCoords: string | null;
}): URLSearchParams | null {
  if (params.hasCoords === 'without_coords') {
    return null;
  }
  const sp = new URLSearchParams();
  const andConditions: string[] = [];

  if (params.state && params.state !== 'all') {
    const variants = stateVariantsForQuery(params.state).map((v) => `"${v}"`).join(',');
    sp.set('state', `in.(${variants})`);
  }
  if (params.district && params.district !== 'all') {
    const variants = districtVariantsForQuery(params.district).map((v) => `"${v}"`).join(',');
    sp.set('district', `in.(${variants})`);
  }
  if (params.q) {
    andConditions.push(
      `or(facility_name.ilike.*${params.q}*,district.ilike.*${params.q}*,locality.ilike.*${params.q}*,address.ilike.*${params.q}*,facility_type.ilike.*${params.q}*)`
    );
  }
  if (params.category === 'hospital') {
    andConditions.push('or(facility_type.ilike.*Hospital*,facility_name.ilike.*Hospital*)');
  } else if (params.category === 'clinic_emergency') {
    andConditions.push(
      'or(facility_type.ilike.*PHC*,facility_type.ilike.*CHC*,facility_type.ilike.*Sub*,facility_type.ilike.*Clinic*,facility_name.ilike.*PHC*,facility_name.ilike.*CHC*,facility_name.ilike.*Sub*)'
    );
  } else if (params.category === 'blood_pharmacy') {
    andConditions.push('or(facility_name.ilike.*Blood*,facility_name.ilike.*Pharmacy*)');
  }

  if (andConditions.length === 1 && andConditions[0].startsWith('or(')) {
    sp.set('or', `(${andConditions[0].slice(3, -1)})`);
  } else if (andConditions.length === 1 && andConditions[0].startsWith('and(')) {
    sp.set('and', `(${andConditions[0].slice(4, -1)})`);
  } else if (andConditions.length > 0) {
    sp.set('and', `(${andConditions.join(',')})`);
  }

  return sp;
}

export async function queryPaginatedFacilityDirectory(params: {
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
}): Promise<PaginatedFacilitiesResult> {
  const retrievedAt = new Date().toISOString();
  const q = sanitizeFilterTerm(params.q);
  const state = sanitizeFilterTerm(params.state);
  const district = sanitizeFilterTerm(params.district);
  const locality = sanitizeFilterTerm(params.locality);
  const centerLat = isValidIndiaCoord(params.lat, params.lng) ? Number(params.lat) : null;
  const centerLng = isValidIndiaCoord(params.lat, params.lng) ? Number(params.lng) : null;
  const radiusKm =
    typeof params.radiusKm === 'number' && Number.isFinite(params.radiusKm)
      ? Math.min(Math.max(params.radiusKm, 5), 100)
      : 25;
  const category = sanitizeFilterTerm(params.category, 40) || 'all';
  const source = sanitizeFilterTerm(params.source, 40) || 'all';
  const ownership = sanitizeFilterTerm(params.ownership, 40) || 'all';
  const hasCoords = sanitizeFilterTerm(params.hasCoords, 40) || 'all';
  const hasContact = sanitizeFilterTerm(params.hasContact, 40) || 'all';
  const hasBeds = sanitizeFilterTerm(params.hasBeds, 40) || 'all';
  const pageSize = Math.min(Math.max(Number(params.limit) || 25, 1), 50);
  const page = Math.max(Number(params.page) || 1, 1);

  const cacheKey = `fac_dir:${q || ''}:${state || ''}:${district || ''}:${locality || ''}:${
    centerLat !== null ? centerLat.toFixed(3) : ''
  }:${centerLng !== null ? centerLng.toFixed(3) : ''}:${radiusKm}:${category}:${source}:${ownership}:${hasCoords}:${hasContact}:${hasBeds}:${page}:${pageSize}`;
  const cached = getCached<PaginatedFacilitiesResult>(cacheKey);
  if (cached) return cached;

  try {
    const capBundle = await loadLatestCapacityBundle();

    // Filter capacity-reported hospital entries (from hospital_capacity_latest_by_facility)
    const matchingCapHospitals =
      source === 'esri_external'
        ? []
        : capBundle.syntheticHospitalRecords.filter((rec) => {
            if (state && state !== 'all') {
              const vs = stateVariantsForQuery(state).map((v) => v.toLowerCase());
              if (!vs.includes(rec.stateName.toLowerCase())) return false;
            }
            if (
              district &&
              district !== 'all' &&
              normalizeDistrictCompare(rec.districtName) !== normalizeDistrictCompare(district)
            ) {
              return false;
            }
            if (category !== 'all' && rec.category !== category) return false;
            if (ownership !== 'all' && rec.ownership !== ownership) return false;
            if (hasCoords === 'with_coords' && !rec.hasValidCoords) return false;
            if (hasContact === 'available' && !rec.phone) return false;
            if (hasBeds === 'not_reported') return false;
            if (q) {
              const ql = q.toLowerCase();
              const hit =
                rec.name.toLowerCase().includes(ql) ||
                rec.districtName.toLowerCase().includes(ql) ||
                rec.stateName.toLowerCase().includes(ql) ||
                (rec.address || '').toLowerCase().includes(ql);
              if (!hit) return false;
            }
            return true;
          });

    // If explicitly filtering ONLY facilities with reported bed information:
    if (hasBeds === 'reported') {
      const start = (page - 1) * pageSize;
      const items = matchingCapHospitals.slice(start, start + pageSize);
      const totalCount = matchingCapHospitals.length;
      const result: PaginatedFacilitiesResult = {
        connected: true,
        totalCount,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(totalCount / pageSize)),
        items,
        kpis: {
          totalMatching: totalCount,
          withCoordsCount: items.filter((i) => i.hasValidCoords).length,
          withContactCount: items.filter((i) => Boolean(i.phone)).length,
          withBedsCount: matchingCapHospitals.length,
        },
        retrievedAt,
      };
      return setCached(cacheKey, result, 60_000);
    }

    const includeHospitalDir = source === 'all' || source === 'hospital_directory';
    const includeEsri =
      (source === 'all' || source === 'esri_external') &&
      hasContact !== 'available' &&
      ownership !== 'private';

    const selectHospitalCols =
      'hospital_id,hospital_name,hospital_category,hospital_care_type,medicine_system,state,district,subdistrict,address,location_description,pincode,latitude,longitude,telephone,mobile_number,emergency_number,ambulance_phone,bloodbank_phone,helpline,specialties,facilities,total_beds,source_file,source_as_of,verification_status,imported_at';
    const selectEsriCols =
      'source_code,external_id,facility_name,facility_type,state,district,address,locality,pincode,latitude,longitude,source_url,source_snapshot_date,verification_status';

    const hospBaseParams = includeHospitalDir
      ? buildHospitalDirectorySearchParams({
          q,
          state,
          district,
          category,
          ownership,
          hasCoords,
          hasContact,
        })
      : null;

    const esriBaseParams = includeEsri
      ? buildEsriSearchParams({ q, state, district, category, hasCoords })
      : null;

    // Location-scoped query path: rank nearby geocoded facilities within radiusKm FIRST,
    // protect against corrupted cross-state coordinates, and include district directory rows cleanly.
    if (centerLat !== null && centerLng !== null) {
      const latDelta = radiusKm / 111.0;
      const lngDelta = radiusKm / (111.0 * Math.max(Math.cos((centerLat * Math.PI) / 180), 0.35));
      const south = Math.max(6.0, centerLat - latDelta * 1.15);
      const north = Math.min(38.5, centerLat + latDelta * 1.15);
      const west = Math.max(68.0, centerLng - lngDelta * 1.15);
      const east = Math.min(98.5, centerLng + lngDelta * 1.15);

      const hospGeoParams =
        includeHospitalDir && hasCoords !== 'without_coords'
          ? buildHospitalDirectorySearchParams({
              q,
              state: state && state !== 'all' ? state : null,
              district: null,
              category,
              ownership,
              hasCoords: 'with_coords',
              hasContact,
            })
          : null;
      if (hospGeoParams) {
        hospGeoParams.set('select', selectHospitalCols);
        hospGeoParams.append('latitude', `gte.${south.toFixed(4)}`);
        hospGeoParams.append('latitude', `lte.${north.toFixed(4)}`);
        hospGeoParams.append('longitude', `gte.${west.toFixed(4)}`);
        hospGeoParams.append('longitude', `lte.${east.toFixed(4)}`);
        hospGeoParams.set('limit', '180');
      }

      const esriGeoParams =
        includeEsri && hasCoords !== 'without_coords'
          ? buildEsriSearchParams({
              q,
              state: state && state !== 'all' ? state : null,
              district: null,
              category,
              hasCoords: 'with_coords',
            })
          : null;
      if (esriGeoParams) {
        esriGeoParams.set('select', selectEsriCols);
        esriGeoParams.append('latitude', `gte.${south.toFixed(4)}`);
        esriGeoParams.append('latitude', `lte.${north.toFixed(4)}`);
        esriGeoParams.append('longitude', `gte.${west.toFixed(4)}`);
        esriGeoParams.append('longitude', `lte.${east.toFixed(4)}`);
        esriGeoParams.set('limit', '120');
      }

      const hasDistrictOrState = Boolean((district && district !== 'all') || (state && state !== 'all'));

      const hospDistrictParams =
        includeHospitalDir && hospBaseParams && hasDistrictOrState
          ? new URLSearchParams(hospBaseParams.toString())
          : null;
      if (hospDistrictParams) {
        hospDistrictParams.set('select', selectHospitalCols);
        hospDistrictParams.set('order', 'hospital_name.asc');
        hospDistrictParams.set('limit', '350');
      }

      const esriDistrictParams =
        includeEsri && esriBaseParams && hasDistrictOrState
          ? new URLSearchParams(esriBaseParams.toString())
          : null;
      if (esriDistrictParams) {
        esriDistrictParams.set('select', selectEsriCols);
        esriDistrictParams.set('order', 'facility_name.asc');
        esriDistrictParams.set('limit', '200');
      }

      const [hospGeoRes, esriGeoRes, hospDistRes, esriDistRes] = await Promise.all([
        hospGeoParams
          ? supabaseGet<Record<string, unknown>>('hospital_directory', hospGeoParams, {
              countMode: 'estimated',
              timeoutMs: 7500,
            }).catch(() => ({ rows: [], total: 0 }))
          : Promise.resolve({ rows: [], total: 0 }),
        esriGeoParams
          ? supabaseGet<Record<string, unknown>>('external_health_facility_map_points', esriGeoParams, {
              countMode: 'estimated',
              timeoutMs: 7500,
            }).catch(() => ({ rows: [], total: 0 }))
          : Promise.resolve({ rows: [], total: 0 }),
        hospDistrictParams
          ? supabaseGet<Record<string, unknown>>('hospital_directory', hospDistrictParams, {
              countMode: 'exact',
              timeoutMs: 8000,
            }).catch(() => ({ rows: [], total: 0 }))
          : Promise.resolve({ rows: [], total: 0 }),
        esriDistrictParams
          ? supabaseGet<Record<string, unknown>>('external_health_facility_map_points', esriDistrictParams, {
              countMode: 'exact',
              timeoutMs: 8000,
            }).catch(() => ({ rows: [], total: 0 }))
          : Promise.resolve({ rows: [], total: 0 }),
      ]);

      const mergedById = new Map<string, ServerFacilityRecord>();
      const pushGuarded = (rec: ServerFacilityRecord, requireInRadius: boolean) => {
        const guarded = applyGeoGuardAndDistance(rec, centerLat, centerLng, radiusKm, state);
        if (!guarded) return;
        if (requireInRadius) {
          if (!guarded.hasValidCoords || typeof guarded.distanceKm !== 'number' || guarded.distanceKm > radiusKm) {
            return;
          }
        }
        const existing = mergedById.get(guarded.id);
        if (!existing || (!existing.hasValidCoords && guarded.hasValidCoords)) {
          mergedById.set(guarded.id, guarded);
        }
      };

      for (const rec of matchingCapHospitals) {
        pushGuarded(rec, false);
      }
      for (const r of hospGeoRes.rows) {
        pushGuarded(mapHospitalDirectoryRow(r, capBundle), true);
      }
      for (const r of esriGeoRes.rows) {
        pushGuarded(mapEsriFacilityRow(r), true);
      }
      for (const r of hospDistRes.rows) {
        pushGuarded(mapHospitalDirectoryRow(r, capBundle), false);
      }
      for (const r of esriDistRes.rows) {
        pushGuarded(mapEsriFacilityRow(r), false);
      }

      const localityLower = locality ? locality.toLowerCase() : '';
      let allRanked = Array.from(mergedById.values()).filter((item) => {
        if (hasCoords === 'with_coords' && !item.hasValidCoords) return false;
        if (hasCoords === 'without_coords' && item.hasValidCoords) return false;
        return true;
      });

      allRanked.sort((a, b) => {
        const aInRadius = a.hasValidCoords && typeof a.distanceKm === 'number' && a.distanceKm <= radiusKm;
        const bInRadius = b.hasValidCoords && typeof b.distanceKm === 'number' && b.distanceKm <= radiusKm;
        if (aInRadius !== bInRadius) return aInRadius ? -1 : 1;
        if (aInRadius && bInRadius && a.distanceKm !== b.distanceKm) {
          return (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999);
        }
        if (a.hasValidCoords !== b.hasValidCoords) return a.hasValidCoords ? -1 : 1;
        if (
          a.hasValidCoords &&
          b.hasValidCoords &&
          typeof a.distanceKm === 'number' &&
          typeof b.distanceKm === 'number' &&
          a.distanceKm !== b.distanceKm
        ) {
          return a.distanceKm - b.distanceKm;
        }
        if (localityLower) {
          const aLocHit = `${a.address || ''} ${a.locality || ''} ${a.name}`.toLowerCase().includes(localityLower);
          const bLocHit = `${b.address || ''} ${b.locality || ''} ${b.name}`.toLowerCase().includes(localityLower);
          if (aLocHit !== bLocHit) return aLocHit ? -1 : 1;
        }
        return a.name.localeCompare(b.name);
      });

      const exactCountFloor =
        (hospDistRes.total ?? hospDistRes.rows.length) +
        (esriDistRes.total ?? esriDistRes.rows.length);
      const totalCount = Math.max(allRanked.length, exactCountFloor);
      const start = (page - 1) * pageSize;
      const items = allRanked.slice(start, start + pageSize);

      const result: PaginatedFacilitiesResult = {
        connected: true,
        totalCount,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(totalCount / pageSize)),
        items,
        kpis: {
          totalMatching: totalCount,
          withCoordsCount: allRanked.filter((i) => i.hasValidCoords).length,
          withContactCount: allRanked.filter((i) => Boolean(i.phone)).length,
          withBedsCount: matchingCapHospitals.length,
        },
        retrievedAt,
      };
      return setCached(cacheKey, result, 60_000);
    }

    const hasNarrowFilter = Boolean(
      q ||
        (state && state !== 'all') ||
        (district && district !== 'all') ||
        category !== 'all' ||
        ownership !== 'all'
    );

    // Fetch counts for active query + KPI counts in parallel (use fast indexed/estimated counts when unfiltered)
    const [hospCountRes, esriCountRes, coordsCountRes, contactCountRes] = await Promise.all([
      hospBaseParams
        ? supabaseGet<Record<string, unknown>>(
            'hospital_directory',
            new URLSearchParams([...hospBaseParams.entries(), ['select', 'hospital_id'], ['limit', '1']]),
            { countMode: hasNarrowFilter ? 'exact' : 'estimated', timeoutMs: 11500 }
          ).catch(() => ({ rows: [], total: 0 }))
        : Promise.resolve({ rows: [], total: 0 }),
      esriBaseParams
        ? supabaseGet<Record<string, unknown>>(
            'external_health_facility_map_points',
            new URLSearchParams([...esriBaseParams.entries(), ['select', 'external_id'], ['limit', '1']]),
            { countMode: hasNarrowFilter ? 'exact' : 'estimated', timeoutMs: 11500 }
          ).catch(() => ({ rows: [], total: 0 }))
        : Promise.resolve({ rows: [], total: 0 }),
      hospBaseParams && hasCoords === 'all'
        ? (() => {
            const p = buildHospitalDirectorySearchParams({
              q,
              state,
              district,
              category,
              ownership,
              hasCoords: 'with_coords',
              hasContact,
            });
            p.set('select', 'hospital_id');
            p.set('limit', '1');
            return supabaseGet<Record<string, unknown>>('hospital_directory', p, {
              countMode: hasNarrowFilter ? 'exact' : 'estimated',
              timeoutMs: 10500,
            }).catch(() => ({ rows: [], total: null }));
          })()
        : Promise.resolve({ rows: [], total: null }),
      hospBaseParams && hasContact === 'all'
        ? (() => {
            const p = buildHospitalDirectorySearchParams({
              q,
              state,
              district,
              category,
              ownership,
              hasCoords,
              hasContact: 'available',
            });
            p.set('select', 'hospital_id');
            p.set('limit', '1');
            return supabaseGet<Record<string, unknown>>('hospital_directory', p, {
              countMode: hasNarrowFilter ? 'exact' : 'estimated',
              timeoutMs: 10500,
            }).catch(() => ({ rows: [], total: null }));
          })()
        : Promise.resolve({ rows: [], total: null }),
    ]);

    const capCount = matchingCapHospitals.length;
    const hospTotal = hospCountRes.total ?? 0;
    const esriTotal = esriCountRes.total ?? 0;
    const totalCount = capCount + hospTotal + esriTotal;

    const globalOffset = (page - 1) * pageSize;
    const pageItems: ServerFacilityRecord[] = [];
    let remaining = pageSize;

    // 1) Capacity-reported hospitals first when matching
    if (remaining > 0 && globalOffset < capCount) {
      const slice = matchingCapHospitals.slice(globalOffset, globalOffset + remaining);
      pageItems.push(...slice);
      remaining -= slice.length;
    }

    // 2) National hospital_directory slice (use indexed hospital_id.asc on broad queries to avoid Postgres sort timeout)
    const hospOffset = Math.max(0, globalOffset - capCount);
    if (remaining > 0 && includeHospitalDir && hospBaseParams && hospOffset < hospTotal) {
      const fetchParams = new URLSearchParams(hospBaseParams.toString());
      fetchParams.set('select', selectHospitalCols);
      fetchParams.set('order', hasNarrowFilter ? 'hospital_name.asc' : 'hospital_id.asc');
      fetchParams.set('limit', String(remaining));
      fetchParams.set('offset', String(hospOffset));
      const { rows } = await supabaseGet<Record<string, unknown>>('hospital_directory', fetchParams, {
        timeoutMs: 11500,
      });
      const mapped = rows.map((r) => mapHospitalDirectoryRow(r, capBundle));
      pageItems.push(...mapped);
      remaining -= mapped.length;
    }

    // 3) ESRI external_health_facility_map_points slice
    const esriOffset = Math.max(0, globalOffset - capCount - hospTotal);
    if (remaining > 0 && includeEsri && esriBaseParams && esriOffset < esriTotal) {
      const fetchParams = new URLSearchParams(esriBaseParams.toString());
      fetchParams.set('select', selectEsriCols);
      fetchParams.set('order', hasNarrowFilter ? 'facility_name.asc' : 'external_id.asc');
      fetchParams.set('limit', String(remaining));
      fetchParams.set('offset', String(esriOffset));
      const { rows } = await supabaseGet<Record<string, unknown>>(
        'external_health_facility_map_points',
        fetchParams,
        { timeoutMs: 11500 }
      );
      const mapped = rows.map(mapEsriFacilityRow);
      pageItems.push(...mapped);
    }

    const withCoordsTotal =
      hasCoords === 'without_coords'
        ? 0
        : hasCoords === 'with_coords'
          ? hospTotal + esriTotal
          : coordsCountRes.total !== null
            ? coordsCountRes.total + esriTotal
            : null;
    const withContactTotal =
      hasContact === 'available' ? hospTotal : contactCountRes.total;

    const result: PaginatedFacilitiesResult = {
      connected: true,
      totalCount,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(totalCount / pageSize)),
      items: pageItems,
      kpis: {
        totalMatching: totalCount,
        withCoordsCount: withCoordsTotal,
        withContactCount: withContactTotal,
        withBedsCount: capBundle.syntheticHospitalRecords.length,
      },
      retrievedAt,
    };

    return setCached(cacheKey, result, 60_000);
  } catch (err) {
    const classified = classifySupabaseError(err);
    const stale = getStaleFallback<PaginatedFacilitiesResult>(cacheKey);
    if (stale && (classified.category === 'timeout' || classified.category === 'network')) {
      return {
        ...stale.value,
        isStale: true,
        lastSuccessAt: stale.savedAt,
        errorCategory: classified.category,
        error: `Showing cached snapshot (${classified.message})`,
      };
    }
    return {
      connected: false,
      error: classified.message,
      errorCategory: classified.category,
      totalCount: 0,
      page,
      pageSize,
      totalPages: 1,
      items: [],
      kpis: {
        totalMatching: 0,
        withCoordsCount: null,
        withContactCount: null,
        withBedsCount: 0,
      },
      retrievedAt,
    };
  }
}

export async function queryFacilityMapPoints(params: {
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
}): Promise<FacilityMapPointsResult> {
  const retrievedAt = new Date().toISOString();
  const centerLat = isValidIndiaCoord(params.centerLat, params.centerLng) ? Number(params.centerLat) : null;
  const centerLng = isValidIndiaCoord(params.centerLat, params.centerLng) ? Number(params.centerLng) : null;
  const radiusKm =
    typeof params.radiusKm === 'number' && Number.isFinite(params.radiusKm)
      ? Math.min(Math.max(params.radiusKm, 5), 100)
      : null;

  let south = typeof params.south === 'number' && Number.isFinite(params.south) ? params.south : 6.0;
  let north = typeof params.north === 'number' && Number.isFinite(params.north) ? params.north : 38.5;
  let west = typeof params.west === 'number' && Number.isFinite(params.west) ? params.west : 68.0;
  let east = typeof params.east === 'number' && Number.isFinite(params.east) ? params.east : 98.5;

  if (centerLat !== null && centerLng !== null && radiusKm !== null && params.south == null) {
    const latDelta = radiusKm / 111.0;
    const lngDelta = radiusKm / (111.0 * Math.max(Math.cos((centerLat * Math.PI) / 180), 0.35));
    south = Math.max(6.0, centerLat - latDelta * 1.15);
    north = Math.min(38.5, centerLat + latDelta * 1.15);
    west = Math.max(68.0, centerLng - lngDelta * 1.15);
    east = Math.min(98.5, centerLng + lngDelta * 1.15);
  }

  const state = sanitizeFilterTerm(params.state);
  const district = sanitizeFilterTerm(params.district);
  const category = sanitizeFilterTerm(params.category, 40) || 'all';
  const source = sanitizeFilterTerm(params.source, 40) || 'all';
  const q = sanitizeFilterTerm(params.q);
  const hasContact = sanitizeFilterTerm(params.hasContact, 40) || 'all';
  const limit = Math.min(Math.max(Number(params.limit) || 320, 20), 500);

  const cacheKey = `map_pts:${south.toFixed(2)},${west.toFixed(2)},${north.toFixed(2)},${east.toFixed(2)}:${
    centerLat !== null ? centerLat.toFixed(2) : ''
  },${centerLng !== null ? centerLng.toFixed(2) : ''}:${radiusKm ?? ''}:${
    state || ''
  }:${district || ''}:${category}:${source}:${q || ''}:${hasContact}:${limit}`;
  const cached = getCached<FacilityMapPointsResult>(cacheKey);
  if (cached) return cached;

  try {
    const capBundle = await loadLatestCapacityBundle();

    const mapViewDenied = getCached<boolean>('hospital_map_points_denied');
    let sourceTableUsed = 'hospital_directory + external_health_facility_map_points';
    const points: FacilityMapPoint[] = [];

    // Use fast hospital_map_points only when unfiltered by district/category/query/geo radius
    const allowMapViewShortcut =
      !mapViewDenied &&
      (source === 'all' || source === 'hospital_directory') &&
      !q &&
      !district &&
      category === 'all' &&
      hasContact !== 'available' &&
      centerLat === null;

    if (allowMapViewShortcut) {
      try {
        const viewParams = new URLSearchParams({
          select: '*',
          limit: String(Math.min(limit, 250)),
        });
        viewParams.append('latitude', `gte.${south}`);
        viewParams.append('latitude', `lte.${north}`);
        viewParams.append('longitude', `gte.${west}`);
        viewParams.append('longitude', `lte.${east}`);
        if (state && state !== 'all') {
          const variants = stateVariantsForQuery(state).map((v) => `"${v}"`).join(',');
          viewParams.set('state', `in.(${variants})`);
        }
        const { rows } = await supabaseGet<Record<string, unknown>>('hospital_map_points', viewParams, {
          timeoutMs: 3500,
        });
        if (rows.length > 0) {
          sourceTableUsed = 'hospital_map_points';
          rows.forEach((r) => {
            const lat = typeof r.latitude === 'number' ? r.latitude : null;
            const lng = typeof r.longitude === 'number' ? r.longitude : null;
            if (!isValidIndiaCoord(lat, lng)) return;
            const rowState = String(r.state || 'India');
            if (statesContradict(state, rowState)) return;
            const name = String(r.hospital_name || r.facility_name || r.name || 'Hospital');
            const facilityType = String(r.hospital_care_type || r.hospital_category || r.facility_type || 'Hospital');
            const cap = findMatchingCapacity(name, capBundle);
            points.push({
              id: `supabase-${String(r.hospital_id || r.id || name)}`,
              sourceKey: 'hospital_directory',
              name,
              facilityType,
              category: classifyServerCategory(facilityType, name),
              stateName: rowState,
              districtName: String(r.district || 'Not reported'),
              lat: lat!,
              lng: lng!,
              distanceKm: null,
              address: String(r.address || ''),
              phone: String(r.emergency_number || r.mobile_number || r.telephone || ''),
              hasCapacityReport: Boolean(cap),
              capacityReportDate: cap?.summary.reportDate ?? null,
              totalBedsReported: cap?.summary.totalBeds ?? null,
              vacantBedsReported: cap?.summary.vacantBeds ?? null,
              sourceLabel: 'National Hospital Directory (Map View)',
            });
          });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg.includes('401') || msg.toLowerCase().includes('permission denied')) {
          setCached('hospital_map_points_denied', true, 10 * 60_000);
        }
      }
    }

    if (points.length === 0) {
      const hospLimit = source === 'hospital_directory' ? limit : Math.round(limit * 0.65);
      const esriLimit = source === 'esri_external' ? limit : Math.max(80, limit - hospLimit);

      // When centerLat/centerLng + radiusKm are active, query the bounding box cleanly without
      // overly restrictive district spelling so nearby facilities within radiusKm always appear
      const mapDistrictFilter = centerLat !== null && radiusKm !== null ? null : district;

      const hospParams =
        source === 'all' || source === 'hospital_directory'
          ? buildHospitalDirectorySearchParams({
              q,
              state,
              district: mapDistrictFilter,
              category,
              ownership: 'all',
              hasCoords: 'with_coords',
              hasContact,
            })
          : null;

      if (hospParams) {
        hospParams.set(
          'select',
          'hospital_id,hospital_name,hospital_category,hospital_care_type,state,district,address,latitude,longitude,telephone,mobile_number,emergency_number,total_beds'
        );
        hospParams.append('latitude', `gte.${south.toFixed(4)}`);
        hospParams.append('latitude', `lte.${north.toFixed(4)}`);
        hospParams.append('longitude', `gte.${west.toFixed(4)}`);
        hospParams.append('longitude', `lte.${east.toFixed(4)}`);
        hospParams.set('limit', String(hospLimit));
      }

      const esriParams =
        (source === 'all' || source === 'esri_external') && hasContact !== 'available'
          ? buildEsriSearchParams({
              q,
              state,
              district: mapDistrictFilter,
              category,
              hasCoords: 'with_coords',
            })
          : null;

      if (esriParams) {
        esriParams.set(
          'select',
          'source_code,external_id,facility_name,facility_type,state,district,address,locality,latitude,longitude,source_url,source_snapshot_date'
        );
        esriParams.append('latitude', `gte.${south.toFixed(4)}`);
        esriParams.append('latitude', `lte.${north.toFixed(4)}`);
        esriParams.append('longitude', `gte.${west.toFixed(4)}`);
        esriParams.append('longitude', `lte.${east.toFixed(4)}`);
        esriParams.set('limit', String(esriLimit));
      }

      let hospErr: unknown = null;
      let esriErr: unknown = null;
      const [hospRes, esriRes] = await Promise.all([
        hospParams
          ? supabaseGet<Record<string, unknown>>('hospital_directory', hospParams, {
              countMode: 'estimated',
              timeoutMs: 7000,
            }).catch((err) => {
              hospErr = err;
              return { rows: [], total: 0 };
            })
          : Promise.resolve({ rows: [], total: 0 }),
        esriParams
          ? supabaseGet<Record<string, unknown>>('external_health_facility_map_points', esriParams, {
              countMode: 'estimated',
              timeoutMs: 7000,
            }).catch((err) => {
              esriErr = err;
              return { rows: [], total: 0 };
            })
          : Promise.resolve({ rows: [], total: 0 }),
      ]);

      const hospAttempted = Boolean(hospParams);
      const esriAttempted = Boolean(esriParams);
      if (
        (hospAttempted || esriAttempted) &&
        (!hospAttempted || hospErr !== null) &&
        (!esriAttempted || esriErr !== null)
      ) {
        const classified = classifySupabaseError(hospErr || esriErr);
        return {
          connected: false,
          error: classified.message,
          errorCategory: classified.category,
          sourceTableUsed: 'none',
          totalInBoundsApprox: null,
          points: [],
          retrievedAt,
        };
      }

      const maxAllowedDistKm =
        radiusKm !== null ? radiusKm : 150;

      for (const r of hospRes.rows) {
        const mapped = mapHospitalDirectoryRow(r, capBundle);
        if (!mapped.hasValidCoords || mapped.lat === null || mapped.lng === null) continue;
        if (statesContradict(state, mapped.stateName)) continue;
        let distanceKm: number | null = null;
        if (centerLat !== null && centerLng !== null) {
          const dist = haversineKm(centerLat, centerLng, mapped.lat, mapped.lng);
          if (dist > maxAllowedDistKm) continue;
          distanceKm = Math.round(dist * 10) / 10;
        }
        points.push({
          id: mapped.id,
          sourceKey: 'hospital_directory',
          name: mapped.name,
          facilityType: mapped.facilityType,
          category: mapped.category,
          stateName: mapped.stateName,
          districtName: mapped.districtName,
          lat: mapped.lat,
          lng: mapped.lng,
          distanceKm,
          address: mapped.address || `${mapped.districtName}, ${mapped.stateName}`,
          phone: mapped.phone,
          hasCapacityReport: Boolean(mapped.capacitySummary),
          capacityReportDate: mapped.capacitySummary?.reportDate ?? null,
          totalBedsReported: mapped.capacitySummary?.totalBeds ?? mapped.directoryTotalBeds,
          vacantBedsReported: mapped.capacitySummary?.vacantBeds ?? null,
          sourceLabel: 'National Hospital Directory',
        });
      }

      for (const r of esriRes.rows) {
        const mapped = mapEsriFacilityRow(r);
        if (!mapped.hasValidCoords || mapped.lat === null || mapped.lng === null) continue;
        if (statesContradict(state, mapped.stateName)) continue;
        let distanceKm: number | null = null;
        if (centerLat !== null && centerLng !== null) {
          const dist = haversineKm(centerLat, centerLng, mapped.lat, mapped.lng);
          if (dist > maxAllowedDistKm) continue;
          distanceKm = Math.round(dist * 10) / 10;
        }
        points.push({
          id: mapped.id,
          sourceKey: 'esri_external',
          name: mapped.name,
          facilityType: mapped.facilityType,
          category: mapped.category,
          stateName: mapped.stateName,
          districtName: mapped.districtName,
          lat: mapped.lat,
          lng: mapped.lng,
          distanceKm,
          address: mapped.address || `${mapped.districtName}, ${mapped.stateName}`,
          phone: '',
          hasCapacityReport: false,
          sourceLabel: 'ESRI India Health Facilities',
          sourceUrl: mapped.sourceUrl,
        });
      }

      if (centerLat !== null && centerLng !== null) {
        points.sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999));
      }

      const result: FacilityMapPointsResult = {
        connected: true,
        sourceTableUsed,
        totalInBoundsApprox: points.length,
        points,
        retrievedAt,
      };
      return setCached(cacheKey, result, 45_000);
    }

    const result: FacilityMapPointsResult = {
      connected: true,
      sourceTableUsed,
      totalInBoundsApprox: points.length,
      points,
      retrievedAt,
    };
    return setCached(cacheKey, result, 45_000);
  } catch (err) {
    const classified = classifySupabaseError(err);
    return {
      connected: false,
      error: classified.message,
      errorCategory: classified.category,
      sourceTableUsed: 'none',
      totalInBoundsApprox: null,
      points: [],
      retrievedAt,
    };
  }
}

export async function queryStateCapacityBaseline(
  stateFilter?: string | null
): Promise<StateCapacityBaselineResult> {
  const retrievedAt = new Date().toISOString();
  const cleanState = sanitizeFilterTerm(stateFilter);
  const referenceLabel = 'Historical state-level approved capacity — March 2022';
  const disclaimer =
    'Historical state-level approved capacity — March 2022. State baseline totals are never assigned to individual hospitals and do not reflect live bed availability.';

  const cacheKey = `state_cap_baseline:${cleanState || 'all'}`;
  const cached = getCached<StateCapacityBaselineResult>(cacheKey);
  if (cached) return cached;

  try {
    const sp = new URLSearchParams({ select: '*', limit: '100' });
    if (cleanState && cleanState !== 'all') {
      const variants = stateVariantsForQuery(cleanState).map((v) => `"${v}"`).join(',');
      sp.set('or', `(state_ut.in.(${variants}),state.in.(${variants}),state_name.in.(${variants}))`);
    }
    const { rows } = await supabaseGet<Record<string, unknown>>('state_health_capacity_baseline', sp, {
      timeoutMs: 6500,
    });

    const records: StateCapacityBaselineRecord[] = rows.map((r) => ({
      stateUt: String(r.state_ut || r.state_name || r.state || 'Unknown State/UT'),
      referenceDate: r.reference_date
        ? String(r.reference_date)
        : r.as_of_date
          ? String(r.as_of_date)
          : 'March 2022',
      sourceScope: r.source_scope
        ? String(r.source_scope)
        : r.reporting_scope
          ? String(r.reporting_scope)
          : 'State/UT Approved Baseline',
      icuHduBeds:
        typeof r.icu_hdu_beds === 'number'
          ? r.icu_hdu_beds
          : typeof r.icu_beds === 'number'
            ? r.icu_beds
            : null,
      oxygenBeds: typeof r.oxygen_beds === 'number' ? r.oxygen_beds : null,
      paediatricIcuHduBeds:
        typeof r.paediatric_icu_hdu_beds === 'number'
          ? r.paediatric_icu_hdu_beds
          : typeof r.pediatric_icu_hdu_beds === 'number'
            ? r.pediatric_icu_hdu_beds
            : null,
      ventilators: typeof r.ventilators === 'number' ? r.ventilators : null,
      sourceTitle: r.source_title ? String(r.source_title) : null,
      sourceUrl: r.source_url ? String(r.source_url) : null,
    }));

    const result: StateCapacityBaselineResult = {
      connected: true,
      referenceLabel,
      disclaimer,
      records,
      retrievedAt,
    };
    return setCached(cacheKey, result, 10 * 60_000);
  } catch (err) {
    const errObj = err as Error & { status?: number; hint?: string };
    const msg = errObj?.message || 'Unable to query state_health_capacity_baseline.';
    const permissionDenied =
      errObj?.status === 401 ||
      msg.includes('401') ||
      msg.toLowerCase().includes('permission denied');

    const result: StateCapacityBaselineResult = {
      connected: false,
      permissionDenied,
      hint:
        errObj?.hint ||
        (permissionDenied
          ? 'Supabase anon role lacks SELECT privilege on public.imported_dataset_rows (backing state_health_capacity_baseline).'
          : undefined),
      error: msg,
      referenceLabel,
      disclaimer,
      records: [],
      retrievedAt,
    };
    return setCached(cacheKey, result, 2 * 60_000);
  }
}

export async function queryHospitalDetailByIdOrName(params: {
  id?: string | null;
  name?: string | null;
}): Promise<HospitalDetailResult> {
  const retrievedAt = new Date().toISOString();
  const id = sanitizeFilterTerm(params.id, 140);
  const name = sanitizeFilterTerm(params.name, 140);
  const disclaimer =
    'Hospital profile from National Hospital Directory / ESRI India / Capacity Snapshots. Historical capacity reports are dated and never represent live bed availability.';

  const cacheKey = `hosp_detail:${id || ''}:${name || ''}`;
  const cached = getCached<HospitalDetailResult>(cacheKey);
  if (cached) return cached;

  try {
    const capBundle = await loadLatestCapacityBundle();
    let facility: ServerFacilityRecord | null = null;
    let capacityUnits: DailyHospitalCapacityRecord[] = [];

    if (id && id.startsWith('capacity-')) {
      facility = capBundle.syntheticHospitalRecords.find((r) => r.id === id) || null;
      if (facility) {
        const matched = findMatchingCapacity(facility.name, capBundle);
        capacityUnits = matched?.units || [];
      }
    } else if (id && id.startsWith('supabase-')) {
      const rawId = id.slice('supabase-'.length);
      const { rows } = await supabaseGet<Record<string, unknown>>(
        'hospital_directory',
        new URLSearchParams({ select: '*', hospital_id: `eq.${rawId}`, limit: '1' }),
        { timeoutMs: 7000 }
      );
      if (rows[0]) {
        facility = mapHospitalDirectoryRow(rows[0], capBundle);
      }
    } else if (id && id.startsWith('esri-')) {
      const rest = id.slice('esri-'.length);
      const firstDash = rest.indexOf('-');
      const extId = firstDash >= 0 ? rest.slice(firstDash + 1) : rest;
      const { rows } = await supabaseGet<Record<string, unknown>>(
        'external_health_facility_map_points',
        new URLSearchParams({ select: '*', external_id: `eq.${extId}`, limit: '1' }),
        { timeoutMs: 7000 }
      );
      if (rows[0]) {
        facility = mapEsriFacilityRow(rows[0]);
      }
    }

    let nameLookupErr: unknown = null;
    if (!facility && name) {
      const matchedSynth = capBundle.syntheticHospitalRecords.find(
        (r) => normalizeHospitalMatchKey(r.name) === normalizeHospitalMatchKey(name)
      );
      if (matchedSynth) {
        facility = matchedSynth;
      } else {
        const { rows } = await supabaseGet<Record<string, unknown>>(
          'hospital_directory',
          new URLSearchParams({
            select: '*',
            hospital_name: `ilike.*${name}*`,
            limit: '1',
          }),
          { timeoutMs: 7000 }
        ).catch((err) => {
          nameLookupErr = err;
          return { rows: [] };
        });
        if (rows[0]) {
          facility = mapHospitalDirectoryRow(rows[0], capBundle);
        }
      }
    }

    if (facility) {
      const matchedCap = findMatchingCapacity(facility.name, capBundle);
      if (matchedCap) {
        facility.capacitySummary = matchedCap.summary;
        capacityUnits = matchedCap.units;
      }
    }

    // Check imported_dataset_rows gently (returns permissionDenied cleanly if 401)
    let importedRowDetails: Record<string, unknown> | null = null;
    let importedRowPermissionDenied = false;
    const searchName = facility?.name || name;
    if (searchName && !getCached<boolean>('imported_rows_denied')) {
      try {
        const { rows } = await supabaseGet<Record<string, unknown>>(
          'imported_dataset_rows',
          new URLSearchParams({ select: '*', limit: '1' }),
          { timeoutMs: 3000 }
        );
        importedRowDetails = rows[0] || null;
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg.includes('401') || msg.toLowerCase().includes('permission denied')) {
          importedRowPermissionDenied = true;
          setCached('imported_rows_denied', true, 10 * 60_000);
        }
      }
    } else if (getCached<boolean>('imported_rows_denied')) {
      importedRowPermissionDenied = true;
    }

    const classifiedLookupErr = !facility && nameLookupErr ? classifySupabaseError(nameLookupErr) : null;
    const result: HospitalDetailResult = {
      connected: !classifiedLookupErr,
      error: classifiedLookupErr?.message,
      errorCategory: classifiedLookupErr?.category,
      facility,
      capacityUnits,
      importedRowDetails,
      importedRowPermissionDenied,
      disclaimer,
      retrievedAt,
    };
    return setCached(cacheKey, result, 3 * 60_000);
  } catch (err) {
    return {
      connected: false,
      error: err instanceof Error ? err.message : 'Unable to fetch hospital details.',
      facility: null,
      capacityUnits: [],
      importedRowDetails: null,
      disclaimer,
      retrievedAt,
    };
  }
}

export async function queryLiveWeatherForecasts(params: {
  state?: string | null;
  district?: string | null;
  locationName?: string | null;
  limit?: number;
}): Promise<{
  connected: boolean;
  rows: SupabaseLiveWeatherRow[];
  error?: string;
}> {
  const stateFilter = sanitizeFilterTerm(params.state);
  const districtFilter = sanitizeFilterTerm(params.district);
  const locationFilter = sanitizeFilterTerm(params.locationName);
  const limit = Math.min(Math.max(Number(params.limit) || 28, 1), 80);

  const cacheKey = `live_wx:${stateFilter || ''}:${districtFilter || ''}:${locationFilter || ''}:${limit}`;
  const cached = getCached<{ connected: boolean; rows: SupabaseLiveWeatherRow[]; error?: string }>(cacheKey);
  if (cached) return cached;

  try {
    const sp = new URLSearchParams({
      select:
        'id,source_code,location_code,location_name,state,district,latitude,longitude,forecast_date,temperature_max_c,temperature_min_c,precipitation_sum_mm,precipitation_probability_max,wind_speed_max_kmh,weather_code,fetched_at,source_url,data_classification',
      order: 'forecast_date.asc,fetched_at.desc',
      limit: String(limit),
    });

    if (districtFilter && stateFilter) {
      sp.set(
        'or',
        `(district.ilike.*${districtFilter}*,location_name.ilike.*${districtFilter}*,state.ilike.*${stateFilter}*)`
      );
    } else if (districtFilter) {
      sp.set('or', `(district.ilike.*${districtFilter}*,location_name.ilike.*${districtFilter}*)`);
    } else if (stateFilter) {
      sp.set('state', `ilike.*${stateFilter}*`);
    } else if (locationFilter) {
      sp.set('location_name', `ilike.*${locationFilter}*`);
    }

    const { rows } = await supabaseGet<Record<string, unknown>>('live_weather_forecasts', sp, {
      timeoutMs: 6000,
    });

    const mapped: SupabaseLiveWeatherRow[] = rows.map((r) => ({
      id: typeof r.id === 'number' || typeof r.id === 'string' ? r.id : String(r.forecast_date || ''),
      sourceCode: String(r.source_code || 'OPEN_METEO'),
      locationCode: r.location_code ? String(r.location_code) : null,
      locationName: String(r.location_name || 'Location Forecast'),
      state: r.state ? String(r.state) : null,
      district: r.district ? String(r.district) : null,
      latitude: typeof r.latitude === 'number' ? r.latitude : null,
      longitude: typeof r.longitude === 'number' ? r.longitude : null,
      forecastDate: String(r.forecast_date || ''),
      temperatureMaxC: typeof r.temperature_max_c === 'number' ? r.temperature_max_c : null,
      temperatureMinC: typeof r.temperature_min_c === 'number' ? r.temperature_min_c : null,
      precipitationSumMm: typeof r.precipitation_sum_mm === 'number' ? r.precipitation_sum_mm : null,
      precipitationProbabilityMaxPct:
        typeof r.precipitation_probability_max === 'number' ? r.precipitation_probability_max : null,
      windSpeedMaxKmh: typeof r.wind_speed_max_kmh === 'number' ? r.wind_speed_max_kmh : null,
      weatherCode: typeof r.weather_code === 'number' ? r.weather_code : null,
      fetchedAt: r.fetched_at ? String(r.fetched_at) : null,
      sourceUrl: r.source_url ? String(r.source_url) : null,
      dataClassification: r.data_classification ? String(r.data_classification) : null,
    }));

    return setCached(cacheKey, { connected: true, rows: mapped }, 3 * 60_000);
  } catch (err) {
    return {
      connected: false,
      rows: [],
      error: err instanceof Error ? err.message : 'Unable to query live_weather_forecasts.',
    };
  }
}

export async function querySupabaseRoadDisruptions(params: {
  state?: string | null;
  district?: string | null;
  limit?: number;
}): Promise<{
  connected: boolean;
  permissionDenied: boolean;
  records: Record<string, unknown>[];
  error?: string;
}> {
  const stateFilter = sanitizeFilterTerm(params.state);
  const districtFilter = sanitizeFilterTerm(params.district);
  const limit = Math.min(Math.max(Number(params.limit) || 25, 1), 100);

  const cachedDenied = getCached<boolean>('road_reports_denied');
  if (cachedDenied) {
    return {
      connected: false,
      permissionDenied: true,
      records: [],
    };
  }

  const cacheKey = `sb_roads:${stateFilter || ''}:${districtFilter || ''}:${limit}`;
  const cached = getCached<{
    connected: boolean;
    permissionDenied: boolean;
    records: Record<string, unknown>[];
    error?: string;
  }>(cacheKey);
  if (cached) return cached;

  try {
    const sp = new URLSearchParams({
      select: '*',
      limit: String(limit),
    });
    if (districtFilter) {
      sp.set('district', `ilike.*${districtFilter}*`);
    } else if (stateFilter) {
      sp.set('state', `ilike.*${stateFilter}*`);
    }
    const { rows } = await supabaseGet<Record<string, unknown>>('road_disruption_reports', sp, {
      timeoutMs: 4500,
    });
    return setCached(
      cacheKey,
      {
        connected: true,
        permissionDenied: false,
        records: rows,
      },
      2 * 60_000
    );
  } catch (err) {
    const errObj = err as Error & { status?: number };
    const msg = errObj?.message || '';
    const permissionDenied =
      errObj?.status === 401 ||
      errObj?.status === 403 ||
      msg.includes('401') ||
      msg.includes('403') ||
      msg.toLowerCase().includes('permission denied');
    if (permissionDenied) {
      setCached('road_reports_denied', true, 10 * 60_000);
    }
    return {
      connected: false,
      permissionDenied,
      records: [],
      error: msg || 'Unable to query road_disruption_reports.',
    };
  }
}



