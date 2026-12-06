import React from 'react';
import type {
  AuthorisedFacilityDependency,
  CareClockAlert,
  CareClockRecord,
  FamilyLinkCase,
  IncidentContext,
  IndiaSourcesPayload,
  OperationalFacility,
  RescueRequest,
  RescueUnit,
  RoadDisruption,
  SupportedLanguage,
  Top10PriorityItem,
  UserRole,
} from '../../types/suraksha';
import { ReportSummary } from '../reports/ReportSummary';

interface ReportsAnalyticsPageProps {
  role: UserRole;
  language?: SupportedLanguage;
  activeIncident: IncidentContext | null;
  savedIncidents?: IncidentContext[];
  onSelectExistingIncident?: (inc: IncidentContext) => void;
  mapsAvailable?: boolean;
  quotaExhausted?: boolean;
  indiaSources: IndiaSourcesPayload | null;
  operationalFacilities?: OperationalFacility[];
  dependencies?: AuthorisedFacilityDependency[];
  careClockRecords?: CareClockRecord[];
  careClockAlerts?: CareClockAlert[];
  rescueRequests?: RescueRequest[];
  rescueUnits?: RescueUnit[];
  roadDisruptions?: RoadDisruption[];
  familyCases?: FamilyLinkCase[];
  top10?: Top10PriorityItem[];
  onRefresh: () => Promise<void>;
  onOpenAuthModal: () => void;
  onReportGenerated?: () => void;
}

export const ReportsAnalyticsPage: React.FC<ReportsAnalyticsPageProps> = (props) => {
  return <ReportSummary {...props} />;
};
