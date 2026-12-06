export interface MapLayerVisibility {
  incidentRadius: boolean;
  sachetAlerts: boolean;
  operationalFacilities: boolean;
  discoveredPlaces: boolean;
  externalFacilities: boolean;
  liveHazards: boolean;
  rescueRequests: boolean;
  rescueUnits: boolean;
  roadDisruptions: boolean;
  cwcStations: boolean;
  historicalFloods: boolean;
  districtBoundary: boolean;
}

export const DEFAULT_MAP_LAYERS: MapLayerVisibility = {
  incidentRadius: true,
  sachetAlerts: true,
  operationalFacilities: true,
  discoveredPlaces: true,
  externalFacilities: true,
  liveHazards: true,
  rescueRequests: true,
  rescueUnits: true,
  roadDisruptions: true,
  cwcStations: true,
  historicalFloods: true,
  districtBoundary: true,
};
