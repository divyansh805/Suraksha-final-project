import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  ArrowLeft,
  Cross,
  ExternalLink,
  Info,
  Minus,
  Navigation,
  Plus,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import { isValidIndiaCoordinate } from '../../../data/indianStatesDistricts';
import type {
  ExternalHazardEvent,
  FacilityMapPoint,
  IncidentContext,
  RoadDisruption,
  SachetCapAlert,
} from '../../../types/suraksha';
import type { UnifiedHospitalItem } from '../types';
import { formatRelativeAge } from '../../ui/EvidenceBadge';
import { useLanguage } from '../../../i18n/LanguageContext';
import { translateRoadObstruction, translateRoadVerification } from '../../../i18n/translations';
import { getEnglishAlertSummary } from '../../../utils/alertText';
import {
  type CitizenHospitalEntry,
  type ComputedSafeRoute,
  getCitizenRoadStyle,
  hasVerifiedAlternateRoute,
  haversineKm,
  isActiveRoadDisruption,
} from './citizenUtils';

export interface CitizenMapLayersState {
  hospitals: boolean;
  roads: boolean;
  riskZones: boolean;
  shelters: boolean;
}

type MapPopupState =
  | {
      kind: 'hospital';
      id: string;
      lat: number;
      lng: number;
      title: string;
      status: string;
      sourceLabel: string;
      updatedAt: string | null;
      hospitalEntry?: CitizenHospitalEntry;
      mapPoint?: FacilityMapPoint;
    }
  | {
      kind: 'road';
      id: string;
      lat: number;
      lng: number;
      title: string;
      status: string;
      sourceLabel: string;
      updatedAt: string | null;
      reason: string;
    }
  | {
      kind: 'risk';
      id: string;
      lat: number;
      lng: number;
      title: string;
      status: string;
      sourceLabel: string;
      updatedAt: string | null;
      detail: string;
    };

interface CitizenCareGraphMapProps {
  incident: IncidentContext;
  hospitals: CitizenHospitalEntry[];
  mapPoints: FacilityMapPoint[];
  roadDisruptions: RoadDisruption[];
  sachetAlerts: SachetCapAlert[];
  externalHazards: ExternalHazardEvent[];
  selectedHospitalId: string | null;
  selectedRoadId: string | null;
  routeTargetName?: string | null;
  recommendedRoute: ComputedSafeRoute | null;
  alternativeRoute: ComputedSafeRoute | null;
  mapsAvailable: boolean;
  quotaExhausted: boolean;
  onSelectHospitalId: (id: string | null) => void;
  onSelectRoadId?: (id: string) => void;
  onViewHospitalDetails: (unified: UnifiedHospitalItem) => void;
  onFindSafeRouteForPoint: (target: {
    id: string;
    name: string;
    lat: number;
    lng: number;
    address?: string;
    districtName?: string;
  }) => void;
  onExitNavigation?: () => void;
}

const PolylineOverlay: React.FC<{
  roadDisruptions: RoadDisruption[];
  showRoads: boolean;
  recommendedRoute: ComputedSafeRoute | null;
  alternativeRoute: ComputedSafeRoute | null;
  incident: IncidentContext;
  routeTarget: { lat: number; lng: number } | null;
  selectedRoadId: string | null;
  onSelectRoad: (d: RoadDisruption) => void;
}> = ({
  roadDisruptions,
  showRoads,
  recommendedRoute,
  alternativeRoute,
  incident,
  routeTarget,
  selectedRoadId,
  onSelectRoad,
}) => {
  const map = useMap();
  const mapsLib = useMapsLibrary('maps');
  const coreLib = useMapsLibrary('core');
  const onSelectRoadRef = useRef(onSelectRoad);
  onSelectRoadRef.current = onSelectRoad;

  // Render 5-Color Road Disruption & Verified Alternate Route Polylines
  useEffect(() => {
    if (!map || !mapsLib || !showRoads) return;

    const polylines: google.maps.Polyline[] = [];
    for (const d of roadDisruptions) {
      if (d.pathCoords && d.pathCoords.length >= 2) {
        const style = getCitizenRoadStyle(d);
        const isReopened = style.category === 'cleared_reopened';
        const isBlocked = style.category === 'confirmed_blocked';
        const isSelected = selectedRoadId === d.id;

        const line = new mapsLib.Polyline({
          path: d.pathCoords,
          strokeColor: style.strokeColor,
          strokeOpacity: isReopened ? 0.65 : isSelected ? 1 : 0.9,
          strokeWeight: isSelected ? 7 : isBlocked ? 5.5 : 4.5,
          zIndex: isSelected ? 26 : isBlocked ? 18 : 14,
          map,
        });

        const listener = line.addListener('click', () => {
          onSelectRoadRef.current(d);
        });
        polylines.push(line);
        (line as unknown as { __surakshaListener?: google.maps.MapsEventListener }).__surakshaListener =
          listener;
      }

      // Draw Verified Safe Alternative Route in Green ONLY when verified & alternatePathCoords exist
      if (isActiveRoadDisruption(d) && hasVerifiedAlternateRoute(d) && d.alternatePathCoords) {
        const altLine = new mapsLib.Polyline({
          path: d.alternatePathCoords,
          strokeColor: '#26966F',
          strokeOpacity: 0.9,
          strokeWeight: selectedRoadId === d.id ? 5.5 : 4,
          zIndex: selectedRoadId === d.id ? 24 : 12,
          map,
        });
        const altListener = altLine.addListener('click', () => {
          onSelectRoadRef.current(d);
        });
        polylines.push(altLine);
        (altLine as unknown as { __surakshaListener?: google.maps.MapsEventListener }).__surakshaListener =
          altListener;
      }
    }

    return () => {
      for (const line of polylines) {
        const listener = (
          line as unknown as { __surakshaListener?: google.maps.MapsEventListener }
        ).__surakshaListener;
        if (listener) listener.remove();
        line.setMap(null);
      }
    };
  }, [map, mapsLib, showRoads, roadDisruptions, selectedRoadId]);

  // Render Safe Route Polylines (Alternative dashed underneath, Recommended solid on top)
  useEffect(() => {
    if (!map || !mapsLib) return;
    const polylines: google.maps.Polyline[] = [];

    if (alternativeRoute && alternativeRoute.path.length >= 2) {
      const altLine = new mapsLib.Polyline({
        path: alternativeRoute.path,
        strokeColor: '#475569',
        strokeOpacity: 0,
        strokeWeight: 4,
        zIndex: 32,
        icons: [
          {
            icon: {
              path: 'M 0,-1 0,1',
              strokeOpacity: 0.88,
              strokeColor: '#475569',
              scale: 3,
            },
            offset: '0',
            repeat: '16px',
          },
        ],
        map,
      });
      polylines.push(altLine);
    }

    if (recommendedRoute && recommendedRoute.path.length >= 2) {
      const recLine = new mapsLib.Polyline({
        path: recommendedRoute.path,
        strokeColor: recommendedRoute.overlap.hasConfirmedOverlap ? '#D94B4B' : '#087E8B',
        strokeOpacity: 0.95,
        strokeWeight: 6,
        zIndex: 42,
        map,
      });
      polylines.push(recLine);
    }

    return () => {
      for (const line of polylines) {
        line.setMap(null);
      }
    };
  }, [map, mapsLib, recommendedRoute, alternativeRoute]);

  // Fit map bounds around active route or selected road/incident
  useEffect(() => {
    if (!map || !coreLib) return;

    if (recommendedRoute && recommendedRoute.path.length >= 2) {
      const bounds = new coreLib.LatLngBounds();
      bounds.extend({ lat: incident.lat, lng: incident.lng });
      if (routeTarget) bounds.extend(routeTarget);
      for (const p of recommendedRoute.path) bounds.extend(p);
      if (alternativeRoute) {
        for (const p of alternativeRoute.path) bounds.extend(p);
      }
      map.fitBounds(bounds, { top: 48, right: 48, bottom: 48, left: 48 });
      return;
    }

    if (selectedRoadId) {
      const road = roadDisruptions.find((r) => r.id === selectedRoadId);
      if (road && road.pathCoords.length > 0) {
        const bounds = new coreLib.LatLngBounds();
        for (const pt of road.pathCoords) bounds.extend(pt);
        map.fitBounds(bounds, { top: 64, right: 64, bottom: 64, left: 64 });
      }
    }
  }, [map, coreLib, recommendedRoute, alternativeRoute, routeTarget, incident.lat, incident.lng, selectedRoadId, roadDisruptions]);

  // Recenter smoothly when incident location or radius changes
  useEffect(() => {
    if (!map || recommendedRoute) return;
    map.panTo({ lat: incident.lat, lng: incident.lng });
    const nextZoom =
      incident.radiusKm <= 5 ? 13 : incident.radiusKm <= 10 ? 12 : incident.radiusKm <= 25 ? 11 : 10;
    map.setZoom(nextZoom);
  }, [map, incident.id, incident.lat, incident.lng, incident.radiusKm, recommendedRoute]);

  return null;
};

const MapAutoResize: React.FC = () => {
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
};

const MapQuickControls: React.FC<{
  incident: IncidentContext;
}> = ({ incident }) => {
  const map = useMap();
  const { tr } = useLanguage();
  if (!map) return null;

  const handleZoom = (delta: number) => {
    const current = map.getZoom() ?? 11;
    map.setZoom(Math.max(4, Math.min(19, current + delta)));
  };

  const handleRecenter = () => {
    map.panTo({ lat: incident.lat, lng: incident.lng });
    const nextZoom =
      incident.radiusKm <= 5 ? 13 : incident.radiusKm <= 10 ? 12 : incident.radiusKm <= 25 ? 11 : 10;
    map.setZoom(nextZoom);
  };

  return (
    <div className="absolute top-3 right-3 z-10 flex flex-col gap-1.5">
      <div className="rounded-xl bg-white/95 dark:bg-[#102A43]/95 border border-[#DCE6EE] dark:border-[#234B6E] shadow-sm overflow-hidden flex flex-col divide-y divide-[#DCE6EE] dark:divide-[#234B6E]">
        <button
          type="button"
          onClick={() => handleZoom(1)}
          aria-label={tr('Zoom in', 'ज़ूम इन')}
          title={tr('Zoom in', 'ज़ूम इन')}
          className="w-8 h-8 flex items-center justify-center text-[#102A43] dark:text-white hover:bg-[#F4F7FA] dark:hover:bg-[#173B57] transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => handleZoom(-1)}
          aria-label={tr('Zoom out', 'ज़ूम आउट')}
          title={tr('Zoom out', 'ज़ूम आउट')}
          className="w-8 h-8 flex items-center justify-center text-[#102A43] dark:text-white hover:bg-[#F4F7FA] dark:hover:bg-[#173B57] transition-colors"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
      </div>
      <button
        type="button"
        onClick={handleRecenter}
        aria-label={tr('Recenter map to selected location', 'चयनित स्थान पर मैप केंद्रित करें')}
        title={tr('Recenter map', 'मैप रीसेंटर करें')}
        className="w-8 h-8 rounded-xl bg-white/95 dark:bg-[#102A43]/95 border border-[#DCE6EE] dark:border-[#234B6E] shadow-sm flex items-center justify-center text-[#087E8B] dark:text-[#12A6A0] hover:bg-[#F4F7FA] dark:hover:bg-[#173B57] transition-colors"
      >
        <RotateCcw className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};

export const CitizenCareGraphMap: React.FC<CitizenCareGraphMapProps> = ({
  incident,
  hospitals,
  mapPoints,
  roadDisruptions,
  sachetAlerts,
  externalHazards,
  selectedHospitalId,
  selectedRoadId,
  routeTargetName,
  recommendedRoute,
  alternativeRoute,
  mapsAvailable,
  quotaExhausted,
  onSelectHospitalId,
  onSelectRoadId,
  onViewHospitalDetails,
  onFindSafeRouteForPoint,
  onExitNavigation,
}) => {
  const { language, tr } = useLanguage();
  const apiStatus = useApiLoadingStatus();
  const [retrySeed, setRetrySeed] = useState(0);
  const canRenderGoogleMap =
    mapsAvailable &&
    !quotaExhausted &&
    apiStatus !== APILoadingStatus.FAILED &&
    apiStatus !== APILoadingStatus.AUTH_FAILURE;
  const [layers, setLayers] = useState<CitizenMapLayersState>({
    hospitals: true,
    roads: true,
    riskZones: true,
    shelters: false,
  });
  const [mapType, setMapType] = useState<'roadmap' | 'hybrid'>('roadmap');
  const [popup, setPopup] = useState<MapPopupState | null>(null);

  // Deduplicate individual unclustered hospital markers (prefer CitizenHospitalEntry, enrich with mapPoints)
  const individualHospitalMarkers = useMemo(() => {
    const seenKeys: Record<string, boolean> = {};
    const markers: Array<{
      id: string;
      lat: number;
      lng: number;
      title: string;
      status: string;
      tier: CitizenHospitalEntry['verificationTier'];
      sourceLabel: string;
      updatedAt: string | null;
      hospitalEntry?: CitizenHospitalEntry;
      mapPoint?: FacilityMapPoint;
    }> = [];

    for (const h of hospitals) {
      if (!h.hasValidCoords || h.lat === null || h.lng === null) continue;
      const key = `${h.name.trim().toLowerCase()}|${h.lat.toFixed(4)}|${h.lng.toFixed(4)}`;
      if (seenKeys[key]) continue;
      seenKeys[key] = true;
      markers.push({
        id: h.id,
        lat: h.lat,
        lng: h.lng,
        title: h.name,
        status: h.verificationLabel,
        tier: h.verificationTier,
        sourceLabel: h.sourceLabel,
        updatedAt: h.updatedAt,
        hospitalEntry: h,
      });
    }

    for (const mp of mapPoints) {
      if (!isValidIndiaCoordinate(mp.lat, mp.lng)) continue;
      const dist = haversineKm(incident.lat, incident.lng, mp.lat, mp.lng);
      if (dist > incident.radiusKm * 1.2) continue;
      const key = `${mp.name.trim().toLowerCase()}|${mp.lat.toFixed(4)}|${mp.lng.toFixed(4)}`;
      if (seenKeys[key]) continue;
      seenKeys[key] = true;
      markers.push({
        id: mp.id,
        lat: mp.lat,
        lng: mp.lng,
        title: mp.name,
        status:
          mp.sourceKey === 'operational'
            ? tr('Staff Verified', 'स्टाफ सत्यापित')
            : mp.sourceKey === 'hospital_directory'
              ? tr('Official-source directory', 'आधिकारिक निर्देशिका')
              : tr('Directory Listing', 'निर्देशिका प्रविष्टि'),
        tier:
          mp.sourceKey === 'operational'
            ? 'staff_verified'
            : mp.sourceKey === 'hospital_directory'
              ? 'official_directory'
              : 'directory',
        sourceLabel: mp.sourceLabel,
        updatedAt: mp.capacityReportDate || null,
        mapPoint: mp,
      });
    }

    return markers.slice(0, 180);
  }, [hospitals, mapPoints, incident.lat, incident.lng, incident.radiusKm, language]);

  const activeRoadMarkers = useMemo(() => {
    return roadDisruptions
      .filter((d) => isActiveRoadDisruption(d) && d.pathCoords.length > 0)
      .map((d) => {
        const mid = d.pathCoords[Math.floor(d.pathCoords.length / 2)];
        return { disruption: d, lat: mid.lat, lng: mid.lng };
      })
      .filter((item) => isValidIndiaCoordinate(item.lat, item.lng));
  }, [roadDisruptions]);

  const riskMarkers = useMemo(() => {
    const items: Array<{
      id: string;
      lat: number;
      lng: number;
      title: string;
      severity: string;
      sourceLabel: string;
      updatedAt: string | null;
      detail: string;
    }> = [];

    for (const a of sachetAlerts) {
      if (!isValidIndiaCoordinate(a.lat, a.lng) || a.lat === null || a.lng === null) continue;
      if (haversineKm(incident.lat, incident.lng, a.lat, a.lng) > Math.max(incident.radiusKm * 2, 80)) {
        continue;
      }
      const localized = getEnglishAlertSummary(a, language);
      items.push({
        id: `sachet-${a.identifier}`,
        lat: a.lat,
        lng: a.lng,
        title: tr(`${localized.disasterType} Alert`, `${localized.disasterType} चेतावनी`),
        severity: a.severity || tr('Advisory', 'परामर्श'),
        sourceLabel: localized.alertSource,
        updatedAt: a.effectiveStartTime || a.retrievedAt,
        detail: localized.summary || localized.areaDescription,
      });
    }

    for (const h of externalHazards) {
      if (!isValidIndiaCoordinate(h.lat, h.lng) || h.lat === null || h.lng === null) continue;
      if (haversineKm(incident.lat, incident.lng, h.lat, h.lng) > Math.max(incident.radiusKm * 2, 120)) {
        continue;
      }
      items.push({
        id: `ext-${h.id}`,
        lat: h.lat,
        lng: h.lng,
        title: h.title,
        severity: h.severity || tr('Observed Hazard', 'दर्ज आपदा'),
        sourceLabel: h.sourceLabel,
        updatedAt: h.observedAt,
        detail: h.description || h.location,
      });
    }

    return items.slice(0, 30);
  }, [sachetAlerts, externalHazards, incident.lat, incident.lng, incident.radiusKm, language]);

  const routeTargetCoord = useMemo(() => {
    if (!recommendedRoute || recommendedRoute.path.length === 0) return null;
    return recommendedRoute.path[recommendedRoute.path.length - 1];
  }, [recommendedRoute]);

  const initialZoom = useMemo(() => {
    if (incident.radiusKm <= 5) return 13;
    if (incident.radiusKm <= 10) return 12;
    if (incident.radiusKm <= 25) return 11;
    return 10;
  }, [incident.radiusKm]);

  const toggleLayer = (key: keyof CitizenMapLayersState) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const defaultRouteHospital = useMemo(() => {
    if (selectedHospitalId) {
      const selected = hospitals.find((h) => h.id === selectedHospitalId && h.hasValidCoords);
      if (selected) return selected;
    }
    return hospitals.find((h) => h.hasValidCoords) || null;
  }, [hospitals, selectedHospitalId]);

  return (
    <section className="suraksha-card flex flex-col h-full overflow-hidden">
      {/* Compact Layer Bar */}
      <div className="px-3.5 py-2.5 border-b border-[#DCE6EE] dark:border-[#234B6E] bg-[#F8FAFC]/80 dark:bg-[#0D2134] flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { key: 'hospitals', label: tr('Hospitals', 'अस्पताल'), count: individualHospitalMarkers.length },
              { key: 'roads', label: tr('Roads', 'सड़कें'), count: activeRoadMarkers.length },
              { key: 'riskZones', label: tr('Risk Zones', 'जोखिम क्षेत्र'), count: riskMarkers.length },
            ] as const
          ).map((item) => {
            const active = layers[item.key];
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => toggleLayer(item.key)}
                className={`inline-flex items-center gap-1 px-3 py-1 rounded-xl border text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                  active
                    ? 'suraksha-gradient-pill border-transparent shadow-xs'
                    : 'bg-white dark:bg-[#0D2134] text-slate-600 dark:text-slate-300 border-[#DCE6EE] dark:border-[#234B6E] hover:border-[#0B8793]'
                }`}
              >
                <span>{item.label}</span>
                <span className="tabular-nums opacity-85">({item.count})</span>
              </button>
            );
          })}
        </div>

        <span className="text-xs font-medium text-slate-500 dark:text-slate-400 hidden sm:inline">
          {tr('Click any marker for details or route', 'विवरण या मार्ग के लिए किसी भी मार्कर पर क्लिक करें')}
        </span>
      </div>

      {/* Honest Shelters Notice when toggled */}
      {layers.shelters && (
        <div className="px-4 py-2 bg-[#F4F7FA] dark:bg-[#0D2134] border-b border-[#DCE6EE] dark:border-[#234B6E] flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
          <Info className="w-3.5 h-3.5 text-[#087E8B] shrink-0" />
          <span>{tr('No shelter directory connected for this area.', 'इस क्षेत्र के लिए कोई आश्रय निर्देशिका जुड़ी नहीं है।')}</span>
        </div>
      )}

      {/* Map Canvas */}
      <div className="relative flex-1 min-h-[480px] lg:min-h-[540px] bg-[#E7F0F4] dark:bg-[#0D2134]">
        {!canRenderGoogleMap ? (
          <div className="h-full min-h-[440px] lg:min-h-[520px] flex flex-col items-center justify-center p-6 text-center space-y-3">
            <AlertTriangle className="w-8 h-8 text-[#F28C38]" />
            <div className="max-w-md space-y-1">
              <p className="text-sm font-bold text-[#102A43] dark:text-white">
                {quotaExhausted
                  ? tr(
                      'Interactive map temporarily paused (Google Maps quota reached)',
                      'इंटरैक्टिव मैप अस्थायी रूप से रुका हुआ है (Google Maps कोटा पूर्ण)'
                    )
                  : apiStatus === APILoadingStatus.AUTH_FAILURE
                    ? tr(
                        'Google Maps authorization issue — using fallback directory',
                        'Google Maps प्रमाणीकरण समस्या — फ़ॉलबैक निर्देशिका सक्रिय'
                      )
                    : tr(
                        'Interactive map unavailable in this environment',
                        'इस वातावरण में इंटरैक्टिव मैप उपलब्ध नहीं है'
                      )}
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                {tr(
                  'Hospital lists, road blockage reports, weather alerts, and emergency data remain accessible below.',
                  'अस्पताल सूची, सड़क अवरोध रिपोर्ट, मौसम चेतावनी और आपातकालीन डेटा नीचे उपलब्ध हैं।'
                )}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => setRetrySeed((s) => s + 1)}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-xs font-semibold text-[#102A43] dark:text-white hover:border-[#087E8B] cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5 text-[#087E8B]" />
                <span>{tr('Retry Map', 'मानचित्र पुनः प्रयास करें')}</span>
              </button>
              <a
                href={`https://www.google.com/maps/search/hospital/@${incident.lat},${incident.lng},13z`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-xl bg-[#087E8B] text-white text-xs font-semibold"
              >
                <span>{tr('Open Area in Google Maps', 'Google Maps में क्षेत्र खोलें')}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        ) : (
          <GoogleMap
            key={`citizen-map-${incident.id}-${retrySeed}`}
            defaultCenter={{ lat: incident.lat, lng: incident.lng }}
            defaultZoom={initialZoom}
            mapTypeId={mapType}
            mapId="DEMO_MAP_ID"
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            gestureHandling="greedy"
            disableDefaultUI={true}
            className="w-full h-full min-h-[480px] lg:min-h-[540px]"
            onClick={() => setPopup(null)}
          >
            <MapAutoResize />
            <MapQuickControls incident={incident} />
            <PolylineOverlay
              roadDisruptions={roadDisruptions}
              showRoads={layers.roads}
              recommendedRoute={recommendedRoute}
              alternativeRoute={alternativeRoute}
              incident={incident}
              routeTarget={routeTargetCoord}
              selectedRoadId={selectedRoadId}
              onSelectRoad={(d) => {
                onSelectRoadId?.(d.id);
                const mid = d.pathCoords[Math.floor(d.pathCoords.length / 2)];
                setPopup({
                  kind: 'road',
                  id: d.id,
                  lat: mid.lat,
                  lng: mid.lng,
                  title: d.roadName,
                  status: translateRoadVerification(language, d.verificationStatus),
                  sourceLabel: d.sourceName || tr('Road Disruption Report', 'सड़क अवरोध रिपोर्ट'),
                  updatedAt: d.updatedAt,
                  reason: `${translateRoadObstruction(language, d.obstructionType)}${d.notes ? ` · ${d.notes}` : ''}`,
                });
              }}
            />

            {/* Selected Citizen Location Pin with subtle pulse ring + location callout */}
            <AdvancedMarker
              position={{ lat: incident.lat, lng: incident.lng }}
              title={`${tr('Selected Location:', 'चयनित स्थान:')} ${incident.locationName}`}
              zIndex={50}
            >
              <div className="relative flex flex-col items-center pointer-events-none">
                <div className="mb-1 px-2.5 py-1 rounded-lg bg-white/95 border border-[#DCE6EE] shadow-md text-xs font-bold text-[#102A43] whitespace-nowrap">
                  {incident.districtName}, {incident.stateName}
                </div>
                <div className="relative flex items-center justify-center">
                  <span className="absolute w-8 h-8 rounded-full bg-[#087E8B]/25 animate-ping" />
                  <span className="relative w-5 h-5 rounded-full bg-[#087E8B] border-2 border-white shadow-md flex items-center justify-center">
                    <span className="w-1.5 h-1.5 rounded-full bg-white" />
                  </span>
                </div>
              </div>
            </AdvancedMarker>

            {/* Individual Unclustered Hospital Pins */}
            {layers.hospitals &&
              individualHospitalMarkers.map((m) => {
                const isSelected = selectedHospitalId === m.id;
                const bg =
                  m.tier === 'staff_verified'
                    ? '#26966F'
                    : m.tier === 'latest_reported'
                      ? '#F28C38'
                      : m.tier === 'pending'
                        ? '#64748B'
                        : '#087E8B';
                return (
                  <AdvancedMarker
                    key={m.id}
                    position={{ lat: m.lat, lng: m.lng }}
                    title={m.title}
                    zIndex={isSelected ? 45 : 20}
                    onClick={() => {
                      onSelectHospitalId(m.id);
                      setPopup({
                        kind: 'hospital',
                        id: m.id,
                        lat: m.lat,
                        lng: m.lng,
                        title: m.title,
                        status: m.status,
                        sourceLabel: m.sourceLabel,
                        updatedAt: m.updatedAt,
                        hospitalEntry: m.hospitalEntry,
                        mapPoint: m.mapPoint,
                      });
                    }}
                  >
                    <div
                      className={`rounded-full border-2 border-white shadow-md flex items-center justify-center transition-transform duration-150 ${
                        isSelected ? 'w-8 h-8 scale-110 ring-4 ring-[#087E8B]/30' : 'w-6 h-6 hover:scale-110'
                      }`}
                      style={{ backgroundColor: isSelected ? '#D94B4B' : bg }}
                    >
                      <Cross className={`${isSelected ? 'w-4 h-4' : 'w-3 h-3'} text-white`} />
                    </div>
                  </AdvancedMarker>
                );
              })}

            {/* Individual Road Disruption Pins */}
            {layers.roads &&
              activeRoadMarkers.map(({ disruption: d, lat, lng }) => {
                const style = getCitizenRoadStyle(d, language);
                return (
                  <AdvancedMarker
                    key={`road-${d.id}`}
                    position={{ lat, lng }}
                    title={`${d.roadName} (${translateRoadVerification(language, d.verificationStatus)})`}
                    zIndex={selectedRoadId === d.id ? 40 : 35}
                    onClick={() => {
                      onSelectRoadId?.(d.id);
                      setPopup({
                        kind: 'road',
                        id: d.id,
                        lat,
                        lng,
                        title: d.roadName,
                        status: translateRoadVerification(language, d.verificationStatus),
                        sourceLabel: d.sourceName || tr('Road Report', 'सड़क रिपोर्ट'),
                        updatedAt: d.updatedAt,
                        reason: `${translateRoadObstruction(language, d.obstructionType)}${d.notes ? ` · ${d.notes}` : ''}`,
                      });
                    }}
                  >
                    <Pin
                      background={style.strokeColor}
                      borderColor="#FFFFFF"
                      glyphColor="#FFFFFF"
                      scale={selectedRoadId === d.id ? 1.15 : 1.0}
                    />
                  </AdvancedMarker>
                );
              })}

            {/* Individual Risk Zone / Alert Pins */}
            {layers.riskZones &&
              riskMarkers.map((r) => (
                <AdvancedMarker
                  key={r.id}
                  position={{ lat: r.lat, lng: r.lng }}
                  title={r.title}
                  zIndex={25}
                  onClick={() =>
                    setPopup({
                      kind: 'risk',
                      id: r.id,
                      lat: r.lat,
                      lng: r.lng,
                      title: r.title,
                      status: r.severity,
                      sourceLabel: r.sourceLabel,
                      updatedAt: r.updatedAt,
                      detail: r.detail,
                    })
                  }
                >
                  <Pin
                    background="#F28C38"
                    borderColor="#FFFFFF"
                    glyphColor="#FFFFFF"
                    scale={0.95}
                  />
                </AdvancedMarker>
              ))}

            {/* Compact InfoWindow */}
            {popup && (
              <InfoWindow
                position={{ lat: popup.lat, lng: popup.lng }}
                onCloseClick={() => setPopup(null)}
              >
                <div className="min-w-[210px] max-w-[260px] p-1 space-y-1.5 text-[#102A43]">
                  <div className="text-xs font-bold leading-snug">{popup.title}</div>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="font-semibold text-[#087E8B]">{popup.status}</span>
                    {popup.updatedAt && (
                      <span className="text-slate-500">· {formatRelativeAge(popup.updatedAt, language)}</span>
                    )}
                  </div>
                  <div className="text-xs text-slate-600">{popup.sourceLabel}</div>

                  {popup.kind === 'road' && (
                    <div className="text-xs text-slate-700">{popup.reason}</div>
                  )}
                  {popup.kind === 'risk' && (
                    <div className="text-xs text-slate-700 line-clamp-3">{popup.detail}</div>
                  )}

                  {popup.kind === 'hospital' && (
                    <div className="flex items-center gap-1.5 pt-1">
                      {popup.hospitalEntry && (
                        <button
                          type="button"
                          onClick={() => {
                            onViewHospitalDetails(popup.hospitalEntry!.unified);
                            setPopup(null);
                          }}
                          className="px-2.5 py-1 rounded-md border border-[#DCE6EE] bg-white hover:bg-slate-50 text-xs font-semibold text-[#102A43]"
                        >
                          {tr('View Details', 'विवरण देखें')}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          onFindSafeRouteForPoint({
                            id: popup.id,
                            name: popup.title,
                            lat: popup.lat,
                            lng: popup.lng,
                            address: popup.hospitalEntry?.address || popup.mapPoint?.address,
                            districtName: popup.hospitalEntry?.districtName || popup.mapPoint?.districtName,
                          });
                          setPopup(null);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#087E8B] hover:bg-[#066974] text-white text-xs font-semibold"
                      >
                        <Navigation className="w-3 h-3" />
                        <span>{tr('Safe Route', 'सुरक्षित मार्ग')}</span>
                      </button>
                    </div>
                  )}
                </div>
              </InfoWindow>
            )}
          </GoogleMap>
        )}

        {/* Top-Left Map | Satellite Toggle (or Exit Navigation bar when routing) */}
        {canRenderGoogleMap && (
          <div className="absolute top-3 left-3 right-14 z-10 flex flex-wrap items-center gap-2 pointer-events-none">
            <div className="pointer-events-auto inline-flex rounded-xl bg-white/95 dark:bg-[#102A43]/95 border border-[#DCE6EE] dark:border-[#234B6E] p-0.5 shadow-sm">
              <button
                type="button"
                onClick={() => setMapType('roadmap')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                  mapType === 'roadmap'
                    ? 'bg-[#087E8B] text-white'
                    : 'text-[#102A43] dark:text-slate-200 hover:bg-[#F4F7FA] dark:hover:bg-[#173B57]'
                }`}
              >
                {tr('Map', 'मैप')}
              </button>
              <button
                type="button"
                onClick={() => setMapType('hybrid')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                  mapType === 'hybrid'
                    ? 'bg-[#087E8B] text-white'
                    : 'text-[#102A43] dark:text-slate-200 hover:bg-[#F4F7FA] dark:hover:bg-[#173B57]'
                }`}
              >
                {tr('Satellite', 'सैटेलाइट')}
              </button>
            </div>

            {(recommendedRoute || routeTargetName) && onExitNavigation && (
              <div className="pointer-events-auto inline-flex items-center gap-2 rounded-xl bg-white/95 dark:bg-[#102A43]/95 border border-[#DCE6EE] dark:border-[#234B6E] px-3 py-1 shadow-sm max-w-full">
                <Navigation className="w-3.5 h-3.5 text-[#087E8B] shrink-0" />
                <span className="text-xs font-bold text-[#102A43] dark:text-white truncate max-w-[180px] sm:max-w-[260px]">
                  {routeTargetName || tr('Active Route', 'सक्रिय मार्ग')}
                </span>
                {recommendedRoute && (
                  <span className="text-xs font-semibold text-[#087E8B] dark:text-[#12A6A0] tabular-nums whitespace-nowrap">
                    · {recommendedRoute.distanceKm.toFixed(1)} {tr('km', 'किमी')} · ~{recommendedRoute.durationMins} {tr('min', 'मिनट')}
                  </span>
                )}
                <button
                  type="button"
                  onClick={onExitNavigation}
                  className="ml-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#102A43] hover:bg-[#173B57] dark:bg-[#12A6A0] text-white dark:text-[#0D2134] text-xs font-semibold whitespace-nowrap"
                >
                  <ArrowLeft className="w-3 h-3" />
                  <span>{tr('Exit', 'बाहर निकलें')}</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Bottom-Left Map Legend + Bottom-Right Safe Route Button */}
        {canRenderGoogleMap && (
          <div className="absolute bottom-3 left-3 right-3 z-10 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
            <div className="pointer-events-auto bg-white/95 dark:bg-[#102A43]/95 border border-[#DCE6EE] dark:border-[#234B6E] rounded-xl px-3 py-1.5 text-xs flex flex-wrap items-center gap-2.5 shadow-sm">
              <span className="inline-flex items-center gap-1.5 font-medium text-[#102A43] dark:text-slate-200">
                <span className="w-2.5 h-2.5 rounded-full bg-[#26966F]" />
                <span>{tr('Hospitals', 'अस्पताल')}</span>
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium text-[#102A43] dark:text-slate-200">
                <span className="w-3.5 h-1 rounded-full bg-[#D94B4B]" />
                <span>{tr('Blocked', 'अवरुद्ध')}</span>
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium text-[#102A43] dark:text-slate-200">
                <span className="w-3.5 h-1 rounded-full bg-[#F28C38]" />
                <span>{tr('Partial', 'आंशिक')}</span>
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium text-[#102A43] dark:text-slate-200">
                <span className="w-3.5 h-1 rounded-full bg-[#EAB308]" />
                <span>{tr('Caution / Unverified', 'चेतावनी / असत्यापित')}</span>
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium text-[#102A43] dark:text-slate-200">
                <span className="w-3.5 h-1 rounded-full bg-[#26966F]" />
                <span>{tr('Verified Alt. Route', 'सत्यापित वैकल्पिक मार्ग')}</span>
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium text-[#102A43] dark:text-slate-200">
                <span className="w-3.5 h-1 rounded-full bg-[#64748B]" />
                <span>{tr('Cleared', 'साफ़')}</span>
              </span>
            </div>

            {defaultRouteHospital && defaultRouteHospital.lat !== null && defaultRouteHospital.lng !== null && (
              <button
                type="button"
                onClick={() =>
                  onFindSafeRouteForPoint({
                    id: defaultRouteHospital.id,
                    name: defaultRouteHospital.name,
                    lat: defaultRouteHospital.lat!,
                    lng: defaultRouteHospital.lng!,
                    address: defaultRouteHospital.address,
                    districtName: defaultRouteHospital.districtName,
                  })
                }
                className="pointer-events-auto suraksha-gradient-pill inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold shadow-lg whitespace-nowrap cursor-pointer"
              >
                <span>{tr('Safe Route', 'सुरक्षित मार्ग')}</span>
                <Navigation className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
