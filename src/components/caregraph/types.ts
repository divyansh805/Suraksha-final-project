import type { FacilityCategoryFilter, HospitalOwnershipFilter } from '../../data/indianStatesDistricts';
import type {
  DiscoveredPlaceFacility,
  ExternalHealthFacilityPoint,
  FacilityCapacitySummary,
  OperationalFacility,
  ServerFacilityRecord,
} from '../../types/suraksha';
import type { SurakshaStatusTone } from '../ui/EvidenceBadge';

export type FacilitySourceFilter =
  | 'all'
  | 'operational'
  | 'hospital_directory'
  | 'esri_external'
  | 'google_places';

export interface UnifiedHospitalItem {
  id: string;
  kind: 'operational' | 'discovered' | 'external' | 'directory';
  sourceKey: Exclude<FacilitySourceFilter, 'all'>;
  name: string;
  facilityType: string;
  ownership: Exclude<HospitalOwnershipFilter, 'all'>;
  category: Exclude<FacilityCategoryFilter, 'all'>;
  stateName: string;
  districtName: string;
  address: string;
  phone: string;
  lat: number | null;
  lng: number | null;
  hasValidCoords: boolean;
  icuBeds: number | null;
  dialysisStations: number | null;
  oxygenHours: number | null;
  backupPowerHours: number | null;
  emergencyCapable: boolean | null;
  hasCapacityData: boolean;
  statusTone: SurakshaStatusTone;
  verificationLabel: string;
  readinessLabel?: string;
  updatedAt: string | null;
  sourceLabel: string;
  sourceUrl?: string | null;
  directoryTotalBeds?: number | null;
  directorySpecialties?: string | null;
  directoryFacilities?: string | null;
  directorySourceAsOf?: string | null;
  directorySourceFile?: string | null;
  capacitySummary?: FacilityCapacitySummary | null;
  serverRecord?: ServerFacilityRecord;
  operationalRecord?: OperationalFacility;
  discoveredRecord?: DiscoveredPlaceFacility;
  externalRecord?: ExternalHealthFacilityPoint;
}

export interface CareGraphFiltersState {
  searchQuery: string;
  stateFilter: string;
  districtFilter: string;
  ownershipFilter: HospitalOwnershipFilter;
  categoryFilter: FacilityCategoryFilter;
  sourceFilter: FacilitySourceFilter;
  coordsFilter: 'all' | 'with_coords' | 'without_coords';
  icuFilter: 'all' | 'reported' | 'not_reported';
  capacityFilter: 'all' | 'reported' | 'not_reported';
  contactFilter: 'all' | 'available';
}

