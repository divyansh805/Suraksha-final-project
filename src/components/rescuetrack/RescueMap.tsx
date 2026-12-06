import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APILoadingStatus,
  InfoWindow,
  Map as GoogleMap,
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
  Minus,
  Plus,
  Radio,
  RefreshCw,
  ShieldAlert,
  WifiOff,
} from 'lucide-react';
import { isValidIndiaCoordinate } from '../../data/indianStatesDistricts';
import { useLanguage } from '../../i18n/LanguageContext';
import {
  translateOperationalStatus,
  translateRescueCategory,
  translateRescueStatus,
  translateRescueUnitStatus,
  translateRoadObstruction,
  translateRoadVerification,
  translateUrgency,
} from '../../i18n/translations';
import type {
  DiscoveredPlaceFacility,
  ExternalHazardEvent,
  IncidentContext,
  OperationalFacility,
  PrefilledTransportPlan,
  RescueRequest,
  RescueUnit,
  RoadDisruption,
  SachetCapAlert,
  UserRole,
} from '../../types/suraksha';
import { formatTimestamp } from '../ui/EvidenceBadge';
import type { RouteTrackingMetrics } from './RescueLiveTrackingPanel';

const INDIA_DEFAULT_CENTER = { lat: 22.5937, lng: 78.9629 };
const INDIA_DEFAULT_ZOOM = 4.7;

type ZoomPreset = 'india' | 'state' | 'district' | 'exact';

interface LayerState {
  emergencies: boolean;
  ambulances: boolean;
  rescueTeams: boolean;
  hospitals: boolean;
  shelters: boolean;
  roads: boolean;
  hazards: boolean;
}

const DEFAULT_LAYERS: LayerState = {
  emergencies: true,
  ambulances: true,
  rescueTeams: true,
  hospitals: true,
  shelters: true,
  roads: true,
  hazards: true,
};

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
    lat += (result & 1) !== 0 ? ~(result >> 1) : result >> 1;

    shift = 0;
    result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    lng += (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    pts.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return pts;
}

function getUnitKind(unit: RescueUnit): 'ambulance' | 'team' {
  const text = `${unit.unitType} ${unit.resourceCategory}`.toLowerCase();
  if (text.includes('ambulance') || text.includes('108')) return 'ambulance';
  return 'team';
}

function getUnitAccent(unit: RescueUnit): string {
  if (unit.status === 'available' || unit.status === 'completed') return '#26966F';
  if (['assigned', 'dispatched', 'en_route', 'on_scene'].includes(unit.status)) return '#087E8B';
  return '#64748B';
}

function MapAutoResize() {
  const map = useMap();
  useEffect(() => {
    if (!map || typeof google === 'undefined') return;
    const triggerResize = () => {
      try {
        google.maps.event.trigger(map, 'resize');
      } catch {
        // Ignore unmount errors
      }
    };
    const raf = requestAnimationFrame(triggerResize);
    const t = setTimeout(triggerResize, 200);
    let observer: ResizeObserver | null = null;
    const div = map.getDiv();
    if (typeof ResizeObserver !== 'undefined' && div) {
      observer = new ResizeObserver(triggerResize);
      observer.observe(div);
    }
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(t);
      observer?.disconnect();
    };
  }, [map]);
  return null;
}

function MapCameraController({
  presetCmd,
  zoomCmd,
  recenterCmd,
  targetPoint,
  secondaryPoint,
}: {
  presetCmd: { seq: number; preset: ZoomPreset };
  zoomCmd: { seq: number; delta: number };
  recenterCmd: number;
  targetPoint: { lat: number; lng: number } | null;
  secondaryPoint: { lat: number; lng: number } | null;
}) {
  const map = useMap();

  useEffect(() => {
    if (!map || zoomCmd.seq === 0) return;
    const cur = map.getZoom() ?? INDIA_DEFAULT_ZOOM;
    map.setZoom(Math.min(18, Math.max(4, cur + zoomCmd.delta)));
  }, [map, zoomCmd]);

  useEffect(() => {
    if (!map || presetCmd.seq === 0) return;
    if (presetCmd.preset === 'india') {
      map.panTo(INDIA_DEFAULT_CENTER);
      map.setZoom(INDIA_DEFAULT_ZOOM);
      return;
    }
    const anchor = targetPoint || INDIA_DEFAULT_CENTER;
    map.panTo(anchor);
    if (presetCmd.preset === 'state') map.setZoom(7.2);
    else if (presetCmd.preset === 'district') map.setZoom(10.5);
    else map.setZoom(14);
  }, [map, presetCmd, targetPoint]);

  useEffect(() => {
    if (!map || recenterCmd === 0 || typeof google === 'undefined') return;
    if (targetPoint && secondaryPoint) {
      const bounds = new google.maps.LatLngBounds();
      bounds.extend(targetPoint);
      bounds.extend(secondaryPoint);
      map.fitBounds(bounds, { top: 64, right: 64, bottom: 64, left: 64 });
      return;
    }
    if (targetPoint) {
      map.panTo(targetPoint);
      map.setZoom(11);
      return;
    }
    map.panTo(INDIA_DEFAULT_CENTER);
    map.setZoom(INDIA_DEFAULT_ZOOM);
  }, [map, recenterCmd, targetPoint, secondaryPoint]);

  return null;
}

function TrackingRoutePolylineOverlay({
  path,
  color = '#0284C7',
  dashed = false,
}: {
  path: Array<{ lat: number; lng: number }>;
  color?: string;
  dashed?: boolean;
}) {
  const map = useMap();
  useEffect(() => {
    if (!map || path.length < 2 || typeof google === 'undefined') return;
    const line = new google.maps.Polyline({
      map,
      path,
      strokeColor: color,
      strokeOpacity: dashed ? 0 : 0.92,
      strokeWeight: 4.5,
      icons: dashed
        ? [
            {
              icon: { path: 'M 0,-1 0,1', strokeOpacity: 0.9, scale: 3.2 },
              offset: '0',
              repeat: '14px',
            },
          ]
        : [
            {
              icon: {
                path: google.maps.SymbolPath.FORWARD_CLOSED_ARROW,
                scale: 2.8,
                strokeColor: '#FFFFFF',
                fillColor: color,
                fillOpacity: 1,
              },
              offset: '50%',
            },
          ],
      zIndex: 40,
    });
    return () => {
      line.setMap(null);
    };
  }, [map, path, color, dashed]);
  return null;
}

/** Smoothly interpolates live unit GPS movement via requestAnimationFrame */
const AnimatedUnitMarker: React.FC<{
  unit: RescueUnit;
  selected: boolean;
  onClick: () => void;
}> = ({ unit, selected, onClick }) => {
  const targetLat = unit.lastLat!;
  const targetLng = unit.lastLng!;
  const [pos, setPos] = useState({ lat: targetLat, lng: targetLng });
  const currentRef = useRef({ lat: targetLat, lng: targetLng });

  useEffect(() => {
    const start = { ...currentRef.current };
    const end = { lat: targetLat, lng: targetLng };
    if (Math.abs(start.lat - end.lat) < 1e-6 && Math.abs(start.lng - end.lng) < 1e-6) {
      return;
    }
    const duration = 900;
    const t0 = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      const next = {
        lat: start.lat + (end.lat - start.lat) * eased,
        lng: start.lng + (end.lng - start.lng) * eased,
      };
      currentRef.current = next;
      setPos(next);
      if (p < 1) {
        raf = requestAnimationFrame(step);
      }
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [targetLat, targetLng]);

  const { tr } = useLanguage();
  const kind = getUnitKind(unit);
  const accent = getUnitAccent(unit);
  const isSimulatedUnit = Boolean(unit.incidentId?.startsWith('TRN-'));

  return (
    <AdvancedMarker position={pos} title={`${unit.callSign} (${unit.unitType})`} onClick={onClick} zIndex={60}>
      <div className="flex flex-col items-center cursor-pointer select-none">
        <div
          className={`rounded-xl bg-white px-1.5 py-1 shadow-md border-2 transition-transform ${
            selected ? 'scale-115 ring-4 ring-[#087E8B]/30' : 'hover:scale-105'
          }`}
          style={{ borderColor: accent }}
        >
          {kind === 'ambulance' ? (
            <svg width="28" height="20" viewBox="0 0 36 24" fill="none" aria-hidden="true">
              <rect x="13" y="1" width="6" height="2.4" rx="1" fill="#D94B4B" />
              <path
                d="M2 6C2 4.89543 2.89543 4 4 4H22.5L26.5 9.5H31.5C32.8807 9.5 34 10.6193 34 12V17.5C34 18.0523 33.5523 18.5 33 18.5H3.5C2.67157 18.5 2 17.8284 2 17V6Z"
                fill="#F8FAFC"
                stroke="#102A43"
                strokeWidth="1.6"
              />
              <rect x="2.8" y="13.5" width="30.4" height="2.4" fill={accent} />
              <path d="M22.5 5.6L26 9.5H22.5V5.6Z" fill="#BAE6FD" stroke="#102A43" strokeWidth="1.1" />
              <rect x="10.2" y="6.3" width="2.5" height="6" rx="0.6" fill="#D94B4B" />
              <rect x="8.5" y="8" width="6" height="2.5" rx="0.6" fill="#D94B4B" />
              <circle cx="9.5" cy="19" r="2.8" fill="#102A43" stroke="#FFFFFF" strokeWidth="1.1" />
              <circle cx="26.5" cy="19" r="2.8" fill="#102A43" stroke="#FFFFFF" strokeWidth="1.1" />
            </svg>
          ) : (
            <div className="flex items-center gap-1 px-1 text-xs font-bold text-[#102A43]">
              <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M8 1.5L13.5 3.8V7.8C13.5 11.1 11.1 13.8 8 14.7C4.9 13.8 2.5 11.1 2.5 7.8V3.8L8 1.5Z" fill={accent} />
                <path d="M5.5 8.2L7.2 9.8L10.6 6.4" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span>{unit.unitType.includes('NDRF') ? 'SDRF/NDRF' : 'TEAM'}</span>
            </div>
          )}
        </div>
        <span
          className="mt-0.5 px-1.5 py-0.5 rounded text-xs font-bold text-white shadow-xs whitespace-nowrap"
          style={{ backgroundColor: accent }}
        >
          {unit.callSign}
        </span>
        {isSimulatedUnit && (
          <span className="mt-0.5 px-1.5 py-0.2 rounded bg-white/95 text-[#087E8B] border border-[#087E8B]/30 text-[10px] font-semibold shadow-xs whitespace-nowrap">
            {tr('Simulated GPS', 'सिम्युलेटेड GPS')}
          </span>
        )}
      </div>
    </AdvancedMarker>
  );
};

interface RescueMapProps {
  activeIncident: IncidentContext | null;
  activeRequest?: RescueRequest | null;
  assignedUnit?: RescueUnit | null;
  sachetAlerts: SachetCapAlert[];
  operationalFacilities: OperationalFacility[];
  discoveredPlaces: DiscoveredPlaceFacility[];
  onDiscoveredPlacesChange?: (places: DiscoveredPlaceFacility[]) => void;
  rescueRequests: RescueRequest[];
  rescueUnits: RescueUnit[];
  roadDisruptions: RoadDisruption[];
  role: UserRole;
  mapsAvailable: boolean;
  quotaExhausted: boolean;
  selectedFacilityId: string | null;
  selectedUnitId: string | null;
  prefilledTransportPlan?: PrefilledTransportPlan | null;
  onSelectUnit: (unit: RescueUnit) => void;
  onSelectFacilityId: (facilityId: string) => void;
  onSelectRequest: (req: RescueRequest) => void;
  onMoveIncidentPin?: (coords: { lat: number; lng: number }) => void;
  externalHazards?: ExternalHazardEvent[];
  pickPinMode?: boolean;
  onPickPinCoords?: (coords: { lat: number; lng: number }) => void;
  onRouteMetricsChange?: (metrics: RouteTrackingMetrics | null) => void;
  heightClass?: string;
}

type MapPopupItem =
  | { kind: 'request'; req: RescueRequest }
  | { kind: 'unit'; unit: RescueUnit }
  | { kind: 'facility'; fac: OperationalFacility; isShelter?: boolean }
  | { kind: 'road'; road: RoadDisruption }
  | { kind: 'hazard'; title: string; detail: string; lat: number; lng: number };

export const RescueMap: React.FC<RescueMapProps> = ({
  activeIncident,
  activeRequest = null,
  assignedUnit = null,
  sachetAlerts,
  operationalFacilities,
  rescueRequests,
  rescueUnits,
  roadDisruptions,
  mapsAvailable,
  quotaExhausted,
  selectedFacilityId,
  selectedUnitId,
  prefilledTransportPlan = null,
  onSelectUnit,
  onSelectFacilityId,
  onSelectRequest,
  externalHazards = [],
  pickPinMode = false,
  onPickPinCoords,
  onRouteMetricsChange,
  heightClass = 'h-[430px] sm:h-[480px] lg:h-[510px]',
}) => {
  const { language, tr } = useLanguage();
  const apiStatus = useApiLoadingStatus();
  const routesLib = useMapsLibrary('routes');

  const [mapTypeId, setMapTypeId] = useState<'roadmap' | 'hybrid'>('roadmap');
  const [zoomPreset, setZoomPreset] = useState<ZoomPreset>('india');
  const [presetCmd, setPresetCmd] = useState<{ seq: number; preset: ZoomPreset }>({ seq: 0, preset: 'india' });
  const [zoomCmd, setZoomCmd] = useState<{ seq: number; delta: number }>({ seq: 0, delta: 0 });
  const [recenterCmd, setRecenterCmd] = useState(0);
  const [layersOpen, setLayersOpen] = useState(false);
  const [layers, setLayers] = useState<LayerState>(DEFAULT_LAYERS);
  const [popup, setPopup] = useState<MapPopupItem | null>(null);
  const [routePath, setRoutePath] = useState<Array<{ lat: number; lng: number }>>([]);
  const [routeDashed, setRouteDashed] = useState(false);

  const [retrySeed, setRetrySeed] = useState(0);

  const unitsWithGps = useMemo(
    () =>
      rescueUnits.filter(
        (u) =>
          isValidIndiaCoordinate(u.lastLat, u.lastLng) &&
          (u.gpsSharingAuthorised || (Boolean(activeIncident?.isTraining) && Boolean(u.incidentId?.startsWith('TRN-'))))
      ),
    [rescueUnits, activeIncident?.isTraining]
  );

  // Merge assignedUnit (e.g. from citizen private tracking session) if not already in rescueUnits
  const allRenderableUnits = useMemo(() => {
    const byId: Record<string, RescueUnit> = {};
    unitsWithGps.forEach((u) => {
      byId[u.id] = u;
    });
    if (
      assignedUnit &&
      assignedUnit.gpsSharingAuthorised &&
      isValidIndiaCoordinate(assignedUnit.lastLat, assignedUnit.lastLng)
    ) {
      byId[assignedUnit.id] = assignedUnit;
    }
    return Object.values(byId);
  }, [unitsWithGps, assignedUnit]);

  // All emergency requests to plot (including activeRequest from private citizen tracking)
  const allRenderableRequests = useMemo(() => {
    const byId: Record<string, RescueRequest> = {};
    rescueRequests.forEach((r) => {
      if (isValidIndiaCoordinate(r.lat, r.lng)) byId[r.id] = r;
    });
    if (activeRequest && isValidIndiaCoordinate(activeRequest.lat, activeRequest.lng)) {
      byId[activeRequest.id] = activeRequest;
    }
    return Object.values(byId);
  }, [rescueRequests, activeRequest]);

  // Real shelter/relief facilities ONLY (no invented shelters)
  const { hospitalFacilities, shelterFacilities } = useMemo(() => {
    const hospitals: OperationalFacility[] = [];
    const shelters: OperationalFacility[] = [];
    for (const fac of operationalFacilities) {
      if (!isValidIndiaCoordinate(fac.lat, fac.lng)) continue;
      const descriptor = `${fac.name} ${fac.facilityType}`.toLowerCase();
      if (descriptor.includes('shelter') || descriptor.includes('relief camp') || descriptor.includes('relief centre')) {
        shelters.push(fac);
      } else {
        hospitals.push(fac);
      }
    }
    return { hospitalFacilities: hospitals.slice(0, 60), shelterFacilities: shelters.slice(0, 30) };
  }, [operationalFacilities]);

  // Anchor points for route & camera
  const activeEmergencyCoords = useMemo(() => {
    if (activeRequest && isValidIndiaCoordinate(activeRequest.lat, activeRequest.lng)) {
      return { lat: activeRequest.lat!, lng: activeRequest.lng! };
    }
    if (activeIncident && isValidIndiaCoordinate(activeIncident.lat, activeIncident.lng)) {
      return { lat: activeIncident.lat, lng: activeIncident.lng };
    }
    return null;
  }, [activeRequest, activeIncident]);

  const activeUnitCoords = useMemo(() => {
    const unit =
      assignedUnit ||
      (selectedUnitId ? allRenderableUnits.find((u) => u.id === selectedUnitId) : null) ||
      null;
    if (unit && unit.gpsSharingAuthorised && isValidIndiaCoordinate(unit.lastLat, unit.lastLng)) {
      return { lat: unit.lastLat!, lng: unit.lastLng! };
    }
    if (prefilledTransportPlan?.originCoords && isValidIndiaCoordinate(prefilledTransportPlan.originCoords.lat, prefilledTransportPlan.originCoords.lng)) {
      return prefilledTransportPlan.originCoords;
    }
    return null;
  }, [assignedUnit, selectedUnitId, allRenderableUnits, prefilledTransportPlan]);

  const onRouteMetricsChangeRef = useRef(onRouteMetricsChange);
  onRouteMetricsChangeRef.current = onRouteMetricsChange;
  const lastComputedRouteKeyRef = useRef<string | null>(null);

  const originLat = activeUnitCoords?.lat ?? null;
  const originLng = activeUnitCoords?.lng ?? null;
  const destLat =
    activeEmergencyCoords?.lat ??
    (prefilledTransportPlan?.targetCoords &&
    isValidIndiaCoordinate(prefilledTransportPlan.targetCoords.lat, prefilledTransportPlan.targetCoords.lng)
      ? prefilledTransportPlan.targetCoords.lat
      : null);
  const destLng =
    activeEmergencyCoords?.lng ??
    (prefilledTransportPlan?.targetCoords &&
    isValidIndiaCoordinate(prefilledTransportPlan.targetCoords.lat, prefilledTransportPlan.targetCoords.lng)
      ? prefilledTransportPlan.targetCoords.lng
      : null);

  // Real Google Routes calculation between live unit GPS & emergency location
  useEffect(() => {
    let cancelled = false;

    if (originLat === null || originLng === null || destLat === null || destLng === null) {
      lastComputedRouteKeyRef.current = null;
      setRoutePath([]);
      setRouteDashed(false);
      onRouteMetricsChangeRef.current?.(null);
      return;
    }

    const origin = { lat: originLat, lng: originLng };
    const dest = { lat: destLat, lng: destLng };
    const routeKey = `${originLat.toFixed(4)},${originLng.toFixed(4)}->${destLat.toFixed(4)},${destLng.toFixed(4)}|${Boolean(routesLib)}|${quotaExhausted}`;
    if (lastComputedRouteKeyRef.current === routeKey) {
      return;
    }
    lastComputedRouteKeyRef.current = routeKey;

    const straightKm = Math.round(haversineKm(origin.lat, origin.lng, dest.lat, dest.lng) * 10) / 10;

    const computeRealRoute = async () => {
      if (routesLib && !quotaExhausted && !window.__surakshaMapsQuotaExhausted) {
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
            if (cancelled) return;
            const first = resp.routes?.[0];
            const decoded = first?.polyline?.encodedPolyline
              ? decodeEncodedPolyline(first.polyline.encodedPolyline)
              : [];
            if (first?.distanceMeters != null) {
              const km = Math.round((first.distanceMeters / 1000) * 10) / 10;
              const mins =
                typeof first.durationMillis === 'number'
                  ? Math.max(1, Math.round(first.durationMillis / 60000))
                  : null;
              setRoutePath(decoded.length >= 2 ? decoded : [origin, dest]);
              setRouteDashed(false);
              onRouteMetricsChangeRef.current?.({
                distanceKm: km,
                durationMins: mins,
                source: 'google_routes',
              });
              return;
            }
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
            window.__surakshaMapsQuotaExhausted = true;
            window.dispatchEvent(new CustomEvent('suraksha-maps-quota-exhausted', { detail: msg }));
          }
          // Fall back to straight-line dashed indicator without inventing ETA
        }
      }
      if (!cancelled) {
        setRoutePath([origin, dest]);
        setRouteDashed(true);
        onRouteMetricsChangeRef.current?.({
          distanceKm: straightKm,
          durationMins: null,
          source: 'haversine',
        });
      }
    };

    void computeRealRoute();
    return () => {
      cancelled = true;
    };
  }, [originLat, originLng, destLat, destLng, routesLib, quotaExhausted]);

  const lastUpdatedText = useMemo(() => {
    const candidate =
      assignedUnit?.lastLocationAt ||
      activeRequest?.updatedAt ||
      allRenderableUnits[0]?.lastLocationAt ||
      activeIncident?.createdAt;
    if (!candidate) return tr('Live Ready', 'लाइव तैयार');
    const ts = Date.parse(candidate);
    if (Number.isNaN(ts)) return tr('Live Ready', 'लाइव तैयार');
    return new Date(ts).toLocaleTimeString(language === 'hi' ? 'hi-IN' : 'en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  }, [assignedUnit, activeRequest, allRenderableUnits, activeIncident, language, tr]);

  const openGoogleMapsHref = useMemo(() => {
    if (activeUnitCoords && activeEmergencyCoords) {
      return `https://www.google.com/maps/dir/?api=1&origin=${activeUnitCoords.lat},${activeUnitCoords.lng}&destination=${activeEmergencyCoords.lat},${activeEmergencyCoords.lng}&travelmode=driving`;
    }
    if (activeEmergencyCoords) {
      return `https://www.google.com/maps/search/?api=1&query=${activeEmergencyCoords.lat},${activeEmergencyCoords.lng}`;
    }
    return `https://www.google.com/maps/@${INDIA_DEFAULT_CENTER.lat},${INDIA_DEFAULT_CENTER.lng},5z`;
  }, [activeUnitCoords, activeEmergencyCoords]);

  const handleMapClick = useCallback(
    (e: { detail?: { latLng?: { lat?: number; lng?: number } | null } }) => {
      if (!pickPinMode || !onPickPinCoords) return;
      const ll = e.detail?.latLng;
      if (!ll || typeof ll.lat !== 'number' || typeof ll.lng !== 'number') return;
      onPickPinCoords({
        lat: Math.round(ll.lat * 100000) / 100000,
        lng: Math.round(ll.lng * 100000) / 100000,
      });
    },
    [pickPinMode, onPickPinCoords]
  );

  const canRenderGoogleMap =
    mapsAvailable &&
    !quotaExhausted &&
    apiStatus !== APILoadingStatus.AUTH_FAILURE &&
    apiStatus !== APILoadingStatus.FAILED;

  return (
    <div className="space-y-2">
      <div
        className={`relative w-full ${heightClass} rounded-2xl overflow-hidden border border-[#DCE6EE] dark:border-[#234B6E] bg-[#E7F0F4] dark:bg-[#0D2134] shadow-xs ${
          pickPinMode ? 'ring-2 ring-[#D94B4B] cursor-crosshair' : ''
        }`}
      >
        {/* Floating Top-Left: Map | Satellite + Zoom Presets */}
        <div className="absolute top-3 left-3 z-10 flex flex-wrap items-center gap-2 max-w-[75%]">
          <div className="inline-flex items-center rounded-xl bg-white/95 dark:bg-[#102A43]/95 border border-[#DCE6EE] dark:border-[#234B6E] p-1 shadow-md">
            <button
              type="button"
              onClick={() => setMapTypeId('roadmap')}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
                mapTypeId === 'roadmap'
                  ? 'bg-[#087E8B] text-white'
                  : 'text-[#102A43] dark:text-slate-200 hover:bg-[#F4F7FA] dark:hover:bg-[#173B57]'
              }`}
            >
              {tr('Map', 'मानचित्र')}
            </button>
            <button
              type="button"
              onClick={() => setMapTypeId('hybrid')}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
                mapTypeId === 'hybrid'
                  ? 'bg-[#087E8B] text-white'
                  : 'text-[#102A43] dark:text-slate-200 hover:bg-[#F4F7FA] dark:hover:bg-[#173B57]'
              }`}
            >
              {tr('Satellite', 'सैटेलाइट')}
            </button>
          </div>

          <div className="hidden sm:inline-flex items-center rounded-xl bg-white/95 dark:bg-[#102A43]/95 border border-[#DCE6EE] dark:border-[#234B6E] p-1 shadow-md">
            {(
              [
                { id: 'india', labelEn: 'India', labelHi: 'भारत' },
                { id: 'state', labelEn: 'State', labelHi: 'राज्य' },
                { id: 'district', labelEn: 'District', labelHi: 'जिला' },
                { id: 'exact', labelEn: 'Exact', labelHi: 'सटीक' },
              ] as Array<{ id: ZoomPreset; labelEn: string; labelHi: string }>
            ).map((zp) => (
              <button
                key={zp.id}
                type="button"
                onClick={() => {
                  setZoomPreset(zp.id);
                  setPresetCmd((c) => ({ seq: c.seq + 1, preset: zp.id }));
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                  zoomPreset === zp.id
                    ? 'bg-[#102A43] text-white dark:bg-[#087E8B]'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-[#F4F7FA] dark:hover:bg-[#173B57]'
                }`}
              >
                {language === 'hi' ? zp.labelHi : zp.labelEn}
              </button>
            ))}
          </div>
        </div>

        {/* Floating Top-Right: LIVE TRACKING + Last Updated + Layers */}
        <div className="absolute top-3 right-3 z-10 flex flex-col items-end gap-1.5">
          <div className="flex items-center gap-1.5">
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#D94B4B] text-white text-xs font-bold tracking-wide shadow-md">
              <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
              <span>{tr('LIVE TRACKING', 'लाइव ट्रैकिंग')}</span>
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => setLayersOpen((v) => !v)}
                aria-label={tr('Toggle map layers', 'मानचित्र परतें बदलें')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/95 dark:bg-[#102A43]/95 border border-[#DCE6EE] dark:border-[#234B6E] text-xs font-semibold text-[#102A43] dark:text-white shadow-md hover:border-[#087E8B]"
              >
                <Layers className="w-3.5 h-3.5 text-[#087E8B]" />
                <span className="hidden md:inline">{tr('Layers', 'परतें')}</span>
              </button>

              {layersOpen && (
                <div className="absolute right-0 mt-1.5 w-52 rounded-xl bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E] shadow-xl p-2.5 space-y-1.5 z-30 text-xs">
                  {(
                    [
                      { key: 'emergencies', labelEn: 'Emergency Requests', labelHi: 'आपातकालीन अनुरोध' },
                      { key: 'ambulances', labelEn: 'Ambulances', labelHi: 'एम्बुलेंस' },
                      { key: 'rescueTeams', labelEn: 'SDRF / NDRF Teams', labelHi: 'SDRF / NDRF टीमें' },
                      { key: 'hospitals', labelEn: 'Hospitals', labelHi: 'अस्पताल' },
                      { key: 'shelters', labelEn: 'Shelters (Verified)', labelHi: 'आश्रय (सत्यापित)' },
                      { key: 'roads', labelEn: 'Road Blockages', labelHi: 'सड़क अवरोध' },
                      { key: 'hazards', labelEn: 'Disaster Hazards', labelHi: 'आपदा खतरे' },
                    ] as Array<{ key: keyof LayerState; labelEn: string; labelHi: string }>
                  ).map((item) => (
                    <label key={item.key} className="flex items-center justify-between gap-2 cursor-pointer py-0.5">
                      <span className="text-[#102A43] dark:text-slate-200 font-medium">
                        {language === 'hi' ? item.labelHi : item.labelEn}
                      </span>
                      <input
                        type="checkbox"
                        checked={layers[item.key]}
                        onChange={(e) =>
                          setLayers((prev) => ({ ...prev, [item.key]: e.target.checked }))
                        }
                        className="accent-[#087E8B]"
                      />
                    </label>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="px-2.5 py-1 rounded-lg bg-white/95 dark:bg-[#102A43]/95 border border-[#DCE6EE] dark:border-[#234B6E] text-xs font-semibold text-slate-600 dark:text-slate-200 shadow-sm tabular-nums">
            {tr('Last Updated:', 'अंतिम अद्यतन:')} {lastUpdatedText}
          </div>
        </div>

        {/* Pick Pin Mode Banner */}
        {pickPinMode && (
          <div className="absolute top-16 left-1/2 -translate-x-1/2 z-20 px-4 py-2 rounded-xl bg-[#D94B4B] text-white text-xs font-bold shadow-lg flex items-center gap-2">
            <Crosshair className="w-4 h-4" />
            <span>
              {tr(
                'Click anywhere on the India map to place Emergency Pin',
                'आपातकालीन पिन लगाने के लिए भारत मानचित्र पर कहीं भी क्लिक करें'
              )}
            </span>
          </div>
        )}

        {/* Right Zoom / Recenter Controls */}
        {canRenderGoogleMap && (
          <div className="absolute right-3 top-1/2 -translate-y-1/2 z-10 flex flex-col gap-1.5">
            <button
              type="button"
              aria-label={tr('Zoom in', 'ज़ूम इन')}
              onClick={() => setZoomCmd((c) => ({ seq: c.seq + 1, delta: 1 }))}
              className="w-9 h-9 rounded-xl bg-white/95 dark:bg-[#102A43]/95 border border-[#DCE6EE] dark:border-[#234B6E] flex items-center justify-center text-[#102A43] dark:text-white shadow-md hover:border-[#087E8B]"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label={tr('Zoom out', 'ज़ूम आउट')}
              onClick={() => setZoomCmd((c) => ({ seq: c.seq + 1, delta: -1 }))}
              className="w-9 h-9 rounded-xl bg-white/95 dark:bg-[#102A43]/95 border border-[#DCE6EE] dark:border-[#234B6E] flex items-center justify-center text-[#102A43] dark:text-white shadow-md hover:border-[#087E8B]"
            >
              <Minus className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label={tr('Recenter map', 'मानचित्र पुनः केंद्रित करें')}
              onClick={() => setRecenterCmd((c) => c + 1)}
              className="w-9 h-9 rounded-xl bg-white/95 dark:bg-[#102A43]/95 border border-[#DCE6EE] dark:border-[#234B6E] flex items-center justify-center text-[#087E8B] shadow-md hover:border-[#087E8B]"
            >
              <LocateFixed className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Map Canvas or Honest Fallback */}
        {canRenderGoogleMap ? (
          <GoogleMap
            key={`rescue-map-${retrySeed}`}
            defaultCenter={INDIA_DEFAULT_CENTER}
            defaultZoom={INDIA_DEFAULT_ZOOM}
            mapId="DEMO_MAP_ID"
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            mapTypeId={mapTypeId}
            disableDefaultUI
            gestureHandling="greedy"
            onClick={handleMapClick}
            className="w-full h-full"
          >
            <MapAutoResize />
            <MapCameraController
              presetCmd={presetCmd}
              zoomCmd={zoomCmd}
              recenterCmd={recenterCmd}
              targetPoint={activeEmergencyCoords}
              secondaryPoint={activeUnitCoords}
            />

            {/* Tracking Route Line */}
            {routePath.length >= 2 && (
              <TrackingRoutePolylineOverlay path={routePath} dashed={routeDashed} />
            )}

            {/* Emergency Request Markers (with pulsing beacon on active emergency) */}
            {layers.emergencies &&
              allRenderableRequests.map((req) => {
                const isSelected = activeRequest?.id === req.id;
                return (
                  <AdvancedMarker
                    key={`req-${req.id}`}
                    position={{ lat: req.lat!, lng: req.lng! }}
                    title={`${req.referenceCode} · ${req.category}`}
                    zIndex={isSelected ? 90 : 70}
                    onClick={() => {
                      onSelectRequest(req);
                      setPopup({ kind: 'request', req });
                    }}
                  >
                    <div className="relative flex items-center justify-center cursor-pointer">
                      {isSelected && (
                        <span className="absolute w-12 h-12 rounded-full bg-[#D94B4B]/30 animate-ping" />
                      )}
                      {isSelected && (
                        <span className="absolute w-9 h-9 rounded-full bg-[#D94B4B]/20 border border-[#D94B4B]/50" />
                      )}
                      <div
                        className={`relative w-8 h-8 rounded-full bg-[#D94B4B] border-2 border-white shadow-lg flex items-center justify-center text-white ${
                          isSelected ? 'scale-110' : ''
                        }`}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                          <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z" />
                        </svg>
                      </div>
                    </div>
                  </AdvancedMarker>
                );
              })}

            {/* Highlighted active incident zone if no emergency pin exists at that coordinate */}
            {layers.emergencies && activeIncident && isValidIndiaCoordinate(activeIncident.lat, activeIncident.lng) && allRenderableRequests.length === 0 && (
              <AdvancedMarker
                position={{ lat: activeIncident.lat, lng: activeIncident.lng }}
                title={`${activeIncident.locationName}, ${activeIncident.districtName}`}
                zIndex={80}
              >
                <div className="relative flex items-center justify-center">
                  <span className="absolute w-11 h-11 rounded-full bg-[#D94B4B]/25 animate-ping" />
                  <div className="w-7 h-7 rounded-full bg-[#D94B4B] border-2 border-white shadow-md flex items-center justify-center text-white text-xs font-bold">
                    !
                  </div>
                </div>
              </AdvancedMarker>
            )}

            {/* Live GPS Units (Smoothly Animated) */}
            {allRenderableUnits.map((unit) => {
              const kind = getUnitKind(unit);
              if (kind === 'ambulance' && !layers.ambulances) return null;
              if (kind === 'team' && !layers.rescueTeams) return null;
              const isSelected = selectedUnitId === unit.id || assignedUnit?.id === unit.id;
              return (
                <AnimatedUnitMarker
                  key={`unit-${unit.id}`}
                  unit={unit}
                  selected={isSelected}
                  onClick={() => {
                    onSelectUnit(unit);
                    setPopup({ kind: 'unit', unit });
                  }}
                />
              );
            })}

            {/* Hospitals */}
            {layers.hospitals &&
              hospitalFacilities.map((fac) => {
                const isSelected = selectedFacilityId === fac.id;
                const bg =
                  fac.operationalStatus === 'offline'
                    ? '#D94B4B'
                    : fac.operationalStatus === 'constrained'
                      ? '#CA8A04'
                      : '#087E8B';
                return (
                  <AdvancedMarker
                    key={`hosp-${fac.id}`}
                    position={{ lat: fac.lat, lng: fac.lng }}
                    title={fac.name}
                    zIndex={isSelected ? 55 : 30}
                    onClick={() => {
                      onSelectFacilityId(fac.id);
                      setPopup({ kind: 'facility', fac });
                    }}
                  >
                    <div
                      className={`w-6 h-6 rounded-full border-2 border-white shadow-md flex items-center justify-center text-white text-xs font-extrabold cursor-pointer transition-transform ${
                        isSelected ? 'scale-125 ring-4 ring-[#087E8B]/30' : 'hover:scale-110'
                      }`}
                      style={{ backgroundColor: bg }}
                    >
                      +
                    </div>
                  </AdvancedMarker>
                );
              })}

            {/* Verified Shelter / Relief Camp Records Only */}
            {layers.shelters &&
              shelterFacilities.map((fac) => (
                <AdvancedMarker
                  key={`shelter-${fac.id}`}
                  position={{ lat: fac.lat, lng: fac.lng }}
                  title={fac.name}
                  zIndex={35}
                  onClick={() => {
                    onSelectFacilityId(fac.id);
                    setPopup({ kind: 'facility', fac, isShelter: true });
                  }}
                >
                  <div className="w-6 h-6 rounded-lg bg-[#F28C38] border-2 border-white shadow-md flex items-center justify-center text-white text-xs font-bold cursor-pointer">
                    S
                  </div>
                </AdvancedMarker>
              ))}

            {/* Road Blockages */}
            {layers.roads &&
              roadDisruptions
                .filter(
                  (r) =>
                    Array.isArray(r.pathCoords) &&
                    r.pathCoords.length > 0 &&
                    isValidIndiaCoordinate(r.pathCoords[0].lat, r.pathCoords[0].lng)
                )
                .map((road) => {
                  const anchor = road.pathCoords[0];
                  const segColor =
                    road.verificationStatus === 'Reopened'
                      ? '#64748B'
                      : road.verificationStatus === 'Confirmed blocked'
                        ? '#D94B4B'
                        : road.verificationStatus === 'Reported — awaiting verification' ||
                            road.verificationStatus === 'Reported blocked' ||
                            road.verificationStatus === 'Under verification' ||
                            road.verificationStatus === 'Unknown' ||
                            road.severity === 'caution'
                          ? '#EAB308'
                          : '#F28C38';
                  const isDashed =
                    road.verificationStatus !== 'Reopened' && road.verificationStatus !== 'Confirmed blocked';
                  const hasVerifiedAlt =
                    Boolean(road.verifiedByName) &&
                    Boolean(road.alternateRouteLabel) &&
                    Array.isArray(road.alternatePathCoords) &&
                    road.alternatePathCoords.length >= 2;
                  return (
                    <React.Fragment key={`road-${road.id}`}>
                      {road.pathCoords.length >= 2 && (
                        <TrackingRoutePolylineOverlay
                          path={road.pathCoords}
                          color={segColor}
                          dashed={isDashed}
                        />
                      )}
                      {hasVerifiedAlt && (
                        <TrackingRoutePolylineOverlay
                          path={road.alternatePathCoords!}
                          color="#26966F"
                          dashed={false}
                        />
                      )}
                      <AdvancedMarker
                        position={anchor}
                        title={road.roadName}
                        zIndex={45}
                        onClick={() => setPopup({ kind: 'road', road })}
                      >
                        <div
                          className={`px-1.5 py-0.5 rounded-md border border-white text-xs font-bold shadow cursor-pointer ${
                            segColor === '#EAB308' ? 'text-[#102A43]' : 'text-white'
                          }`}
                          style={{ backgroundColor: segColor }}
                        >
                          {road.verificationStatus === 'Reopened'
                            ? tr('CLEARED', 'साफ़')
                            : tr('ROAD', 'सड़क')}
                        </div>
                      </AdvancedMarker>
                    </React.Fragment>
                  );
                })}

            {/* Hazards / SACHET */}
            {layers.hazards &&
              externalHazards
                .filter((h) => isValidIndiaCoordinate(h.lat, h.lng))
                .slice(0, 15)
                .map((hz) => (
                  <AdvancedMarker
                    key={`hz-${hz.id}`}
                    position={{ lat: hz.lat!, lng: hz.lng! }}
                    title={hz.title}
                    zIndex={25}
                    onClick={() =>
                      setPopup({
                        kind: 'hazard',
                        title: hz.title,
                        detail: `${hz.sourceLabel} · ${hz.severity}`,
                        lat: hz.lat!,
                        lng: hz.lng!,
                      })
                    }
                  >
                    <div className="w-5 h-5 rounded-full bg-[#F28C38] border-2 border-white shadow flex items-center justify-center text-white text-xs font-bold cursor-pointer">
                      !
                    </div>
                  </AdvancedMarker>
                ))}

            {layers.hazards &&
              sachetAlerts
                .filter((a) => isValidIndiaCoordinate(a.lat, a.lng))
                .slice(0, 10)
                .map((al) => (
                  <AdvancedMarker
                    key={`sac-${al.identifier}`}
                    position={{ lat: al.lat!, lng: al.lng! }}
                    title={al.disasterType}
                    zIndex={24}
                    onClick={() =>
                      setPopup({
                        kind: 'hazard',
                        title: `NDMA SACHET: ${al.disasterType}`,
                        detail: al.areaDescription,
                        lat: al.lat!,
                        lng: al.lng!,
                      })
                    }
                  >
                    <div className="w-5 h-5 rounded-full bg-[#B91C1C] border-2 border-white shadow flex items-center justify-center text-white text-xs font-bold cursor-pointer">
                      !
                    </div>
                  </AdvancedMarker>
                ))}

            {/* InfoWindow */}
            {popup && (
              <InfoWindow
                position={
                  popup.kind === 'request'
                    ? { lat: popup.req.lat!, lng: popup.req.lng! }
                    : popup.kind === 'unit'
                      ? { lat: popup.unit.lastLat!, lng: popup.unit.lastLng! }
                      : popup.kind === 'facility'
                        ? { lat: popup.fac.lat, lng: popup.fac.lng }
                        : popup.kind === 'road'
                          ? popup.road.pathCoords[0]
                          : { lat: popup.lat, lng: popup.lng }
                }
                onCloseClick={() => setPopup(null)}
              >
                <div className="p-1 max-w-[240px] text-xs text-[#102A43] space-y-1">
                  {popup.kind === 'request' && (
                    <>
                      <div className="font-bold text-[#D94B4B]">
                        {popup.req.referenceCode} · {translateRescueCategory(language, popup.req.category)}
                      </div>
                      <div>
                        {popup.req.zoneName}, {popup.req.district}
                      </div>
                      <div className="text-xs text-slate-600">
                        {tr('Urgency:', 'तात्कालिकता:')}{' '}
                        <strong>{translateUrgency(language, popup.req.urgency)}</strong> ·{' '}
                        {tr('Status:', 'स्थिति:')}{' '}
                        <strong>{translateRescueStatus(language, popup.req.status)}</strong>
                      </div>
                    </>
                  )}
                  {popup.kind === 'unit' && (
                    <>
                      <div className="font-bold text-[#087E8B] flex items-center gap-1.5">
                        <span>{popup.unit.callSign}</span>
                        {popup.unit.incidentId?.startsWith('TRN-') && (
                          <span className="px-1.5 py-0.5 rounded bg-[#087E8B]/10 text-[#087E8B] text-[10px] font-semibold">
                            {tr('Simulated GPS', 'सिम्युलेटेड GPS')}
                          </span>
                        )}
                      </div>
                      <div>
                        {popup.unit.unitType} · {translateRescueUnitStatus(language, popup.unit.status)}
                      </div>
                      {popup.unit.lastLocationAt && (
                        <div className="text-xs text-slate-600">
                          GPS: {formatTimestamp(popup.unit.lastLocationAt, language)}
                        </div>
                      )}
                    </>
                  )}
                  {popup.kind === 'facility' && (
                    <>
                      <div className="font-bold text-[#087E8B]">
                        {popup.isShelter ? tr('Shelter / Relief: ', 'आश्रय / राहत: ') : ''}
                        {popup.fac.name}
                      </div>
                      <div>
                        {popup.fac.facilityType} · {popup.fac.districtName}
                      </div>
                      <div className="text-xs text-slate-600">
                        {tr('Status:', 'स्थिति:')}{' '}
                        {translateOperationalStatus(language, popup.fac.operationalStatus)} (
                        {popup.fac.verificationStatus})
                      </div>
                    </>
                  )}
                  {popup.kind === 'road' && (
                    <>
                      <div className="font-bold text-[#D94B4B]">{popup.road.roadName}</div>
                      <div>
                        {translateRoadObstruction(language, popup.road.obstructionType)} ·{' '}
                        {translateRoadVerification(language, popup.road.verificationStatus)}
                      </div>
                      <div className="text-xs text-slate-600">
                        {popup.road.notes || popup.road.segmentLabel}
                      </div>
                    </>
                  )}
                  {popup.kind === 'hazard' && (
                    <>
                      <div className="font-bold text-[#C26518]">{popup.title}</div>
                      <div className="text-xs text-slate-600">{popup.detail}</div>
                    </>
                  )}
                </div>
              </InfoWindow>
            )}
          </GoogleMap>
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center space-y-3 bg-[#E7F0F4] dark:bg-[#0D2134]">
            <div className="w-12 h-12 rounded-2xl bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E] flex items-center justify-center">
              <WifiOff className="w-5 h-5 text-[#F28C38]" />
            </div>
            <div className="space-y-1 max-w-md">
              <div className="text-sm font-bold text-[#102A43] dark:text-white">
                {quotaExhausted
                  ? tr('Google Maps Quota Temporarily Exhausted', 'Google Maps कोटा अस्थायी रूप से समाप्त')
                  : tr('Interactive Map Fallback Mode', 'इंटरैक्टिव मानचित्र वैकल्पिक मोड')}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                {tr(
                  'Real-time emergency coordinates, unit GPS telemetry, and official dispatch workflows remain active. Use Google Maps externally for turn-by-turn navigation.',
                  'रीयल-टाइम आपातकालीन निर्देशांक, इकाई GPS टेलीमेट्री और आधिकारिक डिस्पैच कार्यप्रवाह सक्रिय हैं। टर्न-बाय-टर्न नेविगेशन के लिए बाहरी रूप से Google Maps का उपयोग करें।'
                )}
              </p>
              {activeEmergencyCoords && (
                <p className="text-xs font-mono font-semibold text-[#087E8B] pt-1">
                  {tr('Incident Coordinates:', 'घटना निर्देशांक:')} {activeEmergencyCoords.lat.toFixed(5)},{' '}
                  {activeEmergencyCoords.lng.toFixed(5)}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setRetrySeed((s) => s + 1)}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-xs font-semibold text-[#102A43] dark:text-white hover:border-[#087E8B] cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#087E8B]" />
              <span>{tr('Retry Map', 'मानचित्र पुनः प्रयास करें')}</span>
            </button>
          </div>
        )}

        {/* Bottom-Left Compact Map Legend */}
        <div className="absolute bottom-3 left-3 z-10 hidden sm:flex flex-wrap items-center gap-x-3.5 gap-y-1 px-3 py-1.5 rounded-xl bg-white/95 dark:bg-[#102A43]/95 border border-[#DCE6EE] dark:border-[#234B6E] shadow-md text-xs font-semibold text-[#102A43] dark:text-slate-200 max-w-[70%]">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#D94B4B]" />
            <span>{tr('Emergency Location', 'आपातकालीन स्थान')}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#087E8B]" />
            <span>{tr('Ambulance / Unit', 'एम्बुलेंस / इकाई')}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#26966F]" />
            <span>{tr('Hospital', 'अस्पताल')}</span>
          </span>
          {shelterFacilities.length > 0 && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#F28C38]" />
              <span>{tr('Shelter', 'आश्रय')}</span>
            </span>
          )}
          {roadDisruptions.length > 0 && (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#D94B4B]" />
                <span>{tr('Blocked', 'अवरुद्ध')}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#F28C38]" />
                <span>{tr('Partial', 'आंशिक')}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#EAB308]" />
                <span>{tr('Caution', 'सावधानी')}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#26966F]" />
                <span>{tr('Safe Alt.', 'सुरक्षित मार्ग')}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#64748B]" />
                <span>{tr('Cleared', 'साफ़')}</span>
              </span>
            </>
          )}
          <span className="inline-flex items-center gap-1.5">
            <span className="w-4 h-0.5 bg-[#0284C7]" />
            <span>{tr('Route', 'मार्ग')}</span>
          </span>
        </div>

        {/* Bottom-Right Open in Google Maps Pill */}
        <a
          href={openGoogleMapsHref}
          target="_blank"
          rel="noopener noreferrer"
          className="absolute bottom-3 right-3 z-10 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/95 dark:bg-[#102A43]/95 border border-[#DCE6EE] dark:border-[#234B6E] hover:border-[#087E8B] text-xs font-bold text-[#102A43] dark:text-white shadow-md transition-colors"
        >
          <ShieldAlert className="w-3.5 h-3.5 text-[#087E8B]" />
          <span>{tr('Open in Google Maps', 'Google Maps में खोलें')}</span>
          <ExternalLink className="w-3 h-3 text-slate-400" />
        </a>
      </div>

      {/* Honest Telemetry Footer Strip below Map */}
      <div className="rounded-xl bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E] px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-[#102A43] dark:text-slate-200 font-medium">
          <Radio className="w-3.5 h-3.5 text-[#087E8B] shrink-0" />
          <span>
            {rescueUnits.length === 0
              ? tr('No response units registered in this scope', 'इस दायरे में कोई प्रतिक्रिया इकाई पंजीकृत नहीं है')
              : tr(
                  `${unitsWithGps.length} of ${rescueUnits.length} unit(s) sharing authorized live GPS`,
                  `${rescueUnits.length} में से ${unitsWithGps.length} इकाई अधिकृत लाइव GPS साझा कर रही है`
                )}
          </span>
        </div>
        {rescueUnits.length > unitsWithGps.length && (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
            <AlertTriangle className="w-3.5 h-3.5 text-[#F28C38]" />
            <span>
              {tr(
                `Live tracking unavailable for ${rescueUnits.length - unitsWithGps.length} unit${
                  rescueUnits.length - unitsWithGps.length > 1 ? 's' : ''
                }`,
                `${rescueUnits.length - unitsWithGps.length} इकाई के लिए लाइव ट्रैकिंग उपलब्ध नहीं है`
              )}
            </span>
          </span>
        )}
      </div>
    </div>
  );
};
