import {
  normalizeSupabaseKey,
  normalizeSupabaseUrl,
} from '../config/supabaseConfig';
import type { OperationalFacility } from '../types/suraksha';

const env = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env;
const SUPABASE_URL = normalizeSupabaseUrl(env?.VITE_SUPABASE_URL);
const SUPABASE_KEY = normalizeSupabaseKey(
  env?.VITE_SUPABASE_PUBLISHABLE_KEY || env?.VITE_SUPABASE_ANON_KEY
);

type HospitalRow = {
  hospital_id: string;
  hospital_name: string;
  hospital_category: string | null;
  hospital_care_type: string | null;
  state: string;
  district: string;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  telephone: string | null;
  mobile_number: string | null;
  emergency_number: string | null;
  ambulance_phone: string | null;
  helpline: string | null;
  specialties: string | null;
  facilities: string | null;
  total_beds: number | null;
  source_file: string | null;
  source_as_of: string | null;
  verification_status: string | null;
  imported_at: string;
};

let cachedDirectory: OperationalFacility[] | null = null;
let cacheAt = 0;
let pending: Promise<OperationalFacility[]> | null = null;

function inferFacilityType(row: HospitalRow): string {
  const explicit = (row.hospital_care_type || row.hospital_category || '').trim();
  if (explicit) return explicit;
  const n = row.hospital_name.toLowerCase();
  if (/\b(sub[\s-]?cent(re|er)|sc\b)\b/.test(n)) return 'Sub-Centre';
  if (/\b(phc|primary health\s*(cent(re|er)|cetre|unit))\b/.test(n)) return 'Primary Health Centre';
  if (/\b(chc|community health\s*(cent(re|er)))\b/.test(n)) return 'Community Health Centre';
  if (/\b(sub[\s-]?(district|divisional)\s*hospital|sdh)\b/.test(n)) return 'Sub-District Hospital';
  if (/\b(district hospital|dh\b|civil hospital|general hospital)\b/.test(n)) return 'District Hospital';
  if (/\b(medical college|aiims)\b/.test(n)) return 'Medical College Hospital';
  if (/\b(maternity|nursing home)\b/.test(n)) return 'Maternity / Nursing Home';
  if (/\b(blood bank)\b/.test(n)) return 'Blood Bank';
  if (/\b(dispensary|clinic|arogya|kendra|health post|first aid)\b/.test(n)) return 'Clinic / Health Centre';
  if (/\b(hospital|instit|sanatorium)\b/.test(n)) return 'Hospital';
  return 'Health Facility';
}

function mapHospital(row: HospitalRow): OperationalFacility {
  const phone = row.emergency_number || row.mobile_number || row.telephone || row.ambulance_phone || row.helpline || '';
  const lat = typeof row.latitude === 'number' ? row.latitude : 0;
  const lng = typeof row.longitude === 'number' ? row.longitude : 0;
  return {
    id: `supabase-${row.hospital_id}`,
    incidentId: null,
    name: row.hospital_name,
    facilityType: inferFacilityType(row),
    stateName: row.state,
    districtName: row.district,
    address: row.address || '',
    phone,
    lat,
    lng,
    emergencyCapable: null,
    icuBedsTotal: null,
    icuBedsAvailable: null,
    dialysisStations: null,
    dialysisStatus: 'unknown',
    oxygenAvailableHours: null,
    oxygenStatus: 'unknown',
    backupPowerHours: null,
    operationalStatus: 'unknown',
    verificationStatus: 'Unverified',
    verificationAuthority: null,
    sourceNote: 'National Hospital Directory (Supabase) · Live bed/ICU/O₂ capacity not reported',
    verifiedByName: null,
    verifiedAt: null,
    updatedAt: row.source_as_of || row.imported_at || '',
    directoryTotalBeds: typeof row.total_beds === 'number' ? row.total_beds : null,
    directorySpecialties: row.specialties || null,
    directoryFacilities: row.facilities || null,
    directorySourceAsOf: row.source_as_of || null,
    directorySourceFile: row.source_file || null,
  };
}

export async function fetchSupabaseStateHospitals(
  stateName: string,
  attempt = 0,
  districtName?: string | null
): Promise<OperationalFacility[]> {
  if (!SUPABASE_KEY || !stateName.trim()) return [];
  const columns = 'hospital_id,hospital_name,hospital_category,hospital_care_type,state,district,address,latitude,longitude,telephone,mobile_number,emergency_number,ambulance_phone,helpline,specialties,facilities,total_beds,source_file,source_as_of,verification_status,imported_at';
  const cleanState = stateName.trim();
  const cleanDistrict = districtName?.trim() || '';

  const runQuery = async (url: string): Promise<HospitalRow[]> => {
    const response = await fetch(url, {
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`,
      },
    });
    if (!response.ok) {
      if (response.status >= 500 && attempt < 1) {
        await new Promise((r) => setTimeout(r, 350));
        return fetchSupabaseStateHospitals(stateName, attempt + 1, districtName).then(() => []);
      }
      throw new Error(`Supabase state hospital query failed (${response.status})`);
    }
    return (await response.json()) as HospitalRow[];
  };

  const stateUrl = `${SUPABASE_URL}/rest/v1/hospital_directory?select=${columns}&state=ilike.${encodeURIComponent(cleanState)}&order=hospital_id.asc&limit=${cleanDistrict ? 250 : 500}`;

  if (!cleanDistrict) {
    const rows = await runQuery(stateUrl);
    return rows.map(mapHospital);
  }

  const districtUrl = `${SUPABASE_URL}/rest/v1/hospital_directory?select=${columns}&state=ilike.${encodeURIComponent(cleanState)}&district=ilike.${encodeURIComponent(cleanDistrict)}&order=hospital_id.asc&limit=500`;
  const [districtRows, stateRows] = await Promise.all([
    runQuery(districtUrl),
    runQuery(stateUrl).catch(() => [] as HospitalRow[]),
  ]);

  const seen = new Set<string>();
  const combined: OperationalFacility[] = [];
  for (const row of [...districtRows, ...stateRows]) {
    if (seen.has(row.hospital_id)) continue;
    seen.add(row.hospital_id);
    combined.push(mapHospital(row));
  }
  return combined;
}

export async function fetchSupabaseHospitalDirectory(): Promise<OperationalFacility[]> {
  if (!SUPABASE_KEY) return [];
  if (cachedDirectory && Date.now() - cacheAt < 5 * 60 * 1000) return cachedDirectory;
  if (pending) return pending;

  pending = (async () => {
    const columns = 'hospital_id,hospital_name,hospital_category,hospital_care_type,state,district,address,latitude,longitude,telephone,mobile_number,emergency_number,ambulance_phone,helpline,specialties,facilities,total_beds,source_file,source_as_of,verification_status,imported_at';
    const pageSize = 1000;
    const batchConcurrency = 4;
    const seenIds = new Set<string>();
    const all: OperationalFacility[] = [];

    const fetchPage = async (offset: number, attempt = 0): Promise<HospitalRow[]> => {
      const url = `${SUPABASE_URL}/rest/v1/hospital_directory?select=${columns}&order=hospital_id.asc&limit=${pageSize}&offset=${offset}`;
      const response = await fetch(url, {
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`,
        },
      });
      if (!response.ok) {
        if (response.status >= 500 && attempt < 1) {
          await new Promise((r) => setTimeout(r, 350));
          return fetchPage(offset, attempt + 1);
        }
        throw new Error(`Supabase hospital directory request failed (${response.status})`);
      }
      return (await response.json()) as HospitalRow[];
    };

    for (let batchStart = 0; ; batchStart += batchConcurrency * pageSize) {
      const offsets = Array.from({ length: batchConcurrency }, (_, i) => batchStart + i * pageSize);
      const pages = await Promise.all(offsets.map((off) => fetchPage(off)));
      let reachedEnd = false;
      for (const rows of pages) {
        for (const row of rows) {
          if (!seenIds.has(row.hospital_id)) {
            seenIds.add(row.hospital_id);
            all.push(mapHospital(row));
          }
        }
        if (rows.length < pageSize) {
          reachedEnd = true;
          break;
        }
      }
      if (reachedEnd) break;
    }

    all.sort((a, b) => a.name.localeCompare(b.name));
    cachedDirectory = all;
    cacheAt = Date.now();
    return all;
  })();

  try {
    return await pending;
  } finally {
    pending = null;
  }
}
