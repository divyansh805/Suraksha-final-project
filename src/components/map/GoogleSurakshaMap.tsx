import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APILoadingStatus,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  Crosshair,
  ExternalLink,
  Layers,
  LocateFixed,
  Maximize2,
  Minus,
  Navigation,
  Plus,
  RefreshCw,
  RotateCcw,
  Route,
  ShieldAlert,
} from 'lucide-react';
import Supercluster from 'supercluster';
import type {
  CwcStationSummary,
  DiscoveredPlaceFacility,
  DistrictBoundaryRecord,
  ExternalHazardEvent,
  ExternalHealthFacilityPoint,
  FacilityMapPoint,
  HistoricalFloodEvent,
  IncidentContext,
  OperationalFacility,
  RescueRequest,
  RescueUnit,
  RoadDisruption,
  SachetCapAlert,
  UserRole,
} from '../../types/suraksha';
import { formatTimestamp } from '../ui/EvidenceBadge';
import { DEFAULT_MAP_LAYERS, type MapLayerVisibility } from './types';
import { getEnglishAlertSummary } from '../../utils/alertText';
import { isValidIndiaCoordinate } from '../../data/indianStatesDistricts';
import { getFacilityTrustPresentation } from '../../utils/trustLabels';
import { useLanguage } from '../../i18n/LanguageContext';
import {
  formatLocalizedNumber,
  translateAvailability,
  translateOperationalStatus,
  translateRescueCategory,
  translateRescueStatus,
  translateRescueUnitStatus,
  translateRoadObstruction,
  translateRoadVerification,
  translateUrgency,
} from '../../i18n/translations';

const INDIA_DEFAULT_CENTER = { lat: 22.5937, lng: 78.9629 };

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * 6371 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function decodeEncodedPolyline(encoded: string): Array<{ lat: number; lng: number }> {
  const pts: Array<{ lat: number; lng: number }> = [];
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
    } while (b >= 0x20);
    const dLat = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lat += dLat;

    shift = 0;
    result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    const dLng = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lng += dLng;

    pts.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return pts;
}

function buildFallbackCorridor(
  origin: { lat: number; lng: number },
  dest: { lat: number; lng: number },
  curveSign = 1
): Array<{ lat: number; lng: number }> {
  const midLat = (origin.lat + dest.lat) / 2 + curveSign * 0.0045;
  const midLng = (origin.lng + dest.lng) / 2 - curveSign * 0.0055;
  const q1 = { lat: (origin.lat + midLat) / 2, lng: (origin.lng + midLng) / 2 };
  const q3 = { lat: (midLat + dest.lat) / 2, lng: (midLng + dest.lng) / 2 };
  return [origin, q1, { lat: midLat, lng: midLng }, q3, dest];
}

function getFacilityPinColor(fac: OperationalFacility): string {
  if (fac.operationalStatus === 'offline' || fac.oxygenStatus === 'unavailable' || fac.dialysisStatus === 'unavailable') {
    return '#D94B4B'; // RED
  }
  if (
    fac.operationalStatus === 'constrained' ||
    fac.verificationStatus === 'Reported' ||
    fac.oxygenStatus === 'limited' ||
    fac.dialysisStatus === 'limited'
  ) {
    return '#CA8A04'; // YELLOW
  }
  if (fac.verificationStatus === 'Verified' && fac.operationalStatus === 'operational') {
    return '#26966F'; // GREEN
  }
  return '#64748B'; // GREY (Capacity Not Reported)
}

function getUnitStatusColor(unit: RescueUnit): string {
  if (unit.status === 'available') return '#26966F'; // Green = Available
  if (['assigned', 'dispatched', 'en_route', 'on_scene'].includes(unit.status)) return '#087E8B'; // Teal = On Duty
  if (unit.status === 'unavailable') return '#64748B'; // Grey = Offline / Unknown
  return '#087E8B';
}

function resolveRoadStyle(
  road: RoadDisruption,
  isSelected: boolean,
  isHi = false
): {
  strokeColor: string;
  markerBg: string;
  dashed: boolean;
  severityKey: 'cleared' | 'partial' | 'caution' | 'blocked';
  severityLabel: string;
} {
  if (road.verificationStatus === 'Reopened') {
    return {
      strokeColor: '#64748B',
      markerBg: '#64748B',
      dashed: false,
      severityKey: 'cleared',
      severityLabel: isHi ? 'साफ़ / पुनः खुला' : 'CLEARED / REOPENED',
    };
  }
  const sev =
    road.severity ||
    (road.verificationStatus === 'Partially disrupted'
      ? 'partial'
      : road.verificationStatus === 'Under verification' ||
          road.verificationStatus === 'Reported — awaiting verification' ||
          road.verificationStatus === 'Unknown'
        ? 'caution'
        : 'blocked');
  if (sev === 'partial') {
    return {
      strokeColor: isSelected ? '#C26518' : '#F28C38',
      markerBg: '#F28C38',
      dashed: true,
      severityKey: 'partial',
      severityLabel: isHi ? 'आंशिक खुला' : 'PARTIAL DISRUPTION',
    };
  }
  if (sev === 'caution') {
    return {
      strokeColor: isSelected ? '#CA8A04' : '#EAB308',
      markerBg: '#EAB308',
      dashed: true,
      severityKey: 'caution',
      severityLabel: isHi ? 'सावधानी / असत्यापित' : 'CAUTION / UNVERIFIED',
    };
  }
  return {
    strokeColor: isSelected ? '#991B1B' : '#D94B4B',
    markerBg: '#D94B4B',
    dashed: false,
    severityKey: 'blocked',
    severityLabel: isHi ? 'पुष्ट अवरुद्ध' : 'CONFIRMED BLOCKED',
  };
}

const AmbulanceSvgMarker: React.FC<{
  color: string;
  selected?: boolean;
  label?: string;
}> = ({ color, selected = false, label }) => (
  <div className="flex flex-col items-center pointer-events-auto select-none">
    <div
      className={`rounded-xl bg-white p-1 shadow-md border-2 transition-transform ${
        selected ? 'scale-115 ring-4 ring-[#087E8B]/35' : 'hover:scale-105'
      }`}
      style={{ borderColor: color }}
    >
      <svg
        width="30"
        height="22"
        viewBox="0 0 36 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        {/* Lightbar */}
        <rect x="13" y="1" width="6" height="2.5" rx="1" fill="#D94B4B" />
        {/* Ambulance cab & medical box */}
        <path
          d="M2 6C2 4.89543 2.89543 4 4 4H22.5L26.5 9.5H31.5C32.8807 9.5 34 10.6193 34 12V17.5C34 18.0523 33.5523 18.5 33 18.5H3.5C2.67157 18.5 2 17.8284 2 17V6Z"
          fill="#F8FAFC"
          stroke="#102A43"
          strokeWidth="1.6"
        />
        {/* Teal/Status Stripe */}
        <rect x="2.8" y="13.5" width="30.4" height="2.4" fill={color} />
        {/* Cab Window */}
        <path d="M22.5 5.6L26 9.5H22.5V5.6Z" fill="#BAE6FD" stroke="#102A43" strokeWidth="1.1" />
        {/* Medical Red Cross */}
        <rect x="10.2" y="6.3" width="2.6" height="6.2" rx="0.6" fill="#D94B4B" />
        <rect x="8.4" y="8.1" width="6.2" height="2.6" rx="0.6" fill="#D94B4B" />
        {/* Wheels */}
        <circle cx="9.5" cy="19" r="3" fill="#102A43" stroke="#FFFFFF" strokeWidth="1.2" />
        <circle cx="26.5" cy="19" r="3" fill="#102A43" stroke="#FFFFFF" strokeWidth="1.2" />
      </svg>
    </div>
    {label && (
      <span
        className="mt-0.5 px-1.5 py-0.2 rounded text-xs font-bold text-white shadow-xs whitespace-nowrap"
        style={{ backgroundColor: color }}
      >
        {label}
      </span>
    )}
  </div>
);

const RescueTeamSvgMarker: React.FC<{
  color: string;
  badgeText: string;
  selected?: boolean;
}> = ({ color, badgeText, selected = false }) => (
  <div className="flex flex-col items-center pointer-events-auto select-none">
    <div
      className={`rounded-lg bg-white px-2 py-1 shadow-md border-2 flex items-center gap-1.5 text-xs font-bold transition-transform ${
        selected ? 'scale-115 ring-4 ring-[#087E8B]/30' : 'hover:scale-105'
      }`}
      style={{ borderColor: color, color: '#102A43' }}
    >
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M8 1.5L13.5 3.8V7.8C13.5 11.1 11.1 13.8 8 14.7C4.9 13.8 2.5 11.1 2.5 7.8V3.8L8 1.5Z" fill={color} />
        <path d="M5.5 8.2L7.2 9.8L10.6 6.4" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span>{badgeText}</span>
    </div>
  </div>
);

const OtherResourceSvgMarker: React.FC<{
  color: string;
  badgeText: string;
  selected?: boolean;
}> = ({ color, badgeText, selected = false }) => (
  <div className="flex flex-col items-center pointer-events-auto select-none">
    <div
      className={`rounded-lg bg-white px-2 py-1 shadow-md border-2 flex items-center gap-1.5 text-xs font-bold transition-transform ${
        selected ? 'scale-115 ring-4 ring-[#087E8B]/30' : 'hover:scale-105'
      }`}
      style={{ borderColor: color, color: '#102A43' }}
    >
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <rect x="4" y="3" width="8" height="11" rx="2" fill={color} />
        <rect x="6.2" y="1" width="3.6" height="2" rx="0.6" fill="#102A43" />
        <path d="M8 6V11M5.5 8.5H10.5" stroke="#FFFFFF" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
      <span>{badgeText}</span>
    </div>
  </div>
);

const HospitalSvgMarker: React.FC<{
  color: string;
  selected?: boolean;
  label?: string;
}> = ({ color, selected = false, label }) => (
  <div className="flex flex-col items-center pointer-events-auto select-none">
    <div
      className={`rounded-lg bg-white p-1 shadow-md border-2 flex items-center justify-center transition-transform ${
        selected ? 'scale-125 ring-4 ring-[#F28C38]/45' : 'hover:scale-105'
      }`}
      style={{ borderColor: selected ? '#F28C38' : color }}
    >
      <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <rect x="2" y="2" width="16" height="16" rx="3" fill={selected ? '#F28C38' : color} />
        <rect x="8.5" y="4.8" width="3" height="10.4" rx="0.6" fill="#FFFFFF" />
        <rect x="4.8" y="8.5" width="10.4" height="3" rx="0.6" fill="#FFFFFF" />
      </svg>
    </div>
    {label && (
      <span
        className="mt-0.5 max-w-[120px] truncate px-1.5 py-0.5 rounded text-xs font-semibold text-white shadow-xs"
        style={{ backgroundColor: selected ? '#F28C38' : '#102A43' }}
      >
        {label}
      </span>
    )}
  </div>
);

const ClusterBubbleMarker: React.FC<{ count: number }> = ({ count }) => {
  const size = count >= 100 ? 44 : count >= 25 ? 38 : 34;
  return (
    <div
      className="rounded-full bg-[#087E8B] hover:bg-[#066974] text-white font-bold text-xs tabular-nums flex items-center justify-center shadow-md border-2 border-white transition-transform hover:scale-105 cursor-pointer select-none"
      style={{ width: size, height: size }}
    >
      {count >= 1000 ? `${(count / 1000).toFixed(1)}k` : count}
    </div>
  );
};

const DirectoryCategoryMarker: React.FC<{
  point: FacilityMapPoint;
  selected: boolean;
}> = ({ point, selected }) => {
  const bg = selected
    ? '#F28C38'
    : point.sourceKey === 'esri_external'
      ? '#475569'
      : point.category === 'blood_pharmacy'
        ? '#B91C1C'
        : point.category === 'clinic_emergency'
          ? '#0284C7'
          : point.hasCapacityReport
            ? '#087E8B'
            : '#475569';
  const glyph =
    point.sourceKey === 'esri_external'
      ? 'E'
      : point.category === 'blood_pharmacy'
        ? 'B'
        : point.category === 'clinic_emergency'
          ? 'C'
          : 'H';
  return (
    <div className="flex flex-col items-center pointer-events-auto select-none">
      <div
        className={`w-6 h-6 rounded-full border-2 flex items-center justify-center text-xs font-bold text-white shadow-sm transition-transform ${
          selected ? 'scale-125 ring-4 ring-[#F28C38]/40 border-[#102A43]' : 'border-white hover:scale-110'
        }`}
        style={{ backgroundColor: bg }}
      >
        {glyph}
      </div>
      {selected && (
        <span className="mt-0.5 max-w-[130px] truncate px-1.5 py-0.5 rounded text-xs font-semibold text-white bg-[#F28C38] shadow-xs">
          {point.name}
        </span>
      )}
    </div>
  );
};

function DirectoryClusterLayer({
  points,
  zoom,
  bounds,
  selectedFacilityId,
  onSelectPoint,
}: {
  points: FacilityMapPoint[];
  zoom: number;
  bounds: google.maps.LatLngBoundsLiteral | null;
  selectedFacilityId: string | null;
  onSelectPoint: (pt: FacilityMapPoint) => void;
}) {
  const map = useMap();

  const index = useMemo(() => {
    const sc = new Supercluster<{ point: FacilityMapPoint }>({
      radius: 56,
      maxZoom: 15,
      minZoom: 0,
    });
    const features = points.map((pt) => ({
      type: 'Feature' as const,
      properties: { point: pt },
      geometry: {
        type: 'Point' as const,
        coordinates: [pt.lng, pt.lat] as [number, number],
      },
    }));
    sc.load(features);
    return sc;
  }, [points]);

  const clusters = useMemo(() => {
    const bbox: [number, number, number, number] = bounds
      ? [bounds.west, bounds.south, bounds.east, bounds.north]
      : [67, 5, 99, 39];
    return index.getClusters(bbox, Math.round(zoom));
  }, [index, bounds, zoom]);

  return (
    <>
      {clusters.map((feature) => {
        const [lng, lat] = feature.geometry.coordinates;
        const props = feature.properties as {
          cluster?: boolean;
          cluster_id?: number;
          point_count?: number;
          point?: FacilityMapPoint;
        };

        if (props.cluster && typeof props.cluster_id === 'number') {
          const clusterId = props.cluster_id;
          const count = props.point_count || 0;
          return (
            <AdvancedMarker
              key={`cluster-${clusterId}-${lng.toFixed(3)}-${lat.toFixed(3)}`}
              position={{ lat, lng }}
              title={`${count} health facilities — click to zoom`}
              onClick={() => {
                if (!map) return;
                const nextZoom = Math.min(17, index.getClusterExpansionZoom(clusterId));
                map.panTo({ lat, lng });
                map.setZoom(nextZoom);
              }}
            >
              <ClusterBubbleMarker count={count} />
            </AdvancedMarker>
          );
        }

        const pt = props.point;
        if (!pt) return null;
        return (
          <AdvancedMarker
            key={`vp-${pt.id}`}
            position={{ lat: pt.lat, lng: pt.lng }}
            title={`${pt.name} (${pt.facilityType})`}
            onClick={() => onSelectPoint(pt)}
          >
            <DirectoryCategoryMarker point={pt} selected={pt.id === selectedFacilityId} />
          </AdvancedMarker>
        );
      })}
    </>
  );
};

function MapResizeController() {
  const map = useMap();

  useEffect(() => {
    if (!map || typeof google === 'undefined') return;
    const div = map.getDiv();
    const triggerResize = () => {
      try {
        google.maps.event.trigger(map, 'resize');
      } catch {
        // Ignore resize errors if map is unmounting
      }
    };
    const rafId = requestAnimationFrame(triggerResize);
    const tId = setTimeout(triggerResize, 250);
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && div) {
      observer = new ResizeObserver(() => {
        triggerResize();
      });
      observer.observe(div);
    }
    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(tId);
      observer?.disconnect();
    };
  }, [map]);

  return null;
}

function MapCameraController({
  zoomCommand,
  fitCommand,
  fitPoints,
  focusTarget,
}: {
  zoomCommand: { seq: number; delta: number };
  fitCommand: number;
  fitPoints: Array<{ lat: number; lng: number }>;
  focusTarget: { lat: number; lng: number } | null;
}) {
  const map = useMap();

  useEffect(() => {
    if (!map || zoomCommand.seq === 0) return;
    const current = map.getZoom() ?? 10;
    map.setZoom(Math.min(18, Math.max(4, current + zoomCommand.delta)));
  }, [map, zoomCommand]);

  useEffect(() => {
    if (!map || fitCommand === 0 || fitPoints.length === 0 || typeof google === 'undefined') return;
    if (fitPoints.length === 1) {
      map.panTo(fitPoints[0]);
      map.setZoom(13);
      return;
    }
    const bounds = new google.maps.LatLngBounds();
    fitPoints.forEach((pt) => bounds.extend(pt));
    map.fitBounds(bounds, { top: 48, right: 48, bottom: 48, left: 48 });
  }, [map, fitCommand, fitPoints]);

  useEffect(() => {
    if (!map || !focusTarget) return;
    map.panTo(focusTarget);
  }, [map, focusTarget]);

  return null;
}

function RadiusCircleOverlay({
  center,
  radiusKm,
  visible,
}: {
  center: { lat: number; lng: number } | null;
  radiusKm: number;
  visible: boolean;
}) {
  const map = useMap();
  useEffect(() => {
    if (!map || !center || !visible || typeof google === 'undefined') return;
    const circle = new google.maps.Circle({
      map,
      center,
      radius: radiusKm * 1000,
      strokeColor: '#087E8B',
      strokeOpacity: 0.55,
      strokeWeight: 1.75,
      fillColor: '#12A6A0',
      fillOpacity: 0.05,
      clickable: false,
    });
    return () => {
      circle.setMap(null);
    };
  }, [map, center?.lat, center?.lng, radiusKm, visible]);
  return null;
}

function GeoJsonBoundaryOverlay({
  geojson,
  visible,
}: {
  geojson: unknown | null;
  visible: boolean;
}) {
  const map = useMap();
  useEffect(() => {
    if (!map || !geojson || !visible || typeof google === 'undefined') return;
    const raw = typeof geojson === 'string' ? (() => {
      try { return JSON.parse(geojson); } catch { return null; }
    })() : geojson;
    if (!raw || typeof raw !== 'object') return;

    const featurePayload =
      (raw as { type?: string }).type === 'Feature' ||
      (raw as { type?: string }).type === 'FeatureCollection'
        ? raw
        : { type: 'Feature', geometry: raw, properties: {} };

    let added: google.maps.Data.Feature[] = [];
    try {
      added = map.data.addGeoJson(featurePayload);
      map.data.setStyle({
        strokeColor: '#087E8B',
        strokeOpacity: 0.58,
        strokeWeight: 1.75,
        fillColor: '#087E8B',
        fillOpacity: 0.045,
        clickable: false,
      });
    } catch {
      added = [];
    }

    return () => {
      added.forEach((f) => map.data.remove(f));
    };
  }, [map, geojson, visible]);
  return null;
}

function PolylineOverlay({
  path,
  strokeColor,
  strokeWeight = 5,
  strokeOpacity = 0.88,
  dashed = false,
  onClick,
}: {
  path: Array<{ lat: number; lng: number }>;
  strokeColor: string;
  strokeWeight?: number;
  strokeOpacity?: number;
  dashed?: boolean;
  onClick?: () => void;
}) {
  const map = useMap();
  const clickRef = useRef(onClick);
  clickRef.current = onClick;

  useEffect(() => {
    if (!map || path.length < 2 || typeof google === 'undefined') return;
    const line = new google.maps.Polyline({
      map,
      path,
      strokeColor,
      strokeOpacity: dashed ? 0 : strokeOpacity,
      strokeWeight,
      icons: dashed
        ? [
            {
              icon: {
                path: 'M 0,-1 0,1',
                strokeOpacity: strokeOpacity,
                scale: 3,
              },
              offset: '0',
              repeat: '16px',
            },
          ]
        : undefined,
    });
    const listener = line.addListener('click', () => {
      clickRef.current?.();
    });
    return () => {
      listener.remove();
      line.setMap(null);
    };
  }, [map, path, strokeColor, strokeWeight, strokeOpacity, dashed]);

  return null;
}

// Module-level session cache so switching between Command / CareGraph / RescueTrack
// does not repeatedly burn Case A Places demo quota for the same incident zone.
const placesDiscoveryCache: Record<string, DiscoveredPlaceFacility[]> = {};

function PlacesMedicalDiscoveryEffect({
  incident,
  enabled,
  onDiscovered,
  onDiscoveryStatus,
}: {
  incident: IncidentContext | null;
  enabled: boolean;
  onDiscovered: (places: DiscoveredPlaceFacility[]) => void;
  onDiscoveryStatus: (msg: string | null) => void;
}) {
  const placesLib = useMapsLibrary('places');
  const onDiscoveredRef = useRef(onDiscovered);
  onDiscoveredRef.current = onDiscovered;
  const onDiscoveryStatusRef = useRef(onDiscoveryStatus);
  onDiscoveryStatusRef.current = onDiscoveryStatus;

  const incId = incident?.id ?? null;
  const incLat = incident?.lat ?? null;
  const incLng = incident?.lng ?? null;
  const incRadius = incident?.radiusKm ?? 25;
  const incDistrict = incident?.districtName ?? '';
  const incState = incident?.stateName ?? '';

  useEffect(() => {
    if (!placesLib || !incId || incLat === null || incLng === null || !enabled || window.__surakshaMapsQuotaExhausted) return;
    if (!isValidIndiaCoordinate(incLat, incLng)) return;

    const cacheKey = `${incId}:${incLat.toFixed(4)}:${incLng.toFixed(4)}:${incRadius}`;
    const cached = placesDiscoveryCache[cacheKey];
    if (cached) {
      onDiscoveredRef.current(cached);
      onDiscoveryStatusRef.current(null);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        onDiscoveryStatusRef.current('Discovering nearby hospitals & clinics via Google Places (marked GREY — capacity unknown until verified)...');
        const radiusMeters = Math.min(Math.max(incRadius * 1000, 3000), 50000);
        const nearbyRes = await placesLib.Place.searchNearby({
          fields: [
            'id',
            'displayName',
            'formattedAddress',
            'location',
            'nationalPhoneNumber',
            'businessStatus',
            'types',
            'googleMapsURI',
          ],
          locationRestriction: {
            center: { lat: incLat, lng: incLng },
            radius: radiusMeters,
          },
          includedPrimaryTypes: ['hospital', 'medical_clinic'],
          maxResultCount: 15,
        });

        const mapped: DiscoveredPlaceFacility[] = (nearbyRes.places || [])
          .filter((p) => p.location && isValidIndiaCoordinate(p.location.lat(), p.location.lng()))
          .map((p) => {
            const pLat = p.location!.lat();
            const pLng = p.location!.lng();
            return {
              placeId: p.id,
              name: p.displayName || 'Medical Facility',
              address: p.formattedAddress || `${incDistrict}, ${incState}`,
              lat: pLat,
              lng: pLng,
              phoneNumber: p.nationalPhoneNumber || null,
              businessStatus: p.businessStatus ? String(p.businessStatus) : null,
              isOpenNow: null,
              facilityKind: p.types?.includes('hospital') ? 'Hospital' : 'Clinic / Emergency',
              distanceKm: Math.round(haversineKm(incLat, incLng, pLat, pLng) * 10) / 10,
              googleMapsUri: p.googleMapsURI || null,
              capacityStatus: 'Unknown — Google Places listing only',
            };
          });

        const sorted = mapped.sort((a, b) => (a.distanceKm ?? 999) - (b.distanceKm ?? 999));
        placesDiscoveryCache[cacheKey] = sorted;
        if (!cancelled) {
          onDiscoveredRef.current(sorted);
          onDiscoveryStatusRef.current(null);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes('429') ||
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('OVER_QUERY_LIMIT') ||
          msg.includes('QuotaExceeded')
        ) {
          window.__surakshaMapsQuotaExhausted = true;
          window.dispatchEvent(new CustomEvent('suraksha-maps-quota-exhausted', { detail: msg }));
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded', { detail: msg }));
        }
        if (!cancelled) {
          onDiscoveryStatusRef.current('Google Places lookup paused — using SURAKSHA verified & imported hospital directory.');
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [placesLib, incId, incLat, incLng, incRadius, incDistrict, incState, enabled]);

  return null;
}

interface ActivePopupItem {
  title: string;
  badge: string;
  lat: number;
  lng: number;
  lines: string[];
  directionsUrl?: string;
  sourceUrl?: string | null;
  sourceLinkLabel?: string;
}

export interface RouteComparisonMetrics {
  primaryLabel: string;
  primaryKm: number;
  primaryMins: number;
  alternateLabel: string;
  alternateKm: number;
  alternateMins: number;
  message: string;
}

interface GoogleSurakshaMapProps {
  activeIncident: IncidentContext | null;
  sachetAlerts: SachetCapAlert[];
  operationalFacilities: OperationalFacility[];
  discoveredPlaces: DiscoveredPlaceFacility[];
  onDiscoveredPlacesChange?: (places: DiscoveredPlaceFacility[]) => void;
  rescueRequests?: RescueRequest[];
  rescueUnits?: RescueUnit[];
  roadDisruptions?: RoadDisruption[];
  role: UserRole;
  heightClass?: string;
  layers?: MapLayerVisibility;
  onToggleLayer?: (key: keyof MapLayerVisibility) => void;
  pickCoordsMode?: boolean;
  pickedCoords?: { lat: number; lng: number } | null;
  onPickCoords?: (coords: { lat: number; lng: number }) => void;
  onMoveIncidentPin?: (coords: { lat: number; lng: number }) => void;
  onSelectFacilityId?: (facilityId: string) => void;
  onSelectRoadDisruption?: (road: RoadDisruption) => void;
  onSelectUnit?: (unit: RescueUnit) => void;
  onSelectRequest?: (req: RescueRequest) => void;
  onSelectPlace?: (place: DiscoveredPlaceFacility) => void;
  selectedFacilityId?: string | null;
  selectedUnitId?: string | null;
  selectedRoadDisruptionId?: string | null;
  cwcStations?: CwcStationSummary[];
  historicalFloods?: HistoricalFloodEvent[];
  districtBoundary?: DistrictBoundaryRecord | null;
  externalFacilities?: ExternalHealthFacilityPoint[];
  externalHazards?: ExternalHazardEvent[];
  viewportFacilities?: FacilityMapPoint[];
  viewportTotalApprox?: number | null;
  onViewportBoundsChange?: (bounds: google.maps.LatLngBoundsLiteral) => void;
  quotaExhausted?: boolean;
  mapsKeyConfigured: boolean;
  simulationRouteOrigin?: { lat: number; lng: number; label: string } | null;
  simulationPrimaryDest?: { lat: number; lng: number; label: string; facilityId?: string } | null;
  simulationAltDest?: { lat: number; lng: number; label: string; facilityId?: string } | null;
  roadblockSimulated?: boolean;
  onSimulateRoadblock?: () => void;
  onResetSimulation?: () => void;
  showSimulationControls?: boolean;
}

interface FallbackMapCardProps {
  heightClass: string;
  mapsKeyConfigured: boolean;
  quotaExhausted: boolean;
  errorDetail?: string | null;
  activeIncident: IncidentContext | null;
  operationalFacilities: OperationalFacility[];
  roadDisruptions: RoadDisruption[];
  cwcStations?: CwcStationSummary[];
  historicalFloods?: HistoricalFloodEvent[];
  districtBoundary?: DistrictBoundaryRecord | null;
  externalFacilities?: ExternalHealthFacilityPoint[];
  externalHazards?: ExternalHazardEvent[];
  roadblockSimulated?: boolean;
  onSimulateRoadblock?: () => void;
  onResetSimulation?: () => void;
  showSimulationControls?: boolean;
  onSelectFacilityId?: (id: string) => void;
  onRetry: () => void;
}

const GoogleSurakshaFallbackCard: React.FC<FallbackMapCardProps> = ({
  heightClass,
  mapsKeyConfigured,
  quotaExhausted,
  errorDetail = null,
  activeIncident,
  operationalFacilities,
  roadDisruptions,
  cwcStations = [],
  historicalFloods = [],
  districtBoundary = null,
  externalFacilities = [],
  externalHazards = [],
  roadblockSimulated,
  onSimulateRoadblock,
  onResetSimulation,
  showSimulationControls,
  onSelectFacilityId,
  onRetry,
}) => {
  const { language } = useLanguage();
  const isHi = language === 'hi';
  return (
    <div
      className={`rounded-xl border border-slate-200 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] p-4 flex flex-col justify-between gap-3 ${heightClass}`}
    >
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 text-xs font-bold text-[#F28C38]">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              {!mapsKeyConfigured
                ? isHi
                  ? 'Google Maps कुंजी उपलब्ध नहीं — ऑफ़लाइन / मैनुअल फ़ॉलबैक निर्देशिका सक्रिय'
                  : 'Google Maps API key unavailable — Offline / Manual Fallback Directory Active'
                : quotaExhausted
                  ? isHi
                    ? 'Google Maps डेमो कोटा विराम पर — फ़ॉलबैक परिचालन निर्देशिका सक्रिय'
                    : 'Google Maps demo quota paused — Fallback Operational Directory Active'
                  : errorDetail
                    ? errorDetail
                    : isHi
                      ? 'इंटरैक्टिव मानचित्र ऑफ़लाइन — स्थानीय निर्देशांक और सहेजी गई निर्देशिका सक्रिय'
                      : 'Interactive Map Offline — Local Coordinates & Saved Directory Active'}
            </span>
          </span>
          <div className="flex items-center gap-2">
            {showSimulationControls && (
              <button
                type="button"
                onClick={roadblockSimulated ? onResetSimulation : onSimulateRoadblock}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold ${
                  roadblockSimulated
                    ? 'bg-[#102A43] text-white'
                    : 'bg-[#D94B4B] text-white'
                }`}
              >
                {roadblockSimulated ? (isHi ? 'अभ्यास रीसेट करें' : 'Reset Simulation') : isHi ? 'सड़क अवरोध अभ्यास' : 'Simulate Roadblock'}
              </button>
            )}
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-[#234B6E] text-xs font-semibold text-[#102A43] dark:text-white hover:border-[#087E8B]"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{isHi ? 'मानचित्र पुनः प्रयास करें' : 'Retry Maps'}</span>
            </button>
          </div>
        </div>
        {roadblockSimulated && (
          <div className="p-2.5 rounded-lg bg-[#D94B4B]/10 border border-[#D94B4B]/30 text-xs font-semibold text-[#D94B4B]">
            {isHi
              ? 'अभ्यास — वास्तविक सड़क बंदी नहीं: अभ्यास में मुख्य मार्ग बाधित। वैकल्पिक मार्ग और अस्पताल सुझाया गया है।'
              : 'SIMULATION — NOT A REAL ROAD CLOSURE: Original route disrupted in simulation. Alternative route and hospital suggested.'}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 overflow-auto flex-1">
        {activeIncident && (
          <div className="p-3 rounded-lg bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E]">
            <div className="text-xs font-bold text-[#087E8B]">
              {isHi ? 'सक्रिय आपदा क्षेत्र' : 'ACTIVE INCIDENT ZONE'}
            </div>
            <div className="text-sm font-bold text-[#102A43] dark:text-white mt-0.5">{activeIncident.locationName}</div>
            <div className="text-xs text-slate-600 dark:text-slate-300 tabular-nums mt-1">
              {activeIncident.districtName}, {activeIncident.stateName} · {activeIncident.lat.toFixed(4)},{' '}
              {activeIncident.lng.toFixed(4)} ({activeIncident.radiusKm} {isHi ? 'किमी' : 'km'})
            </div>
            {districtBoundary && (
              <div className="text-xs text-[#087E8B] dark:text-[#12A6A0] font-medium mt-1">
                {isHi ? 'जिला सीमा GeoJSON:' : 'Boundary GeoJSON:'} {districtBoundary.districtName}, {districtBoundary.stateName} ({districtBoundary.sourceAgency || 'Supabase'})
              </div>
            )}
          </div>
        )}
        {operationalFacilities.slice(0, 5).map((fac) => (
          <button
            key={fac.id}
            type="button"
            onClick={() => onSelectFacilityId?.(fac.id)}
            className="text-left p-3 rounded-lg bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E] hover:border-[#087E8B]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#102A43] dark:text-white truncate">{fac.name}</span>
              <span className="text-xs font-bold shrink-0" style={{ color: getFacilityPinColor(fac) }}>
                {translateOperationalStatus(language, fac.operationalStatus)}
              </span>
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-300 mt-1 tabular-nums">
              {isHi ? 'ऑक्सीजन:' : 'O2:'}{' '}
              {fac.oxygenAvailableHours !== null ? `${fac.oxygenAvailableHours}h` : isHi ? 'दर्ज नहीं' : 'Not recorded'} ·{' '}
              {isHi ? 'डायलिसिस:' : 'Dialysis:'} {fac.dialysisStations ?? (isHi ? 'दर्ज नहीं' : 'Not recorded')}
              {fac.directoryTotalBeds != null ? ` · ${isHi ? 'निर्देशिका बेड:' : 'Dir. Beds:'} ${fac.directoryTotalBeds}` : ''}
            </div>
          </button>
        ))}
        {roadDisruptions.slice(0, 2).map((rd) => (
          <div key={rd.id} className="p-3 rounded-lg bg-[#D94B4B]/5 border border-[#D94B4B]/30">
            <div className="text-xs font-bold text-[#D94B4B]">
              {isHi ? 'सड़क अवरोध' : 'ROAD DISRUPTION'} · {translateRoadVerification(language, rd.verificationStatus)}
            </div>
            <div className="text-xs font-bold text-[#102A43] dark:text-white mt-0.5">{rd.roadName}</div>
            <div className="text-xs text-slate-600 dark:text-slate-300">
              {rd.notes || translateRoadObstruction(language, rd.obstructionType)}
            </div>
          </div>
        ))}
        {cwcStations.slice(0, 2).map((st) => (
          <div
            key={`fb-cwc-${st.station}-${st.district}`}
            className="p-3 rounded-lg bg-white dark:bg-[#102A43] border border-[#0284C7]/35"
          >
            <div className="text-xs font-bold text-[#0284C7]">
              {isHi ? 'ऐतिहासिक CWC अभिलेख — लाइव चेतावनी नहीं' : 'HISTORICAL CWC ARCHIVE — NOT LIVE WARNING'}
            </div>
            <div className="text-xs font-bold text-[#102A43] dark:text-white mt-0.5">
              {st.station} ({st.river || st.district})
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-300 tabular-nums mt-0.5">
              {st.latestWaterLevelM != null ? `${isHi ? 'जलस्तर:' : 'Level:'} ${st.latestWaterLevelM} m` : isHi ? 'जलस्तर: दर्ज नहीं' : 'Level: Not reported'} ·{' '}
              {st.latestRainfallMm != null ? `${isHi ? 'वर्षा:' : 'Rain:'} ${st.latestRainfallMm} mm` : isHi ? 'वर्षा: दर्ज नहीं' : 'Rain: Not reported'}
            </div>
          </div>
        ))}
        {historicalFloods.slice(0, 2).map((ev) => (
          <div
            key={`fb-flood-${ev.uei}`}
            className="p-3 rounded-lg bg-white dark:bg-[#102A43] border border-[#6366F1]/35"
          >
            <div className="text-xs font-bold text-[#6366F1]">
              {isHi ? 'ऐतिहासिक बाढ़ रिकॉर्ड — सक्रिय चेतावनी नहीं' : 'HISTORICAL FLOOD EVENT — NOT ACTIVE ADVISORY'}
            </div>
            <div className="text-xs font-bold text-[#102A43] dark:text-white mt-0.5 truncate">
              {ev.location || ev.districts || ev.uei}
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-300 tabular-nums mt-0.5">
              {ev.startDate || (isHi ? 'तिथि अज्ञात' : 'Date unknown')}
              {ev.durationDays != null ? ` · ${ev.durationDays}d` : ''}
              {ev.severity ? ` · ${ev.severity}` : ''}
            </div>
          </div>
        ))}
        {externalHazards.slice(0, 2).map((hz) => (
          <div
            key={`fb-haz-${hz.id}`}
            className="p-3 rounded-lg bg-white dark:bg-[#102A43] border border-[#F28C38]/45"
          >
            <div className="text-xs font-bold text-[#F28C38]">
              {isHi ? 'लाइव आपदा' : 'LIVE HAZARD'} · {hz.sourceCode}
            </div>
            <div className="text-xs font-bold text-[#102A43] dark:text-white mt-0.5 truncate">
              {hz.title}
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 truncate">
              {hz.location || hz.hazardType} · {formatTimestamp(hz.observedAt)}
            </div>
          </div>
        ))}
        {externalFacilities.slice(0, 2).map((ef) => (
          <div
            key={`fb-esri-${ef.externalId}`}
            className="p-3 rounded-lg bg-white dark:bg-[#102A43] border border-slate-300 dark:border-[#234B6E]"
          >
            <div className="text-xs font-bold text-slate-600 dark:text-slate-300">
              {isHi ? 'ESRI भू-निर्देशिका · क्षमता दर्ज नहीं' : 'ESRI GEOCODED DIRECTORY · CAPACITY NOT REPORTED'}
            </div>
            <div className="text-xs font-bold text-[#102A43] dark:text-white mt-0.5 truncate">
              {ef.facilityName}
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 truncate">
              {ef.district}, {ef.state}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export const GoogleSurakshaMap: React.FC<GoogleSurakshaMapProps> = (props) => {
  const [retrySeed, setRetrySeed] = useState(0);
  const [runtimeMapError, setRuntimeMapError] = useState<string | null>(
    () => (typeof window !== 'undefined' && window.__surakshaMapsErrorDetail) || null
  );

  useEffect(() => {
    const onErr = (ev: Event) => {
      const detail = (ev as CustomEvent<string>).detail;
      if (detail) setRuntimeMapError(detail);
    };
    window.addEventListener('suraksha-maps-error', onErr);
    return () => window.removeEventListener('suraksha-maps-error', onErr);
  }, []);

  const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
  if (!props.mapsKeyConfigured || props.quotaExhausted || isOffline || runtimeMapError) {
    return (
      <GoogleSurakshaFallbackCard
        heightClass={props.heightClass || 'h-[480px]'}
        mapsKeyConfigured={props.mapsKeyConfigured}
        quotaExhausted={Boolean(props.quotaExhausted)}
        errorDetail={runtimeMapError}
        activeIncident={props.activeIncident}
        operationalFacilities={props.operationalFacilities}
        roadDisruptions={props.roadDisruptions || []}
        cwcStations={props.cwcStations}
        historicalFloods={props.historicalFloods}
        districtBoundary={props.districtBoundary}
        externalFacilities={props.externalFacilities}
        externalHazards={props.externalHazards}
        roadblockSimulated={props.roadblockSimulated}
        onSimulateRoadblock={props.onSimulateRoadblock}
        onResetSimulation={props.onResetSimulation}
        showSimulationControls={props.showSimulationControls}
        onSelectFacilityId={props.onSelectFacilityId}
        onRetry={() => {
          setRuntimeMapError(null);
          if (typeof window !== 'undefined') window.__surakshaMapsErrorDetail = undefined;
          setRetrySeed((s) => s + 1);
        }}
      />
    );
  }
  return (
    <GoogleSurakshaMapInner
      {...props}
      runtimeMapError={runtimeMapError}
      retrySeed={retrySeed}
      onRetry={() => setRetrySeed((s) => s + 1)}
    />
  );
};

const GoogleSurakshaMapInner: React.FC<
  GoogleSurakshaMapProps & { retrySeed: number; onRetry: () => void; runtimeMapError?: string | null }
> = ({
  activeIncident,
  sachetAlerts,
  operationalFacilities,
  discoveredPlaces,
  onDiscoveredPlacesChange,
  rescueRequests = [],
  rescueUnits = [],
  roadDisruptions = [],
  role,
  heightClass = 'h-[480px]',
  layers: externalLayers,
  onToggleLayer,
  pickCoordsMode = false,
  pickedCoords = null,
  onPickCoords,
  onMoveIncidentPin,
  onSelectFacilityId,
  onSelectRoadDisruption,
  onSelectUnit,
  onSelectRequest,
  onSelectPlace,
  selectedFacilityId = null,
  selectedUnitId = null,
  selectedRoadDisruptionId = null,
  cwcStations = [],
  historicalFloods = [],
  districtBoundary = null,
  externalFacilities = [],
  externalHazards = [],
  viewportFacilities,
  viewportTotalApprox = null,
  onViewportBoundsChange,
  quotaExhausted = false,
  mapsKeyConfigured,
  runtimeMapError = null,
  retrySeed,
  onRetry,
  simulationRouteOrigin = null,
  simulationPrimaryDest = null,
  simulationAltDest = null,
  roadblockSimulated = false,
  onSimulateRoadblock,
  onResetSimulation,
  showSimulationControls = false,
}) => {
  const { language } = useLanguage();
  const isHi = language === 'hi';
  const apiStatus = useApiLoadingStatus();
  const routesLib = useMapsLibrary('routes');
  const [internalLayers, setInternalLayers] = useState<MapLayerVisibility>(DEFAULT_MAP_LAYERS);
  const [layerPanelOpen, setLayerPanelOpen] = useState(false);
  const [userPin, setUserPin] = useState<{ lat: number; lng: number } | null>(null);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [discoveryNotice, setDiscoveryNotice] = useState<string | null>(null);
  const [activePopup, setActivePopup] = useState<ActivePopupItem | null>(null);
  const [routeSummary, setRouteSummary] = useState<string | null>(null);
  const [zoomCommand, setZoomCommand] = useState<{ seq: number; delta: number }>({ seq: 0, delta: 0 });
  const [fitCommand, setFitCommand] = useState(0);
  const [viewportBounds, setViewportBounds] = useState<google.maps.LatLngBoundsLiteral | null>(null);
  const [currentZoom, setCurrentZoom] = useState<number>(activeIncident ? 11 : 5);
  const onViewportBoundsChangeRef = useRef(onViewportBoundsChange);
  onViewportBoundsChangeRef.current = onViewportBoundsChange;

  const [primaryPath, setPrimaryPath] = useState<Array<{ lat: number; lng: number }>>([]);
  const [alternatePath, setAlternatePath] = useState<Array<{ lat: number; lng: number }>>([]);
  const [routeComparison, setRouteComparison] = useState<RouteComparisonMetrics | null>(null);
  const [showComparisonDrawer, setShowComparisonDrawer] = useState(false);

  const layers = externalLayers || internalLayers;
  const toggleLayer = (key: keyof MapLayerVisibility) => {
    if (onToggleLayer) onToggleLayer(key);
    else setInternalLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const { validFacilities, totalSupabaseValidCount, cappedSupabase } = useMemo(() => {
    const allValid = operationalFacilities.filter((f) => isValidIndiaCoordinate(f.lat, f.lng));
    const localOps = allValid.filter((f) => !f.id.startsWith('supabase-'));
    const supaOps = allValid.filter((f) => f.id.startsWith('supabase-'));
    const MAX_SUPA_PINS = 200;

    if (supaOps.length <= MAX_SUPA_PINS) {
      return {
        validFacilities: [...localOps, ...supaOps],
        totalSupabaseValidCount: supaOps.length,
        cappedSupabase: false,
      };
    }

    const inViewport = viewportBounds
      ? supaOps.filter(
          (f) =>
            f.lat >= viewportBounds.south &&
            f.lat <= viewportBounds.north &&
            f.lng >= viewportBounds.west &&
            f.lng <= viewportBounds.east
        )
      : supaOps;

    const pool = inViewport.length > 0 ? inViewport : supaOps;
    const anchorPoint = activeIncident
      ? { lat: activeIncident.lat, lng: activeIncident.lng }
      : viewportBounds
        ? {
            lat: (viewportBounds.north + viewportBounds.south) / 2,
            lng: (viewportBounds.east + viewportBounds.west) / 2,
          }
        : null;

    const sortedSupa = anchorPoint
      ? [...pool].sort(
          (a, b) =>
            haversineKm(anchorPoint.lat, anchorPoint.lng, a.lat, a.lng) -
            haversineKm(anchorPoint.lat, anchorPoint.lng, b.lat, b.lng)
        )
      : pool;
    const bounded = sortedSupa.slice(0, MAX_SUPA_PINS);
    if (selectedFacilityId && !bounded.some((f) => f.id === selectedFacilityId)) {
      const sel = supaOps.find((f) => f.id === selectedFacilityId);
      if (sel) bounded.unshift(sel);
    }

    return {
      validFacilities: [...localOps, ...bounded],
      totalSupabaseValidCount: supaOps.length,
      cappedSupabase: true,
    };
  }, [operationalFacilities, activeIncident, selectedFacilityId, viewportBounds]);

  const validPlaces = useMemo(
    () => discoveredPlaces.filter((p) => isValidIndiaCoordinate(p.lat, p.lng)),
    [discoveredPlaces]
  );

  const validCwcStations = useMemo(
    () =>
      cwcStations
        .filter((s) => isValidIndiaCoordinate(s.latitude, s.longitude))
        .slice(0, 60),
    [cwcStations]
  );

  const validFloodEvents = useMemo(
    () =>
      historicalFloods
        .filter((ev) => isValidIndiaCoordinate(ev.latitude, ev.longitude))
        .slice(0, 60),
    [historicalFloods]
  );

  const validExternalFacilities = useMemo(
    () =>
      externalFacilities
        .filter((ef) => isValidIndiaCoordinate(ef.latitude, ef.longitude))
        .slice(0, 120),
    [externalFacilities]
  );

  const validExternalHazards = useMemo(
    () =>
      externalHazards
        .filter((hz) => isValidIndiaCoordinate(hz.lat, hz.lng))
        .slice(0, 35),
    [externalHazards]
  );

  const validUnits = useMemo(
    () =>
      rescueUnits.filter(
        (u) =>
          isValidIndiaCoordinate(u.lastLat, u.lastLng) &&
          (u.gpsSharingAuthorised || Boolean(activeIncident?.isTraining && u.incidentId?.startsWith('TRN-')))
      ),
    [rescueUnits, activeIncident?.isTraining]
  );

  const clusteredViewportPoints = useMemo(() => {
    if (!viewportFacilities || viewportFacilities.length === 0) return [];
    if (layers.externalFacilities) return viewportFacilities;
    return viewportFacilities.filter((pt) => pt.sourceKey !== 'esri_external');
  }, [viewportFacilities, layers.externalFacilities]);

  const fitPoints = useMemo(() => {
    const pts: Array<{ lat: number; lng: number }> = [];
    if (activeIncident && isValidIndiaCoordinate(activeIncident.lat, activeIncident.lng)) {
      pts.push({ lat: activeIncident.lat, lng: activeIncident.lng });
    }
    if (layers.operationalFacilities) {
      if (clusteredViewportPoints.length > 0) {
        clusteredViewportPoints.slice(0, 100).forEach((vp) => pts.push({ lat: vp.lat, lng: vp.lng }));
      }
      validFacilities.slice(0, 80).forEach((f) => pts.push({ lat: f.lat, lng: f.lng }));
    }
    if (layers.discoveredPlaces) {
      validPlaces.forEach((p) => pts.push({ lat: p.lat, lng: p.lng }));
    }
    if (layers.externalFacilities && (!viewportFacilities || viewportFacilities.length === 0)) {
      validExternalFacilities.slice(0, 60).forEach((ef) => pts.push({ lat: ef.latitude!, lng: ef.longitude! }));
    }
    if (layers.liveHazards) {
      validExternalHazards.forEach((hz) => pts.push({ lat: hz.lat!, lng: hz.lng! }));
    }
    if (layers.rescueUnits) {
      validUnits.forEach((u) => pts.push({ lat: u.lastLat!, lng: u.lastLng! }));
    }
    if (layers.cwcStations) {
      validCwcStations.slice(0, 30).forEach((s) => pts.push({ lat: s.latitude!, lng: s.longitude! }));
    }
    return pts;
  }, [
    activeIncident,
    layers,
    clusteredViewportPoints,
    viewportFacilities,
    validFacilities,
    validPlaces,
    validExternalFacilities,
    validExternalHazards,
    validUnits,
    validCwcStations,
  ]);

  const focusTarget = useMemo(() => {
    if (selectedRoadDisruptionId) {
      const road = roadDisruptions.find((r) => r.id === selectedRoadDisruptionId);
      const mid = road?.pathCoords[Math.floor((road?.pathCoords.length || 0) / 2)] || road?.pathCoords[0];
      if (mid && isValidIndiaCoordinate(mid.lat, mid.lng)) {
        return { lat: mid.lat, lng: mid.lng };
      }
    }
    if (selectedUnitId) {
      const u = validUnits.find((item) => item.id === selectedUnitId);
      if (u && u.lastLat !== null && u.lastLng !== null) {
        return { lat: u.lastLat, lng: u.lastLng };
      }
    }
    if (selectedFacilityId) {
      const f = validFacilities.find((item) => item.id === selectedFacilityId);
      if (f) return { lat: f.lat, lng: f.lng };
      const vp = viewportFacilities?.find((item) => item.id === selectedFacilityId);
      if (vp) return { lat: vp.lat, lng: vp.lng };
      const ef = validExternalFacilities.find(
        (item) => `esri-${item.sourceCode}-${item.externalId}` === selectedFacilityId
      );
      if (ef && ef.latitude !== null && ef.longitude !== null) {
        return { lat: ef.latitude, lng: ef.longitude };
      }
      const p = validPlaces.find(
        (item) => item.placeId === selectedFacilityId || `place-${item.placeId}` === selectedFacilityId
      );
      if (p) return { lat: p.lat, lng: p.lng };
    }
    return null;
  }, [
    selectedRoadDisruptionId,
    roadDisruptions,
    selectedFacilityId,
    selectedUnitId,
    validFacilities,
    viewportFacilities,
    validExternalFacilities,
    validPlaces,
    validUnits,
  ]);

  useEffect(() => {
    if (!selectedRoadDisruptionId) return;
    const road = roadDisruptions.find((r) => r.id === selectedRoadDisruptionId);
    if (!road) return;
    const mid = road.pathCoords[Math.floor(road.pathCoords.length / 2)] || road.pathCoords[0];
    if (!mid || !isValidIndiaCoordinate(mid.lat, mid.lng)) return;
    const style = resolveRoadStyle(road, true, isHi);
    setActivePopup({
      title: road.roadName,
      badge: `${road.isSimulated || road.incidentId?.startsWith('TRN-') ? (isHi ? 'डेमो / अभ्यास · ' : 'DEMO / SIMULATED · ') : ''}${style.severityLabel}`,
      lat: mid.lat,
      lng: mid.lng,
      lines: [
        road.fromLocation && road.toLocation
          ? `${isHi ? 'मार्ग:' : 'Route:'} ${road.fromLocation} → ${road.toLocation}`
          : `${isHi ? 'खंड:' : 'Segment:'} ${road.segmentLabel}`,
        `${isHi ? 'अवरोध:' : 'Obstruction:'} ${translateRoadObstruction(language, road.obstructionType)} · ${translateRoadVerification(language, road.verificationStatus)}`,
        ...(road.alternateRouteLabel
          ? [`${isHi ? 'वैकल्पिक मार्ग:' : 'Alternate Route:'} ${road.alternateRouteLabel}`]
          : []),
        ...(road.notes ? [`${isHi ? 'नोट्स:' : 'Notes:'} ${road.notes}`] : []),
        `${isHi ? 'स्रोत:' : 'Source:'} ${road.sourceName}`,
      ],
    });
  }, [selectedRoadDisruptionId, roadDisruptions, isHi, language]);

  useEffect(() => {
    if (!selectedFacilityId) return;
    const f = validFacilities.find((item) => item.id === selectedFacilityId);
    if (f) {
      const trust = getFacilityTrustPresentation(f, language);
      const isFacTraining = Boolean(activeIncident?.isTraining && f.incidentId?.startsWith('TRN-'));
      setActivePopup({
        title: f.name,
        badge: `${isFacTraining ? (isHi ? 'अभ्यास · ' : 'SIMULATION · ') : ''}${trust.shortSummaryLabel}`,
        lat: f.lat,
        lng: f.lng,
        lines: [
          `${f.facilityType} · ${f.districtName}, ${f.stateName}`,
          trust.readinessLabel,
          `${isHi ? 'स्थिति:' : 'Status:'} ${translateOperationalStatus(language, f.operationalStatus)}`,
          `${isHi ? 'उपलब्ध ICU:' : 'ICU avail:'} ${
            f.icuBedsAvailable !== null ? formatLocalizedNumber(f.icuBedsAvailable, language) : isHi ? 'दर्ज नहीं' : 'Not Reported'
          } | ${isHi ? 'ऑक्सीजन:' : 'Oxygen:'} ${
            f.oxygenAvailableHours !== null ? `${formatLocalizedNumber(f.oxygenAvailableHours, language)}h` : isHi ? 'दर्ज नहीं' : 'Not Reported'
          }`,
          ...(f.directoryTotalBeds != null
            ? [`${isHi ? 'निर्देशिका संदर्भ बेड (लाइव नहीं):' : 'Directory Ref Beds (Not live):'} ${formatLocalizedNumber(f.directoryTotalBeds, language)}`]
            : []),
        ],
        directionsUrl: activeIncident
          ? `https://www.google.com/maps/dir/?api=1&origin=${activeIncident.lat},${activeIncident.lng}&destination=${f.lat},${f.lng}&travelmode=driving`
          : `https://www.google.com/maps/dir/?api=1&destination=${f.lat},${f.lng}&travelmode=driving`,
      });
      return;
    }
    const vp = viewportFacilities?.find((item) => item.id === selectedFacilityId);
    if (vp) {
      setActivePopup({
        title: vp.name,
        badge: vp.hasCapacityReport
          ? isHi
            ? `स्नैपशॉट क्षमता (${vp.capacityReportDate || '2026-11-26'}) · लाइव नहीं`
            : `SNAPSHOT CAPACITY (${vp.capacityReportDate || '2026-11-26'}) · NOT LIVE`
          : `${vp.sourceLabel.toUpperCase()} · ${isHi ? 'क्षमता दर्ज नहीं' : 'CAPACITY NOT REPORTED'}`,
        lat: vp.lat,
        lng: vp.lng,
        lines: [
          `${vp.facilityType} · ${vp.districtName}, ${vp.stateName}`,
          vp.address || '',
          vp.phone ? `${isHi ? 'फ़ोन:' : 'Phone:'} ${vp.phone}` : '',
          vp.hasCapacityReport && vp.totalBedsReported !== null
            ? `${isHi ? 'स्नैपशॉट कुल बेड:' : 'Snapshot Total Beds:'} ${formatLocalizedNumber(vp.totalBedsReported, language)}${
                vp.vacantBedsReported !== null
                  ? ` · ${isHi ? 'रिक्त (रिपोर्ट अनुसार):' : 'Vacant (at report):'} ${formatLocalizedNumber(vp.vacantBedsReported, language)}`
                  : ''
              }`
            : isHi
              ? 'स्रोत द्वारा अस्पताल क्षमता डेटा दर्ज नहीं किया गया है।'
              : 'Hospital capacity data not reported by source.',
        ],
        sourceUrl: vp.sourceUrl && vp.sourceUrl.startsWith('https://') ? vp.sourceUrl : null,
        directionsUrl: activeIncident
          ? `https://www.google.com/maps/dir/?api=1&origin=${activeIncident.lat},${activeIncident.lng}&destination=${vp.lat},${vp.lng}&travelmode=driving`
          : `https://www.google.com/maps/dir/?api=1&destination=${vp.lat},${vp.lng}&travelmode=driving`,
      });
      return;
    }
    const ef = validExternalFacilities.find(
      (item) => `esri-${item.sourceCode}-${item.externalId}` === selectedFacilityId
    );
    if (ef && ef.latitude !== null && ef.longitude !== null) {
      setActivePopup({
        title: ef.facilityName,
        badge: isHi
          ? 'ESRI इंडिया भू-निर्देशिका · क्षमता दर्ज नहीं'
          : 'ESRI INDIA GEOCODED DIRECTORY · CAPACITY NOT REPORTED',
        lat: ef.latitude,
        lng: ef.longitude,
        lines: [
          `${ef.facilityType || (isHi ? 'स्वास्थ्य केंद्र' : 'Health Facility')} · ${ef.district}, ${ef.state}`,
          ef.address
            ? `${isHi ? 'पता:' : 'Address:'} ${ef.address}`
            : ef.locality
              ? `${isHi ? 'क्षेत्र:' : 'Locality:'} ${ef.locality}`
              : '',
          ef.pincode ? `${isHi ? 'पिनकोड:' : 'Pincode:'} ${ef.pincode}` : '',
          isHi
            ? 'परिचालन ICU/ऑक्सीजन/बेड तैयारी: दर्ज नहीं (केवल भू-संदर्भ बिंदु)।'
            : 'Operational ICU/oxygen/bed readiness: NOT REPORTED (geocoded reference point only).',
        ],
        sourceUrl: ef.sourceUrl && ef.sourceUrl.startsWith('https://') ? ef.sourceUrl : null,
        sourceLinkLabel: isHi ? 'ESRI स्रोत संदर्भ' : 'ESRI Source Reference',
        directionsUrl: activeIncident
          ? `https://www.google.com/maps/dir/?api=1&origin=${activeIncident.lat},${activeIncident.lng}&destination=${ef.latitude},${ef.longitude}&travelmode=driving`
          : `https://www.google.com/maps/dir/?api=1&destination=${ef.latitude},${ef.longitude}&travelmode=driving`,
      });
    }
  }, [selectedFacilityId, validFacilities, viewportFacilities, validExternalFacilities, activeIncident, isHi, language]);

  const center = useMemo(
    () =>
      activeIncident
        ? { lat: activeIncident.lat, lng: activeIncident.lng }
        : INDIA_DEFAULT_CENTER,
    [activeIncident]
  );

  const zoom = useMemo(() => {
    if (!activeIncident) return 5;
    if (activeIncident.radiusKm <= 5) return 13;
    if (activeIncident.radiusKm <= 12) return 12;
    if (activeIncident.radiusKm <= 25) return 11;
    return 10;
  }, [activeIncident]);

  // Compute primary & alternate polylines using Routes API when available (falling back cleanly if paused)
  const resolveCorridorPath = useCallback(
    async (
      origin: { lat: number; lng: number },
      dest: { lat: number; lng: number },
      curveSign: number
    ): Promise<{ path: Array<{ lat: number; lng: number }>; km: number; mins: number }> => {
      const straightKm = Math.round(haversineKm(origin.lat, origin.lng, dest.lat, dest.lng) * 10) / 10;
      const fallbackPath = buildFallbackCorridor(origin, dest, curveSign);
      const fallbackMins = Math.max(4, Math.round(straightKm * 3.1));

      if (!routesLib || window.__surakshaMapsQuotaExhausted) {
        return { path: fallbackPath, km: straightKm, mins: fallbackMins };
      }

      try {
        const RouteClass = routesLib.Route as unknown as {
          computeRoutes?: (req: unknown) => Promise<{
            routes?: Array<{
              distanceMeters?: number;
              durationMillis?: number;
              polyline?: { encodedPolyline?: string };
            }>;
          }>;
        };
        if (typeof RouteClass?.computeRoutes === 'function') {
          const resp = await RouteClass.computeRoutes({
            origin,
            destination: dest,
            travelMode: 'DRIVING',
            fields: ['distanceMeters', 'durationMillis', 'polyline.encodedPolyline'],
          });
          const first = resp.routes?.[0];
          const encoded = first?.polyline?.encodedPolyline;
          const decoded = encoded ? decodeEncodedPolyline(encoded) : [];
          if (first?.distanceMeters) {
            return {
              path: decoded.length >= 2 ? decoded : fallbackPath,
              km: Math.round((first.distanceMeters / 1000) * 10) / 10,
              mins: first.durationMillis ? Math.max(2, Math.round(first.durationMillis / 60000)) : fallbackMins,
            };
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
          window.__surakshaMapsQuotaExhausted = true;
          window.dispatchEvent(new CustomEvent('suraksha-maps-quota-exhausted', { detail: msg }));
        }
      }
      return { path: fallbackPath, km: straightKm, mins: fallbackMins };
    },
    [routesLib]
  );

  const lastSimKeyRef = useRef<string | null>(null);
  const simOrigLat = simulationRouteOrigin?.lat ?? null;
  const simOrigLng = simulationRouteOrigin?.lng ?? null;
  const simPrimLat = simulationPrimaryDest?.lat ?? null;
  const simPrimLng = simulationPrimaryDest?.lng ?? null;
  const simPrimLabel = simulationPrimaryDest?.label ?? '';
  const simAltLat = simulationAltDest?.lat ?? null;
  const simAltLng = simulationAltDest?.lng ?? null;
  const simAltLabel = simulationAltDest?.label ?? '';

  // Synchronize simulation primary & alternate polylines whenever simulation mode or targets change
  useEffect(() => {
    if (simOrigLat === null || simOrigLng === null || simPrimLat === null || simPrimLng === null) {
      lastSimKeyRef.current = null;
      setPrimaryPath([]);
      setAlternatePath([]);
      setRouteComparison(null);
      return;
    }

    const simKey = `${simOrigLat.toFixed(4)},${simOrigLng.toFixed(4)}|${simPrimLat.toFixed(4)},${simPrimLng.toFixed(4)}|${simAltLat?.toFixed(4) ?? ''},${simAltLng?.toFixed(4) ?? ''}|${roadblockSimulated}`;
    if (lastSimKeyRef.current === simKey) return;
    lastSimKeyRef.current = simKey;

    let cancelled = false;
    (async () => {
      const origin = { lat: simOrigLat, lng: simOrigLng };
      const primDest = { lat: simPrimLat, lng: simPrimLng };
      const prim = await resolveCorridorPath(origin, primDest, 1);
      if (cancelled) return;
      setPrimaryPath(prim.path);

      if (roadblockSimulated && simAltLat !== null && simAltLng !== null) {
        const alt = await resolveCorridorPath(origin, { lat: simAltLat, lng: simAltLng }, -1);
        if (cancelled) return;
        setAlternatePath(alt.path);
        setRouteComparison({
          primaryLabel: simPrimLabel,
          primaryKm: prim.km,
          primaryMins: prim.mins,
          alternateLabel: simAltLabel,
          alternateKm: alt.km,
          alternateMins: alt.mins,
          message: 'Original route disrupted in simulation. Alternative route and hospital suggested.',
        });
        setShowComparisonDrawer(true);
      } else if (roadblockSimulated && (simAltLat === null || simAltLng === null)) {
        setAlternatePath([]);
        setRouteComparison({
          primaryLabel: simPrimLabel,
          primaryKm: prim.km,
          primaryMins: prim.mins,
          alternateLabel: 'No verified reachable hospital found',
          alternateKm: 0,
          alternateMins: 0,
          message:
            'Original route disrupted in simulation. No verified alternate operational facility is currently available within range — escalate to DDMA 1070 / 108.',
        });
        setShowComparisonDrawer(true);
      } else {
        setAlternatePath([]);
        setRouteComparison(null);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    simOrigLat,
    simOrigLng,
    simPrimLat,
    simPrimLng,
    simPrimLabel,
    simAltLat,
    simAltLng,
    simAltLabel,
    roadblockSimulated,
    resolveCorridorPath,
  ]);

  const handleComputeRoute = useCallback(
    async (destLat: number, destLng: number, label: string) => {
      const origin = activeIncident ? { lat: activeIncident.lat, lng: activeIncident.lng } : userPin;
      if (!origin) {
        setRouteSummary(`Direct Google Maps route link ready for ${label}. Verify live flood/road closure locally.`);
        return;
      }
      const res = await resolveCorridorPath(origin, { lat: destLat, lng: destLng }, 1);
      setRouteSummary(
        `${label}: Estimated ~${res.km} km (~${res.mins} min standard road travel) — verify disaster roadblocks locally.`
      );
    },
    [activeIncident, userPin, resolveCorridorPath]
  );

  const handleLocateDevice = () => {
    setGeoError(null);
    if (!navigator.geolocation) {
      setGeoError('Browser geolocation is unavailable on this device.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = {
          lat: Math.round(pos.coords.latitude * 100000) / 100000,
          lng: Math.round(pos.coords.longitude * 100000) / 100000,
        };
        setUserPin(coords);
        if (pickCoordsMode && onPickCoords) onPickCoords(coords);
      },
      (err) => {
        setGeoError(err.message || 'Location permission declined.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const simMidpoint = useMemo(() => {
    if (!roadblockSimulated || primaryPath.length < 2) return null;
    return primaryPath[Math.floor(primaryPath.length / 2)];
  }, [roadblockSimulated, primaryPath]);

  const hasEsriViewport = useMemo(
    () => Boolean(viewportFacilities && viewportFacilities.some((v) => v.sourceKey === 'esri_external')),
    [viewportFacilities]
  );

  const layerOptions: { key: keyof MapLayerVisibility; label: string; color: string }[] = useMemo(
    () => [
      { key: 'incidentRadius', label: isHi ? 'आपदा दायरा एवं पिन' : 'Incident Radius & Pin', color: '#087E8B' },
      {
        key: 'operationalFacilities',
        label:
          viewportFacilities && viewportFacilities.length > 0
            ? isHi
              ? 'निर्देशिका और अस्पताल क्लस्टर'
              : 'Directory & Hospital Clusters'
            : isHi
              ? 'अस्पताल (हरा/पीला/लाल/स्लेटी)'
              : 'Hospitals (Green/Yellow/Red/Grey)',
        color: '#26966F',
      },
      { key: 'roadDisruptions', label: isHi ? 'सड़क अवरोध (लाल मार्ग)' : 'Road Disruptions (Red Corridors)', color: '#D94B4B' },
      { key: 'discoveredPlaces', label: isHi ? 'Google Places (स्लेटी · दर्ज नहीं)' : 'Google Places (Grey · Not Reported)', color: '#64748B' },
      { key: 'sachetAlerts', label: isHi ? 'NDMA SACHET CAP अलर्ट' : 'NDMA SACHET CAP Alerts', color: '#F28C38' },
      { key: 'rescueRequests', label: isHi ? 'RescueTrack अनुरोध' : 'RescueTrack Requests', color: '#DC2626' },
      ...(validExternalHazards.length > 0
        ? [{ key: 'liveHazards' as const, label: isHi ? 'लाइव USGS / NASA आपदा' : 'Live USGS / NASA Hazards', color: '#EA580C' }]
        : []),
      ...(validExternalFacilities.length > 0 || hasEsriViewport
        ? [{ key: 'externalFacilities' as const, label: isHi ? 'ESRI स्वास्थ्य बिंदु (दर्ज नहीं)' : 'ESRI Health Points (Not Reported)', color: '#475569' }]
        : []),
      ...(validCwcStations.length > 0
        ? [{ key: 'cwcStations' as const, label: isHi ? 'ऐतिहासिक CWC स्टेशन' : 'Historical CWC Stations (Archive)', color: '#0284C7' }]
        : []),
      ...(validFloodEvents.length > 0
        ? [{ key: 'historicalFloods' as const, label: isHi ? 'ऐतिहासिक बाढ़ घटनाएँ' : 'Historical Flood Events', color: '#6366F1' }]
        : []),
      ...(districtBoundary?.geometryGeojson
        ? [{ key: 'districtBoundary' as const, label: isHi ? 'जिला सीमा (GeoJSON)' : 'District Boundary (GeoJSON)', color: '#087E8B' }]
        : []),
      ...(role !== 'citizen' || activeIncident?.isTraining
        ? [{ key: 'rescueUnits' as const, label: isHi ? '108 एम्बुलेंस एवं O2 इकाइयाँ' : '108 Ambulances & O2 Units', color: '#102A43' }]
        : []),
    ],
    [
      isHi,
      role,
      activeIncident?.isTraining,
      viewportFacilities,
      hasEsriViewport,
      validExternalHazards.length,
      validExternalFacilities.length,
      validCwcStations.length,
      validFloodEvents.length,
      districtBoundary?.geometryGeojson,
    ]
  );

  if (apiStatus === APILoadingStatus.FAILED || apiStatus === APILoadingStatus.AUTH_FAILURE) {
    return (
      <GoogleSurakshaFallbackCard
        heightClass={heightClass}
        mapsKeyConfigured={mapsKeyConfigured}
        quotaExhausted={quotaExhausted}
        errorDetail={
          runtimeMapError ||
          (apiStatus === APILoadingStatus.AUTH_FAILURE
            ? 'Google Maps authorization failed (AUTH_FAILURE). Verify key enablement and referrer restrictions.'
            : 'Google Maps JavaScript API failed to load.')
        }
        activeIncident={activeIncident}
        operationalFacilities={operationalFacilities}
        roadDisruptions={roadDisruptions}
        cwcStations={cwcStations}
        historicalFloods={historicalFloods}
        districtBoundary={districtBoundary}
        externalFacilities={externalFacilities}
        externalHazards={externalHazards}
        roadblockSimulated={roadblockSimulated}
        onSimulateRoadblock={onSimulateRoadblock}
        onResetSimulation={onResetSimulation}
        showSimulationControls={showSimulationControls}
        onSelectFacilityId={onSelectFacilityId}
        onRetry={onRetry}
      />
    );
  }

  return (
    <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-[#234B6E] bg-white dark:bg-[#0D2134]">
      {/* Map Action Strip (Simulation & Route Comparison) */}
      {(showSimulationControls || roadblockSimulated) && (
        <div className="px-3.5 py-2 bg-[#F4F7FA] dark:bg-[#102A43] border-b border-slate-200 dark:border-[#234B6E] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {showSimulationControls && !roadblockSimulated && onSimulateRoadblock && (
              <button
                type="button"
                onClick={onSimulateRoadblock}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D94B4B] hover:bg-[#b93c3c] text-white text-xs font-bold transition-colors"
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                <span>{isHi ? 'सड़क अवरोध अभ्यास' : 'Simulate Roadblock'}</span>
              </button>
            )}
            {roadblockSimulated && onResetSimulation && (
              <button
                type="button"
                onClick={onResetSimulation}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#102A43] hover:bg-[#173B57] text-white text-xs font-bold transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{isHi ? 'अभ्यास रीसेट करें' : 'Reset Simulation'}</span>
              </button>
            )}
            {routeComparison && (
              <button
                type="button"
                onClick={() => setShowComparisonDrawer((v) => !v)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-xs font-semibold text-[#102A43] dark:text-white"
              >
                <Route className="w-3.5 h-3.5 text-[#087E8B]" />
                <span>
                  {showComparisonDrawer
                    ? isHi
                      ? 'मार्ग तुलना छिपाएँ'
                      : 'Hide Route Comparison'
                    : isHi
                      ? 'मार्ग तुलना देखें'
                      : 'View Route Comparison'}
                </span>
              </button>
            )}
          </div>
          {roadblockSimulated && (
            <span className="text-xs font-bold text-[#D94B4B]">
              {isHi ? 'अभ्यास — वास्तविक सड़क बंदी नहीं' : 'SIMULATION — NOT A REAL ROAD CLOSURE'}
            </span>
          )}
        </div>
      )}

      {showComparisonDrawer && routeComparison && (
        <div className="px-3.5 py-2.5 bg-[#E7F0F4]/70 dark:bg-[#173B57]/60 border-b border-slate-200 dark:border-[#234B6E] text-xs space-y-1.5">
          <div className="font-bold text-[#102A43] dark:text-white">
            {routeComparison.message}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div className="px-2.5 py-1.5 rounded-lg bg-white/80 dark:bg-[#0D2134] border border-[#D94B4B]/40">
              <span className="font-bold text-[#D94B4B]">{isHi ? 'अवरुद्ध मुख्य मार्ग: ' : 'Blocked Primary Corridor: '}</span>
              <span className="text-slate-700 dark:text-slate-200">
                {routeComparison.primaryLabel} ({isHi ? 'अनुमानित' : 'Est.'} {routeComparison.primaryKm} {isHi ? 'किमी' : 'km'} · {routeComparison.primaryMins} {isHi ? 'मिनट' : 'min'})
              </span>
            </div>
            <div className="px-2.5 py-1.5 rounded-lg bg-white/80 dark:bg-[#0D2134] border border-[#26966F]/40">
              <span className="font-bold text-[#26966F]">{isHi ? 'सुझाया गया वैकल्पिक मार्ग: ' : 'Alternate Suggested Route: '}</span>
              <span className="text-slate-700 dark:text-slate-200 tabular-nums">
                {routeComparison.alternateLabel}
                {routeComparison.alternateKm > 0
                  ? ` (${isHi ? 'अनुमानित' : 'Est.'} ${routeComparison.alternateKm} ${isHi ? 'किमी' : 'km'} · ${routeComparison.alternateMins} ${isHi ? 'मिनट' : 'min'})`
                  : ''}
              </span>
            </div>
          </div>
        </div>
      )}

      <div className="relative">
        <div className={`w-full min-h-[220px] ${heightClass}`}>
          <GoogleMap
            key={`${activeIncident?.id || 'india'}-${retrySeed}`}
            style={{ width: '100%', height: '100%' }}
            defaultCenter={center}
            defaultZoom={zoom}
            mapId="DEMO_MAP_ID"
            gestureHandling="greedy"
            streetViewControl={false}
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            onIdle={(ev) => {
              const b = ev.map.getBounds();
              const z = ev.map.getZoom();
              if (typeof z === 'number') setCurrentZoom(z);
              if (b) {
                const jsonBounds = b.toJSON();
                setViewportBounds(jsonBounds);
                onViewportBoundsChangeRef.current?.(jsonBounds);
              }
            }}
            onClick={(ev) => {
              if (pickCoordsMode && onPickCoords && ev.detail.latLng) {
                onPickCoords({
                  lat: Math.round(ev.detail.latLng.lat * 100000) / 100000,
                  lng: Math.round(ev.detail.latLng.lng * 100000) / 100000,
                });
              }
            }}
          >
            <MapResizeController />
            <MapCameraController
              zoomCommand={zoomCommand}
              fitCommand={fitCommand}
              fitPoints={fitPoints}
              focusTarget={focusTarget}
            />
            <RadiusCircleOverlay
              center={activeIncident ? { lat: activeIncident.lat, lng: activeIncident.lng } : null}
              radiusKm={activeIncident?.radiusKm || 25}
              visible={layers.incidentRadius}
            />
            <GeoJsonBoundaryOverlay
              geojson={districtBoundary?.geometryGeojson || null}
              visible={Boolean(layers.districtBoundary)}
            />

            {onDiscoveredPlacesChange && (
              <PlacesMedicalDiscoveryEffect
                incident={activeIncident}
                enabled={layers.discoveredPlaces}
                onDiscovered={onDiscoveredPlacesChange}
                onDiscoveryStatus={setDiscoveryNotice}
              />
            )}

            {/* Persisted Road Disruptions (Red Blocked / Orange Partial / Yellow Caution + Green Alternate Routes) */}
            {layers.roadDisruptions &&
              roadDisruptions.map((road) => {
                const isSelected = road.id === selectedRoadDisruptionId;
                const style = resolveRoadStyle(road, isSelected, isHi);
                const mid = road.pathCoords[Math.floor(road.pathCoords.length / 2)] || road.pathCoords[0];
                const openRoadPopup = () => {
                  onSelectRoadDisruption?.(road);
                  if (mid) {
                    setActivePopup({
                      title: road.roadName,
                      badge: `${road.isSimulated || road.incidentId?.startsWith('TRN-') ? (isHi ? 'डेमो / अभ्यास · ' : 'DEMO / SIMULATED · ') : ''}${style.severityLabel}`,
                      lat: mid.lat,
                      lng: mid.lng,
                      lines: [
                        road.fromLocation && road.toLocation
                          ? `${isHi ? 'मार्ग:' : 'Route:'} ${road.fromLocation} → ${road.toLocation}`
                          : `${isHi ? 'खंड:' : 'Segment:'} ${road.segmentLabel}`,
                        `${isHi ? 'अवरोध:' : 'Obstruction:'} ${translateRoadObstruction(language, road.obstructionType)} · ${translateRoadVerification(language, road.verificationStatus)}`,
                        ...(road.alternateRouteLabel
                          ? [`${isHi ? 'वैकल्पिक मार्ग:' : 'Alternate Route:'} ${road.alternateRouteLabel}`]
                          : []),
                        ...(road.notes ? [`${isHi ? 'नोट्स:' : 'Notes:'} ${road.notes}`] : []),
                        `${isHi ? 'स्रोत:' : 'Source:'} ${road.sourceName}`,
                      ],
                    });
                  }
                };
                const showAlternate =
                  road.alternatePathCoords &&
                  road.alternatePathCoords.length >= 2 &&
                  (isSelected || Boolean(road.isSimulated) || road.incidentId?.startsWith('TRN-'));
                return (
                  <React.Fragment key={`road-${road.id}`}>
                    <PolylineOverlay
                      path={road.pathCoords}
                      strokeColor={style.strokeColor}
                      strokeWeight={isSelected ? 7 : 5}
                      strokeOpacity={isSelected ? 0.98 : 0.85}
                      dashed={style.dashed}
                      onClick={openRoadPopup}
                    />
                    {showAlternate && (
                      <PolylineOverlay
                        path={road.alternatePathCoords!}
                        strokeColor="#26966F"
                        strokeWeight={isSelected ? 6 : 4}
                        strokeOpacity={0.92}
                        dashed={false}
                        onClick={openRoadPopup}
                      />
                    )}
                    {mid && isValidIndiaCoordinate(mid.lat, mid.lng) && (
                      <AdvancedMarker
                        position={mid}
                        title={`${road.roadName} (${style.severityLabel})`}
                        onClick={openRoadPopup}
                      >
                        <Pin
                          background={style.markerBg}
                          borderColor={isSelected ? '#102A43' : '#FFFFFF'}
                          glyphColor="#FFFFFF"
                          glyphText={style.severityKey === 'partial' ? '!' : style.severityKey === 'caution' ? '?' : 'X'}
                          scale={isSelected ? 1.15 : 0.9}
                        />
                      </AdvancedMarker>
                    )}
                  </React.Fragment>
                );
              })}

            {/* Primary Simulation / Transfer Route Polyline */}
            {primaryPath.length >= 2 && (
              <PolylineOverlay
                path={primaryPath}
                strokeColor={roadblockSimulated ? '#D94B4B' : '#087E8B'}
                strokeWeight={5}
                strokeOpacity={roadblockSimulated ? 0.85 : 0.9}
                dashed={roadblockSimulated}
              />
            )}

            {/* Alternate Suggested Route Polyline */}
            {roadblockSimulated && alternatePath.length >= 2 && (
              <PolylineOverlay
                path={alternatePath}
                strokeColor="#26966F"
                strokeWeight={6}
                strokeOpacity={0.95}
              />
            )}

            {/* Simulated Roadblock Marker */}
            {simMidpoint && (
              <AdvancedMarker
                position={simMidpoint}
                title={isHi ? 'अभ्यास — वास्तविक सड़क बंदी नहीं' : 'SIMULATION — NOT A REAL ROAD CLOSURE'}
                onClick={() =>
                  setActivePopup({
                    title: isHi ? 'अभ्यास मार्ग अवरोध' : 'Simulated Corridor Blockage',
                    badge: isHi ? 'अभ्यास — वास्तविक सड़क बंदी नहीं' : 'SIMULATION — NOT A REAL ROAD CLOSURE',
                    lat: simMidpoint.lat,
                    lng: simMidpoint.lng,
                    lines: [
                      isHi
                        ? 'प्रशिक्षण अभ्यास द्वारा जलभराव / अवरुद्ध मार्ग जोड़ा गया।'
                        : 'Waterlogged / blocked corridor injected by training drill.',
                      routeComparison?.message ||
                        (isHi ? 'वैकल्पिक अस्पताल मार्ग का मूल्यांकन किया गया।' : 'Alternative hospital route evaluated.'),
                    ],
                  })
                }
              >
                <Pin background="#991B1B" borderColor="#FFFFFF" glyphColor="#FFFFFF" glyphText="X" scale={1.15} />
              </AdvancedMarker>
            )}

            {/* Active Incident Center Marker */}
            {activeIncident && layers.incidentRadius && (
              <AdvancedMarker
                position={{ lat: activeIncident.lat, lng: activeIncident.lng }}
                draggable={Boolean(onMoveIncidentPin)}
                title={`${isHi ? 'आपदा केंद्र:' : 'Incident:'} ${activeIncident.locationName}`}
                onDragEnd={(e) => {
                  if (onMoveIncidentPin && e.latLng) {
                    onMoveIncidentPin({
                      lat: Math.round(e.latLng.lat() * 100000) / 100000,
                      lng: Math.round(e.latLng.lng() * 100000) / 100000,
                    });
                  }
                }}
                onClick={() =>
                  setActivePopup({
                    title: `${activeIncident.locationName} (${activeIncident.disasterType})`,
                    badge: activeIncident.isTraining
                      ? isHi
                        ? 'अभ्यास'
                        : 'SIMULATION'
                      : isHi
                        ? 'सक्रिय आपदा'
                        : 'ACTIVE INCIDENT',
                    lat: activeIncident.lat,
                    lng: activeIncident.lng,
                    lines: [
                      `${activeIncident.districtName}, ${activeIncident.stateName}`,
                      isHi
                        ? `मूल्यांकन दायरा: ${formatLocalizedNumber(activeIncident.radiusKm, language)} किमी`
                        : `Assessment radius: ${activeIncident.radiusKm} km`,
                    ],
                  })
                }
              >
                <Pin background="#102A43" borderColor="#FFFFFF" glyphColor="#12A6A0" scale={1.2} />
              </AdvancedMarker>
            )}

            {/* NDMA SACHET CAP Alerts */}
            {layers.sachetAlerts &&
              sachetAlerts
                .filter((a) => a.lat !== null && a.lng !== null)
                .map((a) => {
                  const normalized = getEnglishAlertSummary(a, language);
                  return (
                    <AdvancedMarker
                      key={`sac-${a.identifier}`}
                      position={{ lat: a.lat!, lng: a.lng! }}
                      title={`SACHET: ${normalized.disasterType} — ${normalized.areaDescription}`}
                      onClick={() =>
                        setActivePopup({
                          title: `${normalized.disasterType} (${a.severity})`,
                          badge: 'NDMA SACHET CAP',
                          lat: a.lat!,
                          lng: a.lng!,
                          lines: [
                            `${isHi ? 'क्षेत्र:' : 'Area:'} ${normalized.areaDescription}`,
                            `${isHi ? 'जारीकर्ता एजेंसी:' : 'Issuing Agency:'} ${normalized.alertSource}`,
                            normalized.summary,
                            `${isHi ? 'मान्य:' : 'Valid:'} ${formatTimestamp(a.effectiveStartTime, language)} -> ${formatTimestamp(a.effectiveEndTime, language)}`,
                          ],
                          sourceUrl: a.sourceUrl && a.sourceUrl.startsWith('https://') ? a.sourceUrl : null,
                          sourceLinkLabel: isHi ? 'आधिकारिक CAP बुलेटिन देखें' : 'View Official CAP Bulletin',
                        })
                      }
                    >
                    <Pin
                      background={a.severityColor === 'red' ? '#D94B4B' : '#F28C38'}
                      borderColor="#FFFFFF"
                      glyphColor="#FFFFFF"
                    />
                  </AdvancedMarker>
                  );
                })}

            {/* Clustered Server Viewport Directory Pins (Hospital / PHC-CHC / Blood-Pharmacy / ESRI) */}
            {layers.operationalFacilities && clusteredViewportPoints.length > 0 && (
              <DirectoryClusterLayer
                points={clusteredViewportPoints}
                zoom={currentZoom}
                bounds={viewportBounds}
                selectedFacilityId={selectedFacilityId}
                onSelectPoint={(vp) => {
                  onSelectFacilityId?.(vp.id);
                  void handleComputeRoute(vp.lat, vp.lng, vp.name);
                  setActivePopup({
                    title: vp.name,
                    badge: vp.hasCapacityReport
                      ? isHi
                        ? `स्नैपशॉट क्षमता (${vp.capacityReportDate || '2026-11-26'}) · लाइव नहीं`
                        : `SNAPSHOT CAPACITY (${vp.capacityReportDate || '2026-11-26'}) · NOT LIVE`
                      : `${vp.sourceLabel.toUpperCase()} · ${isHi ? 'क्षमता दर्ज नहीं' : 'CAPACITY NOT REPORTED'}`,
                    lat: vp.lat,
                    lng: vp.lng,
                    lines: [
                      `${vp.facilityType} · ${vp.districtName}, ${vp.stateName}`,
                      vp.address || '',
                      vp.phone ? `${isHi ? 'फ़ोन:' : 'Phone:'} ${vp.phone}` : '',
                      vp.hasCapacityReport && vp.totalBedsReported !== null
                        ? `${isHi ? 'स्नैपशॉट कुल बेड:' : 'Snapshot Total Beds:'} ${formatLocalizedNumber(vp.totalBedsReported, language)}${
                            vp.vacantBedsReported !== null
                              ? ` · ${isHi ? 'रिक्त (रिपोर्ट अनुसार):' : 'Vacant (at report):'} ${formatLocalizedNumber(vp.vacantBedsReported, language)}`
                              : ''
                          }`
                        : isHi
                          ? 'स्रोत द्वारा अस्पताल क्षमता डेटा दर्ज नहीं किया गया है।'
                          : 'Hospital capacity data not reported by source.',
                    ],
                    sourceUrl: vp.sourceUrl && vp.sourceUrl.startsWith('https://') ? vp.sourceUrl : null,
                    directionsUrl: activeIncident
                      ? `https://www.google.com/maps/dir/?api=1&origin=${activeIncident.lat},${activeIncident.lng}&destination=${vp.lat},${vp.lng}&travelmode=driving`
                      : `https://www.google.com/maps/dir/?api=1&destination=${vp.lat},${vp.lng}&travelmode=driving`,
                  });
                }}
              />
            )}

            {/* Operational Hospitals / Facilities (Strict GREEN / YELLOW / RED / GREY) */}
            {layers.operationalFacilities &&
              validFacilities
                .filter((fac) => !viewportFacilities || !fac.id.startsWith('supabase-'))
                .map((fac) => {
                const isSelected = fac.id === selectedFacilityId;
                const bg = getFacilityPinColor(fac);
                const trust = getFacilityTrustPresentation(fac, language);
                return (
                  <AdvancedMarker
                    key={`fac-${fac.id}`}
                    position={{ lat: fac.lat, lng: fac.lng }}
                    title={`${fac.name} (${trust.shortSummaryLabel})`}
                    onClick={() => {
                      onSelectFacilityId?.(fac.id);
                      void handleComputeRoute(fac.lat, fac.lng, fac.name);
                      const isFacTraining = Boolean(activeIncident?.isTraining && fac.incidentId?.startsWith('TRN-'));
                      setActivePopup({
                        title: fac.name,
                        badge: `${isFacTraining ? (isHi ? 'अभ्यास · ' : 'SIMULATION · ') : ''}${trust.shortSummaryLabel}`,
                        lat: fac.lat,
                        lng: fac.lng,
                        lines: [
                          `${fac.facilityType} · ${fac.districtName}, ${fac.stateName}`,
                          trust.readinessLabel,
                          `${isHi ? 'स्थिति:' : 'Status:'} ${translateOperationalStatus(language, fac.operationalStatus)}`,
                          `${isHi ? 'ऑक्सीजन:' : 'Oxygen:'} ${translateAvailability(language, fac.oxygenStatus)} (${
                            fac.oxygenAvailableHours !== null ? `${formatLocalizedNumber(fac.oxygenAvailableHours, language)}h` : isHi ? 'दर्ज नहीं' : 'Not Reported'
                          })`,
                          `${isHi ? 'डायलिसिस:' : 'Dialysis:'} ${translateAvailability(language, fac.dialysisStatus)} (${
                            fac.dialysisStations ?? (isHi ? 'दर्ज नहीं' : 'Not Reported')
                          } ${isHi ? 'स्टेशन' : 'stations'})`,
                          `${isHi ? 'उपलब्ध ICU:' : 'ICU avail:'} ${
                            fac.icuBedsAvailable !== null ? formatLocalizedNumber(fac.icuBedsAvailable, language) : isHi ? 'दर्ज नहीं' : 'Not Reported'
                          } | ${isHi ? 'पावर:' : 'Power:'} ${
                            fac.backupPowerHours !== null ? `${formatLocalizedNumber(fac.backupPowerHours, language)}h` : isHi ? 'दर्ज नहीं' : 'Not Reported'
                          }`,
                          ...(fac.directoryTotalBeds != null
                            ? [`${isHi ? 'निर्देशिका संदर्भ बेड (लाइव नहीं):' : 'Directory Ref Beds (Not live):'} ${formatLocalizedNumber(fac.directoryTotalBeds, language)}`]
                            : []),
                        ],
                        directionsUrl: activeIncident
                          ? `https://www.google.com/maps/dir/?api=1&origin=${activeIncident.lat},${activeIncident.lng}&destination=${fac.lat},${fac.lng}&travelmode=driving`
                          : `https://www.google.com/maps/dir/?api=1&destination=${fac.lat},${fac.lng}&travelmode=driving`,
                      });
                    }}
                  >
                    <HospitalSvgMarker color={bg} selected={isSelected} label={isSelected ? fac.name : undefined} />
                  </AdvancedMarker>
                );
              })}

            {/* Historical CWC Stations (Archive Context Only — NOT Live Flood Warnings) */}
            {layers.cwcStations &&
              validCwcStations.map((st) => (
                <AdvancedMarker
                  key={`cwc-${st.station}-${st.district}`}
                  position={{ lat: st.latitude!, lng: st.longitude! }}
                  title={`${isHi ? 'ऐतिहासिक CWC केंद्र:' : 'Historical CWC Station:'} ${st.station} (${st.district})`}
                  onClick={() =>
                    setActivePopup({
                      title: `${isHi ? 'CWC केंद्र:' : 'CWC Station:'} ${st.station}`,
                      badge: isHi
                        ? 'ऐतिहासिक CWC अभिलेख — लाइव चेतावनी नहीं'
                        : 'HISTORICAL CWC ARCHIVE — NOT LIVE WARNING',
                      lat: st.latitude!,
                      lng: st.longitude!,
                      lines: [
                        `${st.district}, ${st.state}${st.river ? ` · ${isHi ? 'नदी:' : 'River:'} ${st.river}` : ''}`,
                        st.basin ? `${isHi ? 'बेसिन:' : 'Basin:'} ${st.basin}` : '',
                        `${isHi ? 'नवीनतम अभिलेख अवलोकन:' : 'Latest Archive Obs:'} ${
                          st.latestObservedAt ? formatTimestamp(st.latestObservedAt, language) : isHi ? 'दर्ज नहीं' : 'Not reported'
                        }`,
                        st.latestWaterLevelM !== null ? `${isHi ? 'नदी जलस्तर:' : 'River Water Level:'} ${st.latestWaterLevelM} m` : '',
                        st.latestRainfallMm !== null ? `${isHi ? 'वर्षा:' : 'Rainfall:'} ${st.latestRainfallMm} mm` : '',
                        `${isHi ? 'नमूना अवलोकन:' : 'Sample observations:'} ${formatLocalizedNumber(st.observationCountInSample, language)}`,
                      ],
                    })
                  }
                >
                  <Pin background="#0284C7" borderColor="#FFFFFF" glyphColor="#FFFFFF" glyphText="W" scale={0.85} />
                </AdvancedMarker>
              ))}

            {/* Historical Flood Events (Past Documented Events — NOT Active Advisories) */}
            {layers.historicalFloods &&
              validFloodEvents.map((ev) => (
                <AdvancedMarker
                  key={`hflood-${ev.uei}`}
                  position={{ lat: ev.latitude!, lng: ev.longitude! }}
                  title={`${isHi ? 'ऐतिहासिक बाढ़:' : 'Historical Flood:'} ${ev.location || ev.districts || ev.state || ev.uei}`}
                  onClick={() =>
                    setActivePopup({
                      title: ev.location || ev.districts || `${isHi ? 'ऐतिहासिक बाढ़' : 'Historical Flood'} ${ev.uei}`,
                      badge: isHi
                        ? 'ऐतिहासिक बाढ़ घटना — सक्रिय चेतावनी नहीं'
                        : 'HISTORICAL FLOOD EVENT — NOT ACTIVE ADVISORY',
                      lat: ev.latitude!,
                      lng: ev.longitude!,
                      lines: [
                        `${ev.districts || (isHi ? 'जिला दर्ज नहीं' : 'District not recorded')}, ${ev.state || (isHi ? 'भारत' : 'India')}`,
                        `${isHi ? 'तिथियाँ:' : 'Dates:'} ${ev.startDate || (isHi ? 'अज्ञात' : 'Unknown')} -> ${ev.endDate || (isHi ? 'अज्ञात' : 'Unknown')}${
                          ev.durationDays !== null ? ` (${ev.durationDays}${isHi ? ' दिन' : 'd'})` : ''
                        }`,
                        ev.mainCause ? `${isHi ? 'कारण:' : 'Cause:'} ${ev.mainCause}` : '',
                        ev.severity ? `${isHi ? 'दर्ज गंभीरता:' : 'Recorded Severity:'} ${ev.severity}` : '',
                        ev.humanFatality !== null || ev.humanDisplaced !== null
                          ? `${isHi ? 'प्रभाव:' : 'Impact:'} ${isHi ? 'जनहानि' : 'Fatalities'} ${
                              ev.humanFatality ?? (isHi ? 'दर्ज नहीं' : 'Not reported')
                            } · ${isHi ? 'विस्थापित' : 'Displaced'} ${ev.humanDisplaced ?? (isHi ? 'दर्ज नहीं' : 'Not reported')}`
                          : '',
                      ],
                    })
                  }
                >
                  <Pin background="#6366F1" borderColor="#FFFFFF" glyphColor="#FFFFFF" glyphText="F" scale={0.85} />
                </AdvancedMarker>
              ))}

            {/* Live External Hazards (USGS Earthquakes & NASA EONET Natural Events) */}
            {layers.liveHazards &&
              validExternalHazards.map((hz) => {
                const isEq = hz.sourceCode.includes('USGS') || hz.hazardType.toLowerCase().includes('earth');
                return (
                  <AdvancedMarker
                    key={`ext-haz-${hz.id}`}
                    position={{ lat: hz.lat!, lng: hz.lng! }}
                    title={`${hz.sourceCode}: ${hz.title}`}
                    onClick={() =>
                      setActivePopup({
                        title: hz.title,
                        badge: `${isHi ? 'लाइव आधिकारिक आपदा' : 'LIVE OFFICIAL HAZARD'} · ${hz.sourceLabel}`,
                        lat: hz.lat!,
                        lng: hz.lng!,
                        lines: [
                          `${isHi ? 'आपदा:' : 'Hazard:'} ${hz.hazardType}${hz.magnitude !== null ? ` · M${hz.magnitude}` : ''} · ${isHi ? 'गंभीरता:' : 'Severity:'} ${hz.severity}`,
                          `${isHi ? 'स्थान:' : 'Location:'} ${hz.location || (isHi ? 'भारत क्षेत्र' : 'India Bounding Box')}`,
                          hz.description || '',
                          `${isHi ? 'देखा गया:' : 'Observed:'} ${formatTimestamp(hz.observedAt, language)}`,
                        ],
                        sourceUrl: hz.sourceUrl && hz.sourceUrl.startsWith('https://') ? hz.sourceUrl : null,
                        sourceLinkLabel: isHi ? 'आधिकारिक आपदा स्रोत देखें' : 'View Official Hazard Source',
                      })
                    }
                  >
                    <Pin
                      background={isEq ? '#DC2626' : '#EA580C'}
                      borderColor="#FFFFFF"
                      glyphColor="#FFFFFF"
                      glyphText={isEq ? 'EQ' : 'HAZ'}
                      scale={0.9}
                    />
                  </AdvancedMarker>
                );
              })}

            {/* ESRI India Geocoded Health Facility Points (rendered standalone only when viewport clustering is inactive) */}
            {layers.externalFacilities &&
              (!viewportFacilities || viewportFacilities.length === 0) &&
              validExternalFacilities.map((ef) => {
                const extId = `esri-${ef.sourceCode}-${ef.externalId}`;
                const isSelected = extId === selectedFacilityId;
                return (
                  <AdvancedMarker
                    key={extId}
                    position={{ lat: ef.latitude!, lng: ef.longitude! }}
                    title={`${ef.facilityName} (${isHi ? 'ESRI भू-कोडित — क्षमता दर्ज नहीं' : 'ESRI Geocoded — Capacity Not Reported'})`}
                    onClick={() => {
                      onSelectFacilityId?.(extId);
                      setActivePopup({
                        title: ef.facilityName,
                        badge: isHi
                          ? 'ESRI इंडिया भू-निर्देशिका · क्षमता दर्ज नहीं'
                          : 'ESRI INDIA GEOCODED DIRECTORY · CAPACITY NOT REPORTED',
                        lat: ef.latitude!,
                        lng: ef.longitude!,
                        lines: [
                          `${ef.facilityType || (isHi ? 'स्वास्थ्य केंद्र' : 'Health Facility')} · ${ef.district}, ${ef.state}`,
                          ef.address
                            ? `${isHi ? 'पता:' : 'Address:'} ${ef.address}`
                            : ef.locality
                              ? `${isHi ? 'क्षेत्र:' : 'Locality:'} ${ef.locality}`
                              : '',
                          ef.pincode ? `${isHi ? 'पिनकोड:' : 'Pincode:'} ${ef.pincode}` : '',
                          isHi
                            ? 'परिचालन ICU/ऑक्सीजन/बेड तैयारी: दर्ज नहीं (केवल भू-संदर्भ बिंदु)।'
                            : 'Operational ICU/oxygen/bed readiness: NOT REPORTED (geocoded reference point only).',
                        ],
                        sourceUrl: ef.sourceUrl && ef.sourceUrl.startsWith('https://') ? ef.sourceUrl : null,
                        sourceLinkLabel: isHi ? 'ESRI स्रोत संदर्भ' : 'ESRI Source Reference',
                        directionsUrl: activeIncident
                          ? `https://www.google.com/maps/dir/?api=1&origin=${activeIncident.lat},${activeIncident.lng}&destination=${ef.latitude},${ef.longitude}&travelmode=driving`
                          : `https://www.google.com/maps/dir/?api=1&destination=${ef.latitude},${ef.longitude}&travelmode=driving`,
                      });
                    }}
                  >
                    <Pin
                      background={isSelected ? '#F28C38' : '#475569'}
                      borderColor={isSelected ? '#102A43' : '#FFFFFF'}
                      glyphColor="#FFFFFF"
                      glyphText="E"
                      scale={isSelected ? 1.15 : 0.85}
                    />
                  </AdvancedMarker>
                );
              })}

            {/* Ephemeral Google Places Medical Discovery — ALWAYS GREY (Capacity Unknown) */}
            {layers.discoveredPlaces &&
              validPlaces.map((pl) => {
                const isSelected = pl.placeId === selectedFacilityId;
                return (
                  <AdvancedMarker
                    key={`pl-${pl.placeId}`}
                    position={{ lat: pl.lat, lng: pl.lng }}
                    title={`${pl.name} (${isHi ? 'Google Places — अज्ञात क्षमता' : 'Google Places — Unknown capacity'})`}
                    onClick={() => {
                      onSelectPlace?.(pl);
                      void handleComputeRoute(pl.lat, pl.lng, pl.name);
                      setActivePopup({
                        title: pl.name,
                        badge: isHi
                          ? 'GOOGLE PLACES · क्षमता दर्ज नहीं'
                          : 'GOOGLE PLACES · CAPACITY NOT REPORTED',
                        lat: pl.lat,
                        lng: pl.lng,
                        lines: [
                          pl.address,
                          pl.phoneNumber ? `${isHi ? 'फ़ोन:' : 'Phone:'} ${pl.phoneNumber}` : isHi ? 'फ़ोन सूचीबद्ध नहीं' : 'Phone not listed',
                          pl.distanceKm !== null
                            ? isHi
                              ? `आपदा से ${pl.distanceKm} किमी`
                              : `${pl.distanceKm} km from incident`
                            : '',
                          isHi
                            ? 'SURAKSHA अस्पताल स्टाफ द्वारा पुष्टि तक परिचालन ICU/ऑक्सीजन/डायलिसिस क्षमता दर्ज नहीं।'
                            : 'Operational ICU/oxygen/dialysis capacity NOT REPORTED until confirmed by SURAKSHA hospital staff.',
                        ],
                        directionsUrl:
                          pl.googleMapsUri ||
                          (activeIncident
                            ? `https://www.google.com/maps/dir/?api=1&origin=${activeIncident.lat},${activeIncident.lng}&destination=${pl.lat},${pl.lng}&travelmode=driving`
                            : `https://www.google.com/maps/dir/?api=1&destination=${pl.lat},${pl.lng}&travelmode=driving`),
                      });
                    }}
                  >
                    <Pin
                      background={isSelected ? '#F28C38' : '#64748B'}
                      borderColor={isSelected ? '#102A43' : '#FFFFFF'}
                      glyphColor="#FFFFFF"
                      scale={isSelected ? 1.2 : 0.85}
                    />
                  </AdvancedMarker>
                );
              })}

            {/* RescueTrack Requests */}
            {layers.rescueRequests &&
              rescueRequests
                .filter((r) => r.lat !== null && r.lng !== null)
                .map((req) => (
                  <AdvancedMarker
                    key={`req-${req.id}`}
                    position={{ lat: req.lat!, lng: req.lng! }}
                    title={`${req.referenceCode} (${translateRescueCategory(language, req.category)})`}
                    onClick={() => {
                      onSelectRequest?.(req);
                      setActivePopup({
                        title: `${req.referenceCode} · ${translateRescueCategory(language, req.category)}`,
                        badge: translateUrgency(language, req.urgency),
                        lat: req.lat!,
                        lng: req.lng!,
                        lines: [
                          `${isHi ? 'क्षेत्र:' : 'Zone:'} ${req.zoneName}, ${req.district}`,
                          `${isHi ? 'लोग:' : 'People:'} ${formatLocalizedNumber(req.peopleCount, language)} | ${isHi ? 'स्थिति:' : 'Status:'} ${translateRescueStatus(language, req.status)}`,
                          `${isHi ? 'अद्यतन:' : 'Updated:'} ${formatTimestamp(req.updatedAt, language)}`,
                        ],
                        directionsUrl: `https://www.google.com/maps/dir/?api=1&destination=${req.lat},${req.lng}&travelmode=driving`,
                      });
                    }}
                  >
                    <Pin
                      background={req.urgency === 'critical' ? '#D94B4B' : '#F28C38'}
                      borderColor="#102A43"
                      glyphColor="#FFFFFF"
                      glyphText="!"
                    />
                  </AdvancedMarker>
                ))}

            {/* Ambulance, Rescue Team & Oxygen Units */}
            {layers.rescueUnits &&
              (role !== 'citizen' || activeIncident?.isTraining) &&
              validUnits.map((u) => {
                const isAmbulance = u.resourceCategory === 'ambulance' || u.unitType === '108 Ambulance';
                const isOxygen = u.resourceCategory === 'oxygen_unit' || u.unitType === 'Oxygen Logistics';
                const isSelected = u.id === selectedUnitId;
                const statusColor = getUnitStatusColor(u);
                const ageMins = u.lastLocationAt ? (Date.now() - Date.parse(u.lastLocationAt)) / 60000 : 999;
                const isUnitTraining = Boolean(activeIncident?.isTraining && u.incidentId?.startsWith('TRN-'));
                const gpsLabel = isUnitTraining
                  ? isHi
                    ? 'अभ्यास इकाई'
                    : 'SIMULATION UNIT'
                  : ageMins > 30
                    ? isHi
                      ? 'GPS पुराना (>30 मि.)'
                      : 'GPS STALE (>30m)'
                    : isHi
                      ? 'लाइव रिस्पॉन्डर GPS'
                      : 'LIVE RESPONDER GPS';
                return (
                  <AdvancedMarker
                    key={`unit-${u.id}`}
                    position={{ lat: u.lastLat!, lng: u.lastLng! }}
                    title={`${u.callSign} (${u.unitType})`}
                    onClick={() => {
                      onSelectUnit?.(u);
                      setActivePopup({
                        title: `${u.callSign} (${u.unitType})`,
                        badge: gpsLabel,
                        lat: u.lastLat!,
                        lng: u.lastLng!,
                        lines: [
                          `${isHi ? 'स्थिति:' : 'Status:'} ${translateRescueUnitStatus(language, u.status)}`,
                          `${isHi ? 'आधार जिला:' : 'Base District:'} ${u.baseDistrict}`,
                          u.oxygenUnitStatus ? `${isHi ? 'ऑक्सीजन लोड:' : 'Oxygen Load:'} ${u.oxygenUnitStatus}` : '',
                          `${isHi ? 'अंतिम अपडेट:' : 'Last Update:'} ${
                            u.lastLocationAt ? formatTimestamp(u.lastLocationAt, language) : isHi ? 'लाइव ट्रैकिंग अनुपलब्ध' : 'Live tracking unavailable'
                          }`,
                        ],
                      });
                    }}
                  >
                    {isAmbulance ? (
                      <AmbulanceSvgMarker
                        color={statusColor}
                        selected={isSelected}
                        label={u.callSign}
                      />
                    ) : isOxygen || u.unitType.toLowerCase().includes('courier') || u.unitType.toLowerCase().includes('cold') ? (
                      <OtherResourceSvgMarker
                        color={statusColor}
                        selected={isSelected}
                        badgeText={isOxygen ? `O₂ · ${u.callSign}` : u.callSign}
                      />
                    ) : (
                      <RescueTeamSvgMarker
                        color={statusColor}
                        selected={isSelected}
                        badgeText={u.callSign}
                      />
                    )}
                  </AdvancedMarker>
                );
              })}

            {/* Manual Picked Pin */}
            {pickedCoords && (
              <AdvancedMarker position={pickedCoords} title={isHi ? 'चयनित निर्देशांक पिन' : 'Selected Coordinate Pin'}>
                <Pin background="#12A6A0" borderColor="#102A43" glyphColor="#FFFFFF" />
              </AdvancedMarker>
            )}

            {/* Device GPS Pin */}
            {userPin && (
              <AdvancedMarker position={userPin} title={isHi ? 'आपका डिवाइस स्थान' : 'Your Device Location'}>
                <Pin background="#2563EB" borderColor="#FFFFFF" glyphColor="#FFFFFF" scale={0.95} />
              </AdvancedMarker>
            )}

            {activePopup && (
              <InfoWindow
                position={{ lat: activePopup.lat, lng: activePopup.lng }}
                onCloseClick={() => setActivePopup(null)}
                maxWidth={300}
              >
                <div className="p-1 text-[#102A43] space-y-1.5">
                  <div className="text-xs font-bold uppercase tracking-wider text-[#087E8B]">
                    {activePopup.badge}
                  </div>
                  <div className="text-sm font-bold leading-snug">{activePopup.title}</div>
                  {activePopup.lines.map((line, i) =>
                    line ? (
                      <div key={i} className="text-xs text-slate-600 leading-snug">
                        {line}
                      </div>
                    ) : null
                  )}
                  {activePopup.sourceUrl && (
                    <div className="pt-1 border-t border-slate-200">
                      <a
                        href={activePopup.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-bold text-[#087E8B] hover:underline"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>{activePopup.sourceLinkLabel || (isHi ? 'आधिकारिक स्रोत लिंक' : 'Official Source Link')}</span>
                      </a>
                    </div>
                  )}
                  {activePopup.directionsUrl && (
                    <div className="pt-1.5 border-t border-slate-200 space-y-1">
                      <a
                        href={activePopup.directionsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-bold text-[#087E8B] hover:underline"
                      >
                        <Navigation className="w-3.5 h-3.5" />
                        <span>{isHi ? 'Google Maps दिशा-निर्देश खोलें' : 'Open Google Maps Directions'}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      <div className="text-xs text-slate-500">
                        {isHi
                          ? 'रवानगी से पहले स्थानीय DDMA 1070 से बाढ़/भूस्खलन मार्ग की पुष्टि करें।'
                          : 'Verify flood/landslide clearance with local DDMA 1070 before dispatch.'}
                      </div>
                    </div>
                  )}
                </div>
              </InfoWindow>
            )}
          </GoogleMap>
        </div>

        {/* Top-Left Zoom & Fit Controls */}
        <div className="absolute top-3 left-3 z-20 flex items-center gap-1.5">
          <div className="inline-flex items-center rounded-lg bg-white/95 dark:bg-[#102A43]/95 border border-slate-300 dark:border-[#234B6E] shadow-sm overflow-hidden">
            <button
              type="button"
              onClick={() => setZoomCommand((z) => ({ seq: z.seq + 1, delta: 1 }))}
              aria-label={isHi ? 'मानचित्र बड़ा करें' : 'Zoom in map'}
              title={isHi ? 'ज़ूम इन' : 'Zoom in'}
              className="p-2 text-[#102A43] dark:text-white hover:bg-[#F4F7FA] dark:hover:bg-[#173B57] border-r border-slate-200 dark:border-[#234B6E]"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoomCommand((z) => ({ seq: z.seq + 1, delta: -1 }))}
              aria-label={isHi ? 'मानचित्र छोटा करें' : 'Zoom out map'}
              title={isHi ? 'ज़ूम आउट' : 'Zoom out'}
              className="p-2 text-[#102A43] dark:text-white hover:bg-[#F4F7FA] dark:hover:bg-[#173B57] border-r border-slate-200 dark:border-[#234B6E]"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setFitCommand((c) => c + 1)}
              aria-label={isHi ? 'सभी परिणाम मानचित्र में दिखाएँ' : 'Fit map to results'}
              title={isHi ? 'परिणाम फिट करें' : 'Fit to results'}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#102A43] dark:text-white hover:bg-[#F4F7FA] dark:hover:bg-[#173B57]"
            >
              <Maximize2 className="w-3.5 h-3.5 text-[#087E8B]" />
              <span className="hidden sm:inline">{isHi ? 'परिणाम फिट करें' : 'Fit Results'}</span>
            </button>
          </div>
        </div>

        {/* Top-Right Controls */}
        <div className="absolute top-3 right-3 z-20 flex flex-col items-end gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleLocateDevice}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/95 dark:bg-[#102A43]/95 text-[#102A43] dark:text-white border border-slate-300 dark:border-[#234B6E] shadow-sm hover:border-[#087E8B]"
            >
              <LocateFixed className="w-3.5 h-3.5 text-[#087E8B]" />
              <span className="hidden sm:inline">{isHi ? 'डिवाइस GPS' : 'Device GPS'}</span>
            </button>
            <button
              type="button"
              onClick={() => setLayerPanelOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/95 dark:bg-[#102A43]/95 text-[#102A43] dark:text-white border border-slate-300 dark:border-[#234B6E] shadow-sm hover:border-[#087E8B]"
            >
              <Layers className="w-3.5 h-3.5 text-[#087E8B]" />
              <span>{isHi ? 'परतें' : 'Layers'}</span>
            </button>
          </div>

          {layerPanelOpen && (
            <div className="w-64 p-3 rounded-xl bg-white/98 dark:bg-[#102A43]/98 border border-slate-200 dark:border-[#234B6E] shadow-lg space-y-1.5">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 pb-1 border-b border-slate-200 dark:border-[#234B6E]">
                {isHi ? 'मानचित्र परतें' : 'Map Layers'}
              </p>
              {layerOptions.map((opt) => (
                <label
                  key={opt.key}
                  className="flex items-center gap-2 text-xs text-[#102A43] dark:text-slate-200 cursor-pointer py-0.5"
                >
                  <input
                    type="checkbox"
                    checked={layers[opt.key]}
                    onChange={() => toggleLayer(opt.key)}
                    className="rounded border-slate-300 text-[#087E8B] focus:ring-[#087E8B]"
                  />
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: opt.color }} />
                  <span className="truncate">{opt.label}</span>
                </label>
              ))}
            </div>
          )}
        </div>

        {pickCoordsMode && (
          <div className="absolute bottom-3 left-3 z-20 px-3 py-1.5 rounded-lg bg-[#102A43]/92 text-white text-xs font-medium flex items-center gap-1.5 shadow-md">
            <Crosshair className="w-3.5 h-3.5 text-[#12A6A0]" />
            <span>
              {isHi ? 'सटीक स्थान चुनने के लिए मानचित्र पर कहीं भी क्लिक करें' : 'Click anywhere on map to pin exact coordinates'}
            </span>
          </div>
        )}

        {geoError && (
          <div className="absolute bottom-3 right-3 z-20 px-3 py-1.5 rounded-lg bg-[#D94B4B] text-white text-xs font-medium shadow-md">
            {geoError}
          </div>
        )}
      </div>

      {/* Visible 8-Item Map Legend */}
      <div className="px-3.5 py-2.5 bg-[#F4F7FA] dark:bg-[#102A43] border-t border-slate-200 dark:border-[#234B6E] space-y-1.5 text-xs text-slate-700 dark:text-slate-200">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#26966F]" />
            <span>{isHi ? 'अस्पताल' : 'Hospitals'}</span>
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#475569]" />
            <span>{isHi ? 'स्वास्थ्य केंद्र' : 'Health facilities'}</span>
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#0284C7]" />
            <span>{isHi ? 'CWC केंद्र' : 'CWC stations'}</span>
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#6366F1]" />
            <span>{isHi ? 'बाढ़-प्रभावित क्षेत्र' : 'Flood-affected areas'}</span>
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <span className="w-4 h-1 rounded-full bg-[#D94B4B]" />
            <span>{isHi ? 'पुष्ट अवरुद्ध' : 'Confirmed Blocked'}</span>
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <span className="w-4 h-1 rounded-full bg-[#F28C38]" />
            <span>{isHi ? 'आंशिक खुला' : 'Partially Open'}</span>
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <span className="w-4 h-1 rounded-full bg-[#EAB308]" />
            <span>{isHi ? 'सावधानी / असत्यापित' : 'Caution / Unverified'}</span>
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <span className="w-4 h-1 rounded-full bg-[#26966F]" />
            <span>{isHi ? 'सत्यापित वैकल्पिक मार्ग' : 'Verified Safe Route'}</span>
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <span className="w-4 h-1 rounded-full bg-[#64748B]" />
            <span>{isHi ? 'साफ़ / खुला' : 'Cleared / Reopened'}</span>
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <span className="w-2.5 h-2.5 rounded-full bg-[#102A43] dark:bg-[#12A6A0]" />
            <span>{isHi ? 'रेस्क्यू इकाइयाँ' : 'Rescue units'}</span>
          </span>
        </div>
        {clusteredViewportPoints.length > 0 ? (
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
            {isHi
              ? `वर्तमान मानचित्र दृश्य में ${formatLocalizedNumber(clusteredViewportPoints.length, language)} क्लस्टर पिन दिख रहे हैं`
              : `Showing ${formatLocalizedNumber(clusteredViewportPoints.length, language)} clustered pins in current viewport`}
            {viewportTotalApprox && viewportTotalApprox > clusteredViewportPoints.length
              ? isHi
                ? ` (क्षेत्र में लगभग ${formatLocalizedNumber(viewportTotalApprox, language)} — देखने के लिए ज़ूम करें)`
                : ` (of ~${formatLocalizedNumber(viewportTotalApprox, language)} in bounds — zoom or filter to inspect)`
              : '.'}
          </div>
        ) : (
          cappedSupabase && (
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {isHi
                ? `मानचित्र में ${formatLocalizedNumber(totalSupabaseValidCount, language)} में से निकटतम 200 अस्पताल पिन दिख रहे हैं।`
                : `Map displaying nearest/filtered 200 of ${formatLocalizedNumber(totalSupabaseValidCount, language)} geocoded hospital directory pins.`}
            </div>
          )
        )}
      </div>

      {(discoveryNotice || routeSummary) && (
        <div className="px-3.5 py-2 bg-white dark:bg-[#0D2134] border-t border-slate-200 dark:border-[#234B6E] text-xs text-slate-700 dark:text-slate-200 flex items-center justify-between gap-3">
          <span>{routeSummary || discoveryNotice}</span>
          {routeSummary && (
            <button
              type="button"
              onClick={() => setRouteSummary(null)}
              className="text-xs font-semibold text-[#087E8B] hover:underline shrink-0"
            >
              {isHi ? 'साफ़ करें' : 'Clear'}
            </button>
          )}
        </div>
      )}
    </div>
  );
};
