import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APILoadingStatus,
  Map as GoogleMap,
  useApiLoadingStatus,
  useMap,
} from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  Ambulance,
  Building2,
  CheckCircle2,
  Construction,
  Crosshair,
  ExternalLink,
  Layers,
  MapPin,
  RefreshCw,
  Waves,
  WifiOff,
  X,
} from 'lucide-react';
import { isValidIndiaCoordinate } from '../../data/indianStatesDistricts';
import { useLanguage } from '../../i18n/LanguageContext';
import {
  formatLocalizedNumber,
  translateAvailability,
  translateRescueCategory,
  translateRescueUnitStatus,
  translateRoadObstruction,
  translateRoadVerification,
} from '../../i18n/translations';
import type {
  FacilityMapPoint,
  RescueUnit,
  RoadDisruption,
  SituationReportPayload,
  SituationRescueItem,
} from '../../types/suraksha';
import { formatTimestamp } from '../ui/EvidenceBadge';

export type SelectedMapTarget =
  | { kind: 'road'; rd: RoadDisruption }
  | { kind: 'rescue'; req: SituationRescueItem }
  | { kind: 'unit'; unit: RescueUnit }
  | { kind: 'hospital'; hospital: FacilityMapPoint }
  | {
      kind: 'hazard';
      hazard: SituationReportPayload['roadImpact']['hazardMapMarkers'][number];
    };

interface ReportRoadImpactSectionProps {
  roadImpact: SituationReportPayload['roadImpact'];
  scope: SituationReportPayload['scope'];
  rescueRequests: SituationRescueItem[];
  activeGpsUnits: RescueUnit[];
  focusCoords?: { lat: number; lng: number; seq: number } | null;
  mapsAvailable?: boolean;
  quotaExhausted?: boolean;
}

type RoadKind = 'blocked' | 'partial' | 'caution' | 'cleared';

function classifyRoad(rd: RoadDisruption): RoadKind {
  if (rd.verificationStatus === 'Confirmed blocked') return 'blocked';
  if (rd.verificationStatus === 'Reopened') return 'cleared';
  if (rd.verificationStatus === 'Partially disrupted') return 'partial';
  if (
    rd.verificationStatus === 'Reported — awaiting verification' ||
    rd.verificationStatus === 'Reported blocked' ||
    rd.verificationStatus === 'Under verification' ||
    rd.verificationStatus === 'Unknown' ||
    rd.severity === 'caution'
  ) {
    return 'caution';
  }
  return 'partial';
}

function getRoadColor(kind: RoadKind): string {
  if (kind === 'blocked') return '#D94B4B';
  if (kind === 'partial') return '#F28C38';
  if (kind === 'caution') return '#EAB308';
  return '#64748B';
}

function getRoadBadgeClass(kind: RoadKind): string {
  if (kind === 'blocked') return 'bg-[#D94B4B]/12 text-[#B91C1C] dark:text-[#FCA5A5]';
  if (kind === 'partial') return 'bg-[#F28C38]/15 text-[#B45309] dark:text-[#FDBA74]';
  if (kind === 'caution') return 'bg-[#EAB308]/18 text-[#A16207] dark:text-[#FDE047]';
  return 'bg-slate-200/80 text-slate-700 dark:bg-[#173B57] dark:text-slate-200';
}

/** Smoothly interpolates live ambulance/unit markers only when actual coordinates change */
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
    const duration = 850;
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
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [targetLat, targetLng]);

  return (
    <AdvancedMarker
      position={pos}
      title={`${unit.callSign} (${unit.unitType})`}
      zIndex={80}
      onClick={onClick}
    >
      <div className="flex flex-col items-center cursor-pointer">
        <div
          className={`w-7 h-7 rounded-full bg-[#0B8793] border-2 border-white shadow-md flex items-center justify-center text-white transition-transform ${
            selected ? 'scale-110 ring-2 ring-[#102A43]' : ''
          }`}
        >
          <Ambulance className="w-3.5 h-3.5" />
        </div>
        {unit.incidentId?.startsWith('TRN-') && (
          <span className="mt-0.5 px-1.5 py-0.2 rounded bg-white/95 text-[#C26518] border border-[#F28C38]/40 text-[9px] font-bold shadow-xs whitespace-nowrap">
            DEMO
          </span>
        )}
      </div>
    </AdvancedMarker>
  );
};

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
    const t = setTimeout(triggerResize, 220);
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

function FloodZoneOverlay({
  geojson,
  visible,
}: {
  geojson: unknown | null;
  visible: boolean;
}) {
  const map = useMap();

  useEffect(() => {
    if (!map || !geojson || !visible || typeof google === 'undefined') return;
    const raw =
      typeof geojson === 'string'
        ? (() => {
            try {
              return JSON.parse(geojson);
            } catch {
              return null;
            }
          })()
        : geojson;
    if (!raw || typeof raw !== 'object') return;

    const payload =
      (raw as { type?: string }).type === 'Feature' ||
      (raw as { type?: string }).type === 'FeatureCollection'
        ? raw
        : { type: 'Feature', geometry: raw, properties: {} };

    let added: google.maps.Data.Feature[] = [];
    try {
      added = map.data.addGeoJson(payload);
      map.data.setStyle({
        strokeColor: '#F28C38',
        strokeOpacity: 0.72,
        strokeWeight: 1.75,
        fillColor: '#F28C38',
        fillOpacity: 0.14,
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

function RoadNetworkOverlay({
  disruptions,
  showBlocked,
  showPartial,
  showCaution,
  showCleared,
  showSafeRoutes,
  selectedRoadId,
  onSelectRoad,
}: {
  disruptions: RoadDisruption[];
  showBlocked: boolean;
  showPartial: boolean;
  showCaution: boolean;
  showCleared: boolean;
  showSafeRoutes: boolean;
  selectedRoadId: string | null;
  onSelectRoad: (rd: RoadDisruption) => void;
}) {
  const map = useMap();
  const selectRef = useRef(onSelectRoad);
  selectRef.current = onSelectRoad;

  useEffect(() => {
    if (!map || typeof google === 'undefined') return;
    const lines: google.maps.Polyline[] = [];

    for (const rd of disruptions) {
      const kind = classifyRoad(rd);
      if (kind === 'blocked' && !showBlocked) continue;
      if (kind === 'partial' && !showPartial) continue;
      if (kind === 'caution' && !showCaution) continue;
      if (kind === 'cleared' && !showCleared) continue;

      if (Array.isArray(rd.pathCoords) && rd.pathCoords.length >= 2) {
        const isSelected = rd.id === selectedRoadId;
        const color = getRoadColor(kind);
        const dashed = kind === 'cleared';
        const line = new google.maps.Polyline({
          map,
          path: rd.pathCoords,
          strokeColor: color,
          strokeOpacity: dashed ? 0 : isSelected ? 1 : 0.88,
          strokeWeight: isSelected ? 6 : 4.5,
          icons: dashed
            ? [
                {
                  icon: { path: 'M 0,-1 0,1', strokeOpacity: 0.85, scale: 3 },
                  offset: '0',
                  repeat: '12px',
                },
              ]
            : undefined,
          zIndex: isSelected ? 55 : 42,
        });
        line.addListener('click', () => selectRef.current(rd));
        lines.push(line);
      }

      // Alternate route is GREEN only when explicitly verified/confirmed safe; otherwise neutral dashed
      if (
        showSafeRoutes &&
        Array.isArray(rd.alternatePathCoords) &&
        rd.alternatePathCoords.length >= 2
      ) {
        const isConfirmedSafe = Boolean(rd.alternateRouteLabel && rd.verifiedByName);
        const altColor = isConfirmedSafe ? '#26966F' : '#475569';
        const altLine = new google.maps.Polyline({
          map,
          path: rd.alternatePathCoords,
          strokeColor: altColor,
          strokeOpacity: isConfirmedSafe ? 0.9 : 0,
          strokeWeight: 4,
          icons: isConfirmedSafe
            ? undefined
            : [
                {
                  icon: { path: 'M 0,-1 0,1', strokeOpacity: 0.8, scale: 2.6 },
                  offset: '0',
                  repeat: '12px',
                },
              ],
          zIndex: 36,
        });
        altLine.addListener('click', () => selectRef.current(rd));
        lines.push(altLine);
      }
    }

    return () => {
      lines.forEach((l) => l.setMap(null));
    };
  }, [
    map,
    disruptions,
    showBlocked,
    showPartial,
    showCaution,
    showCleared,
    showSafeRoutes,
    selectedRoadId,
  ]);

  return null;
}

function IncidentMapController({
  centerLat,
  centerLng,
  disruptions,
  hospitals,
  units,
  focusCoords,
}: {
  centerLat: number;
  centerLng: number;
  disruptions: RoadDisruption[];
  hospitals: FacilityMapPoint[];
  units: RescueUnit[];
  focusCoords?: { lat: number; lng: number; seq: number } | null;
}) {
  const map = useMap();

  useEffect(() => {
    if (!map || !focusCoords || !isValidIndiaCoordinate(focusCoords.lat, focusCoords.lng)) return;
    map.panTo({ lat: focusCoords.lat, lng: focusCoords.lng });
    map.setZoom(13);
  }, [map, focusCoords]);

  useEffect(() => {
    if (!map || typeof google === 'undefined') return;
    const bounds = new google.maps.LatLngBounds();
    let count = 0;

    if (isValidIndiaCoordinate(centerLat, centerLng)) {
      bounds.extend({ lat: centerLat, lng: centerLng });
      count += 1;
    }
    disruptions.forEach((rd) => {
      rd.pathCoords.forEach((pt) => {
        if (isValidIndiaCoordinate(pt.lat, pt.lng)) {
          bounds.extend(pt);
          count += 1;
        }
      });
    });
    units.forEach((u) => {
      if (u.lastLat != null && u.lastLng != null && isValidIndiaCoordinate(u.lastLat, u.lastLng)) {
        bounds.extend({ lat: u.lastLat, lng: u.lastLng });
        count += 1;
      }
    });
    hospitals.slice(0, 8).forEach((h) => {
      if (isValidIndiaCoordinate(h.lat, h.lng)) {
        bounds.extend({ lat: h.lat, lng: h.lng });
        count += 1;
      }
    });

    if (count >= 2) {
      map.fitBounds(bounds, { top: 44, right: 44, bottom: 44, left: 44 });
    } else if (isValidIndiaCoordinate(centerLat, centerLng)) {
      map.panTo({ lat: centerLat, lng: centerLng });
      map.setZoom(11);
    }
  }, [map, centerLat, centerLng, disruptions, hospitals, units]);

  return null;
}

export const ReportRoadImpactSection: React.FC<ReportRoadImpactSectionProps> = ({
  roadImpact,
  scope,
  rescueRequests,
  activeGpsUnits,
  focusCoords = null,
  mapsAvailable = false,
  quotaExhausted = false,
}) => {
  const { language, tr } = useLanguage();
  const apiStatus = useApiLoadingStatus();
  const [retrySeed, setRetrySeed] = useState(0);
  const canRenderGoogleMap =
    mapsAvailable &&
    !quotaExhausted &&
    apiStatus !== APILoadingStatus.FAILED &&
    apiStatus !== APILoadingStatus.AUTH_FAILURE;

  const [showBlocked, setShowBlocked] = useState(true);
  const [showPartial, setShowPartial] = useState(true);
  const [showCaution, setShowCaution] = useState(true);
  const [showSafeRoutes, setShowSafeRoutes] = useState(true);
  const [showCleared, setShowCleared] = useState(true);
  const [showUnits, setShowUnits] = useState(true);
  const [showHospitals, setShowHospitals] = useState(true);
  const [showHazards, setShowHazards] = useState(true);

  const [selectedTarget, setSelectedTarget] = useState<SelectedMapTarget | null>(() =>
    roadImpact.disruptions[0] ? { kind: 'road', rd: roadImpact.disruptions[0] } : null
  );
  const [localFocus, setLocalFocus] = useState<{ lat: number; lng: number; seq: number } | null>(
    focusCoords
  );

  useEffect(() => {
    if (focusCoords) setLocalFocus(focusCoords);
  }, [focusCoords]);

  useEffect(() => {
    if (selectedTarget?.kind === 'road') {
      const updated = roadImpact.disruptions.find((r) => r.id === selectedTarget.rd.id);
      if (!updated) {
        setSelectedTarget(
          roadImpact.disruptions[0] ? { kind: 'road', rd: roadImpact.disruptions[0] } : null
        );
      }
    } else if (!selectedTarget && roadImpact.disruptions[0]) {
      setSelectedTarget({ kind: 'road', rd: roadImpact.disruptions[0] });
    }
  }, [roadImpact.disruptions, selectedTarget]);

  const defaultCenter = useMemo(() => {
    if (scope.lat != null && scope.lng != null && isValidIndiaCoordinate(scope.lat, scope.lng)) {
      return { lat: scope.lat, lng: scope.lng };
    }
    const firstPt = roadImpact.disruptions[0]?.pathCoords?.[0];
    if (firstPt && isValidIndiaCoordinate(firstPt.lat, firstPt.lng)) return firstPt;
    const firstHosp = roadImpact.nearbyHospitals[0];
    if (firstHosp && isValidIndiaCoordinate(firstHosp.lat, firstHosp.lng)) {
      return { lat: firstHosp.lat, lng: firstHosp.lng };
    }
    return { lat: 20.5937, lng: 78.9629 };
  }, [scope.lat, scope.lng, roadImpact.disruptions, roadImpact.nearbyHospitals]);

  const selectedRoadId = selectedTarget?.kind === 'road' ? selectedTarget.rd.id : null;

  return (
    <section className="suraksha-card overflow-hidden">
      {/* Compact Map Bar + Layer Toggles */}
      <div className="px-4 py-2.5 border-b border-[#DCE6EE] dark:border-[#234B6E] bg-[#F8FAFC]/85 dark:bg-[#0D2134] flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          <span className="w-7 h-7 rounded-lg bg-[#EDF8FA] dark:bg-[#0B3044] text-[#0B8793] flex items-center justify-center">
            <Layers className="w-4 h-4" />
          </span>
          <h2 className="text-sm font-bold text-[#102A43] dark:text-white">
            {tr('Incident Map & Road Conditions', 'घटना मानचित्र एवं सड़क स्थिति')}
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400 hidden sm:inline">
            · {scope.locationLabel}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold">
          {[
            { label: tr('Blocked', 'अवरुद्ध'), active: showBlocked, toggle: () => setShowBlocked((v) => !v), color: '#D94B4B' },
            { label: tr('Partially Open', 'आंशिक खुला'), active: showPartial, toggle: () => setShowPartial((v) => !v), color: '#F28C38' },
            { label: tr('Caution / Unverified', 'चेतावनी / असत्यापित'), active: showCaution, toggle: () => setShowCaution((v) => !v), color: '#EAB308' },
            { label: tr('Verified Safe', 'सत्यापित सुरक्षित'), active: showSafeRoutes, toggle: () => setShowSafeRoutes((v) => !v), color: '#26966F' },
            { label: tr('Cleared', 'खुला'), active: showCleared, toggle: () => setShowCleared((v) => !v), color: '#64748B' },
            { label: tr('Units', 'यूनिट'), active: showUnits, toggle: () => setShowUnits((v) => !v), color: '#087E8B' },
            { label: tr('Hospitals', 'अस्पताल'), active: showHospitals, toggle: () => setShowHospitals((v) => !v), color: '#0F766E' },
            { label: tr('Hazard/Flood', 'आपदा/बाढ़'), active: showHazards, toggle: () => setShowHazards((v) => !v), color: '#F28C38' },
          ].map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={item.toggle}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border transition-colors cursor-pointer ${
                item.active
                  ? 'bg-white dark:bg-[#102A43] border-[#0B8793]/40 text-[#102A43] dark:text-white shadow-2xs'
                  : 'bg-transparent border-[#DCE6EE] dark:border-[#234B6E] text-slate-400 opacity-65'
              }`}
            >
              <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Main Split: Dominant Map + Compact Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12">
        <div className="lg:col-span-8 relative h-[360px] sm:h-[430px] bg-[#EDF5FB] dark:bg-[#0D2134] border-b lg:border-b-0 lg:border-r border-[#DCE6EE] dark:border-[#234B6E]">
          {canRenderGoogleMap ? (
            <GoogleMap
              key={`report-map-${retrySeed}`}
              defaultCenter={defaultCenter}
              defaultZoom={11}
              mapId="DEMO_MAP_ID"
              internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              disableDefaultUI={false}
              mapTypeControl={false}
              streetViewControl={false}
              gestureHandling="greedy"
              className="w-full h-full"
            >
              <MapAutoResize />
              <IncidentMapController
                centerLat={defaultCenter.lat}
                centerLng={defaultCenter.lng}
                disruptions={roadImpact.disruptions}
                hospitals={roadImpact.nearbyHospitals}
                units={activeGpsUnits}
                focusCoords={localFocus}
              />

              <FloodZoneOverlay
                geojson={roadImpact.districtBoundaryGeojson}
                visible={showHazards && roadImpact.showFloodZoneOverlay}
              />

              <RoadNetworkOverlay
                disruptions={roadImpact.disruptions}
                showBlocked={showBlocked}
                showPartial={showPartial}
                showCaution={showCaution}
                showCleared={showCleared}
                showSafeRoutes={showSafeRoutes}
                selectedRoadId={selectedRoadId}
                onSelectRoad={(rd) => setSelectedTarget({ kind: 'road', rd })}
              />

              {/* Incident Epicenter Pin */}
              {scope.lat != null && scope.lng != null && isValidIndiaCoordinate(scope.lat, scope.lng) && (
                <AdvancedMarker
                  position={{ lat: scope.lat, lng: scope.lng }}
                  title={`${scope.locationLabel} (${scope.disasterType || 'Incident'})`}
                  zIndex={90}
                >
                  <div className="relative flex items-center justify-center">
                    <span className="absolute w-9 h-9 rounded-full bg-[#D94B4B]/25 animate-ping" />
                    <div className="relative w-7 h-7 rounded-full bg-[#102A43] border-2 border-white shadow-md flex items-center justify-center text-white">
                      <Crosshair className="w-3.5 h-3.5" />
                    </div>
                  </div>
                </AdvancedMarker>
              )}

              {/* Road Disruption Pins */}
              {roadImpact.disruptions.map((rd) => {
                const kind = classifyRoad(rd);
                if (kind === 'blocked' && !showBlocked) return null;
                if (kind === 'partial' && !showPartial) return null;
                if (kind === 'caution' && !showCaution) return null;
                if (kind === 'cleared' && !showCleared) return null;
                const pt = rd.pathCoords[0];
                if (!pt || !isValidIndiaCoordinate(pt.lat, pt.lng)) return null;
                return (
                  <AdvancedMarker
                    key={`rd-pin-${rd.id}`}
                    position={pt}
                    title={`${rd.roadName} · ${rd.verificationStatus}`}
                    zIndex={selectedRoadId === rd.id ? 85 : 60}
                    onClick={() => setSelectedTarget({ kind: 'road', rd })}
                  >
                    <div
                      className={`w-6 h-6 rounded-full border-2 border-white shadow flex items-center justify-center text-white cursor-pointer ${
                        selectedRoadId === rd.id ? 'ring-2 ring-[#102A43] scale-110' : ''
                      }`}
                      style={{ backgroundColor: getRoadColor(kind) }}
                    >
                      {kind === 'cleared' ? (
                        <CheckCircle2 className="w-3 h-3" />
                      ) : (
                        <AlertTriangle className="w-3 h-3" />
                      )}
                    </div>
                  </AdvancedMarker>
                );
              })}

              {/* Rescue Request Emergency Pins */}
              {showUnits &&
                rescueRequests.map((req) => {
                  if (req.lat == null || req.lng == null || !isValidIndiaCoordinate(req.lat, req.lng)) {
                    return null;
                  }
                  const isSel = selectedTarget?.kind === 'rescue' && selectedTarget.req.id === req.id;
                  return (
                    <AdvancedMarker
                      key={`req-pin-${req.id}`}
                      position={{ lat: req.lat, lng: req.lng }}
                      title={`${req.referenceCode} · ${req.category}`}
                      zIndex={68}
                      onClick={() => setSelectedTarget({ kind: 'rescue', req })}
                    >
                      <div
                        className={`w-6 h-6 rounded-full bg-[#D94B4B] border-2 border-white shadow flex items-center justify-center text-white cursor-pointer ${
                          isSel ? 'ring-2 ring-[#102A43] scale-110' : ''
                        }`}
                      >
                        <MapPin className="w-3 h-3" />
                      </div>
                    </AdvancedMarker>
                  );
                })}

              {/* Authorised GPS Ambulance / Rescue Unit Pins */}
              {showUnits &&
                activeGpsUnits.map((unit) => (
                  <AnimatedUnitMarker
                    key={`unit-${unit.id}`}
                    unit={unit}
                    selected={selectedTarget?.kind === 'unit' && selectedTarget.unit.id === unit.id}
                    onClick={() => setSelectedTarget({ kind: 'unit', unit })}
                  />
                ))}

              {/* Relevant Nearby Hospitals */}
              {showHospitals &&
                roadImpact.nearbyHospitals.map((h) => {
                  if (!isValidIndiaCoordinate(h.lat, h.lng)) return null;
                  const isSel = selectedTarget?.kind === 'hospital' && selectedTarget.hospital.id === h.id;
                  return (
                    <AdvancedMarker
                      key={`hosp-${h.id}`}
                      position={{ lat: h.lat, lng: h.lng }}
                      title={h.name}
                      zIndex={isSel ? 75 : 50}
                      onClick={() => setSelectedTarget({ kind: 'hospital', hospital: h })}
                    >
                      <div
                        className={`w-6 h-6 rounded-lg bg-white border ${
                          isSel ? 'border-[#102A43] ring-2 ring-[#087E8B] scale-110' : 'border-[#087E8B]'
                        } shadow flex items-center justify-center text-[#087E8B] cursor-pointer`}
                      >
                        <Building2 className="w-3.5 h-3.5" />
                      </div>
                    </AdvancedMarker>
                  );
                })}

              {/* Hazard / CWC Observation Pins */}
              {showHazards &&
                roadImpact.hazardMapMarkers.map((hz) => {
                  const isSel = selectedTarget?.kind === 'hazard' && selectedTarget.hazard.id === hz.id;
                  return (
                    <AdvancedMarker
                      key={hz.id}
                      position={{ lat: hz.lat, lng: hz.lng }}
                      title={hz.label}
                      zIndex={55}
                      onClick={() => setSelectedTarget({ kind: 'hazard', hazard: hz })}
                    >
                      <div
                        className={`w-6 h-6 rounded-full bg-[#F28C38] border-2 border-white shadow flex items-center justify-center text-white cursor-pointer ${
                          isSel ? 'ring-2 ring-[#102A43] scale-110' : ''
                        }`}
                      >
                        <Waves className="w-3 h-3" />
                      </div>
                    </AdvancedMarker>
                  );
                })}
            </GoogleMap>
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center text-center p-6 space-y-1.5">
              <WifiOff className="w-6 h-6 text-slate-400" />
              <div className="text-sm font-bold text-[#102A43] dark:text-white">
                {tr('Map Preview Unavailable', 'मानचित्र पूर्वावलोकन उपलब्ध नहीं')}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm">
                {tr(
                  'Google Maps quota or key unavailable. Inspect recorded roads and nearby facilities in the right panel.',
                  'Google Maps कोटा या कुंजी उपलब्ध नहीं है। दाईं ओर के पैनल में दर्ज सड़कें और नजदीकी अस्पताल देखें।'
                )}
              </p>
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

          {/* Compact Map Legend Overlay (Consistent 5-Color Road System) */}
          <div className="absolute bottom-2.5 left-2.5 z-10 rounded-xl bg-white/95 dark:bg-[#102A43]/95 backdrop-blur-sm border border-[#DCE6EE] dark:border-[#234B6E] px-2.5 py-1.5 shadow-sm flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-[#102A43] dark:text-slate-200">
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-1 rounded bg-[#D94B4B]" /> {tr('Blocked', 'अवरुद्ध')}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-1 rounded bg-[#F28C38]" /> {tr('Partially Open', 'आंशिक खुला')}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-1 rounded bg-[#EAB308]" /> {tr('Caution / Unverified', 'चेतावनी / असत्यापित')}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-1 rounded bg-[#26966F]" /> {tr('Verified Safe', 'सत्यापित सुरक्षित')}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-1 rounded bg-[#64748B]" /> {tr('Cleared', 'खुला')}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-[#087E8B]" /> {tr('Unit GPS', 'यूनिट GPS')}
            </span>
          </div>
        </div>

        {/* Right Side: Selected Marker Inspector + Compact Road List */}
        <div className="lg:col-span-4 p-4 flex flex-col justify-between gap-3 bg-white dark:bg-[#102A43] max-h-[430px] overflow-y-auto">
          {/* Active Selected Marker Detail Card */}
          <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] p-3.5 space-y-2">
            {selectedTarget ? (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-[#087E8B] dark:text-[#12A6A0]">
                    {selectedTarget.kind === 'road'
                      ? tr('Road Condition', 'सड़क स्थिति')
                      : selectedTarget.kind === 'rescue'
                        ? tr('Rescue Emergency Pin', 'बचाव आपात पिन')
                        : selectedTarget.kind === 'unit'
                          ? tr('Response Unit GPS', 'प्रतिक्रिया यूनिट GPS')
                          : selectedTarget.kind === 'hospital'
                            ? tr('Nearby Hospital', 'नजदीकी अस्पताल')
                            : tr('Hazard / River Telemetry', 'आपदा / नदी टेलीमेट्री')}
                  </div>
                  <button
                    type="button"
                    aria-label={tr('Clear selection', 'चयन साफ़ करें')}
                    onClick={() => setSelectedTarget(null)}
                    className="text-slate-400 hover:text-slate-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {selectedTarget.kind === 'road' && (() => {
                  const rd = selectedTarget.rd;
                  const kind = classifyRoad(rd);
                  return (
                    <div className="space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[#102A43] dark:text-white">{rd.roadName}</span>
                        <span className={`px-2 py-0.5 rounded text-xs font-semibold ${getRoadBadgeClass(kind)}`}>
                          {translateRoadVerification(language, rd.verificationStatus)}
                        </span>
                      </div>
                      <div className="text-slate-600 dark:text-slate-300">
                        {rd.districtName} · {translateRoadObstruction(language, rd.obstructionType)} · {rd.segmentLabel}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {tr('Updated:', 'अद्यतन:')} {formatTimestamp(rd.updatedAt, language)} · {rd.sourceName}
                      </div>
                      {rd.alternateRouteLabel && (
                        <div className="pt-1 text-xs font-semibold text-[#26966F] dark:text-[#34D399]">
                          {rd.verifiedByName
                            ? `${tr('Verified Alternate:', 'सत्यापित वैकल्पिक मार्ग:')} ${rd.alternateRouteLabel}`
                            : `${tr('Available Route (Unverified Conditions):', 'उपलब्ध मार्ग (असत्यापित स्थिति):')} ${rd.alternateRouteLabel}`}
                        </div>
                      )}
                    </div>
                  );
                })()}

                {selectedTarget.kind === 'rescue' && (() => {
                  const req = selectedTarget.req;
                  const isSimReq = Boolean(scope.isTraining || req.referenceCode?.startsWith('TRN-'));
                  return (
                    <div className="space-y-1 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono font-bold text-[#102A43] dark:text-white">
                          {req.referenceCode} · {translateRescueCategory(language, req.category)}
                        </span>
                        {isSimReq && (
                          <span className="px-1.5 py-0.5 rounded bg-[#FEF6EB] text-[#C26518] border border-[#F5DCB8] text-[10px] font-bold">
                            {tr('DEMO / SIMULATED', 'डेमो / सिम्युलेटेड')}
                          </span>
                        )}
                      </div>
                      <div className="text-slate-600 dark:text-slate-300">
                        {req.assignedUnitCallSign
                          ? `${tr('Unit:', 'टीम:')} ${req.assignedUnitCallSign}`
                          : tr('Awaiting Response Assignment', 'प्रतिक्रिया टीम असाइनमेंट प्रतीक्षित')}{' '}
                        · {req.arrivalLabel}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {req.unitGpsAuthorised && req.unitLastLocationAt
                          ? `${tr('Last GPS:', 'अंतिम GPS:')} ${formatTimestamp(req.unitLastLocationAt, language)}`
                          : `${tr('Updated:', 'अद्यतन:')} ${formatTimestamp(req.updatedAt, language)}`}
                      </div>
                    </div>
                  );
                })()}

                {selectedTarget.kind === 'unit' && (() => {
                  const u = selectedTarget.unit;
                  const isSimUnit = Boolean(scope.isTraining || u.incidentId?.startsWith('TRN-'));
                  return (
                    <div className="space-y-1 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-[#102A43] dark:text-white">
                          {u.callSign} ({u.unitType})
                        </span>
                        {isSimUnit && (
                          <span className="px-1.5 py-0.5 rounded bg-[#FEF6EB] text-[#C26518] border border-[#F5DCB8] text-[10px] font-bold">
                            {tr('DEMO / SIMULATED', 'डेमो / सिम्युलेटेड')}
                          </span>
                        )}
                      </div>
                      <div className="text-slate-600 dark:text-slate-300">
                        {tr('Status:', 'स्थिति:')} {translateRescueUnitStatus(language, u.status)} ·{' '}
                        {tr('Base:', 'आधार क्षेत्र:')} {u.baseDistrict}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {tr('GPS Update:', 'GPS अपडेट:')} {formatTimestamp(u.lastLocationAt || u.updatedAt, language)}
                      </div>
                    </div>
                  );
                })()}

                {selectedTarget.kind === 'hospital' && (() => {
                  const h = selectedTarget.hospital;
                  const capabilities = [
                    h.oxygenStatus && h.oxygenStatus !== 'unknown'
                      ? `${tr('O₂:', 'ऑक्सीजन:')} ${translateAvailability(language, h.oxygenStatus)}`
                      : null,
                    h.dialysisStatus && h.dialysisStatus !== 'unknown'
                      ? `${tr('Dialysis:', 'डायलिसिस:')} ${translateAvailability(language, h.dialysisStatus)}`
                      : null,
                    h.icuBedsAvailable != null
                      ? `${tr('ICU Free:', 'खाली ICU:')} ${formatLocalizedNumber(h.icuBedsAvailable, language)}`
                      : null,
                  ].filter(Boolean);
                  return (
                    <div className="space-y-1.5 text-xs">
                      <div className="font-bold text-[#102A43] dark:text-white">{h.name}</div>
                      <div className="text-slate-600 dark:text-slate-300">
                        {h.facilityType}
                        {h.distanceKm != null ? ` · ${h.distanceKm} ${tr('km away', 'किमी दूर')}` : ''}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {capabilities.length > 0
                          ? `${tr('Verified:', 'सत्यापित:')} ${capabilities.join(' · ')}`
                          : `${h.sourceLabel} (${tr('live capabilities not reported', 'लाइव क्षमता दर्ज नहीं')})`}
                      </div>
                      <a
                        href={`https://www.google.com/maps/dir/?api=1&destination=${h.lat},${h.lng}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#087E8B] hover:underline"
                      >
                        <span>{tr('Navigate in Google Maps', 'Google Maps में नेविगेट करें')}</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  );
                })()}

                {selectedTarget.kind === 'hazard' && (() => {
                  const hz = selectedTarget.hazard;
                  return (
                    <div className="space-y-1 text-xs">
                      <div className="font-bold text-[#102A43] dark:text-white">{hz.label}</div>
                      <div className="text-slate-600 dark:text-slate-300">{hz.detail}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {tr('Observed:', 'दर्ज समय:')} {formatTimestamp(hz.observedAt, language)}
                      </div>
                    </div>
                  );
                })()}
              </>
            ) : (
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {tr(
                  'Select any road line, hospital, response unit, or hazard marker on the map to view verified details.',
                  'सत्यापित विवरण देखने के लिए मानचित्र पर किसी भी सड़क मार्ग, अस्पताल, बचाव टीम या आपदा चिह्न को चुनें।'
                )}
              </div>
            )}
          </div>

          {/* Compact Recorded Roads List */}
          <div className="flex-1 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1">
                <Construction className="w-3.5 h-3.5 text-[#D94B4B]" />
                <span>
                  {tr('Recorded Roads', 'दर्ज सड़कें')} (
                  {formatLocalizedNumber(roadImpact.disruptions.length, language)})
                </span>
              </span>
              <span className="tabular-nums">
                {formatLocalizedNumber(roadImpact.nearbyHospitals.length, language)}{' '}
                {tr('nearby hospitals', 'नजदीकी अस्पताल')}
              </span>
            </div>

            {roadImpact.disruptions.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#DCE6EE] dark:border-[#234B6E] px-3 py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                {tr('No active records for this incident.', 'इस घटना के लिए कोई सक्रिय रिकॉर्ड नहीं है।')}
              </div>
            ) : (
              <div className="space-y-1.5">
                {roadImpact.disruptions.slice(0, 6).map((rd) => {
                  const kind = classifyRoad(rd);
                  const isSel = selectedRoadId === rd.id;
                  return (
                    <button
                      key={rd.id}
                      type="button"
                      onClick={() => {
                        setSelectedTarget({ kind: 'road', rd });
                        if (rd.pathCoords[0]) {
                          setLocalFocus({
                            lat: rd.pathCoords[0].lat,
                            lng: rd.pathCoords[0].lng,
                            seq: Date.now(),
                          });
                        }
                      }}
                      className={`w-full text-left px-3 py-2 rounded-xl border transition-colors flex items-center justify-between gap-2 ${
                        isSel
                          ? 'bg-[#087E8B]/8 border-[#087E8B]/40'
                          : 'bg-white dark:bg-[#102A43] border-[#DCE6EE] dark:border-[#234B6E] hover:border-[#087E8B]/40'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#102A43] dark:text-white truncate">
                          {rd.roadName}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {rd.segmentLabel} · {rd.districtName}
                        </div>
                      </div>
                      <span className={`px-2 py-0.5 rounded text-xs font-semibold shrink-0 ${getRoadBadgeClass(kind)}`}>
                        {kind === 'blocked'
                          ? tr('Blocked', 'अवरुद्ध')
                          : kind === 'cleared'
                            ? tr('Cleared', 'खुला')
                            : kind === 'caution'
                              ? tr('Caution / Unverified', 'चेतावनी / असत्यापित')
                              : tr('Partially Open', 'आंशिक खुला')}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
