import {
  classifyFacilityCategory,
  classifyFacilityOwnership,
  isValidIndiaCoordinate,
} from '../../../data/indianStatesDistricts';
import type { UnifiedHospitalItem } from '../types';
import type {
  DiscoveredPlaceFacility,
  ExternalHazardEvent,
  IncidentContext,
  OperationalFacility,
  RequestStatus,
  RoadDisruption,
  SachetCapAlert,
  ServerFacilityRecord,
  SupportedLanguage,
} from '../../../types/suraksha';
import { getFacilityTrustPresentation } from '../../../utils/trustLabels';

export type CitizenFacilityFilter = 'all' | 'hospitals' | 'phc_chc' | 'emergency';

export interface CitizenHospitalEntry {
  id: string;
  unified: UnifiedHospitalItem;
  name: string;
  facilityType: string;
  districtName: string;
  stateName: string;
  address: string;
  phone: string;
  lat: number | null;
  lng: number | null;
  hasValidCoords: boolean;
  distanceKm: number | null;
  category: 'hospital' | 'clinic_emergency' | 'blood_pharmacy';
  isPhcOrChc: boolean;
  isEmergencyCapable: boolean;
  verificationLabel: string;
  verificationTier: 'staff_verified' | 'latest_reported' | 'official_directory' | 'directory' | 'pending';
  priorityTier: 1 | 2 | 3 | 4;
  hasIcu: boolean;
  hasOxygen: boolean;
  hasTrauma: boolean;
  hasBloodBank: boolean;
  hasAmbulance: boolean;
  capacityHighlight: string | null;
  isLiveCapacity: boolean;
  updatedAt: string | null;
  sourceLabel: string;
}

export interface RouteOverlapAnalysis {
  overlappingDisruptions: RoadDisruption[];
  hasConfirmedOverlap: boolean;
  hasWarningOverlap: boolean;
}

export interface ComputedSafeRoute {
  id: string;
  isRecommended: boolean;
  label: string;
  distanceKm: number;
  durationMins: number;
  path: Array<{ lat: number; lng: number }>;
  roadNames: string[];
  overlap: RouteOverlapAnalysis;
  recommendationReason: string;
}

export function haversineKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLng = ((bLng - aLng) * Math.PI) / 180;
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const a =
    sinLat * sinLat +
    Math.cos((aLat * Math.PI) / 180) * Math.cos((bLat * Math.PI) / 180) * sinLng * sinLng;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function decodePolyline(encoded: string): Array<{ lat: number; lng: number }> {
  const poly: Array<{ lat: number; lng: number }> = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let b: number;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && index < encoded.length);
    const dlat = result & 1 ? ~(result >> 1) : result >> 1;
    lat += dlat;

    shift = 0;
    result = 0;
    do {
      if (index >= encoded.length) break;
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    const dlng = result & 1 ? ~(result >> 1) : result >> 1;
    lng += dlng;
    poly.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return poly;
}

/**
 * Shortest distance in km from point P to segment AB using local equirectangular projection.
 */
export function pointToSegmentDistanceKm(
  p: { lat: number; lng: number },
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const cosLat = Math.cos(((a.lat + b.lat + p.lat) / 3) * (Math.PI / 180));
  const kx = 111.32 * cosLat;
  const ky = 110.574;

  const px = (p.lng - a.lng) * kx;
  const py = (p.lat - a.lat) * ky;
  const bx = (b.lng - a.lng) * kx;
  const by = (b.lat - a.lat) * ky;

  const lenSq = bx * bx + by * by;
  if (lenSq <= 1e-9) {
    return Math.hypot(px, py);
  }
  const t = Math.max(0, Math.min(1, (px * bx + py * by) / lenSq));
  const projX = t * bx;
  const projY = t * by;
  return Math.hypot(px - projX, py - projY);
}

export function minDistanceToPathKm(
  point: { lat: number; lng: number },
  path: Array<{ lat: number; lng: number }>
): number {
  if (path.length === 0) return Infinity;
  if (path.length === 1) return haversineKm(point.lat, point.lng, path[0].lat, path[0].lng);
  let minKm = Infinity;
  for (let i = 0; i < path.length - 1; i++) {
    const d = pointToSegmentDistanceKm(point, path[i], path[i + 1]);
    if (d < minKm) minKm = d;
  }
  return minKm;
}

export function isActiveRoadDisruption(d: RoadDisruption): boolean {
  return d.verificationStatus !== 'Reopened';
}

export function isConfirmedBlockedDisruption(d: RoadDisruption): boolean {
  if (!isActiveRoadDisruption(d)) return false;
  return d.verificationStatus === 'Confirmed blocked';
}

export function hasVerifiedAlternateRoute(d: RoadDisruption): boolean {
  return Boolean(
    d.verifiedByName &&
      d.alternateRouteLabel &&
      d.alternatePathCoords &&
      d.alternatePathCoords.length >= 2
  );
}

export type CitizenRoadColorCategory =
  | 'confirmed_blocked'
  | 'partially_blocked'
  | 'caution_unverified'
  | 'cleared_reopened';

export function getCitizenRoadStyle(
  d: RoadDisruption,
  lang: SupportedLanguage = 'en'
): {
  category: CitizenRoadColorCategory;
  strokeColor: string;
  badgeClass: string;
  dotColor: string;
  label: string;
  verificationLabel: string;
} {
  const isHi = lang === 'hi';
  if (d.verificationStatus === 'Reopened') {
    return {
      category: 'cleared_reopened',
      strokeColor: '#64748B',
      badgeClass: 'bg-slate-500/12 text-slate-700 dark:text-slate-300 border-slate-400/35',
      dotColor: '#64748B',
      label: isHi ? 'साफ़ / पुनः खुला' : 'Cleared / Reopened',
      verificationLabel: isHi ? 'साफ़ / पुनः खुला' : 'Cleared / Reopened',
    };
  }
  if (d.verificationStatus === 'Confirmed blocked') {
    return {
      category: 'confirmed_blocked',
      strokeColor: '#D94B4B',
      badgeClass: 'bg-[#D94B4B]/12 text-[#B91C1C] dark:text-[#FCA5A5] border-[#D94B4B]/30',
      dotColor: '#D94B4B',
      label: isHi ? 'पुष्ट अवरोध' : 'Confirmed Blocked',
      verificationLabel: isHi ? 'प्रशासन द्वारा पुष्ट' : 'Authority Confirmed',
    };
  }
  if (
    d.verificationStatus === 'Reported — awaiting verification' ||
    d.verificationStatus === 'Reported blocked' ||
    d.verificationStatus === 'Under verification' ||
    d.verificationStatus === 'Unknown' ||
    d.severity === 'caution'
  ) {
    return {
      category: 'caution_unverified',
      strokeColor: '#EAB308',
      badgeClass: 'bg-[#EAB308]/14 text-[#A16207] dark:text-[#FDE047] border-[#EAB308]/40',
      dotColor: '#EAB308',
      label: isHi ? 'चेतावनी / असत्यापित' : 'Caution / Unverified',
      verificationLabel:
        d.verificationStatus === 'Under verification'
          ? isHi
            ? 'समीक्षाधीन'
            : 'Under Verification'
          : isHi
            ? 'सूचित — सत्यापन प्रतीक्षित'
            : 'Reported — Awaiting Verification',
    };
  }
  return {
    category: 'partially_blocked',
    strokeColor: '#F28C38',
    badgeClass: 'bg-[#F28C38]/12 text-[#C26518] dark:text-[#FDBA74] border-[#F28C38]/30',
    dotColor: '#F28C38',
    label: isHi ? 'आंशिक अवरोध' : 'Partially Open',
    verificationLabel: isHi ? 'आंशिक खुला (पुष्ट)' : 'Partially Open (Confirmed)',
  };
}

export function scopeRoadsToIncident(
  roadDisruptions: RoadDisruption[],
  incident: IncidentContext | null
): RoadDisruption[] {
  if (!incident) return roadDisruptions;
  const maxKm = Math.max(incident.radiusKm * 2, 75);
  const distNorm = incident.districtName.trim().toLowerCase();
  const stateNorm = incident.stateName.trim().toLowerCase();

  return roadDisruptions.filter((d) => {
    if (d.incidentId && d.incidentId === incident.id) return true;
    const dDist = (d.districtName || '').trim().toLowerCase();
    const dState = (d.stateName || '').trim().toLowerCase();
    if (distNorm && dDist === distNorm) return true;
    if (d.pathCoords && d.pathCoords.length > 0) {
      const pt = d.pathCoords[0];
      if (
        isValidIndiaCoordinate(pt.lat, pt.lng) &&
        haversineKm(incident.lat, incident.lng, pt.lat, pt.lng) <= maxKm
      ) {
        return true;
      }
    }
    if (stateNorm && dState === stateNorm && !dDist) return true;
    return false;
  });
}

export function analyzeRouteDisruptions(
  routePath: Array<{ lat: number; lng: number }>,
  disruptions: RoadDisruption[],
  thresholdKm = 1.5
): RouteOverlapAnalysis {
  if (routePath.length < 2) {
    return { overlappingDisruptions: [], hasConfirmedOverlap: false, hasWarningOverlap: false };
  }

  const overlapping: RoadDisruption[] = [];
  for (const d of disruptions) {
    if (!isActiveRoadDisruption(d) || !d.pathCoords || d.pathCoords.length === 0) continue;
    let hits = false;
    for (const coord of d.pathCoords) {
      if (!isValidIndiaCoordinate(coord.lat, coord.lng)) continue;
      if (minDistanceToPathKm(coord, routePath) <= thresholdKm) {
        hits = true;
        break;
      }
    }
    // Also check route vertices against disruption polyline if disruption has >=2 points
    if (!hits && d.pathCoords.length >= 2) {
      const step = Math.max(1, Math.floor(routePath.length / 40));
      for (let i = 0; i < routePath.length; i += step) {
        if (minDistanceToPathKm(routePath[i], d.pathCoords) <= thresholdKm) {
          hits = true;
          break;
        }
      }
    }
    if (hits) overlapping.push(d);
  }

  const hasConfirmedOverlap = overlapping.some((d) => isConfirmedBlockedDisruption(d));
  const hasWarningOverlap = overlapping.length > 0 && !hasConfirmedOverlap;
  return { overlappingDisruptions: overlapping, hasConfirmedOverlap, hasWarningOverlap };
}

function serverRecordToUnified(
  rec: ServerFacilityRecord,
  lang: SupportedLanguage = 'en'
): UnifiedHospitalItem {
  const isHi = lang === 'hi';
  const isEsri = rec.sourceKey === 'esri_external';
  const hasCap = Boolean(rec.capacitySummary);
  const emergencyCap =
    rec.emergencyServices && /yes|24|available|true/i.test(rec.emergencyServices)
      ? true
      : rec.emergencyServices && /^no$/i.test(rec.emergencyServices.trim())
        ? false
        : null;

  return {
    id: rec.id,
    kind: isEsri ? 'external' : 'directory',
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
    icuBeds: rec.capacitySummary?.icuBedsVacant ?? null,
    dialysisStations: null,
    oxygenHours: null,
    backupPowerHours: null,
    emergencyCapable: emergencyCap,
    hasCapacityData: hasCap,
    statusTone: 'Source Verified',
    verificationLabel: isEsri
      ? isHi
        ? 'निर्देशिका प्रविष्टि'
        : 'Directory Listing'
      : isHi
        ? 'आधिकारिक निर्देशिका'
        : 'Official-source directory',
    readinessLabel: hasCap
      ? isHi
        ? `ऐतिहासिक स्नैपशॉट (${rec.capacitySummary?.reportDate}) — लाइव नहीं`
        : `Historical snapshot (${rec.capacitySummary?.reportDate}) — Not live`
      : isHi
        ? 'निर्देशिका प्रविष्टि · लाइव क्षमता दर्ज नहीं'
        : 'Directory listing · Live capacity not reported',
    updatedAt: rec.importedAt,
    sourceLabel: isEsri
      ? isHi
        ? 'ESRI भारत जियोकोडेड स्वास्थ्य सुविधा संदर्भ'
        : 'ESRI India Geocoded Health Facility Reference'
      : isHi
        ? 'राष्ट्रीय अस्पताल निर्देशिका (OGD / NIN)'
        : 'National Hospital Directory (OGD / NIN)',
    sourceUrl: rec.sourceUrl,
    directoryTotalBeds: rec.directoryTotalBeds,
    directorySpecialties: rec.specialties,
    directoryFacilities: rec.facilities,
    directorySourceAsOf: rec.sourceAsOf,
    directorySourceFile: rec.sourceFile,
    capacitySummary: rec.capacitySummary,
    serverRecord: rec,
  };
}

function operationalToUnified(
  f: OperationalFacility,
  lang: SupportedLanguage = 'en'
): UnifiedHospitalItem {
  const hasValidCoords = isValidIndiaCoordinate(f.lat, f.lng);
  const hasCapacityData =
    f.icuBedsAvailable !== null ||
    f.dialysisStations !== null ||
    f.oxygenAvailableHours !== null ||
    f.backupPowerHours !== null;
  const trust = getFacilityTrustPresentation(f, lang);
  return {
    id: f.id,
    kind: 'operational',
    sourceKey: 'operational',
    name: f.name,
    facilityType: f.facilityType,
    ownership: classifyFacilityOwnership(f.facilityType, f.name),
    category: classifyFacilityCategory(f.facilityType, f.name),
    stateName: f.stateName,
    districtName: f.districtName,
    address: f.address,
    phone: f.phone,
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
    verificationLabel: trust.shortSummaryLabel,
    readinessLabel: trust.readinessLabel,
    updatedAt: f.updatedAt,
    sourceLabel: f.verificationAuthority || (lang === 'hi' ? 'SURAKSHA स्टाफ रजिस्ट्री' : 'SURAKSHA Staff Registry'),
    directoryTotalBeds: f.directoryTotalBeds ?? null,
    directorySpecialties: f.directorySpecialties ?? null,
    directoryFacilities: f.directoryFacilities ?? null,
    directorySourceAsOf: f.directorySourceAsOf ?? null,
    directorySourceFile: f.directorySourceFile ?? null,
    operationalRecord: f,
  };
}

function discoveredToUnified(
  p: DiscoveredPlaceFacility,
  incident: IncidentContext,
  lang: SupportedLanguage = 'en'
): UnifiedHospitalItem {
  const isHi = lang === 'hi';
  const hasValidCoords = isValidIndiaCoordinate(p.lat, p.lng);
  return {
    id: `place-${p.placeId}`,
    kind: 'discovered',
    sourceKey: 'google_places',
    name: p.name,
    facilityType: p.facilityKind,
    ownership: classifyFacilityOwnership(p.facilityKind, p.name),
    category: classifyFacilityCategory(p.facilityKind, p.name),
    stateName: incident.stateName,
    districtName: incident.districtName,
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
    statusTone: 'Unverified',
    verificationLabel: isHi ? 'जाँच शेष' : 'Pending Check',
    readinessLabel: isHi
      ? 'Google Places प्रविष्टि — लाइव क्षमता अज्ञात'
      : 'Google Places listing — live capacity unknown',
    updatedAt: null,
    sourceLabel: isHi ? 'Google Places खोज' : 'Google Places Discovery',
    sourceUrl: p.googleMapsUri,
    discoveredRecord: p,
  };
}

function checkIsPhcOrChc(typeText: string, nameText: string, cat: UnifiedHospitalItem['category']): boolean {
  if (cat === 'clinic_emergency') return true;
  const hay = `${typeText} ${nameText}`.toLowerCase();
  return /\bphc\b|\bchc\b|primary health|community health|sub.?cent|dispensary|health & wellness/.test(hay);
}

function checkIsEmergencyCapable(item: UnifiedHospitalItem): boolean {
  if (item.emergencyCapable === true) return true;
  if (item.icuBeds !== null && item.icuBeds > 0) return true;
  const hay = `${item.facilityType} ${item.name} ${item.directorySpecialties || ''} ${item.directoryFacilities || ''}`.toLowerCase();
  return /emergency|trauma|casualty|icu|critical care|medical college|district hospital|civil hospital|aiims/.test(hay);
}

function buildCapacityHighlight(
  item: UnifiedHospitalItem,
  lang: SupportedLanguage = 'en'
): { text: string | null; isLive: boolean } {
  const isHi = lang === 'hi';
  if (item.kind === 'operational' && item.operationalRecord) {
    const parts: string[] = [];
    if (item.icuBeds !== null) parts.push(isHi ? `${item.icuBeds} ICU उपलब्ध` : `${item.icuBeds} ICU avail.`);
    if (item.oxygenHours !== null) parts.push(isHi ? `ऑक्सीजन ${item.oxygenHours} घंटे` : `O2 ${item.oxygenHours}h`);
    if (item.dialysisStations !== null) parts.push(isHi ? `${item.dialysisStations} डायलिसिस` : `${item.dialysisStations} dialysis`);
    if (parts.length > 0) {
      return { text: parts.join(' · '), isLive: true };
    }
  }
  if (item.capacitySummary) {
    const parts: string[] = [];
    if (item.capacitySummary.totalBeds != null) parts.push(isHi ? `${item.capacitySummary.totalBeds} बेड` : `${item.capacitySummary.totalBeds} beds`);
    if (item.capacitySummary.icuBedsTotal != null) parts.push(`${item.capacitySummary.icuBedsTotal} ICU`);
    if (parts.length > 0) {
      return {
        text: isHi
          ? `स्नैपशॉट (${item.capacitySummary.reportDate}): ${parts.join(' · ')}`
          : `Snapshot (${item.capacitySummary.reportDate}): ${parts.join(' · ')}`,
        isLive: false,
      };
    }
  }
  if (item.directoryTotalBeds != null && item.directoryTotalBeds > 0) {
    return {
      text: isHi
        ? `${item.directoryTotalBeds} निर्देशिका बेड (लाइव नहीं)`
        : `${item.directoryTotalBeds} directory beds (not live)`,
      isLive: false,
    };
  }
  if (item.emergencyCapable === true) {
    return {
      text: isHi ? 'निर्देशिका में आपातकालीन सेवा दर्ज' : 'Emergency care listed in directory',
      isLive: false,
    };
  }
  return { text: null, isLive: false };
}

function resolveVerificationTier(
  item: UnifiedHospitalItem
): CitizenHospitalEntry['verificationTier'] {
  if (item.operationalRecord) {
    if (item.operationalRecord.verificationStatus === 'Verified') return 'staff_verified';
    if (item.operationalRecord.verificationStatus === 'Reported') return 'latest_reported';
    return 'pending';
  }
  if (item.serverRecord) {
    return item.serverRecord.sourceKey === 'esri_external' ? 'directory' : 'official_directory';
  }
  if (item.statusTone === 'Staff Verified') return 'staff_verified';
  if (item.statusTone === 'Latest Reported') return 'latest_reported';
  if (item.statusTone === 'Source Verified') {
    return item.sourceKey === 'esri_external' ? 'directory' : 'official_directory';
  }
  return 'pending';
}

export function buildCitizenHospitalList(params: {
  incident: IncidentContext;
  serverItems: ServerFacilityRecord[];
  operationalFacilities: OperationalFacility[];
  discoveredPlaces: DiscoveredPlaceFacility[];
  language?: SupportedLanguage;
}): CitizenHospitalEntry[] {
  const { incident, serverItems, operationalFacilities, discoveredPlaces, language = 'en' } = params;
  const maxDistKm = incident.radiusKm * 1.15;

  const mapByKey = new Map<string, CitizenHospitalEntry>();
  const upsert = (unified: UnifiedHospitalItem, serverDistanceKm?: number | null) => {
    const key = `${unified.name.trim().toLowerCase()}|${unified.districtName.trim().toLowerCase()}`;
    let dist: number | null =
      typeof serverDistanceKm === 'number' && Number.isFinite(serverDistanceKm)
        ? Math.round(serverDistanceKm * 10) / 10
        : null;

    if (dist === null && unified.hasValidCoords && unified.lat !== null && unified.lng !== null) {
      dist = Math.round(haversineKm(incident.lat, incident.lng, unified.lat, unified.lng) * 10) / 10;
    }

    // Filter out non-server records that fall outside selected radius
    if (serverDistanceKm == null && dist !== null && dist > maxDistKm) {
      return;
    }

    const existing = mapByKey.get(key);
    // Prefer operational staff-verified / reported records over directory/discovered duplicates
    if (existing && existing.unified.kind === 'operational' && unified.kind !== 'operational') {
      return;
    }
    if (existing && existing.unified.kind === 'directory' && unified.kind === 'discovered') {
      return;
    }

    const cap = buildCapacityHighlight(unified, language);
    const isPhcOrChc = checkIsPhcOrChc(unified.facilityType, unified.name, unified.category);
    const isEmergencyCapable = checkIsEmergencyCapable(unified);
    const verificationTier = resolveVerificationTier(unified);

    const combinedServices = `${unified.directorySpecialties || ''} ${unified.directoryFacilities || ''} ${unified.facilityType || ''}`.toLowerCase();
    const hasIcu =
      unified.icuBeds !== null ||
      unified.capacitySummary?.icuBedsTotal != null ||
      unified.capacitySummary?.icuBedsVacant != null ||
      /\bicu\b|intensive care/.test(combinedServices);
    const hasOxygen =
      unified.oxygenHours !== null ||
      unified.capacitySummary?.oxygenBedsTotal != null ||
      /\boxygen\b/.test(combinedServices);
    const hasTrauma = /\btrauma\b|\bcasualty\b|\bemergency medicine\b|\baccident\b/.test(
      combinedServices
    );
    const hasBloodBank =
      Boolean(unified.serverRecord?.bloodbankPhone) ||
      /\bblood\s*bank\b|\bblood\s*centre\b/.test(combinedServices);
    const hasAmbulance =
      Boolean(unified.serverRecord?.ambulancePhone) ||
      /\bambulance\b/.test(combinedServices);

    const isVerifiedSource =
      verificationTier === 'staff_verified' || verificationTier === 'official_directory';

    const priorityTier: 1 | 2 | 3 | 4 =
      isVerifiedSource && isEmergencyCapable
        ? 1
        : isVerifiedSource && (hasIcu || hasOxygen || hasTrauma)
          ? 2
          : isVerifiedSource
            ? 3
            : 4;

    mapByKey.set(key, {
      id: unified.id,
      unified,
      name: unified.name,
      facilityType: unified.facilityType,
      districtName: unified.districtName,
      stateName: unified.stateName,
      address: unified.address,
      phone: unified.phone,
      lat: unified.lat,
      lng: unified.lng,
      hasValidCoords: unified.hasValidCoords,
      distanceKm: dist,
      category: unified.category,
      isPhcOrChc,
      isEmergencyCapable,
      verificationLabel: unified.verificationLabel,
      verificationTier,
      priorityTier,
      hasIcu,
      hasOxygen,
      hasTrauma,
      hasBloodBank,
      hasAmbulance,
      capacityHighlight: cap.text,
      isLiveCapacity: cap.isLive,
      updatedAt: unified.updatedAt,
      sourceLabel: unified.sourceLabel,
    });
  };

  for (const op of operationalFacilities) {
    if (op.id.startsWith('supabase-')) continue;
    const sameState =
      !op.stateName ||
      op.stateName.toLowerCase() === incident.stateName.toLowerCase() ||
      (isValidIndiaCoordinate(op.lat, op.lng) &&
        haversineKm(incident.lat, incident.lng, op.lat, op.lng) <= maxDistKm);
    if (!sameState) continue;
    upsert(operationalToUnified(op, language));
  }

  for (const rec of serverItems) {
    upsert(serverRecordToUnified(rec, language), rec.distanceKm ?? null);
  }

  for (const place of discoveredPlaces) {
    upsert(discoveredToUnified(place, incident, language), place.distanceKm ?? null);
  }

  return Array.from(mapByKey.values()).sort((a, b) => {
    if (a.priorityTier !== b.priorityTier) {
      return a.priorityTier - b.priorityTier;
    }
    if (a.verificationTier !== b.verificationTier) {
      if (a.verificationTier === 'staff_verified') return -1;
      if (b.verificationTier === 'staff_verified') return 1;
    }
    const da = a.distanceKm ?? Number.POSITIVE_INFINITY;
    const db = b.distanceKm ?? Number.POSITIVE_INFINITY;
    if (da !== db) return da - db;
    return a.name.localeCompare(b.name);
  });
}

export function filterCitizenHospitals(
  items: CitizenHospitalEntry[],
  filter: CitizenFacilityFilter,
  query: string
): CitizenHospitalEntry[] {
  const q = query.trim().toLowerCase();
  return items.filter((item) => {
    if (filter === 'hospitals' && (item.category !== 'hospital' || item.isPhcOrChc)) {
      return false;
    }
    if (filter === 'phc_chc' && !item.isPhcOrChc) {
      return false;
    }
    if (filter === 'emergency' && !item.isEmergencyCapable) {
      return false;
    }
    if (!q) return true;
    return (
      item.name.toLowerCase().includes(q) ||
      item.facilityType.toLowerCase().includes(q) ||
      item.districtName.toLowerCase().includes(q) ||
      item.address.toLowerCase().includes(q)
    );
  });
}

export function filterLocationMatchedAlerts(
  sachetAlerts: SachetCapAlert[],
  externalHazards: ExternalHazardEvent[],
  incident: IncidentContext
): {
  matchedSachet: SachetCapAlert[];
  matchedExternal: ExternalHazardEvent[];
} {
  const maxKm = Math.max(incident.radiusKm, 60);
  const districtNorm = incident.districtName.trim().toLowerCase();
  const stateNorm = incident.stateName.trim().toLowerCase();
  const locNorm = incident.locationName.trim().toLowerCase();

  const textMatchesLocation = (areaText: string | null | undefined, stateText?: string | null, distText?: string | null) => {
    const area = (areaText || '').toLowerCase();
    const st = (stateText || '').toLowerCase();
    const dt = (distText || '').toLowerCase();
    if (districtNorm && (area.includes(districtNorm) || dt.includes(districtNorm))) return true;
    if (locNorm && locNorm.length > 3 && area.includes(locNorm)) return true;
    if (stateNorm && (area.includes(stateNorm) || st.includes(stateNorm))) return true;
    return false;
  };

  const matchedSachet = sachetAlerts.filter((a) => {
    if (isValidIndiaCoordinate(a.lat, a.lng) && a.lat !== null && a.lng !== null) {
      if (haversineKm(incident.lat, incident.lng, a.lat, a.lng) <= maxKm) return true;
    }
    return textMatchesLocation(a.areaDescription);
  });

  const matchedExternal = externalHazards.filter((h) => {
    if (isValidIndiaCoordinate(h.lat, h.lng) && h.lat !== null && h.lng !== null) {
      if (haversineKm(incident.lat, incident.lng, h.lat, h.lng) <= Math.max(maxKm, 120)) return true;
    }
    return textMatchesLocation(h.location, h.state, h.district);
  });

  return { matchedSachet, matchedExternal };
}

export interface TimelineStepState {
  id: string;
  label: string;
  state: 'completed' | 'active' | 'pending' | 'rejected';
}

export function getRescueTimelineSteps(
  status: RequestStatus,
  lang: SupportedLanguage = 'en'
): TimelineStepState[] {
  const isHi = lang === 'hi';
  if (status === 'rejected') {
    return [
      { id: 'submitted', label: isHi ? 'अनुरोध दर्ज' : 'Request Submitted', state: 'completed' },
      { id: 'confirming', label: isHi ? 'पुष्टि प्रतीक्षित' : 'Awaiting Confirmation', state: 'rejected' },
      { id: 'accepted', label: isHi ? 'सहायता स्वीकृत' : 'Assistance Accepted', state: 'pending' },
      { id: 'assigned', label: isHi ? 'टीम नियुक्त' : 'Team Assigned', state: 'pending' },
      { id: 'en_route', label: isHi ? 'टीम रास्ते में' : 'Team En Route', state: 'pending' },
    ];
  }

  const rankMap: Record<RequestStatus, number> = {
    submitted: 1,
    verified: 2,
    unit_assigned: 3,
    dispatched: 4,
    en_route: 4,
    on_scene: 4,
    completed: 5,
    rejected: 0,
  };
  const rank = rankMap[status] ?? 1;

  return [
    {
      id: 'submitted',
      label: isHi ? 'अनुरोध दर्ज' : 'Request Submitted',
      state: 'completed',
    },
    {
      id: 'confirming',
      label: isHi ? 'पुष्टि प्रतीक्षित' : 'Awaiting Confirmation',
      state: rank === 1 ? 'active' : 'completed',
    },
    {
      id: 'accepted',
      label: isHi ? 'सहायता स्वीकृत' : 'Assistance Accepted',
      state: rank >= 2 ? (rank === 2 ? 'active' : 'completed') : 'pending',
    },
    {
      id: 'assigned',
      label: isHi ? 'टीम नियुक्त' : 'Team Assigned',
      state: rank >= 3 ? (rank === 3 ? 'active' : 'completed') : 'pending',
    },
    {
      id: 'en_route',
      label:
        status === 'completed'
          ? isHi
            ? 'सहायता पूर्ण'
            : 'Assistance Completed'
          : status === 'on_scene'
            ? isHi
              ? 'टीम घटनास्थल पर'
              : 'Team On Scene'
            : isHi
              ? 'टीम रास्ते में'
              : 'Team En Route',
      state: rank >= 4 ? (rank === 4 ? 'active' : 'completed') : 'pending',
    },
  ];
}
