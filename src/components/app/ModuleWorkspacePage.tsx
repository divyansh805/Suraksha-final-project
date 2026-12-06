import React from 'react';
import type {
  AuthorisedFacilityDependency,
  CareClockAlert,
  CareClockRecord,
  DiscoveredPlaceFacility,
  FamilyLinkCandidateSuggestion,
  FamilyLinkCase,
  IncidentContext,
  IndiaSourcesPayload,
  NavSectionId,
  OperationalFacility,
  RescueRequest,
  RescueUnit,
  RoadDisruption,
  SupportedLanguage,
  UserRole,
} from '../../types/suraksha';
import { CareClockWorkspace } from '../modules/CareClockWorkspace';
import { CareGraphWorkspace } from '../modules/CareGraphWorkspace';
import { FamilyLinkWorkspace } from '../modules/FamilyLinkWorkspace';
import { RescueTrackWorkspace } from '../modules/RescueTrackWorkspace';

interface ModuleWorkspacePageProps {
  moduleId: 'caregraph' | 'careclock' | 'rescuetrack' | 'familylink';
  language: SupportedLanguage;
  role: UserRole;
  activeIncident: IncidentContext | null;
  indiaSources: IndiaSourcesPayload | null;
  operationalFacilities: OperationalFacility[];
  discoveredPlaces: DiscoveredPlaceFacility[];
  onDiscoveredPlacesChange?: (places: DiscoveredPlaceFacility[]) => void;
  dependencies: AuthorisedFacilityDependency[];
  roadDisruptions?: RoadDisruption[];
  careClockRecords: CareClockRecord[];
  careClockAlerts: CareClockAlert[];
  rescueRequests: RescueRequest[];
  rescueUnits: RescueUnit[];
  familyCases: FamilyLinkCase[];
  familyCandidates: FamilyLinkCandidateSuggestion[];
  mapsAvailable?: boolean;
  quotaExhausted?: boolean;
  onRefresh: () => Promise<void>;
  onNavigate: (sec: NavSectionId) => void;
  onOpenAuthModal: () => void;
  onOpenHelplines: () => void;
}

export const ModuleWorkspacePage: React.FC<ModuleWorkspacePageProps> = ({
  moduleId,
  language,
  role,
  activeIncident,
  indiaSources,
  operationalFacilities,
  discoveredPlaces,
  onDiscoveredPlacesChange,
  dependencies,
  roadDisruptions = [],
  careClockRecords,
  careClockAlerts,
  rescueRequests,
  rescueUnits,
  familyCases,
  familyCandidates,
  mapsAvailable,
  quotaExhausted,
  onRefresh,
  onNavigate,
  onOpenAuthModal,
  onOpenHelplines,
}) => {
  if (moduleId === 'caregraph') {
    return (
      <CareGraphWorkspace
        activeIncident={activeIncident}
        sachetAlerts={indiaSources?.sachetAlerts || []}
        operationalFacilities={operationalFacilities}
        discoveredPlaces={discoveredPlaces}
        onDiscoveredPlacesChange={onDiscoveredPlacesChange}
        dependencies={dependencies}
        roadDisruptions={roadDisruptions}
        rescueUnits={rescueUnits}
        role={role}
        mapsAvailable={mapsAvailable}
        quotaExhausted={quotaExhausted}
        onRefresh={onRefresh}
        onOpenAuthModal={onOpenAuthModal}
      />
    );
  }
  if (moduleId === 'careclock') {
    return (
      <CareClockWorkspace
        activeIncident={activeIncident}
        records={careClockRecords}
        alerts={careClockAlerts}
        operationalFacilities={operationalFacilities}
        role={role}
        onRefresh={onRefresh}
        onNavigate={onNavigate}
        onOpenAuthModal={onOpenAuthModal}
      />
    );
  }
  if (moduleId === 'rescuetrack') {
    return (
      <RescueTrackWorkspace
        language={language}
        activeIncident={activeIncident}
        sachetAlerts={indiaSources?.sachetAlerts || []}
        requests={rescueRequests}
        units={rescueUnits}
        operationalFacilities={operationalFacilities}
        discoveredPlaces={discoveredPlaces}
        onDiscoveredPlacesChange={onDiscoveredPlacesChange}
        roadDisruptions={roadDisruptions}
        role={role}
        mapsAvailable={mapsAvailable}
        quotaExhausted={quotaExhausted}
        onRefresh={onRefresh}
        onOpenHelplines={onOpenHelplines}
        onOpenAuthModal={onOpenAuthModal}
      />
    );
  }
  return (
    <FamilyLinkWorkspace
      activeIncident={activeIncident}
      cases={familyCases}
      candidateSuggestions={familyCandidates}
      role={role}
      mapsAvailable={mapsAvailable}
      quotaExhausted={quotaExhausted}
      onRefresh={onRefresh}
      onOpenAuthModal={onOpenAuthModal}
    />
  );
};
