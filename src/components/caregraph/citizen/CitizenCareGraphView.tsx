import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  fetchFacilityMapPoints,
  fetchPaginatedFacilities,
  fetchWeatherForecast,
  updateIncidentRadiusApi,
} from '../../../services/surakshaApi';
import type {
  AuthorisedFacilityDependency,
  CreateIncidentInput,
  DiscoveredPlaceFacility,
  ExternalHazardEvent,
  FacilityMapPoint,
  IncidentContext,
  OperationalFacility,
  RadiusOptionKm,
  RoadDisruption,
  SachetCapAlert,
  ServerFacilityRecord,
  WeatherForecastPayload,
} from '../../../types/suraksha';
import { HospitalInspector } from '../HospitalInspector';
import type { UnifiedHospitalItem } from '../types';
import { useLanguage } from '../../../i18n/LanguageContext';
import { CitizenCareGraphMap } from './CitizenCareGraphMap';
import { CitizenHospitalPanel } from './CitizenHospitalPanel';
import { CitizenLocationGate } from './CitizenLocationGate';
import { CitizenRoadConditionsSection } from './CitizenRoadConditionsSection';
import { CitizenWeatherCard } from './CitizenWeatherCard';
import {
  buildCitizenHospitalList,
  type CitizenFacilityFilter,
  type CitizenHospitalEntry,
  type ComputedSafeRoute,
  filterCitizenHospitals,
  scopeRoadsToIncident,
} from './citizenUtils';
import { EmergencyInsightsPanel } from './EmergencyInsightsPanel';
import { SafeRoutePanel, type SafeRouteTarget } from './SafeRoutePanel';

const CITIZEN_CONFIRMED_KEY = 'suraksha_citizen_confirmed_incident_id_v1';

interface CitizenCareGraphViewProps {
  activeIncident: IncidentContext | null;
  sachetAlerts: SachetCapAlert[];
  externalHazards: ExternalHazardEvent[];
  operationalFacilities: OperationalFacility[];
  discoveredPlaces: DiscoveredPlaceFacility[];
  dependencies: AuthorisedFacilityDependency[];
  roadDisruptions: RoadDisruption[];
  mapsAvailable: boolean;
  quotaExhausted: boolean;
  onAnalyseLocation?: (input: CreateIncidentInput) => Promise<void>;
  onSelectExistingIncident?: (inc: IncidentContext) => void;
  onRefresh: () => Promise<void>;
}

export const CitizenCareGraphView: React.FC<CitizenCareGraphViewProps> = ({
  activeIncident,
  sachetAlerts,
  externalHazards,
  operationalFacilities,
  discoveredPlaces,
  dependencies,
  roadDisruptions,
  mapsAvailable,
  quotaExhausted,
  onAnalyseLocation,
  onSelectExistingIncident,
  onRefresh,
}) => {
  const prefersReduced = useReducedMotion();
  const { language, tr } = useLanguage();

  const [confirmedIncidentId, setConfirmedIncidentId] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(CITIZEN_CONFIRMED_KEY);
    } catch {
      return null;
    }
  });
  const pendingActivationRef = useRef(false);

  // Sync when user explicitly triggers location activation (or enters Training scenario)
  useEffect(() => {
    if (!activeIncident) return;
    if (pendingActivationRef.current || activeIncident.isTraining) {
      pendingActivationRef.current = false;
      setConfirmedIncidentId(activeIncident.id);
      try {
        sessionStorage.setItem(CITIZEN_CONFIRMED_KEY, activeIncident.id);
      } catch {
        // Ignore storage error
      }
    }
  }, [activeIncident]);

  const confirmedIncident = useMemo<IncidentContext | null>(() => {
    if (!activeIncident) return null;
    if (activeIncident.isTraining) return activeIncident;
    if (confirmedIncidentId && confirmedIncidentId === activeIncident.id) {
      return activeIncident;
    }
    return null;
  }, [activeIncident, confirmedIncidentId]);

  // Scoped Data States (only fetched once confirmedIncident !== null)
  const [serverRecords, setServerRecords] = useState<ServerFacilityRecord[]>([]);
  const [mapPoints, setMapPoints] = useState<FacilityMapPoint[]>([]);
  const [facilitiesLoading, setFacilitiesLoading] = useState(false);
  const [facilitiesError, setFacilitiesError] = useState<string | null>(null);
  const [weather, setWeather] = useState<WeatherForecastPayload | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherError, setWeatherError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [refreshingAll, setRefreshingAll] = useState(false);
  const [fetchTick, setFetchTick] = useState(0);

  // UI Selection & Route States
  const [hospitalFilter, setHospitalFilter] = useState<CitizenFacilityFilter>('all');
  const [hospitalSearch, setHospitalSearch] = useState('');
  const [selectedHospitalId, setSelectedHospitalId] = useState<string | null>(null);
  const [inspectedHospital, setInspectedHospital] = useState<UnifiedHospitalItem | null>(null);
  const [selectedRoadId, setSelectedRoadId] = useState<string | null>(null);
  const [routeTarget, setRouteTarget] = useState<SafeRouteTarget | null>(null);
  const [recommendedRoute, setRecommendedRoute] = useState<ComputedSafeRoute | null>(null);
  const [alternativeRoute, setAlternativeRoute] = useState<ComputedSafeRoute | null>(null);
  const topSectionRef = useRef<HTMLDivElement | null>(null);
  const mapSectionRef = useRef<HTMLDivElement | null>(null);

  // Reset selections whenever confirmed location changes
  const prevLocationKeyRef = useRef<string | null>(null);
  useEffect(() => {
    const key = confirmedIncident
      ? `${confirmedIncident.id}:${confirmedIncident.lat}:${confirmedIncident.lng}:${confirmedIncident.radiusKm}`
      : null;
    if (prevLocationKeyRef.current !== key) {
      prevLocationKeyRef.current = key;
      setSelectedHospitalId(null);
      setInspectedHospital(null);
      setSelectedRoadId(null);
      setRouteTarget(null);
      setRecommendedRoute(null);
      setAlternativeRoute(null);
    }
  }, [confirmedIncident]);

  // Fetch location-scoped facilities, map points, and weather ONLY after confirmation
  useEffect(() => {
    if (!confirmedIncident) {
      setServerRecords([]);
      setMapPoints([]);
      setWeather(null);
      setFacilitiesError(null);
      setWeatherError(null);
      return;
    }

    let cancelled = false;
    setFacilitiesLoading(true);
    setFacilitiesError(null);
    setWeatherLoading(true);
    setWeatherError(null);

    fetchPaginatedFacilities({
      lat: confirmedIncident.lat,
      lng: confirmedIncident.lng,
      radiusKm: confirmedIncident.radiusKm,
      page: 1,
      limit: 60,
    })
      .then((res) => {
        if (cancelled) return;
        setServerRecords(res.items || []);
        if (!res.connected && res.error) {
          setFacilitiesError(res.error);
        }
        setLastSyncedAt(res.retrievedAt || new Date().toISOString());
      })
      .catch((err) => {
        if (cancelled) return;
        setFacilitiesError(
          err instanceof Error
            ? err.message
            : tr('Unable to fetch nearby hospitals right now.', 'अभी नजदीकी अस्पतालों की जानकारी प्राप्त नहीं हो सकी।')
        );
      })
      .finally(() => {
        if (!cancelled) setFacilitiesLoading(false);
      });

    fetchFacilityMapPoints({
      centerLat: confirmedIncident.lat,
      centerLng: confirmedIncident.lng,
      radiusKm: confirmedIncident.radiusKm,
      limit: 180,
    })
      .then((res) => {
        if (cancelled) return;
        if (res.connected) {
          setMapPoints(res.points || []);
        }
      })
      .catch(() => {});

    fetchWeatherForecast({
      lat: confirmedIncident.lat,
      lng: confirmedIncident.lng,
      locationName: confirmedIncident.locationName,
    })
      .then((res) => {
        if (cancelled) return;
        if (res.connected) {
          setWeather(res);
        } else {
          setWeatherError(res.error || tr('Weather forecast unavailable.', 'मौसम पूर्वानुमान उपलब्ध नहीं है।'));
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setWeatherError(
          err instanceof Error
            ? err.message
            : tr('Unable to load local weather forecast.', 'स्थानीय मौसम पूर्वानुमान लोड नहीं हो सका।')
        );
      })
      .finally(() => {
        if (!cancelled) setWeatherLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    confirmedIncident?.id,
    confirmedIncident?.lat,
    confirmedIncident?.lng,
    confirmedIncident?.radiusKm,
    confirmedIncident?.locationName,
    fetchTick,
  ]);

  const handleActivateLocation = async (input: CreateIncidentInput) => {
    if (!onAnalyseLocation) return;
    pendingActivationRef.current = true;
    await onAnalyseLocation(input);
  };

  // Keep shared regional road blockages and alerts synced silently every 5s
  useEffect(() => {
    if (!confirmedIncident) return;
    const timer = window.setInterval(() => {
      void onRefresh();
    }, 5_000);
    return () => window.clearInterval(timer);
  }, [confirmedIncident?.id, onRefresh]);

  const handleRadiusChange = async (radiusKm: RadiusOptionKm) => {
    if (!confirmedIncident) return;
    if (confirmedIncident.radiusKm === radiusKm) return;
    try {
      const res = await updateIncidentRadiusApi(confirmedIncident.id, radiusKm);
      if (onSelectExistingIncident) {
        onSelectExistingIncident(res.incident);
      } else {
        await onRefresh();
      }
    } catch {
      if (onAnalyseLocation) {
        pendingActivationRef.current = true;
        await onAnalyseLocation({
          locationName: confirmedIncident.locationName,
          stateName: confirmedIncident.stateName,
          districtName: confirmedIncident.districtName,
          lat: confirmedIncident.lat,
          lng: confirmedIncident.lng,
          disasterType: confirmedIncident.disasterType,
          radiusKm,
        });
      }
    }
  };

  const handleRefreshAll = async () => {
    setRefreshingAll(true);
    try {
      await onRefresh();
      setFetchTick((t) => t + 1);
    } finally {
      setRefreshingAll(false);
    }
  };

  const allHospitalsInRadius = useMemo<CitizenHospitalEntry[]>(() => {
    if (!confirmedIncident) return [];
    return buildCitizenHospitalList({
      incident: confirmedIncident,
      serverItems: serverRecords,
      operationalFacilities,
      discoveredPlaces,
      language,
    });
  }, [confirmedIncident, serverRecords, operationalFacilities, discoveredPlaces, language]);

  const scopedRoadDisruptions = useMemo(
    () => scopeRoadsToIncident(roadDisruptions, confirmedIncident),
    [roadDisruptions, confirmedIncident]
  );

  const filteredHospitals = useMemo(
    () => filterCitizenHospitals(allHospitalsInRadius, hospitalFilter, hospitalSearch),
    [allHospitalsInRadius, hospitalFilter, hospitalSearch]
  );

  const handleRoutesComputed = useCallback(
    (rec: ComputedSafeRoute | null, alt: ComputedSafeRoute | null) => {
      setRecommendedRoute(rec);
      setAlternativeRoute(alt);
    },
    []
  );

  const handleSelectHospitalEntry = (entry: CitizenHospitalEntry) => {
    setSelectedHospitalId(entry.id);
    setSelectedRoadId(null);
  };

  const handleStartSafeRoute = (entry: CitizenHospitalEntry) => {
    if (entry.lat === null || entry.lng === null) return;
    setSelectedHospitalId(entry.id);
    setRouteTarget({
      id: entry.id,
      name: entry.name,
      lat: entry.lat,
      lng: entry.lng,
      address: entry.address,
      districtName: entry.districtName,
    });
  };

  const handleViewRouteInApp = useCallback(() => {
    mapSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, []);

  const handleExitNavigation = useCallback(() => {
    setRouteTarget(null);
    setRecommendedRoute(null);
    setAlternativeRoute(null);
    topSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  const handleFindSafeRouteFromInspector = useCallback((hospital: UnifiedHospitalItem) => {
    if (!hospital.hasValidCoords || hospital.lat === null || hospital.lng === null) return;
    setSelectedHospitalId(hospital.id);
    setRouteTarget({
      id: hospital.id,
      name: hospital.name,
      lat: hospital.lat,
      lng: hospital.lng,
      address: hospital.address,
      districtName: hospital.districtName,
    });
    setInspectedHospital(null);
    mapSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, []);

  return (
    <div ref={topSectionRef} className="space-y-4">
      <CitizenLocationGate
        confirmedIncident={confirmedIncident}
        mapsAvailable={mapsAvailable}
        lastSyncedAt={lastSyncedAt}
        refreshing={refreshingAll || facilitiesLoading}
        onActivateLocation={handleActivateLocation}
        onRadiusChange={handleRadiusChange}
        onRefreshAll={handleRefreshAll}
      />

      {confirmedIncident && (
        <motion.div
          key={`${confirmedIncident.id}-${confirmedIncident.radiusKm}`}
          initial={prefersReduced ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: prefersReduced ? 0 : 0.22 }}
          className="space-y-4"
        >
          {/* Top Row: Weather Outlook (Left, 5 cols) + Road Conditions (Right, 7 cols) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            <div className="lg:col-span-5 flex flex-col">
              <CitizenWeatherCard
                incident={confirmedIncident}
                weather={weather}
                weatherLoading={weatherLoading}
                weatherError={weatherError}
                onRetryWeather={() => setFetchTick((t) => t + 1)}
              />
            </div>

            <div className="lg:col-span-7 flex flex-col">
              <CitizenRoadConditionsSection
                incident={confirmedIncident}
                roadDisruptions={scopedRoadDisruptions}
                selectedRoadId={selectedRoadId}
                onSelectRoadOnMap={(roadId) => {
                  setSelectedRoadId(roadId);
                  setRouteTarget(null);
                  setRecommendedRoute(null);
                  setAlternativeRoute(null);
                  mapSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }}
                onClearSelectedRoad={() => setSelectedRoadId(null)}
                onRefresh={onRefresh}
              />
            </div>
          </div>

          {/* Main Row: Nearby Healthcare Facilities (Left, 5 cols) + Google Maps (Right, 7 cols) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            <div className="lg:col-span-5 flex flex-col">
              <CitizenHospitalPanel
                hospitals={filteredHospitals}
                totalCountInRadius={allHospitalsInRadius.length}
                radiusKm={confirmedIncident.radiusKm}
                activeFilter={hospitalFilter}
                searchQuery={hospitalSearch}
                selectedHospitalId={selectedHospitalId}
                routeTargetHospitalId={routeTarget?.id ?? null}
                loading={facilitiesLoading}
                error={facilitiesError}
                onFilterChange={setHospitalFilter}
                onSearchChange={setHospitalSearch}
                onSelectHospital={handleSelectHospitalEntry}
                onViewDetails={(u) => setInspectedHospital(u)}
                onFindSafeRoute={handleStartSafeRoute}
                onRetry={() => setFetchTick((t) => t + 1)}
              />
            </div>

            <div ref={mapSectionRef} className="lg:col-span-7 flex flex-col">
              <CitizenCareGraphMap
                incident={confirmedIncident}
                hospitals={filteredHospitals}
                mapPoints={mapPoints}
                roadDisruptions={scopedRoadDisruptions}
                sachetAlerts={sachetAlerts}
                externalHazards={externalHazards}
                selectedHospitalId={selectedHospitalId}
                selectedRoadId={selectedRoadId}
                routeTargetName={routeTarget?.name ?? null}
                recommendedRoute={recommendedRoute}
                alternativeRoute={alternativeRoute}
                mapsAvailable={mapsAvailable}
                quotaExhausted={quotaExhausted}
                onSelectHospitalId={(id) => setSelectedHospitalId(id)}
                onSelectRoadId={(id) => setSelectedRoadId(id)}
                onViewHospitalDetails={(u) => setInspectedHospital(u)}
                onFindSafeRouteForPoint={(target) => {
                  setSelectedHospitalId(target.id);
                  setRouteTarget(target);
                }}
                onExitNavigation={handleExitNavigation}
              />
            </div>
          </div>

          {/* Contextual Safe Route Recommendation Panel (only expands when Safe Route is active) */}
          <AnimatePresence>
            {routeTarget && (
              <motion.div
                initial={prefersReduced ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReduced ? undefined : { opacity: 0, y: 4 }}
                transition={{ duration: prefersReduced ? 0 : 0.2 }}
              >
                <SafeRoutePanel
                  incident={confirmedIncident}
                  target={routeTarget}
                  roadDisruptions={roadDisruptions}
                  mapsAvailable={mapsAvailable}
                  quotaExhausted={quotaExhausted}
                  onRoutesComputed={handleRoutesComputed}
                  onViewRouteInApp={handleViewRouteInApp}
                  onExitNavigation={handleExitNavigation}
                />
              </motion.div>
            )}
          </AnimatePresence>

          {/* Compact Location Alerts Strip */}
          <EmergencyInsightsPanel
            incident={confirmedIncident}
            sachetAlerts={sachetAlerts}
            externalHazards={externalHazards}
          />

          {/* Right-Side Sliding Hospital Detail Drawer */}
          <HospitalInspector
            hospital={inspectedHospital}
            dependencies={dependencies}
            canWrite={false}
            canVerify={false}
            registering={false}
            onClose={() => setInspectedHospital(null)}
            onVerify={async () => {}}
            onOnboard={async () => {}}
            onFindSafeRoute={handleFindSafeRouteFromInspector}
          />
        </motion.div>
      )}
    </div>
  );
};
