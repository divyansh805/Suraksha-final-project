import React from 'react';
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
  RescueUnit,
  RoadDisruption,
  SachetCapAlert,
  UserRole,
} from '../../types/suraksha';
import { GoogleSurakshaMap } from '../map/GoogleSurakshaMap';

interface HospitalMapProps {
  activeIncident: IncidentContext | null;
  sachetAlerts: SachetCapAlert[];
  operationalFacilities: OperationalFacility[];
  discoveredPlaces: DiscoveredPlaceFacility[];
  onDiscoveredPlacesChange?: (places: DiscoveredPlaceFacility[]) => void;
  rescueUnits: RescueUnit[];
  roadDisruptions: RoadDisruption[];
  role: UserRole;
  mapsAvailable: boolean;
  quotaExhausted: boolean;
  selectedFacilityId: string | null;
  selectedRoadDisruptionId?: string | null;
  onSelectFacilityId: (id: string) => void;
  onSelectRoadDisruption?: (road: RoadDisruption) => void;
  onSelectPlace: (place: DiscoveredPlaceFacility) => void;
  onMoveIncidentPin?: (coords: { lat: number; lng: number }) => void;
  cwcStations?: CwcStationSummary[];
  historicalFloods?: HistoricalFloodEvent[];
  districtBoundary?: DistrictBoundaryRecord | null;
  externalFacilities?: ExternalHealthFacilityPoint[];
  externalHazards?: ExternalHazardEvent[];
  viewportFacilities?: FacilityMapPoint[];
  viewportTotalApprox?: number | null;
  onViewportBoundsChange?: (bounds: google.maps.LatLngBoundsLiteral) => void;
}

export const HospitalMap: React.FC<HospitalMapProps> = ({
  activeIncident,
  sachetAlerts,
  operationalFacilities,
  discoveredPlaces,
  onDiscoveredPlacesChange,
  rescueUnits,
  roadDisruptions,
  role,
  mapsAvailable,
  quotaExhausted,
  selectedFacilityId,
  selectedRoadDisruptionId = null,
  onSelectFacilityId,
  onSelectRoadDisruption,
  onSelectPlace,
  onMoveIncidentPin,
  cwcStations = [],
  historicalFloods = [],
  districtBoundary = null,
  externalFacilities = [],
  externalHazards = [],
  viewportFacilities,
  viewportTotalApprox,
  onViewportBoundsChange,
}) => {
  return (
    <div className="rounded-2xl overflow-hidden shadow-xs">
      <GoogleSurakshaMap
        activeIncident={activeIncident}
        sachetAlerts={sachetAlerts}
        operationalFacilities={operationalFacilities}
        discoveredPlaces={discoveredPlaces}
        onDiscoveredPlacesChange={onDiscoveredPlacesChange}
        rescueUnits={rescueUnits}
        roadDisruptions={roadDisruptions}
        role={role}
        heightClass="h-[520px] lg:h-[640px]"
        mapsKeyConfigured={mapsAvailable}
        quotaExhausted={quotaExhausted}
        selectedFacilityId={selectedFacilityId}
        selectedRoadDisruptionId={selectedRoadDisruptionId}
        onSelectFacilityId={onSelectFacilityId}
        onSelectRoadDisruption={onSelectRoadDisruption}
        onSelectPlace={onSelectPlace}
        onMoveIncidentPin={onMoveIncidentPin}
        cwcStations={cwcStations}
        historicalFloods={historicalFloods}
        districtBoundary={districtBoundary}
        externalFacilities={externalFacilities}
        externalHazards={externalHazards}
        viewportFacilities={viewportFacilities}
        viewportTotalApprox={viewportTotalApprox}
        onViewportBoundsChange={onViewportBoundsChange}
      />
    </div>
  );
};
