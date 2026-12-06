import type {
  OperationalFacility,
  RescueRequest,
  RescueUnit,
} from '../../types/suraksha';
import type { SurakshaStatusTone } from '../ui/EvidenceBadge';

export type ResourceTypeFilter =
  | 'all'
  | 'ambulance'
  | 'hospital'
  | 'rescue_team'
  | 'other_resource';

export type ClearResourceStatus =
  | 'Available'
  | 'Assigned'
  | 'En Route'
  | 'At Scene'
  | 'Offline'
  | 'Unknown';

export type RequestTabFilter = 'all' | 'open' | 'critical' | 'assigned' | 'completed';

export interface UnifiedResourceRow {
  id: string;
  kind: 'unit' | 'facility';
  title: string;
  subtitle: string;
  resourceGroup: Exclude<ResourceTypeFilter, 'all'>;
  clearStatus: ClearResourceStatus;
  badgeTone: SurakshaStatusTone;
  district: string;
  stateName: string;
  lat: number | null;
  lng: number | null;
  gpsAvailable: boolean;
  gpsLabel: string;
  updatedAt: string | null;
  assignedIncidentText: string;
  assignedHospitalText: string;
  capabilityInfo: string;
  etaMinutes: number | null;
  unit?: RescueUnit;
  facility?: OperationalFacility;
}

export type RescueInspectorSelection =
  | { type: 'request'; request: RescueRequest }
  | { type: 'resource'; resource: UnifiedResourceRow }
  | null;
