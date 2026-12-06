import type {
  AuthorisedFacilityDependency,
  CareClockAlert,
  CareClockRecord,
  ExternalHazardEvent,
  FamilyLinkCase,
  HandoverReportData,
  ImdDistrictWarning,
  IncidentContext,
  IndiaSourcesPayload,
  LiveHazardsBundle,
  OperationalFacility,
  RescueRequest,
  RescueUnit,
  RoadDisruption,
  SachetCapAlert,
  SourceHealthRecord,
  Top10PriorityItem,
  UnitRecommendation,
  UserRole,
  WeatherCurrentData,
  WeatherDailyForecast,
  WeatherForecastPayload,
  WeatherHourlyPoint,
} from '../src/types/suraksha';
import {
  getTop10Acks,
  getTop10Actions,
  loadSourceSnapshot,
  saveSourceSnapshot,
} from './db';
import {
  getSupabaseReferenceStatusSummary,
  queryDisasterAlertArchive,
  queryLiveHazardObservations,
} from './supabaseReference';

const SACHET_BASE = 'https://sachet.ndma.gov.in/cap_public_website';
const DEFAULT_SACHET_URL = `${SACHET_BASE}/FetchAllAlertDetails`;
const SACHET_NOWCAST_URL = `${SACHET_BASE}/FetchIMDNowcastAlerts`;
const SACHET_CYCLONE_URL = `${SACHET_BASE}/FetchCycloneDetails`;
const SACHET_INDIA_RSS_URL = `${SACHET_BASE}/rss/rss_india.xml`;
const SACHET_HOST = 'sachet.ndma.gov.in';

const SACHET_STATE_RSS_SLUGS: Record<string, string> = {
  'andaman and nicobar': 'andaman',
  'andaman & nicobar islands': 'andaman',
  'andhra pradesh': 'andhra',
  'arunachal pradesh': 'arunachal',
  'assam': 'assam',
  'bihar': 'bihar',
  'chandigarh': 'chandigarh',
  'chhattisgarh': 'chhattisgarh',
  'dadra and nagar haveli': 'dadra',
  'dadra & nagar haveli and daman & diu': 'dadra',
  'daman and diu': 'daman',
  'delhi': 'delhi',
  'nct of delhi': 'delhi',
  'goa': 'goa',
  'gujarat': 'gujarat',
  'haryana': 'haryana',
  'himachal pradesh': 'himachal',
  'jammu and kashmir': 'jammu',
  'jammu & kashmir': 'jammu',
  'jharkhand': 'jharkhand',
  'karnataka': 'karnataka',
  'kerala': 'kerala',
  'ladakh': 'ladakh',
  'lakshadweep': 'lakshadweep',
  'madhya pradesh': 'madhya',
  'maharashtra': 'maharashtra',
  'manipur': 'manipur',
  'meghalaya': 'meghalaya',
  'mizoram': 'mizoram',
  'nagaland': 'nagaland',
  'odisha': 'odisha',
  'orissa': 'odisha',
  'puducherry': 'puducherry',
  'punjab': 'punjab',
  'rajasthan': 'rajasthan',
  'sikkim': 'sikkim',
  'tamil nadu': 'tamil',
  'telangana': 'telangana',
  'tripura': 'tripura',
  'uttarakhand': 'uttarakhand',
  'uttar pradesh': 'uttar',
  'west bengal': 'bengal',
};

const SOURCES_CACHE_TTL_MS = 5 * 60_000;
const CAP_XML_CACHE_TTL_MS = 10 * 60_000;

const OPEN_METEO_HOST = 'api.open-meteo.com';
const USGS_HOST = 'earthquake.usgs.gov';
const NASA_EONET_HOST = 'eonet.gsfc.nasa.gov';

interface SachetCachedState {
  retrievedAt: string;
  sachetAlerts: SachetCapAlert[];
  sachetSource: SourceHealthRecord;
  staleSnapshotNotice: string | null;
  probeSources: SourceHealthRecord[];
  externalHazards: ExternalHazardEvent[];
  imdWarnings: ImdDistrictWarning[];
  expiresAtMs: number;
}

let cachedSourcesState: SachetCachedState | null = null;
let inFlightSourcesRefresh: Promise<SachetCachedState> | null = null;
let autoRefreshTimer: NodeJS.Timeout | null = null;
const capXmlEnrichmentCache = new Map<string, { detail: CapXmlDetail; expiresAt: number }>();
const weatherForecastCache = new Map<string, { payload: WeatherForecastPayload; expiresAt: number }>();

const WMO_WEATHER_DESCRIPTIONS: Record<number, string> = {
  0: 'Clear sky',
  1: 'Mainly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Fog',
  48: 'Depositing rime fog',
  51: 'Light drizzle',
  53: 'Moderate drizzle',
  55: 'Dense drizzle',
  56: 'Light freezing drizzle',
  57: 'Dense freezing drizzle',
  61: 'Slight rain',
  63: 'Moderate rain',
  65: 'Heavy rain',
  66: 'Light freezing rain',
  67: 'Heavy freezing rain',
  71: 'Slight snowfall',
  73: 'Moderate snowfall',
  75: 'Heavy snowfall',
  77: 'Snow grains',
  80: 'Slight rain showers',
  81: 'Moderate rain showers',
  82: 'Violent rain showers',
  85: 'Slight snow showers',
  86: 'Heavy snow showers',
  95: 'Thunderstorm',
  96: 'Thunderstorm with slight hail',
  99: 'Thunderstorm with heavy hail',
};

function mapWmoWeatherCode(code: number | null | undefined): string {
  if (code === null || code === undefined || !Number.isFinite(code)) return 'Not reported';
  return WMO_WEATHER_DESCRIPTIONS[code] || `Weather code ${code}`;
}

export async function fetchOpenMeteoForecast(
  lat: number,
  lng: number,
  locationLabel = 'Selected India Location'
): Promise<WeatherForecastPayload> {
  const retrievedAt = new Date().toISOString();
  const safeLat = Math.round(lat * 1000) / 1000;
  const safeLng = Math.round(lng * 1000) / 1000;
  const disclaimer =
    'Weather forecast only — NOT an official government disaster warning. Rely on NDMA SACHET and IMD bulletins for official disaster advisories.';

  if (!Number.isFinite(safeLat) || !Number.isFinite(safeLng) || safeLat < -90 || safeLat > 90 || safeLng < -180 || safeLng > 180) {
    return {
      connected: false,
      error: 'Invalid latitude or longitude coordinates.',
      source: 'Open-Meteo',
      attribution: 'Weather data by Open-Meteo',
      attributionUrl: 'https://open-meteo.com/',
      disclaimer,
      locationLabel,
      latitude: 28.6139,
      longitude: 77.209,
      timezone: 'Asia/Kolkata',
      retrievedAt,
      current: null,
      daily: [],
      hourly: [],
    };
  }

  const cacheKey = `${safeLat.toFixed(2)},${safeLng.toFixed(2)}`;
  const cached = weatherForecastCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return { ...cached.payload, locationLabel };
  }

  const url =
    `https://${OPEN_METEO_HOST}/v1/forecast` +
    `?latitude=${encodeURIComponent(String(safeLat))}` +
    `&longitude=${encodeURIComponent(String(safeLng))}` +
    `&current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,wind_direction_10m` +
    `&hourly=temperature_2m,precipitation_probability,precipitation,wind_speed_10m,relative_humidity_2m` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,sunrise,sunset` +
    `&timezone=Asia%2FKolkata&forecast_days=10`;

  try {
    const res = await fetchWithRetry(url, {}, 1, 7000, [OPEN_METEO_HOST]);
    if (!res.ok) {
      throw new Error(`Open-Meteo returned HTTP ${res.status}`);
    }
    const raw = (await res.json()) as {
      timezone?: string;
      current?: {
        time?: string;
        temperature_2m?: number;
        apparent_temperature?: number;
        relative_humidity_2m?: number;
        precipitation?: number;
        weather_code?: number;
        wind_speed_10m?: number;
        wind_direction_10m?: number;
      };
      daily?: {
        time?: string[];
        weather_code?: Array<number | null>;
        temperature_2m_max?: Array<number | null>;
        temperature_2m_min?: Array<number | null>;
        precipitation_sum?: Array<number | null>;
        precipitation_probability_max?: Array<number | null>;
        wind_speed_10m_max?: Array<number | null>;
        sunrise?: Array<string | null>;
        sunset?: Array<string | null>;
      };
      hourly?: {
        time?: string[];
        temperature_2m?: Array<number | null>;
        precipitation_probability?: Array<number | null>;
        precipitation?: Array<number | null>;
        wind_speed_10m?: Array<number | null>;
        relative_humidity_2m?: Array<number | null>;
      };
    };

    const current: WeatherCurrentData | null = raw.current
      ? {
          time: String(raw.current.time || retrievedAt),
          temperatureC: typeof raw.current.temperature_2m === 'number' ? raw.current.temperature_2m : null,
          apparentTemperatureC:
            typeof raw.current.apparent_temperature === 'number' ? raw.current.apparent_temperature : null,
          relativeHumidityPct:
            typeof raw.current.relative_humidity_2m === 'number' ? raw.current.relative_humidity_2m : null,
          precipitationMm: typeof raw.current.precipitation === 'number' ? raw.current.precipitation : null,
          weatherCode: typeof raw.current.weather_code === 'number' ? raw.current.weather_code : null,
          weatherSummary: mapWmoWeatherCode(raw.current.weather_code),
          windSpeedKmh: typeof raw.current.wind_speed_10m === 'number' ? raw.current.wind_speed_10m : null,
          windDirectionDeg: typeof raw.current.wind_direction_10m === 'number' ? raw.current.wind_direction_10m : null,
        }
      : null;

    const dailyTimes = raw.daily?.time || [];
    const daily: WeatherDailyForecast[] = dailyTimes.map((dateStr, idx) => ({
      date: dateStr,
      weatherCode: raw.daily?.weather_code?.[idx] ?? null,
      weatherSummary: mapWmoWeatherCode(raw.daily?.weather_code?.[idx]),
      tempMaxC: raw.daily?.temperature_2m_max?.[idx] ?? null,
      tempMinC: raw.daily?.temperature_2m_min?.[idx] ?? null,
      precipitationSumMm: raw.daily?.precipitation_sum?.[idx] ?? null,
      precipitationProbabilityMaxPct: raw.daily?.precipitation_probability_max?.[idx] ?? null,
      windSpeedMaxKmh: raw.daily?.wind_speed_10m_max?.[idx] ?? null,
      sunrise: raw.daily?.sunrise?.[idx] ?? null,
      sunset: raw.daily?.sunset?.[idx] ?? null,
    }));

    const hourlyTimes = raw.hourly?.time || [];
    const nowHourMs = Date.now() - 3600_000;
    const hourly: WeatherHourlyPoint[] = [];
    for (let idx = 0; idx < hourlyTimes.length; idx += 1) {
      const tStr = hourlyTimes[idx];
      const ms = Date.parse(tStr);
      if (!Number.isNaN(ms) && ms < nowHourMs) continue;
      hourly.push({
        time: tStr,
        temperatureC: raw.hourly?.temperature_2m?.[idx] ?? null,
        precipitationProbabilityPct: raw.hourly?.precipitation_probability?.[idx] ?? null,
        precipitationMm: raw.hourly?.precipitation?.[idx] ?? null,
        windSpeedKmh: raw.hourly?.wind_speed_10m?.[idx] ?? null,
        relativeHumidityPct: raw.hourly?.relative_humidity_2m?.[idx] ?? null,
      });
      if (hourly.length >= 24) break;
    }

    const payload: WeatherForecastPayload = {
      connected: true,
      source: 'Open-Meteo',
      attribution: 'Weather data by Open-Meteo',
      attributionUrl: 'https://open-meteo.com/',
      disclaimer,
      locationLabel,
      latitude: safeLat,
      longitude: safeLng,
      timezone: String(raw.timezone || 'Asia/Kolkata'),
      retrievedAt,
      current,
      daily,
      hourly,
    };

    weatherForecastCache.set(cacheKey, { payload, expiresAt: Date.now() + 10 * 60_000 });
    return payload;
  } catch (err) {
    return {
      connected: false,
      error: err instanceof Error ? err.message : 'Unable to fetch Open-Meteo forecast.',
      source: 'Open-Meteo',
      attribution: 'Weather data by Open-Meteo',
      attributionUrl: 'https://open-meteo.com/',
      disclaimer,
      locationLabel,
      latitude: safeLat,
      longitude: safeLng,
      timezone: 'Asia/Kolkata',
      retrievedAt,
      current: null,
      daily: [],
      hourly: [],
    };
  }
}

async function fetchUsgsIndiaEarthquakes(retrievedAt: string): Promise<{
  events: ExternalHazardEvent[];
  source: SourceHealthRecord;
}> {
  const url =
    `https://${USGS_HOST}/fdsnws/event/1/query?format=geojson` +
    `&minmagnitude=2.5&minlatitude=6&maxlatitude=38.5&minlongitude=68&maxlongitude=98.5&limit=25`;
  try {
    const res = await fetchWithRetry(url, {}, 1, 6500, [USGS_HOST]);
    if (!res.ok) throw new Error(`USGS HTTP ${res.status}`);
    const data = (await res.json()) as {
      features?: Array<{
        id?: string;
        properties?: {
          mag?: number;
          place?: string;
          time?: number;
          url?: string;
          title?: string;
          alert?: string | null;
        };
        geometry?: {
          coordinates?: [number, number, number?];
        };
      }>;
    };
    const features = Array.isArray(data.features) ? data.features : [];
    const events: ExternalHazardEvent[] = features.map((f) => {
      const mag = typeof f.properties?.mag === 'number' ? f.properties.mag : null;
      const lng = typeof f.geometry?.coordinates?.[0] === 'number' ? f.geometry.coordinates[0] : null;
      const lat = typeof f.geometry?.coordinates?.[1] === 'number' ? f.geometry.coordinates[1] : null;
      const depthKm =
        typeof f.geometry?.coordinates?.[2] === 'number' && Number.isFinite(f.geometry.coordinates[2])
          ? Math.round(f.geometry.coordinates[2] * 10) / 10
          : null;
      const place = String(f.properties?.place || 'India Region');
      const obsIso = f.properties?.time ? new Date(f.properties.time).toISOString() : retrievedAt;
      const severity = mag !== null && mag >= 5.5 ? 'Severe' : mag !== null && mag >= 4.0 ? 'Moderate' : 'Minor';
      return {
        id: `usgs-${f.id || obsIso}`,
        sourceCode: 'USGS_EARTHQUAKES',
        sourceLabel: 'USGS Earthquake Hazards Program',
        hazardType: 'Earthquake',
        title: f.properties?.title || `M${mag ?? '?'} Earthquake — ${place}`,
        description: `Magnitude ${mag ?? 'Not reported'} seismic event recorded in India bounding box.`,
        severity,
        state: null,
        district: null,
        location: place,
        lat,
        lng,
        distanceKmFromIncident: null,
        observedAt: obsIso,
        sourceUrl: f.properties?.url || 'https://earthquake.usgs.gov/',
        magnitude: mag,
        depthKm,
        dataClassification: 'Live',
      };
    });

    return {
      events,
      source: {
        id: 'usgs_earthquakes',
        name: 'USGS Earthquakes Feed (India Region)',
        authority: 'United States Geological Survey (Public FDSNWS API)',
        category: 'national_feed',
        baseUrl: 'https://earthquake.usgs.gov/earthquakes/map/',
        status: 'live',
        evidenceLabel: 'Official source',
        coverageScope: 'India bounding box (6–38.5°N, 68–98.5°E), M2.5+ recent seismic events',
        lastRetrievedAt: retrievedAt,
        observationTimestamp: events[0]?.observedAt || retrievedAt,
        recordCount: events.length,
        attribution: 'USGS Earthquake Hazards Program',
        note:
          events.length > 0
            ? `Live USGS seismic stream active (${events.length} recent M2.5+ event(s) in India region).`
            : 'Live USGS seismic stream active; zero recent M2.5+ earthquakes in India region.',
      },
    };
  } catch (err) {
    return {
      events: [],
      source: {
        id: 'usgs_earthquakes',
        name: 'USGS Earthquakes Feed (India Region)',
        authority: 'United States Geological Survey (Public FDSNWS API)',
        category: 'national_feed',
        baseUrl: 'https://earthquake.usgs.gov/earthquakes/map/',
        status: 'error',
        evidenceLabel: 'Error',
        coverageScope: 'India bounding box (M2.5+)',
        lastRetrievedAt: retrievedAt,
        observationTimestamp: null,
        recordCount: 0,
        attribution: 'USGS Earthquake Hazards Program',
        note: 'USGS earthquake query temporarily unavailable.',
        errorDetail: err instanceof Error ? err.message : 'Request failed',
      },
    };
  }
}

async function fetchNasaEonetIndiaEvents(retrievedAt: string): Promise<{
  events: ExternalHazardEvent[];
  source: SourceHealthRecord;
}> {
  const url = `https://${NASA_EONET_HOST}/api/v3/events?status=open&bbox=68,38.5,98.5,6&limit=25`;
  try {
    const res = await fetchWithRetry(url, {}, 1, 6500, [NASA_EONET_HOST]);
    if (!res.ok) throw new Error(`NASA EONET HTTP ${res.status}`);
    const data = (await res.json()) as {
      events?: Array<{
        id?: string;
        title?: string;
        link?: string;
        categories?: Array<{ id?: string; title?: string }>;
        sources?: Array<{ id?: string; url?: string }>;
        geometry?: Array<{ date?: string; coordinates?: unknown }>;
      }>;
    };
    const rawEvents = Array.isArray(data.events) ? data.events : [];
    const events: ExternalHazardEvent[] = rawEvents.map((ev) => {
      const latestGeo = Array.isArray(ev.geometry) && ev.geometry.length > 0 ? ev.geometry[ev.geometry.length - 1] : null;
      let lat: number | null = null;
      let lng: number | null = null;
      if (latestGeo && Array.isArray(latestGeo.coordinates) && typeof latestGeo.coordinates[0] === 'number') {
        lng = Number(latestGeo.coordinates[0]);
        lat = typeof latestGeo.coordinates[1] === 'number' ? Number(latestGeo.coordinates[1]) : null;
      }
      const category = ev.categories?.[0]?.title || 'Natural Hazard Event';
      const obsIso = latestGeo?.date || retrievedAt;
      return {
        id: `eonet-${ev.id || obsIso}`,
        sourceCode: 'NASA_EONET',
        sourceLabel: 'NASA EONET Natural Event Tracker',
        hazardType: category,
        title: String(ev.title || category),
        description: `NASA Earth Observatory open event (${category}).`,
        severity: 'Advisory',
        state: null,
        district: null,
        location: String(ev.title || 'India Region'),
        lat,
        lng,
        distanceKmFromIncident: null,
        observedAt: obsIso,
        sourceUrl: ev.sources?.[0]?.url || ev.link || 'https://eonet.gsfc.nasa.gov/',
        magnitude: null,
        dataClassification: 'Live',
      };
    });

    return {
      events,
      source: {
        id: 'nasa_eonet',
        name: 'NASA EONET Natural Events (India Bounding Box)',
        authority: 'NASA Earth Observatory Natural Event Tracker',
        category: 'satellite_hazard',
        baseUrl: 'https://eonet.gsfc.nasa.gov/',
        status: 'live',
        evidenceLabel: 'Official source',
        coverageScope: 'Open wildfires, storms, floods & volcanic/natural events in India bbox',
        lastRetrievedAt: retrievedAt,
        observationTimestamp: events[0]?.observedAt || retrievedAt,
        recordCount: events.length,
        attribution: 'NASA EONET API v3',
        note:
          events.length > 0
            ? `Live NASA EONET feed returned ${events.length} active open natural event(s) in India bbox.`
            : 'Live NASA EONET feed active; zero open events currently inside India bounding box.',
      },
    };
  } catch (err) {
    return {
      events: [],
      source: {
        id: 'nasa_eonet',
        name: 'NASA EONET Natural Events (India Bounding Box)',
        authority: 'NASA Earth Observatory Natural Event Tracker',
        category: 'satellite_hazard',
        baseUrl: 'https://eonet.gsfc.nasa.gov/',
        status: 'error',
        evidenceLabel: 'Error',
        coverageScope: 'India natural hazard bbox',
        lastRetrievedAt: retrievedAt,
        observationTimestamp: null,
        recordCount: 0,
        attribution: 'NASA EONET API v3',
        note: 'NASA EONET endpoint temporarily unreachable.',
        errorDetail: err instanceof Error ? err.message : 'Request failed',
      },
    };
  }
}

function parseImdWarningsPayload(raw: unknown): ImdDistrictWarning[] {
  const rows = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as { data?: unknown[] }).data)
      ? (raw as { data: unknown[] }).data
      : [];
  const warnings: ImdDistrictWarning[] = [];
  for (let i = 0; i < rows.length; i += 1) {
    const r = rows[i];
    if (!r || typeof r !== 'object') continue;
    const obj = r as Record<string, unknown>;
    const stateName = String(obj.state || obj.State || obj.state_name || '').trim();
    const districtName = String(obj.district || obj.District || obj.district_name || '').trim();
    if (!districtName && !stateName) continue;
    const colorRaw = String(obj.color || obj.warning_color || obj.severity || '').toLowerCase();
    const warningColor: ImdDistrictWarning['warningColor'] = colorRaw.includes('red')
      ? 'red'
      : colorRaw.includes('orange') || colorRaw.includes('amber')
        ? 'orange'
        : colorRaw.includes('yellow')
          ? 'yellow'
          : colorRaw.includes('green')
            ? 'green'
            : 'unknown';
    const hazardText = String(obj.warning || obj.Warning || obj.message || obj.Day_1 || 'No warning text').trim();
    warnings.push({
      id: `imd-${i}-${districtName || stateName}`,
      stateName: stateName || 'India',
      districtName: districtName || 'Statewide',
      warningColor,
      hazardText,
      validFrom: obj.valid_from ? String(obj.valid_from) : obj.issue_date ? String(obj.issue_date) : null,
      validTo: obj.valid_to ? String(obj.valid_to) : null,
      dayIndex: typeof obj.day === 'number' ? obj.day : null,
      sourceUrl: 'https://mausam.imd.gov.in/',
    });
  }
  return warnings.slice(0, 100);
}

interface CapXmlDetail {
  identifier: string;
  sender: string;
  event: string;
  headline: string;
  description: string;
  severity: string;
  effective: string;
  expires: string;
  areaDesc: string;
  sourceUrl: string;
}

export function haversineDistanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function isPrivateOrDisallowedHost(hostname: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (
    h === 'localhost' ||
    h === '0.0.0.0' ||
    h === '::1' ||
    h === '::' ||
    h.endsWith('.localhost') ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h.endsWith('.arpa')
  ) {
    return true;
  }
  if (h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80:') || h.startsWith('::ffff:')) {
    return true;
  }
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  return false;
}

export function validateExternalSourceUrl(rawUrl: string, allowedHosts?: string[]): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Invalid external source URL.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error(`Blocked non-HTTPS external source URL (${parsed.protocol}).`);
  }
  if (parsed.username || parsed.password) {
    throw new Error('Blocked external URL containing embedded credentials.');
  }
  const host = parsed.hostname.toLowerCase();
  if (isPrivateOrDisallowedHost(host)) {
    throw new Error(`Blocked private or loopback host (${host}).`);
  }
  if (allowedHosts && allowedHosts.length > 0) {
    const allowed = allowedHosts.some((ah) => host === ah.toLowerCase() || host.endsWith(`.${ah.toLowerCase()}`));
    if (!allowed) {
      throw new Error(`Host ${host} is not in the permitted allowlist.`);
    }
  }
  return parsed;
}

async function fetchWithRetry(
  url: string,
  init: RequestInit = {},
  retries = 2,
  timeoutMs = 4500,
  allowedHosts?: string[]
): Promise<Response> {
  const safeUrl = validateExternalSourceUrl(url, allowedHosts);
  let lastError: unknown = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(safeUrl.toString(), {
        ...init,
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          Accept: 'application/json, application/xml, text/xml;q=0.9',
          'User-Agent': 'SURAKSHA-India-Continuity-Platform/2.0',
          ...(init.headers || {}),
        },
      });
      if (res.ok) return res;
      lastError = new Error(`HTTP ${res.status}`);
      if (res.status >= 400 && res.status < 500 && res.status !== 429) {
        return res;
      }
    } catch (err) {
      lastError = err;
    }
    if (attempt < retries) {
      await new Promise((r) => setTimeout(r, 300 * Math.pow(2, attempt)));
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Network request failed');
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, dec) => {
      const n = Number(dec);
      return Number.isFinite(n) && n > 0 && n < 0x10ffff ? String.fromCodePoint(n) : '';
    });
}

function stripTagsToPlainText(raw: string): string {
  return decodeXmlEntities(raw)
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractXmlTagText(block: string, tagNames: string[]): string {
  for (const tag of tagNames) {
    const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`<(?:[a-zA-Z0-9_-]+:)?${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[a-zA-Z0-9_-]+:)?${escaped}>`, 'i');
    const m = re.exec(block);
    if (m && m[1]) {
      const text = stripTagsToPlainText(m[1]);
      if (text) return text;
    }
  }
  return '';
}

function parseSachetTimestampMs(raw: string | null | undefined): number | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  // Handle NDMA SACHET format e.g. "Sun Nov 29 18:45:00 IST 2026"
  const normalized = trimmed
    .replace(/\bIST\b/g, '+0530')
    .replace(/\bUTC\b/g, '+0000')
    .replace(/\bGMT\b/g, '+0000');
  const parsed = Date.parse(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function isAlertExpired(effectiveEndTime: string, nowMs = Date.now()): boolean {
  const endMs = parseSachetTimestampMs(effectiveEndTime);
  if (endMs === null) return false;
  return endMs < nowMs;
}

function normalizeAgencyName(raw: string | null | undefined): string {
  const val = (raw || '').trim();
  if (!val) return 'NDMA SACHET';
  const low = val.toLowerCase();
  if (low.includes('imd') || low.includes('meteorological')) return 'IMD (via NDMA SACHET)';
  if (low === 'fsi' || low.includes('forest survey')) return 'FSI (Forest Survey of India)';
  if (low.includes('cwc') || low.includes('central water')) return 'CWC (via NDMA SACHET)';
  if (low.includes('incois')) return 'INCOIS (via NDMA SACHET)';
  if (low.includes('dgre') || low.includes('snow')) return 'DRDO-DGRE (via NDMA SACHET)';
  if (low.includes('sdma') || low.includes('disaster management authority')) return val;
  if (val.includes('@')) {
    const domainPart = val.split('@')[1]?.split('.')[0]?.toUpperCase();
    if (domainPart) return `${domainPart} (via NDMA SACHET)`;
  }
  return val;
}

function parseCentroidLngLat(centroid?: string): { lat: number | null; lng: number | null } {
  if (!centroid || typeof centroid !== 'string') return { lat: null, lng: null };
  const parts = centroid.split(',').map((s) => Number(s.trim()));
  if (parts.length !== 2 || Number.isNaN(parts[0]) || Number.isNaN(parts[1])) {
    return { lat: null, lng: null };
  }
  // NDMA SACHET centroid is "lng,lat"
  return { lat: parts[1], lng: parts[0] };
}

function normalizeSachetRecord(
  item: Record<string, unknown>,
  retrievedAt: string,
  feedChannel: string,
  isStale: boolean
): SachetCapAlert | null {
  const rawId = String(item.identifier ?? item.alert_id_sdma_autoinc ?? '').trim();
  if (!rawId) return null;
  const effectiveEndTime = String(item.effective_end_time ?? item.expires ?? '').trim();
  const { lat, lng } = parseCentroidLngLat(typeof item.centroid === 'string' ? item.centroid : undefined);
  const rawSource = String(item.alert_source ?? item.sender ?? 'NDMA SACHET').trim();
  const encodedId = encodeURIComponent(rawId);

  return {
    identifier: rawId,
    severity: String(item.severity ?? 'ADVISORY').trim() || 'ADVISORY',
    severityColor: String(item.severity_color ?? 'yellow').toLowerCase().trim(),
    severityLevel: String(item.severity_level ?? item.severity ?? '').trim(),
    disasterType: String(item.disaster_type ?? item.event ?? 'Weather / Hazard Advisory').trim(),
    areaDescription: String(item.area_description ?? item.areaDesc ?? 'India').trim(),
    warningMessage: String(item.warning_message ?? item.headline ?? item.description ?? '').trim(),
    alertSource: normalizeAgencyName(rawSource),
    effectiveStartTime: String(item.effective_start_time ?? item.effective ?? '').trim(),
    effectiveEndTime,
    lat,
    lng,
    distanceKmFromIncident: null,
    areaCoveredSqKm: item.area_covered ? String(item.area_covered) : null,
    sourceName: 'NDMA SACHET CAP Feed',
    sourceUrl: rawId.startsWith('urn:') || rawId.length > 8
      ? `${SACHET_BASE}/FetchXMLFile?identifier=${encodedId}`
      : 'https://sachet.ndma.gov.in/CapFeed',
    retrievedAt,
    evidenceStatus: isStale ? 'Stale' : 'Official source',
    feedChannel,
  };
}

interface ParsedRssItem {
  identifier: string;
  title: string;
  link: string;
  pubDate: string;
  author: string;
  category: string;
  description: string;
}

function parseSachetRssItems(xmlText: string): ParsedRssItem[] {
  const items: ParsedRssItem[] = [];
  const itemRegex = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;
  while ((match = itemRegex.exec(xmlText)) !== null) {
    const block = match[1];
    const title = extractXmlTagText(block, ['title']);
    const link = extractXmlTagText(block, ['link', 'guid']);
    const guid = extractXmlTagText(block, ['guid', 'link']);
    const pubDate = extractXmlTagText(block, ['pubDate', 'date']);
    const author = extractXmlTagText(block, ['author', 'creator', 'sender']);
    const category = extractXmlTagText(block, ['category']);
    const description = extractXmlTagText(block, ['description']);

    let identifier = '';
    try {
      if (link.includes('identifier=')) {
        const u = new URL(link);
        identifier = u.searchParams.get('identifier') || '';
      }
    } catch {
      // fallback below
    }
    if (!identifier && guid) {
      identifier = guid.includes('identifier=') ? guid.split('identifier=')[1].split('&')[0] : guid;
    }
    if (!identifier) continue;

    items.push({
      identifier: decodeURIComponent(identifier).trim(),
      title,
      link: link.startsWith('https://sachet.ndma.gov.in/') ? link : `${SACHET_BASE}/FetchXMLFile?identifier=${encodeURIComponent(identifier)}`,
      pubDate,
      author,
      category,
      description,
    });
  }
  return items;
}

async function fetchCapXmlDetail(identifier: string): Promise<CapXmlDetail | null> {
  const now = Date.now();
  const cached = capXmlEnrichmentCache.get(identifier);
  if (cached && cached.expiresAt > now) {
    return cached.detail;
  }
  const xmlUrl = `${SACHET_BASE}/FetchXMLFile?identifier=${encodeURIComponent(identifier)}`;
  try {
    const res = await fetchWithRetry(xmlUrl, {}, 1, 3500, [SACHET_HOST]);
    if (!res.ok) return null;
    const xml = await res.text();
    if (!xml || xml.trim().startsWith('<!doctype') || xml.trim().startsWith('<html')) return null;

    const detail: CapXmlDetail = {
      identifier: extractXmlTagText(xml, ['identifier']) || identifier,
      sender: extractXmlTagText(xml, ['senderName', 'sender']),
      event: extractXmlTagText(xml, ['event', 'headline']),
      headline: extractXmlTagText(xml, ['headline']),
      description: extractXmlTagText(xml, ['description', 'instruction']),
      severity: extractXmlTagText(xml, ['severity']),
      effective: extractXmlTagText(xml, ['effective', 'onset', 'sent']),
      expires: extractXmlTagText(xml, ['expires']),
      areaDesc: extractXmlTagText(xml, ['areaDesc']),
      sourceUrl: xmlUrl,
    };
    capXmlEnrichmentCache.set(identifier, { detail, expiresAt: now + CAP_XML_CACHE_TTL_MS });
    return detail;
  } catch {
    return null;
  }
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let idx = 0;
  async function run() {
    while (idx < items.length) {
      const current = idx++;
      results[current] = await worker(items[current]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => run()));
  return results;
}

function mapRssSeverity(title: string, capSeverity?: string): { severity: string; color: string } {
  const combined = `${capSeverity || ''} ${title}`.toLowerCase();
  if (combined.includes('extreme') || combined.includes('warning') || combined.includes('red')) {
    return { severity: capSeverity || 'WARNING', color: 'red' };
  }
  if (combined.includes('severe') || combined.includes('alert') || combined.includes('orange')) {
    return { severity: capSeverity || 'ALERT', color: 'orange' };
  }
  if (combined.includes('watch') || combined.includes('moderate') || combined.includes('yellow')) {
    return { severity: capSeverity || 'WATCH', color: 'yellow' };
  }
  return { severity: capSeverity || 'ADVISORY', color: 'yellow' };
}

function getStateSlugForIncident(incident: IncidentContext | null): string | null {
  if (!incident?.stateName) return null;
  const key = incident.stateName.trim().toLowerCase();
  if (SACHET_STATE_RSS_SLUGS[key]) return SACHET_STATE_RSS_SLUGS[key];
  for (const [name, slug] of Object.entries(SACHET_STATE_RSS_SLUGS)) {
    if (key.includes(name) || name.includes(key)) return slug;
  }
  return null;
}

function buildAgencyBreakdown(alerts: SachetCapAlert[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const a of alerts) {
    const key = a.alertSource || 'NDMA SACHET';
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}

function isHtmlOrLoginWall(body: string, contentType: string | null): boolean {
  const ct = (contentType || '').toLowerCase();
  const sample = body.trim().slice(0, 400).toLowerCase();
  if (ct.includes('text/html') && !ct.includes('xml') && !ct.includes('json')) {
    return true;
  }
  if (sample.startsWith('<!doctype html') || sample.startsWith('<html')) {
    return true;
  }
  return false;
}

async function probeOptionalSource(params: {
  id: string;
  name: string;
  authority: string;
  category: SourceHealthRecord['category'];
  envUrl: string | undefined;
  defaultPortalUrl: string;
  probeFallbackUrl?: string;
  requiresCredentialsMessage?: string;
  coverageScope: string;
  attribution: string;
  unconfiguredNote: string;
  headers?: Record<string, string>;
  sachetRelayedCount?: number;
}): Promise<SourceHealthRecord> {
  const retrievedAt = new Date().toISOString();
  const {
    id,
    name,
    authority,
    category,
    envUrl,
    defaultPortalUrl,
    probeFallbackUrl,
    requiresCredentialsMessage,
    coverageScope,
    attribution,
    unconfiguredNote,
    headers = {},
    sachetRelayedCount = 0,
  } = params;

  const targetUrl = envUrl || probeFallbackUrl;
  if (!targetUrl) {
    const hasCredBlock = Boolean(requiresCredentialsMessage);
    return {
      id,
      name,
      authority,
      category,
      baseUrl: defaultPortalUrl,
      status: hasCredBlock ? 'awaiting_credentials' : 'not_connected',
      evidenceLabel: hasCredBlock ? 'Awaiting credentials' : 'Not connected',
      coverageScope,
      lastRetrievedAt: retrievedAt,
      observationTimestamp: null,
      recordCount: 0,
      attribution,
      note:
        sachetRelayedCount > 0
          ? `${unconfiguredNote} Currently ${sachetRelayedCount} active advisory/nowcast record(s) from this authority are relayed via NDMA SACHET.`
          : unconfiguredNote,
      errorDetail: requiresCredentialsMessage,
    };
  }

  try {
    validateExternalSourceUrl(targetUrl);
  } catch (err) {
    return {
      id,
      name,
      authority,
      category,
      baseUrl: defaultPortalUrl,
      status: 'error',
      evidenceLabel: 'Error',
      coverageScope,
      lastRetrievedAt: retrievedAt,
      observationTimestamp: null,
      recordCount: 0,
      attribution,
      note: 'Configured endpoint failed security URL validation (must be public HTTPS).',
      errorDetail: err instanceof Error ? err.message : 'Invalid source URL',
    };
  }

  try {
    const res = await fetchWithRetry(targetUrl, { headers }, envUrl ? 1 : 0, envUrl ? 3500 : 2500);
    const contentType = res.headers.get('content-type');
    const text = await res.text();

    if (res.status === 401 || res.status === 403) {
      return {
        id,
        name,
        authority,
        category,
        baseUrl: envUrl || defaultPortalUrl,
        status: 'awaiting_credentials',
        evidenceLabel: 'Awaiting credentials',
        coverageScope,
        lastRetrievedAt: retrievedAt,
        observationTimestamp: null,
        recordCount: 0,
        attribution,
        note:
          sachetRelayedCount > 0
            ? `Direct endpoint requires credentials/IP whitelisting (HTTP ${res.status}). ${sachetRelayedCount} active advisory/nowcast record(s) continue to be relayed via NDMA SACHET.`
            : `Direct endpoint returned HTTP ${res.status} (API key, token, or server IP whitelist required).`,
        errorDetail: `HTTP ${res.status} — API key or authorised access required`,
      };
    }

    if (!res.ok) {
      return {
        id,
        name,
        authority,
        category,
        baseUrl: envUrl || defaultPortalUrl,
        status: 'error',
        evidenceLabel: 'Error',
        coverageScope,
        lastRetrievedAt: retrievedAt,
        observationTimestamp: null,
        recordCount: 0,
        attribution,
        note: `Official endpoint returned HTTP ${res.status}.`,
        errorDetail: `HTTP ${res.status}`,
      };
    }

    if (isHtmlOrLoginWall(text, contentType)) {
      return {
        id,
        name,
        authority,
        category,
        baseUrl: envUrl || defaultPortalUrl,
        status: envUrl ? 'error' : 'awaiting_credentials',
        evidenceLabel: envUrl ? 'Error' : 'Awaiting credentials',
        coverageScope,
        lastRetrievedAt: retrievedAt,
        observationTimestamp: null,
        recordCount: 0,
        attribution,
        note: 'Endpoint returned an HTML page or portal login wall rather than structured JSON/XML data.',
        errorDetail: 'HTML/login wall returned instead of structured API payload',
      };
    }

    let count = 0;
    try {
      const parsed = JSON.parse(text) as unknown;
      if (Array.isArray(parsed)) {
        count = parsed.length;
      } else if (parsed && typeof parsed === 'object') {
        const obj = parsed as Record<string, unknown>;
        const arrVal = Object.values(obj).find((v) => Array.isArray(v));
        count = Array.isArray(arrVal) ? arrVal.length : 1;
      }
    } catch {
      const itemMatches = text.match(/<item\b/gi);
      count = itemMatches ? itemMatches.length : text.trim().length > 0 ? 1 : 0;
    }

    if (count === 0 && !envUrl) {
      return {
        id,
        name,
        authority,
        category,
        baseUrl: defaultPortalUrl,
        status: 'awaiting_credentials',
        evidenceLabel: 'Awaiting credentials',
        coverageScope,
        lastRetrievedAt: retrievedAt,
        observationTimestamp: null,
        recordCount: 0,
        attribution,
        note: `${unconfiguredNote} Public fallback returned 0 items.`,
        errorDetail: requiresCredentialsMessage || 'Public unauthenticated feed returned 0 active records',
      };
    }

    return {
      id,
      name,
      authority,
      category,
      baseUrl: envUrl || defaultPortalUrl,
      status: 'live',
      evidenceLabel: 'Official source',
      coverageScope,
      lastRetrievedAt: retrievedAt,
      observationTimestamp: retrievedAt,
      recordCount: count,
      attribution,
      note: `Official endpoint reachable and serving ${count} structured record(s).`,
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Request failed';
    const causeCode =
      err instanceof Error && typeof (err as { cause?: { code?: string } }).cause?.code === 'string'
        ? (err as { cause?: { code?: string } }).cause!.code
        : null;
    const detail = causeCode ? `${errMsg} (${causeCode})` : errMsg;

    return {
      id,
      name,
      authority,
      category,
      baseUrl: envUrl || defaultPortalUrl,
      status: 'error',
      evidenceLabel: 'Error',
      coverageScope,
      lastRetrievedAt: retrievedAt,
      observationTimestamp: null,
      recordCount: 0,
      attribution,
      note:
        sachetRelayedCount > 0
          ? `Direct endpoint probe failed (${detail}). ${sachetRelayedCount} advisory/nowcast record(s) from this authority remain available via NDMA SACHET.`
          : `Direct endpoint probe failed (${detail}). No simulated data is generated.`,
      errorDetail: detail,
    };
  }
}

async function refreshLiveIndiaSourcesState(preferredIncident: IncidentContext | null = null): Promise<SachetCachedState> {
  const retrievedAt = new Date().toISOString();
  const nowMs = Date.now();
  const sachetCapUrl = process.env.NDMA_SACHET_CAP_URL || DEFAULT_SACHET_URL;
  const stateSlug = getStateSlugForIncident(preferredIncident);
  const stateRssUrl = stateSlug ? `${SACHET_BASE}/rss/rss_${stateSlug}.xml` : null;

  let sachetAlerts: SachetCapAlert[] = [];
  let expiredFilteredCount = 0;
  let staleSnapshotNotice: string | null = null;
  let sachetSource: SourceHealthRecord;

  const mergedById = new Map<string, SachetCapAlert>();
  const mergeAlert = (candidate: SachetCapAlert) => {
    const key = candidate.identifier.trim().toLowerCase();
    if (!key) return;
    if (isAlertExpired(candidate.effectiveEndTime, nowMs)) {
      expiredFilteredCount += 1;
      return;
    }
    const existing = mergedById.get(key);
    if (!existing) {
      mergedById.set(key, candidate);
      return;
    }
    // Enrich existing alert with any richer fields while preserving coordinates and multi-channel tag
    const channels = new Set(
      [existing.feedChannel, candidate.feedChannel]
        .filter(Boolean)
        .flatMap((c) => String(c).split(',').map((s) => s.trim()))
    );
    mergedById.set(key, {
      ...existing,
      severity: existing.severity || candidate.severity,
      severityColor: existing.severityColor || candidate.severityColor,
      severityLevel: existing.severityLevel || candidate.severityLevel,
      disasterType: existing.disasterType.length >= candidate.disasterType.length ? existing.disasterType : candidate.disasterType,
      areaDescription: existing.areaDescription.length >= candidate.areaDescription.length ? existing.areaDescription : candidate.areaDescription,
      warningMessage: existing.warningMessage.length >= candidate.warningMessage.length ? existing.warningMessage : candidate.warningMessage,
      alertSource:
        existing.alertSource !== 'NDMA SACHET' ? existing.alertSource : candidate.alertSource,
      effectiveStartTime: existing.effectiveStartTime || candidate.effectiveStartTime,
      effectiveEndTime: existing.effectiveEndTime || candidate.effectiveEndTime,
      lat: existing.lat ?? candidate.lat,
      lng: existing.lng ?? candidate.lng,
      areaCoveredSqKm: existing.areaCoveredSqKm ?? candidate.areaCoveredSqKm,
      sourceUrl: existing.sourceUrl.includes('FetchXMLFile') ? existing.sourceUrl : candidate.sourceUrl,
      feedChannel: Array.from(channels).join(', '),
    });
  };

  try {
    const [capRes, nowcastRes, cycloneRes, indiaRssRes, stateRssRes] = await Promise.allSettled([
      fetchWithRetry(sachetCapUrl, {}, 2, 4500),
      fetchWithRetry(SACHET_NOWCAST_URL, {}, 1, 4000, [SACHET_HOST]),
      fetchWithRetry(SACHET_CYCLONE_URL, {}, 1, 3500, [SACHET_HOST]),
      fetchWithRetry(SACHET_INDIA_RSS_URL, {}, 1, 4000, [SACHET_HOST]),
      stateRssUrl ? fetchWithRetry(stateRssUrl, {}, 1, 3500, [SACHET_HOST]) : Promise.resolve(null),
    ]);

    let capFeedReachable = false;
    let nowcastCount = 0;

    if (capRes.status === 'fulfilled' && capRes.value.ok) {
      capFeedReachable = true;
      const raw = (await capRes.value.json()) as unknown;
      const arr = Array.isArray(raw) ? raw : [];
      for (const item of arr) {
        if (item && typeof item === 'object') {
          const rec = normalizeSachetRecord(item as Record<string, unknown>, retrievedAt, 'Pan-India CAP', false);
          if (rec) mergeAlert(rec);
        }
      }
    }

    if (nowcastRes.status === 'fulfilled' && nowcastRes.value.ok) {
      capFeedReachable = true;
      const rawNowcast = (await nowcastRes.value.json()) as unknown;
      const arr = Array.isArray(rawNowcast)
        ? rawNowcast
        : rawNowcast && typeof rawNowcast === 'object' && Array.isArray((rawNowcast as { nowcastDetails?: unknown[] }).nowcastDetails)
          ? (rawNowcast as { nowcastDetails: unknown[] }).nowcastDetails
          : [];
      for (const item of arr) {
        if (item && typeof item === 'object') {
          const obj = { alert_source: 'IMD Nowcast (via NDMA SACHET)', ...(item as Record<string, unknown>) };
          const rec = normalizeSachetRecord(obj, retrievedAt, 'IMD Nowcast', false);
          if (rec) {
            mergeAlert(rec);
            if (!isAlertExpired(rec.effectiveEndTime, nowMs)) nowcastCount += 1;
          }
        }
      }
    }

    if (cycloneRes.status === 'fulfilled' && cycloneRes.value.ok) {
      const rawCyc = (await cycloneRes.value.json()) as unknown;
      const arr = Array.isArray(rawCyc) ? rawCyc : [];
      for (const item of arr) {
        if (item && typeof item === 'object') {
          const obj = { disaster_type: 'Cyclone Bulletin', alert_source: 'IMD Cyclone (via NDMA SACHET)', ...(item as Record<string, unknown>) };
          const rec = normalizeSachetRecord(obj, retrievedAt, 'Cyclone Feed', false);
          if (rec) mergeAlert(rec);
        }
      }
    }

    const rssCandidates: Array<{ item: ParsedRssItem; channel: string }> = [];
    if (indiaRssRes.status === 'fulfilled' && indiaRssRes.value.ok) {
      capFeedReachable = true;
      const xml = await indiaRssRes.value.text();
      for (const it of parseSachetRssItems(xml)) {
        rssCandidates.push({ item: it, channel: 'India RSS' });
      }
    }
    if (stateRssRes.status === 'fulfilled' && stateRssRes.value && stateRssRes.value.ok) {
      capFeedReachable = true;
      const xml = await stateRssRes.value.text();
      for (const it of parseSachetRssItems(xml)) {
        rssCandidates.push({ item: it, channel: `State RSS (${stateSlug})` });
      }
    }

    // Enrich top 12 RSS items not yet in mergedById (or missing source details) via CAP 1.2 XML
    const needEnrichment: Array<{ item: ParsedRssItem; channel: string }> = [];
    for (const entry of rssCandidates) {
      const key = entry.item.identifier.toLowerCase();
      if (!mergedById.has(key) && needEnrichment.length < 12) {
        needEnrichment.push(entry);
      } else if (mergedById.has(key)) {
        // Attach RSS channel provenance without extra HTTP request
        const ex = mergedById.get(key)!;
        if (ex.feedChannel && !ex.feedChannel.includes(entry.channel)) {
          ex.feedChannel = `${ex.feedChannel}, ${entry.channel}`;
        }
      }
    }

    const enrichedXmls = await mapWithConcurrency(needEnrichment, 4, async (entry) => ({
      entry,
      cap: await fetchCapXmlDetail(entry.item.identifier),
    }));

    for (const { entry, cap } of enrichedXmls) {
      const expires = cap?.expires || '';
      if (isAlertExpired(expires, nowMs)) {
        expiredFilteredCount += 1;
        continue;
      }
      const { severity, color } = mapRssSeverity(cap?.headline || entry.item.title, cap?.severity);
      mergeAlert({
        identifier: entry.item.identifier,
        severity,
        severityColor: color,
        severityLevel: severity,
        disasterType: cap?.event || entry.item.category || 'Weather / Hazard Advisory',
        areaDescription: cap?.areaDesc || entry.item.title || 'India',
        warningMessage: cap?.description || cap?.headline || entry.item.description || entry.item.title,
        alertSource: normalizeAgencyName(cap?.sender || entry.item.author || 'NDMA SACHET RSS'),
        effectiveStartTime: cap?.effective || entry.item.pubDate || '',
        effectiveEndTime: expires,
        lat: null,
        lng: null,
        distanceKmFromIncident: null,
        areaCoveredSqKm: null,
        sourceName: 'NDMA SACHET CAP/RSS Feed',
        sourceUrl: entry.item.link,
        retrievedAt,
        evidenceStatus: 'Official source',
        feedChannel: entry.channel,
      });
    }

    if (!capFeedReachable) {
      throw new Error('All NDMA SACHET CAP/RSS endpoints unreachable');
    }

    sachetAlerts = Array.from(mergedById.values());
    const agencyBreakdown = buildAgencyBreakdown(sachetAlerts);
    const newestAlertMs = sachetAlerts.reduce<number>((max, a) => {
      const ms = parseSachetTimestampMs(a.effectiveStartTime);
      return ms !== null && ms > max ? ms : max;
    }, 0);
    const newestAlertIso = newestAlertMs > 0 ? new Date(newestAlertMs).toISOString() : retrievedAt;
    saveSourceSnapshot('ndma_sachet', sachetAlerts, retrievedAt);

    sachetSource = {
      id: 'ndma_sachet',
      name: 'NDMA SACHET (CAP + India/State RSS Alerts)',
      authority: 'National Disaster Management Authority (Govt. of India)',
      category: 'national_feed',
      baseUrl: 'https://sachet.ndma.gov.in/CapFeed',
      status: 'live',
      evidenceLabel: 'Official source',
      coverageScope: `Pan-India CAP + IMD Nowcast (${nowcastCount}) + India & State RSS feeds (expired alerts filtered)`,
      lastRetrievedAt: retrievedAt,
      observationTimestamp: newestAlertIso,
      recordCount: sachetAlerts.length,
      attribution: 'NDMA SACHET CAP 1.2 & Official RSS Feeds',
      note:
        sachetAlerts.length > 0
          ? `Live feed returned ${sachetAlerts.length} active non-expired alert(s) across ${Object.keys(agencyBreakdown).length} agency stream(s)${
              expiredFilteredCount > 0 ? ` (${expiredFilteredCount} expired alert(s) excluded)` : ''
            }.`
          : `Live SACHET feed reachable; zero active non-expired alerts at this timestamp${
              expiredFilteredCount > 0 ? ` (${expiredFilteredCount} expired alert(s) filtered)` : ''
            }.`,
      expiredFilteredCount,
      activeAgencyBreakdown: agencyBreakdown,
    };
  } catch (err) {
    const cached = loadSourceSnapshot<unknown[]>('ndma_sachet');
    if (cached && Array.isArray(cached.payload)) {
      const restored: SachetCapAlert[] = [];
      for (const item of cached.payload) {
        if (item && typeof item === 'object') {
          const obj = item as Record<string, unknown>;
          // Support both previously normalized SachetCapAlert snapshots and legacy raw CAP rows
          const alert: SachetCapAlert | null =
            typeof obj.disasterType === 'string' && typeof obj.identifier === 'string'
              ? {
                  ...(obj as unknown as SachetCapAlert),
                  distanceKmFromIncident: null,
                  evidenceStatus: 'Stale',
                }
              : normalizeSachetRecord(obj, cached.retrievedAt, 'Cached Snapshot', true);
          if (alert) {
            if (isAlertExpired(alert.effectiveEndTime, nowMs)) {
              expiredFilteredCount += 1;
            } else {
              restored.push(alert);
            }
          }
        }
      }
      sachetAlerts = restored;
      const agencyBreakdown = buildAgencyBreakdown(sachetAlerts);
      staleSnapshotNotice = `Using last-known-good NDMA SACHET snapshot retrieved at ${cached.retrievedAt}. Live endpoint currently unreachable.`;
      sachetSource = {
        id: 'ndma_sachet',
        name: 'NDMA SACHET (CAP + India/State RSS Alerts)',
        authority: 'National Disaster Management Authority (Govt. of India)',
        category: 'national_feed',
        baseUrl: 'https://sachet.ndma.gov.in/CapFeed',
        status: 'stale',
        evidenceLabel: 'Stale',
        coverageScope: 'Pan-India District CAP & RSS Warnings (cached snapshot)',
        lastRetrievedAt: cached.retrievedAt,
        observationTimestamp: cached.observationTimestamp,
        recordCount: sachetAlerts.length,
        attribution: 'NDMA SACHET Public CAP Website (Cached Snapshot)',
        note: staleSnapshotNotice,
        errorDetail: err instanceof Error ? err.message : 'Network failure',
        expiredFilteredCount,
        activeAgencyBreakdown: agencyBreakdown,
      };
    } else {
      sachetSource = {
        id: 'ndma_sachet',
        name: 'NDMA SACHET (CAP + India/State RSS Alerts)',
        authority: 'National Disaster Management Authority (Govt. of India)',
        category: 'national_feed',
        baseUrl: 'https://sachet.ndma.gov.in/CapFeed',
        status: 'error',
        evidenceLabel: 'Error',
        coverageScope: 'Pan-India District CAP & RSS Warnings',
        lastRetrievedAt: retrievedAt,
        observationTimestamp: null,
        recordCount: 0,
        attribution: 'NDMA SACHET Public CAP Website',
        note: 'Unable to reach live NDMA SACHET endpoint and no cached snapshot is present yet.',
        errorDetail: err instanceof Error ? err.message : 'Network failure',
        expiredFilteredCount: 0,
      };
    }
  }

  const imdRelayedCount = sachetAlerts.filter((a) => a.alertSource.toLowerCase().includes('imd')).length;

  const imdEnvUrl =
    process.env.IMD_WARNINGS_API_URL ||
    (process.env.IMD_API_KEY ? 'https://api.imd.gov.in/api/v1/districtwarning' : undefined);

  let parsedImdWarnings: ImdDistrictWarning[] = [];
  const probeImd = async (): Promise<SourceHealthRecord> => {
    const baseProbe = await probeOptionalSource({
      id: 'imd',
      name: 'IMD District & Subdivision Direct API',
      authority: 'India Meteorological Department (MoES)',
      category: 'meteorology_hydrology',
      envUrl: imdEnvUrl,
      defaultPortalUrl: 'https://api.imd.gov.in/public/api_reference.html',
      requiresCredentialsMessage: 'api.imd.gov.in/api/v1/* returns HTTP 401 (requires IMD_API_KEY); mausam.imd.gov.in/api/* requires server IP whitelisting.',
      coverageScope: 'Direct IMD 5-day district warnings (live IMD nowcasts & cyclone bulletins also relayed via NDMA SACHET)',
      attribution: 'IMD API / Mausam Portal',
      unconfiguredNote: 'Awaiting IMD API key (IMD_API_KEY) or Mausam server IP whitelisting.',
      headers: process.env.IMD_API_KEY ? { 'x-api-key': process.env.IMD_API_KEY } : {},
      sachetRelayedCount: imdRelayedCount,
    });
    if (imdEnvUrl && baseProbe.status === 'live') {
      try {
        const res = await fetchWithRetry(
          imdEnvUrl,
          { headers: process.env.IMD_API_KEY ? { 'x-api-key': process.env.IMD_API_KEY } : {} },
          0,
          5000
        );
        if (res.ok) {
          const json = (await res.json()) as unknown;
          parsedImdWarnings = parseImdWarningsPayload(json);
        }
      } catch {
        parsedImdWarnings = [];
      }
    }
    return baseProbe;
  };

  const optionalExtraProbes: Promise<SourceHealthRecord>[] = [];
  if (process.env.CWC_FLOOD_API_URL) {
    optionalExtraProbes.push(
      probeOptionalSource({
        id: 'cwc',
        name: 'CWC Live Flood Forecasting Stations',
        authority: 'Central Water Commission (Govt. of India)',
        category: 'meteorology_hydrology',
        envUrl: process.env.CWC_FLOOD_API_URL,
        defaultPortalUrl: 'https://ffs.india-water.gov.in/',
        coverageScope: 'Real-time river gauge danger/warning flood telemetry',
        attribution: 'CWC Flood Forecast System',
        unconfiguredNote: 'Not connected.',
      })
    );
  }
  if (process.env.ISRO_BHUVAN_API_URL) {
    optionalExtraProbes.push(
      probeOptionalSource({
        id: 'isro_bhuvan',
        name: 'ISRO Bhuvan Disaster & Flood Layers',
        authority: 'NRSC / ISRO',
        category: 'satellite_hazard',
        envUrl: process.env.ISRO_BHUVAN_API_URL,
        defaultPortalUrl: 'https://bhuvan-app1.nrsc.gov.in/disaster/disaster.php',
        coverageScope: 'Satellite flood inundation & landslide polygons',
        attribution: 'NRSC ISRO Bhuvan',
        unconfiguredNote: 'Not connected.',
        headers: process.env.ISRO_BHUVAN_TOKEN ? { Authorization: `Bearer ${process.env.ISRO_BHUVAN_TOKEN}` } : {},
      })
    );
  }
  if (process.env.SDMA_ALERT_FEED_URL) {
    optionalExtraProbes.push(
      probeOptionalSource({
        id: 'sdma',
        name: 'State Disaster Management Authority (SDMA) Direct Feed',
        authority: 'State / UT SDMAs & DDMA Control Rooms',
        category: 'state_sdma',
        envUrl: process.env.SDMA_ALERT_FEED_URL,
        defaultPortalUrl: 'https://ndma.gov.in/about/sdma',
        coverageScope: 'Direct state emergency bulletin adapter',
        attribution: 'State SDMA Feed Adapter',
        unconfiguredNote: 'Not connected.',
      })
    );
  }

  const [imdSource, usgsRes, eonetRes, ...extraProbeSources] = await Promise.all([
    probeImd(),
    fetchUsgsIndiaEarthquakes(retrievedAt),
    fetchNasaEonetIndiaEvents(retrievedAt),
    ...optionalExtraProbes,
  ]);

  const openMeteoSource: SourceHealthRecord = {
    id: 'open_meteo',
    name: 'Open-Meteo Weather & Precipitation Forecast',
    authority: 'Open-Meteo (Public Non-Commercial Weather API)',
    category: 'meteorology_hydrology',
    baseUrl: 'https://open-meteo.com/',
    status: 'live',
    evidenceLabel: 'Official source',
    coverageScope: 'Pan-India 10-day temperature, rainfall probability, wind & hourly forecast (NOT official disaster warnings)',
    lastRetrievedAt: retrievedAt,
    observationTimestamp: retrievedAt,
    recordCount: 1,
    attribution: 'Weather data by Open-Meteo',
    note: 'Connected without API key. Forecasts hourly/10-day weather for any Indian district or GPS point; never treated as official government warnings.',
  };

  const resultState: SachetCachedState = {
    retrievedAt,
    sachetAlerts,
    sachetSource,
    staleSnapshotNotice,
    probeSources: [openMeteoSource, usgsRes.source, eonetRes.source, imdSource, ...extraProbeSources],
    externalHazards: [...usgsRes.events, ...eonetRes.events],
    imdWarnings: parsedImdWarnings,
    expiresAtMs: Date.now() + SOURCES_CACHE_TTL_MS,
  };
  cachedSourcesState = resultState;
  return resultState;
}

export function startIndiaSourcesAutoRefresh(intervalMs = SOURCES_CACHE_TTL_MS): void {
  if (autoRefreshTimer) return;
  const bootWarmup = setTimeout(() => {
    void refreshLiveIndiaSourcesState(null).catch(() => undefined);
  }, 1500);
  bootWarmup.unref();

  autoRefreshTimer = setInterval(() => {
    void refreshLiveIndiaSourcesState(null).catch(() => undefined);
  }, intervalMs);
  autoRefreshTimer.unref();
}

export async function fetchIndiaSourcesPayload(
  incident: IncidentContext | null,
  operationalFacilitiesCount: number,
  forceRefresh = false
): Promise<IndiaSourcesPayload> {
  const nowMs = Date.now();
  let state: SachetCachedState;

  if (!forceRefresh && cachedSourcesState && cachedSourcesState.expiresAtMs > nowMs) {
    state = cachedSourcesState;
  } else if (!inFlightSourcesRefresh) {
    inFlightSourcesRefresh = refreshLiveIndiaSourcesState(incident).finally(() => {
      inFlightSourcesRefresh = null;
    });
    state = await inFlightSourcesRefresh;
  } else {
    state = await inFlightSourcesRefresh;
  }

  // Recompute incident distance & active non-expired filtering per request
  const sachetAlerts: SachetCapAlert[] = state.sachetAlerts
    .filter((a) => !isAlertExpired(a.effectiveEndTime, nowMs))
    .map((a) => {
      const distance =
        incident && a.lat !== null && a.lng !== null
          ? Math.round(haversineDistanceKm(incident.lat, incident.lng, a.lat, a.lng) * 10) / 10
          : null;
      return { ...a, distanceKmFromIncident: distance };
    });

  // Filter SACHET alerts relevant to selected Indian incident (within radius + 35km buffer OR district/state keyword match)
  const matchedIncidentAlerts = incident
    ? sachetAlerts.filter((a) => {
        if (a.distanceKmFromIncident !== null && a.distanceKmFromIncident <= incident.radiusKm + 35) {
          return true;
        }
        const hay = `${a.areaDescription} ${a.warningMessage}`.toLowerCase();
        const distNeedle = incident.districtName.toLowerCase();
        const stateNeedle = incident.stateName.toLowerCase();
        return (
          (distNeedle.length > 2 && hay.includes(distNeedle)) ||
          (stateNeedle.length > 2 && hay.includes(stateNeedle))
        );
      })
    : [];

  const externalHazards: ExternalHazardEvent[] = state.externalHazards.map((ev) => {
    const distance =
      incident && ev.lat !== null && ev.lng !== null
        ? Math.round(haversineDistanceKm(incident.lat, incident.lng, ev.lat, ev.lng) * 10) / 10
        : null;
    return { ...ev, distanceKmFromIncident: distance };
  });

  const registrySource: SourceHealthRecord = {
    id: 'health_registry',
    name: 'Operational Hospital Registry (Local Staff Updates)',
    authority: 'Hospital Emergency In-charges & District Coordinators (Local SQLite)',
    category: 'health_registry',
    baseUrl: '/api/facilities',
    status: operationalFacilitiesCount > 0 ? 'live' : 'awaiting_staff',
    evidenceLabel: operationalFacilitiesCount > 0 ? 'Staff verified' : 'Awaiting Staff Entries',
    coverageScope: 'Local staff-verified & spreadsheet-imported operational readiness (separate from Official-source Hospital Directory)',
    lastRetrievedAt: state.retrievedAt,
    observationTimestamp: operationalFacilitiesCount > 0 ? state.retrievedAt : null,
    recordCount: operationalFacilitiesCount,
    attribution: 'SURAKSHA Operational Registry',
    note:
      operationalFacilitiesCount > 0
        ? `${operationalFacilitiesCount} operational hospital/facility record(s) tracked in SURAKSHA SQLite (capacity confirmed when staff-verified).`
        : 'Awaiting Staff Entries — no hospital staff updates logged yet. Staff can log hospital capacity or import CSV; Official-source Hospital Directory remains active separately.',
  };

  const supabaseStatus = await getSupabaseReferenceStatusSummary(forceRefresh).catch(() => null);
  const supabaseReferenceSources: SourceHealthRecord[] = [];
  if (supabaseStatus && supabaseStatus.configured) {
    const byTable = new Map(supabaseStatus.datasets.map((d) => [d.table, d]));
    const hospRef = byTable.get('hospital_directory');
    const extFacRef = byTable.get('external_health_facility_map_points');
    const cwcHist = byTable.get('cwc_telemetry_observations_import');
    const floodsHist = byTable.get('historical_flood_events');
    const nhmRef = byTable.get('nhm_ambulance_state_ut');
    const alertArch = byTable.get('disaster_alert_archive');
    const liveHazObs = byTable.get('live_hazard_observations');

    const resolveDatasetStatus = (
      ds: typeof hospRef,
      healthyEvidence: SourceHealthRecord['evidenceLabel']
    ): {
      status: SourceHealthRecord['status'];
      evidenceLabel: SourceHealthRecord['evidenceLabel'];
      isStale?: boolean;
      lastSuccessAt?: string | null;
      errorDetail?: string;
      errorCategory?: SourceHealthRecord['errorCategory'];
    } => {
      if (!ds) return { status: 'error', evidenceLabel: 'Error', errorDetail: 'Dataset descriptor unavailable.' };
      if (ds.connected) {
        return {
          status: 'snapshot',
          evidenceLabel: healthyEvidence,
          isStale: false,
          lastSuccessAt: ds.lastSuccessAt ?? supabaseStatus.retrievedAt,
        };
      }
      if (ds.isStale) {
        return {
          status: 'stale',
          evidenceLabel: 'Stale',
          isStale: true,
          lastSuccessAt: ds.lastSuccessAt ?? null,
          errorDetail: ds.error,
          errorCategory: ds.errorCategory,
        };
      }
      return {
        status: 'error',
        evidenceLabel: 'Error',
        isStale: false,
        lastSuccessAt: ds.lastSuccessAt ?? null,
        errorDetail: ds.error,
        errorCategory: ds.errorCategory,
      };
    };

    if (hospRef) {
      const meta = resolveDatasetStatus(hospRef, 'Official-source directory');
      supabaseReferenceSources.push({
        id: 'supabase_hospital_directory',
        name: 'Official-source Hospital Directory',
        authority: 'Curated National Health Reference (Supabase Read-Only)',
        category: 'health_registry',
        baseUrl: '/api/reference/status',
        ...meta,
        coverageScope: 'Pan-India official hospital reference directory (live ICU/oxygen readiness: Not reported until staff update)',
        lastRetrievedAt: supabaseStatus.retrievedAt,
        observationTimestamp: null,
        recordCount: hospRef.rowCount ?? 0,
        attribution: 'Supabase public.hospital_directory',
        note: hospRef.connected
          ? `${(hospRef.rowCount ?? 0).toLocaleString('en-IN')} official-source hospital directory entries connected. Live ICU/oxygen readiness is Not reported until updated by hospital staff.`
          : hospRef.isStale
            ? `Showing last cached count (~${(hospRef.rowCount ?? 0).toLocaleString('en-IN')} entries); live refresh failed (${hospRef.error || 'timeout'}).`
            : hospRef.error || 'Directory query failed',
      });
    }

    if (extFacRef) {
      const meta = resolveDatasetStatus(extFacRef, 'Official-source directory');
      supabaseReferenceSources.push({
        id: 'supabase_external_facilities',
        name: 'ESRI India Geocoded Health Facilities',
        authority: 'ESRI India Health Facility Points (Supabase Read-Only)',
        category: 'health_registry',
        baseUrl: '/api/reference/external-facilities',
        ...meta,
        coverageScope: 'Pan-India district-covered geocoded facilities (separate from hospital_directory)',
        lastRetrievedAt: supabaseStatus.retrievedAt,
        observationTimestamp: null,
        recordCount: extFacRef.rowCount ?? 0,
        attribution: 'Supabase public.external_health_facility_map_points',
        note: extFacRef.connected
          ? `${(extFacRef.rowCount ?? 0).toLocaleString('en-IN')} geocoded facility points connected via server-paginated API (operational capacity: Not reported).`
          : extFacRef.isStale
            ? `Showing cached count (~${(extFacRef.rowCount ?? 0).toLocaleString('en-IN')} entries); latest refresh timed out.`
            : extFacRef.error || 'External facilities query failed',
      });
    }

    if (cwcHist) {
      const meta = resolveDatasetStatus(cwcHist, 'Historical Reference');
      supabaseReferenceSources.push({
        id: 'supabase_cwc_archive',
        name: 'Supabase CWC Historical Telemetry Archive',
        authority: 'Central Water Commission Historical Import (Supabase Read-Only)',
        category: 'meteorology_hydrology',
        baseUrl: '/api/reference/cwc-telemetry',
        ...meta,
        coverageScope: 'Server-side filtered & paginated water-level & rainfall archive (NOT live flood warnings)',
        lastRetrievedAt: supabaseStatus.retrievedAt,
        observationTimestamp: null,
        recordCount: cwcHist.rowCount ?? 0,
        attribution: 'Supabase public.cwc_telemetry_observations_import',
        note: cwcHist.connected
          ? `~${(cwcHist.rowCount ?? 0).toLocaleString('en-IN')} historical river/rainfall rows accessible via filtered API. Historical Reference only — NOT live danger alerts.`
          : cwcHist.isStale
            ? `Showing cached estimate (~${(cwcHist.rowCount ?? 0).toLocaleString('en-IN')} rows); latest check timed out.`
            : cwcHist.error || 'Archive query failed',
      });
    }

    if (floodsHist) {
      const meta = resolveDatasetStatus(floodsHist, 'Historical Reference');
      supabaseReferenceSources.push({
        id: 'supabase_historical_floods',
        name: 'Supabase India Historical Flood & District Risk Archive',
        authority: 'India Flood Inventory & SOI Boundaries (Supabase Read-Only)',
        category: 'satellite_hazard',
        baseUrl: '/api/reference/floods',
        ...meta,
        coverageScope: 'Historical flood events, DFSI, flooded area, flood impact, climate risk & SOI district boundaries (517)',
        lastRetrievedAt: supabaseStatus.retrievedAt,
        observationTimestamp: null,
        recordCount: floodsHist.rowCount ?? 0,
        attribution: 'Supabase public.historical_flood_events + district_* tables',
        note: floodsHist.connected
          ? `${(floodsHist.rowCount ?? 0).toLocaleString('en-IN')} historical flood event rows + 517 district boundaries & risk indices connected.`
          : floodsHist.isStale
            ? `Showing cached count (${(floodsHist.rowCount ?? 0).toLocaleString('en-IN')} rows); latest refresh failed.`
            : floodsHist.error || 'Archive query failed',
      });
    }

    if (nhmRef) {
      const meta = resolveDatasetStatus(nhmRef, 'Official source');
      supabaseReferenceSources.push({
        id: 'supabase_nhm_ambulances',
        name: 'Supabase NHM State/UT Ambulance Baseline & Health Infra',
        authority: 'National Health Mission Reference Aggregates (Supabase Read-Only)',
        category: 'health_registry',
        baseUrl: '/api/reference/nhm-ambulances',
        ...meta,
        coverageScope: '36 State/UT ALS/BLS/PTV/Boat/Bike fleet totals (live_availability: not_provided)',
        lastRetrievedAt: supabaseStatus.retrievedAt,
        observationTimestamp: null,
        recordCount: nhmRef.rowCount ?? 0,
        attribution: 'Supabase public.nhm_ambulance_state_ut',
        note: nhmRef.connected
          ? `${nhmRef.rowCount ?? 0} State/UT official baseline ambulance aggregates connected (live GPS dispatch status not provided).`
          : nhmRef.error || 'Dataset query failed',
      });
    }

    if (liveHazObs || alertArch) {
      const anyConnected = Boolean(liveHazObs?.connected || alertArch?.connected);
      const anyStale = Boolean(liveHazObs?.isStale || alertArch?.isStale);
      const totalHazRows = (liveHazObs?.rowCount ?? 0) + (alertArch?.rowCount ?? 0);
      supabaseReferenceSources.push({
        id: 'supabase_hazard_observations',
        name: 'Supabase Hazard Observations & Alert Archive',
        authority: 'NDMA SACHET & USGS Synced Archive (Supabase Read-Only)',
        category: 'national_feed',
        baseUrl: '/api/reference/alerts-archive',
        status: anyConnected ? 'snapshot' : anyStale ? 'stale' : 'error',
        evidenceLabel: anyConnected ? 'Official source' : anyStale ? 'Stale' : 'Error',
        isStale: !anyConnected && anyStale,
        lastSuccessAt: liveHazObs?.lastSuccessAt ?? alertArch?.lastSuccessAt ?? null,
        errorDetail: !anyConnected ? liveHazObs?.error || alertArch?.error : undefined,
        errorCategory: !anyConnected ? liveHazObs?.errorCategory || alertArch?.errorCategory : undefined,
        coverageScope: 'Synced live_hazard_observations + archived NDMA SACHET alerts (disaster_alert_archive)',
        lastRetrievedAt: supabaseStatus.retrievedAt,
        observationTimestamp: null,
        recordCount: totalHazRows,
        attribution: 'Supabase public.live_hazard_observations & disaster_alert_archive',
        note: anyConnected
          ? `${liveHazObs?.rowCount ?? 0} recent hazard observations + ${alertArch?.rowCount ?? 0} archived official SACHET alerts accessible read-only.`
          : liveHazObs?.error || alertArch?.error || 'Hazard archive query failed.',
      });
    }
  }

  return {
    retrievedAt: state.retrievedAt,
    incidentId: incident?.id ?? null,
    sources: [
      state.sachetSource,
      ...state.probeSources,
      registrySource,
      ...supabaseReferenceSources,
    ],
    sachetAlerts,
    matchedIncidentAlerts,
    staleSnapshotNotice: state.staleSnapshotNotice,
    imdWarnings: state.imdWarnings,
    externalHazards,
  };
}

export async function fetchLiveHazardsBundle(incident: IncidentContext | null): Promise<LiveHazardsBundle> {
  const [sources, archiveRes, liveObsRes] = await Promise.all([
    fetchIndiaSourcesPayload(incident, 0, false),
    queryDisasterAlertArchive({ state: incident?.stateName || null, limit: 25, offset: 0 }).catch(() => null),
    queryLiveHazardObservations({ limit: 25, offset: 0 }).catch(() => null),
  ]);

  return {
    retrievedAt: new Date().toISOString(),
    sachetAlerts: sources.sachetAlerts,
    matchedIncidentAlerts: sources.matchedIncidentAlerts,
    externalHazards: sources.externalHazards || [],
    imdWarnings: sources.imdWarnings || [],
    archivedAlerts: archiveRes?.records || [],
    supabaseLiveObservations: liveObsRes?.records || [],
  };
}

// ---------- Explainable CareClock At-Risk Engine ----------

export function computeCareClockAlerts(
  records: CareClockRecord[],
  dependencies: AuthorisedFacilityDependency[],
  facilities: OperationalFacility[],
  roadDisruptions: RoadDisruption[] = [],
  incidentSeverity?: 'Low' | 'Moderate' | 'High' | 'Critical'
): CareClockAlert[] {
  const alerts: CareClockAlert[] = [];
  const nowMs = Date.now();

  for (const rec of records) {
    if (rec.status === 'completed') continue;
    const dueMs = Date.parse(rec.dueAt);
    const hoursRemaining = Math.round(((dueMs - nowMs) / 3_600_000) * 10) / 10;
    const isOverdue = hoursRemaining <= 0;

    const matchingDeps = dependencies.filter(
      (d) =>
        (d.facilityId === rec.facilityId ||
          d.facilityName.toLowerCase() === rec.facilityName.toLowerCase()) &&
        d.status !== 'verified_nominal'
    );
    const fac = facilities.find(
      (f) => f.id === rec.facilityId || f.name.toLowerCase() === rec.facilityName.toLowerCase()
    );

    const activeRoads = roadDisruptions.filter(
      (rd) => rd.verificationStatus !== 'Reopened' && (rd.districtName.toLowerCase() === rec.district.toLowerCase() || !rd.districtName)
    );
    let linkedRoadRisk: string | null = null;
    if (fac && activeRoads.length > 0) {
      const nearRoad = activeRoads.find((rd) =>
        rd.pathCoords.some((pt) => haversineDistanceKm(fac.lat, fac.lng, pt.lat, pt.lng) <= 5)
      );
      if (nearRoad) {
        linkedRoadRisk = `${nearRoad.roadName} (${nearRoad.segmentLabel}): ${nearRoad.verificationStatus}`;
      }
    }

    const reasons: string[] = [];
    if (isOverdue) {
      reasons.push(`Overdue — Immediate Review Required (${Math.abs(hoursRemaining)}h elapsed)`);
    } else if (hoursRemaining < 2) {
      reasons.push(`Critical deadline in ${hoursRemaining}h (< 2h threshold)`);
    } else if (hoursRemaining < 6) {
      reasons.push(`High urgency window: ${hoursRemaining}h remaining (< 6h)`);
    } else if (hoursRemaining <= 24) {
      reasons.push(`Upcoming deadline in ${hoursRemaining}h`);
    }

    if (rec.status === 'interrupted') {
      reasons.push('Marked Interrupted by clinician');
    } else if (rec.status === 'due_now') {
      reasons.push('Clinical state: Due Now');
    }

    let depIssue: string | null = null;
    if (matchingDeps.length > 0) {
      const topDep = matchingDeps[0];
      depIssue = `${topDep.dependencyType.replace(/_/g, ' ')} ${topDep.status}${
        topDep.reserveHours !== null ? ` (${topDep.reserveHours}h reserve)` : ''
      }`;
      reasons.push(`CareGraph dependency risk: ${depIssue}`);
    } else if (fac && (fac.operationalStatus === 'constrained' || fac.operationalStatus === 'offline')) {
      depIssue = `Facility operational status: ${fac.operationalStatus}`;
      reasons.push(depIssue);
    }

    if (linkedRoadRisk) {
      reasons.push(`Road corridor risk: ${linkedRoadRisk}`);
    }

    if (incidentSeverity === 'Critical' && (matchingDeps.length > 0 || linkedRoadRisk)) {
      reasons.push('Incident severity is Critical with active facility/corridor disruption');
    }

    if (reasons.length === 0) continue;

    let severity: CareClockAlert['severity'] = 'warning';
    let urgencyBand: CareClockAlert['urgencyBand'] = 'YELLOW';
    if (
      isOverdue ||
      hoursRemaining < 2 ||
      rec.status === 'interrupted' ||
      (incidentSeverity === 'Critical' && hoursRemaining < 6 && (matchingDeps.length > 0 || Boolean(linkedRoadRisk)))
    ) {
      severity = 'critical';
      urgencyBand = 'RED';
    } else if (
      hoursRemaining < 6 ||
      rec.priority === 'critical' ||
      matchingDeps.some((d) => d.status === 'disrupted') ||
      (incidentSeverity === 'High' && (matchingDeps.length > 0 || Boolean(linkedRoadRisk)))
    ) {
      severity = 'high';
      urgencyBand = 'ORANGE';
    } else {
      severity = 'warning';
      urgencyBand = 'YELLOW';
    }

    alerts.push({
      id: `ALR-${rec.id}`,
      recordId: rec.id,
      maskedPatientRef: rec.maskedPatientRef,
      facilityId: rec.facilityId,
      facilityName: rec.facilityName,
      careCategory: rec.careCategory,
      severity,
      urgencyBand,
      isOverdue,
      hoursRemaining,
      dueAt: rec.dueAt,
      triggerReasons: reasons,
      linkedDependencyIssue: depIssue,
      linkedRoadRisk,
      recommendedAction:
        urgencyBand === 'RED'
          ? 'Trigger CareGraph + RescueTrack unit recommendation & coordinator confirmation'
          : 'Confirm hospital reserve & clinician transfer plan',
      evidenceStatus: 'Reported',
    });
  }

  return alerts.sort((a, b) => {
    const rank = { critical: 0, high: 1, warning: 2 };
    if (rank[a.severity] !== rank[b.severity]) return rank[a.severity] - rank[b.severity];
    return a.hoursRemaining - b.hoursRemaining;
  });
}

// ---------- Integrated CareClock -> CareGraph -> RescueTrack Unit Recommender ----------

export function computeCareClockUnitRecommendation(params: {
  record: CareClockRecord;
  facilities: OperationalFacility[];
  dependencies: AuthorisedFacilityDependency[];
  roadDisruptions: RoadDisruption[];
  units: RescueUnit[];
}): UnitRecommendation {
  const { record, facilities, dependencies, roadDisruptions, units } = params;
  const warnings: string[] = [];

  const currentFac = facilities.find(
    (f) => f.id === record.facilityId || f.name.toLowerCase() === record.facilityName.toLowerCase()
  );
  const currentDeps = dependencies.filter(
    (d) => (d.facilityId === record.facilityId || d.facilityName === record.facilityName) && d.status !== 'verified_nominal'
  );

  const facilityRiskSummary = currentDeps.length > 0
    ? `${currentFac?.name || record.facilityName}: ${currentDeps.map((d) => `${d.dependencyType} ${d.status}`).join(', ')}`
    : currentFac
      ? `${currentFac.name} status: ${currentFac.operationalStatus.toUpperCase()} (O₂ ${currentFac.oxygenStatus}, Dialysis ${currentFac.dialysisStatus})`
      : `${record.facilityName}: facility not yet verified in operational directory`;

  const activeDisruptions = roadDisruptions.filter((r) => r.verificationStatus !== 'Reopened');
  const roadRisks = activeDisruptions.map((r) => `${r.roadName} (${r.segmentLabel}) — ${r.verificationStatus}`);

  // Select best alternate verified facility matching CareCategory requirement
  const originLat = currentFac?.lat ?? 30.4090;
  const originLng = currentFac?.lng ?? 79.3210;
  const needsDialysis = record.careCategory === 'Dialysis';
  const needsOxygen = record.careCategory === 'Oxygen dependency';

  const candidateHospitals = facilities
    .filter((f) => f.id !== currentFac?.id)
    .filter((f) => f.verificationStatus === 'Verified' && f.operationalStatus === 'operational')
    .filter((f) => {
      if (needsDialysis) return f.dialysisStatus === 'available' || (f.dialysisStations ?? 0) > 0;
      if (needsOxygen) return f.oxygenStatus === 'available';
      return true;
    })
    .map((f) => ({
      fac: f,
      distanceKm: Math.round(haversineDistanceKm(originLat, originLng, f.lat, f.lng) * 10) / 10,
    }))
    .sort((a, b) => a.distanceKm - b.distanceKm);

  const bestHospital = candidateHospitals[0] || null;
  if (!bestHospital) {
    warnings.push('No alternate verified hospital with confirmed matching capacity found; coordinator verification required.');
  }

  // Query available suitable RescueTrack units
  const nowMs = Date.now();
  const suitableUnits = units
    .filter((u) => u.status === 'available')
    .filter((u) => u.resourceCategory === 'ambulance' || u.resourceCategory === 'medical_vehicle')
    .map((u) => {
      const hasCoords = u.gpsSharingAuthorised && u.lastLat !== null && u.lastLng !== null;
      const ageMin = u.lastLocationAt ? (nowMs - Date.parse(u.lastLocationAt)) / 60000 : Infinity;
      const gpsFreshness: 'live' | 'stale' | 'unavailable' = !hasCoords
        ? 'unavailable'
        : ageMin <= 30
          ? 'live'
          : 'stale';
      const distKm =
        hasCoords && u.lastLat !== null && u.lastLng !== null
          ? Math.round(haversineDistanceKm(u.lastLat, u.lastLng, originLat, originLng) * 10) / 10
          : null;
      // Road travel estimate ~25 km/h during disaster flood conditions (+15% detour buffer)
      const etaMin = distKm !== null ? Math.max(4, Math.round((distKm / 25) * 60 + 3)) : null;
      return { u, gpsFreshness, distKm, etaMin };
    })
    .sort((a, b) => {
      if (a.gpsFreshness !== b.gpsFreshness) {
        const order = { live: 0, stale: 1, unavailable: 2 };
        return order[a.gpsFreshness] - order[b.gpsFreshness];
      }
      return (a.distKm ?? 9999) - (b.distKm ?? 9999);
    });

  const topUnit = suitableUnits[0] || null;
  if (!topUnit) {
    warnings.push('No available ambulance or medical response vehicle registered in RescueTrack for this incident.');
  } else if (topUnit.gpsFreshness === 'stale') {
    warnings.push(`Unit ${topUnit.u.callSign} GPS is stale (>30 mins old) — confirm unit location by voice/radio.`);
  } else if (topUnit.gpsFreshness === 'unavailable') {
    warnings.push(`Unit ${topUnit.u.callSign} has live GPS disabled — confirm dispatch availability manually.`);
  }

  return {
    careClockRecordId: record.id,
    maskedPatientRef: record.maskedPatientRef,
    careCategory: record.careCategory,
    currentFacilityId: record.facilityId,
    currentFacilityName: record.facilityName,
    facilityRiskSummary,
    roadRisks,
    suggestedHospital: bestHospital
      ? {
          id: bestHospital.fac.id,
          name: bestHospital.fac.name,
          districtName: bestHospital.fac.districtName,
          distanceKm: bestHospital.distanceKm,
          oxygenStatus: bestHospital.fac.oxygenStatus,
          dialysisStatus: bestHospital.fac.dialysisStatus,
          verificationStatus: bestHospital.fac.verificationStatus,
          reason: `Verified operational capacity (${bestHospital.fac.dialysisStations ?? '?'} dialysis stations, ${bestHospital.fac.oxygenAvailableHours ?? '?'}h O₂) ${bestHospital.distanceKm} km away; bypasses disrupted corridor.`,
          lat: bestHospital.fac.lat,
          lng: bestHospital.fac.lng,
        }
      : null,
    recommendedUnit: topUnit
      ? {
          id: topUnit.u.id,
          callSign: topUnit.u.callSign,
          unitType: topUnit.u.unitType,
          resourceCategory: topUnit.u.resourceCategory,
          distanceKm: topUnit.distKm,
          etaMinutesEstimated: topUnit.etaMin,
          gpsFreshness: topUnit.gpsFreshness,
          explanation:
            topUnit.distKm !== null
              ? `Nearest available ${topUnit.u.unitType} (${topUnit.distKm} km from patient facility, est. ~${topUnit.etaMin} min). GPS: ${topUnit.gpsFreshness}.`
              : `Available ${topUnit.u.unitType} (Live GPS unavailable — confirm position via radio).`,
        }
      : null,
    alternateUnits: suitableUnits.slice(1, 4).map((x) => ({
      id: x.u.id,
      callSign: x.u.callSign,
      unitType: x.u.unitType,
      distanceKm: x.distKm,
      gpsFreshness: x.gpsFreshness,
    })),
    requiresCoordinatorConfirmation: true,
    warnings,
  };
}

// ---------- Rule-Based Top 10 Action Required Queue ----------

export function computeTop10Priorities(params: {
  incident: IncidentContext | null;
  requests: RescueRequest[];
  careClockAlerts: CareClockAlert[];
  dependencies: AuthorisedFacilityDependency[];
  roadDisruptions?: RoadDisruption[];
  familyCases?: FamilyLinkCase[];
  sachetAlerts: SachetCapAlert[];
}): Top10PriorityItem[] {
  const acks = getTop10Acks();
  const actions = getTop10Actions();
  const items: Omit<Top10PriorityItem, 'rank'>[] = [];

  for (const req of params.requests) {
    if (req.status === 'completed' || req.status === 'rejected') continue;
    const reasons: string[] = [];
    let score = 0;
    if (req.urgency === 'critical') {
      score += 55;
      reasons.push('Critical urgency');
    } else if (req.urgency === 'high') {
      score += 36;
      reasons.push('High urgency');
    } else {
      score += 18;
      reasons.push('Moderate urgency');
    }

    if (req.category === 'Medical emergency' || req.category === 'Oxygen / dialysis urgent') {
      score += 18;
      reasons.push(req.category);
    }
    if (req.peopleCount > 1) {
      score += Math.min(20, req.peopleCount * 3);
      reasons.push(`${req.peopleCount} people affected`);
    }
    if (req.status === 'submitted') {
      score += 15;
      reasons.push('Unassigned / awaiting coordinator triage');
    }
    if (params.incident && req.lat !== null && req.lng !== null) {
      const dist = haversineDistanceKm(params.incident.lat, params.incident.lng, req.lat, req.lng);
      if (dist <= params.incident.radiusKm) {
        score += 12;
        reasons.push(`Inside ${params.incident.radiusKm} km zone (${dist.toFixed(1)} km)`);
      }
    }
    const ack = acks[req.id];
    const act = actions[req.id];
    if (act?.actionState === 'closed') continue;
    items.push({
      id: `P-REQ-${req.id}`,
      entityType: 'rescue_request',
      entityId: req.id,
      title: `${req.referenceCode} · ${req.category} (${req.citizenAlias})`,
      locationLabel: `${req.zoneName}, ${req.district}`,
      score,
      urgency: req.urgency === 'critical' ? 'critical' : req.urgency === 'high' ? 'high' : 'moderate',
      reasons,
      sourceLabel: `RescueTrack (${req.locationSource.replace(/_/g, ' ')})`,
      responsibleTeam: act?.assignedTeam || 'District EOC Dispatch',
      recommendedAction: 'dispatch_rescue',
      actionLabel: req.status === 'submitted' ? 'Verify & Assign Unit' : 'Open Dispatch',
      actionState: act?.actionState || (ack ? 'acknowledged' : 'open'),
      assignedTeam: act?.assignedTeam ?? null,
      escalationNote: act?.escalationNote ?? null,
      acknowledgedBy: ack?.acknowledgedBy ?? null,
      acknowledgedAt: ack?.acknowledgedAt ?? null,
      timestamp: req.createdAt,
    });
  }

  for (const alr of params.careClockAlerts) {
    const reasons = [...alr.triggerReasons];
    const score =
      (alr.urgencyBand === 'RED' ? 84 : alr.urgencyBand === 'ORANGE' ? 60 : 34) +
      (alr.linkedDependencyIssue ? 14 : 0) +
      (alr.linkedRoadRisk ? 10 : 0);
    const ack = acks[alr.id];
    const act = actions[alr.id];
    if (act?.actionState === 'closed') continue;
    items.push({
      id: `P-CC-${alr.recordId}`,
      entityType: 'careclock_alert',
      entityId: alr.id,
      title: `CareClock [${alr.urgencyBand}]: ${alr.maskedPatientRef} (${alr.careCategory})`,
      locationLabel: alr.facilityName,
      score,
      urgency: alr.severity === 'critical' ? 'critical' : alr.severity === 'high' ? 'high' : 'moderate',
      reasons,
      sourceLabel: 'CareClock Clinician Continuity Monitor',
      responsibleTeam: act?.assignedTeam || 'Hospital Emergency In-charge & EOC',
      recommendedAction: 'open_careclock',
      actionLabel: 'Recommend Ambulance / Escalate',
      actionState: act?.actionState || (ack ? 'acknowledged' : 'open'),
      assignedTeam: act?.assignedTeam ?? null,
      escalationNote: act?.escalationNote ?? null,
      acknowledgedBy: ack?.acknowledgedBy ?? null,
      acknowledgedAt: ack?.acknowledgedAt ?? null,
      timestamp: alr.dueAt,
    });
  }

  for (const rd of params.roadDisruptions || []) {
    if (rd.verificationStatus === 'Reopened') continue;
    const isConfirmed = rd.verificationStatus === 'Confirmed blocked';
    const score = isConfirmed ? 72 : rd.verificationStatus === 'Reported blocked' ? 58 : 42;
    const ack = acks[rd.id];
    const act = actions[rd.id];
    if (act?.actionState === 'closed') continue;
    items.push({
      id: `P-RD-${rd.id}`,
      entityType: 'road_disruption',
      entityId: rd.id,
      title: `Road Disruption: ${rd.roadName} (${rd.segmentLabel})`,
      locationLabel: `${rd.districtName}${rd.stateName ? `, ${rd.stateName}` : ''}`,
      score,
      urgency: isConfirmed ? 'critical' : 'high',
      reasons: [rd.obstructionType, `Status: ${rd.verificationStatus}`, `Source: ${rd.sourceName}`],
      sourceLabel: rd.sourceName,
      responsibleTeam: act?.assignedTeam || 'PWD / Traffic & Ambulance Routing Desk',
      recommendedAction: 'inspect_road',
      actionLabel: isConfirmed ? 'Check Alternate Route' : 'Verify Road Closure',
      actionState: act?.actionState || (ack ? 'acknowledged' : 'open'),
      assignedTeam: act?.assignedTeam ?? null,
      escalationNote: act?.escalationNote ?? null,
      acknowledgedBy: ack?.acknowledgedBy ?? null,
      acknowledgedAt: ack?.acknowledgedAt ?? null,
      timestamp: rd.updatedAt,
    });
  }

  for (const dep of params.dependencies) {
    if (dep.status === 'verified_nominal') continue;
    const score =
      (dep.status === 'disrupted' ? 68 : 44) +
      (dep.reserveHours !== null && dep.reserveHours <= 6 ? 18 : 0);
    const reasons = [
      `${dep.dependencyType.replace(/_/g, ' ')} ${dep.status}`,
      ...(dep.reserveHours !== null ? [`Reserve: ${dep.reserveHours}h`] : []),
      dep.evidenceStatus === 'Reported' ? 'Awaiting verification' : 'Verified constraint',
    ];
    const ack = acks[dep.id];
    const act = actions[dep.id];
    if (act?.actionState === 'closed') continue;
    items.push({
      id: `P-DEP-${dep.id}`,
      entityType: 'facility_dependency',
      entityId: dep.id,
      title: `Hospital Supply Risk: ${dep.facilityName} · ${dep.dependencyType.replace(/_/g, ' ')}`,
      locationLabel: `${dep.district}${dep.stateName ? `, ${dep.stateName}` : ''}`,
      score,
      urgency: dep.status === 'disrupted' ? 'critical' : 'high',
      reasons,
      sourceLabel: `CareGraph (${dep.evidenceStatus})`,
      responsibleTeam: act?.assignedTeam || 'Hospital Engineering & Oxygen Logistics',
      recommendedAction: 'verify_facility',
      actionLabel: dep.evidenceStatus === 'Reported' ? 'Verify Dependency' : 'Inspect CareGraph',
      actionState: act?.actionState || (ack ? 'acknowledged' : 'open'),
      assignedTeam: act?.assignedTeam ?? null,
      escalationNote: act?.escalationNote ?? null,
      acknowledgedBy: ack?.acknowledgedBy ?? null,
      acknowledgedAt: ack?.acknowledgedAt ?? null,
      timestamp: dep.updatedAt,
    });
  }

  for (const fc of params.familyCases || []) {
    if (fc.status !== 'human_verification_pending' && fc.status !== 'candidate_matched') continue;
    const ack = acks[fc.id];
    const act = actions[fc.id];
    if (act?.actionState === 'closed') continue;
    items.push({
      id: `P-FL-${fc.id}`,
      entityType: 'familylink_case',
      entityId: fc.id,
      title: `FamilyLink Review: ${fc.trackingCode} (${fc.maskedSubjectRef})`,
      locationLabel: `${fc.lastKnownLocation}, ${fc.district}`,
      score: 48,
      urgency: 'high',
      reasons: ['Candidate match staged — awaits human verification gate'],
      sourceLabel: 'FamilyLink Verification Queue',
      responsibleTeam: act?.assignedTeam || 'DDMA Family Reunification Desk',
      recommendedAction: 'verify_family',
      actionLabel: 'Verify Identity Match',
      actionState: act?.actionState || (ack ? 'acknowledged' : 'open'),
      assignedTeam: act?.assignedTeam ?? null,
      escalationNote: act?.escalationNote ?? null,
      acknowledgedBy: ack?.acknowledgedBy ?? null,
      acknowledgedAt: ack?.acknowledgedAt ?? null,
      timestamp: fc.updatedAt,
    });
  }

  for (const al of params.sachetAlerts.slice(0, 3)) {
    const score = al.severity.toUpperCase().includes('WARNING') || al.severityColor === 'red' ? 62 : 34;
    const ack = acks[al.identifier];
    const act = actions[al.identifier];
    if (act?.actionState === 'closed') continue;
    items.push({
      id: `P-SAC-${al.identifier}`,
      entityType: 'sachet_alert',
      entityId: al.identifier,
      title: `NDMA SACHET: ${al.disasterType} (${al.severity})`,
      locationLabel: al.areaDescription,
      score,
      urgency: score >= 60 ? 'critical' : 'high',
      reasons: [
        `Source: ${al.alertSource}`,
        ...(al.distanceKmFromIncident !== null ? [`${al.distanceKmFromIncident} km from incident pin`] : []),
      ],
      sourceLabel: 'NDMA SACHET Official CAP Feed',
      responsibleTeam: act?.assignedTeam || 'District Emergency Operations Centre',
      recommendedAction: 'review_alert',
      actionLabel: 'Review Official CAP Alert',
      actionState: act?.actionState || (ack ? 'acknowledged' : 'open'),
      assignedTeam: act?.assignedTeam ?? null,
      escalationNote: act?.escalationNote ?? null,
      acknowledgedBy: ack?.acknowledgedBy ?? null,
      acknowledgedAt: ack?.acknowledgedAt ?? null,
      timestamp: al.retrievedAt,
    });
  }

  return items
    .sort((a, b) => {
      if (Boolean(a.acknowledgedAt) !== Boolean(b.acknowledgedAt)) {
        return a.acknowledgedAt ? 1 : -1;
      }
      return b.score - a.score;
    })
    .slice(0, 10)
    .map((item, idx) => ({ ...item, rank: idx + 1 }));
}

export function buildHandoverSummary(params: {
  actorName: string;
  actorRole: UserRole;
  incident: IncidentContext | null;
  sourcesPayload: IndiaSourcesPayload;
  facilities: OperationalFacility[];
  dependencies: AuthorisedFacilityDependency[];
  roadDisruptions?: RoadDisruption[];
  careClock: CareClockRecord[];
  careClockAlerts: CareClockAlert[];
  requests: RescueRequest[];
  units: RescueUnit[];
  familyCases: ReturnType<typeof import('./db').listFamilyCasesForStaff>;
  top10: Top10PriorityItem[];
}): HandoverReportData {
  const warnings: string[] = [];
  const disconnected = params.sourcesPayload.sources.filter(
    (s) =>
      s.status === 'not_connected' ||
      s.status === 'unavailable' ||
      s.status === 'stale' ||
      s.status === 'awaiting_credentials' ||
      s.status === 'error'
  );
  if (disconnected.length > 0) {
    warnings.push(
      `External portals limited/disconnected: ${disconnected.map((d) => `${d.name} (${d.evidenceLabel})`).join('; ')}`
    );
  }
  const unverifiedFacilities = params.facilities.filter((f) => f.verificationStatus === 'Unverified').length;
  if (unverifiedFacilities > 0) {
    warnings.push(`${unverifiedFacilities} hospital record(s) awaiting staff capacity confirmation (operational readiness Not reported) — do not route critical ICU/dialysis transfers until verified.`);
  }
  if (params.facilities.length === 0) {
    warnings.push('No operational facility capacity records entered yet for this incident zone.');
  }

  const nextActions: string[] = [];
  for (const item of params.top10.slice(0, 4)) {
    nextActions.push(`#${item.rank} ${item.title} (${item.actionLabel})`);
  }
  if (nextActions.length === 0) {
    nextActions.push('Continue periodic check of NDMA SACHET warnings and hospital reserve updates.');
  }

  return {
    generatedAt: new Date().toISOString(),
    generatedByName: params.actorName,
    generatedByRole: params.actorRole,
    isTraining: Boolean(params.incident?.isTraining),
    incident: params.incident,
    activeSachetAlertsCount: params.sourcesPayload.matchedIncidentAlerts.length || params.sourcesPayload.sachetAlerts.length,
    roadDisruptionsCount: (params.roadDisruptions || []).filter((r) => r.verificationStatus !== 'Reopened').length,
    topRisks: params.top10.slice(0, 6),
    careClockSummary: {
      dueNow: params.careClock.filter((c) => c.status === 'due_now').length,
      dueSoon: params.careClock.filter((c) => c.status === 'due_soon').length,
      interrupted: params.careClock.filter((c) => c.status === 'interrupted').length,
      completed: params.careClock.filter((c) => c.status === 'completed').length,
    },
    facilitySummary: {
      totalOperationalTracked: params.facilities.length,
      constrainedOrOffline: params.facilities.filter((f) => f.operationalStatus === 'constrained' || f.operationalStatus === 'offline').length,
      unverifiedImported: unverifiedFacilities,
    },
    rescueSummary: {
      openRequests: params.requests.filter((r) => ['submitted', 'verified', 'unit_assigned'].includes(r.status)).length,
      dispatchedOrEnRoute: params.requests.filter((r) => ['dispatched', 'en_route', 'on_scene'].includes(r.status)).length,
      completed: params.requests.filter((r) => r.status === 'completed').length,
      availableUnits: params.units.filter((u) => u.status === 'available').length,
    },
    familyLinkSummary: {
      openCases: params.familyCases.filter((f) => !['reunified', 'closed'].includes(f.status)).length,
      pendingHumanVerification: params.familyCases.filter((f) => f.status === 'human_verification_pending' || f.status === 'candidate_matched').length,
      reunified: params.familyCases.filter((f) => f.status === 'reunified').length,
    },
    unverifiedOrMissingDataWarnings: warnings,
    immediateNextShiftActions: nextActions,
  };
}
