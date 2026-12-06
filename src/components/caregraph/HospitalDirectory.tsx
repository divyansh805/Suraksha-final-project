import React, { useMemo } from 'react';
import { Building2, CheckCircle2, HelpCircle, ShieldCheck } from 'lucide-react';
import type {
  AuthorisedFacilityDependency,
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
import { HospitalFilters } from './HospitalFilters';
import { HospitalInspector } from './HospitalInspector';
import { HospitalList } from './HospitalList';
import { HospitalMap } from './HospitalMap';
import { RoadConditionsPanel } from './RoadConditionsPanel';
import { StateCapacityBaselinePanel } from './StateCapacityBaselinePanel';
import { useLanguage } from '../../i18n/LanguageContext';
import type { CareGraphFiltersState, UnifiedHospitalItem } from './types';

interface HospitalDirectoryProps {
  activeIncident: IncidentContext | null;
  sachetAlerts: SachetCapAlert[];
  operationalFacilities: OperationalFacility[];
  discoveredPlaces: DiscoveredPlaceFacility[];
  onDiscoveredPlacesChange?: (places: DiscoveredPlaceFacility[]) => void;
  dependencies: AuthorisedFacilityDependency[];
  roadDisruptions: RoadDisruption[];
  selectedRoadId: string | null;
  onSelectRoad: (road: RoadDisruption) => void;
  onRoadCreated: () => Promise<void>;
  autoExpandRoadSignal?: number;
  rescueUnits: RescueUnit[];
  role: UserRole;
  mapsAvailable: boolean;
  quotaExhausted: boolean;
  hospitals: UnifiedHospitalItem[];
  totalMatchingCount: number;
  capacityReportedCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  onPageChange: (nextPage: number) => void;
  filters: CareGraphFiltersState;
  onFiltersChange: (next: CareGraphFiltersState) => void;
  onResetFilters: () => void;
  availableStates: string[];
  availableDistricts: string[];
  activeContextState: string | null;
  selectedHospitalId: string | null;
  inspectedHospital: UnifiedHospitalItem | null;
  onSelectHospital: (h: UnifiedHospitalItem) => void;
  onCloseInspector: () => void;
  onSelectFacilityIdFromMap: (id: string) => void;
  onSelectPlaceFromMap: (place: DiscoveredPlaceFacility) => void;
  onMoveIncidentPin?: (coords: { lat: number; lng: number }) => void;
  onVerifyHospital: (facilityId: string) => Promise<void>;
  onOnboardPlace: (hospital: UnifiedHospitalItem) => Promise<void>;
  registeringPlaceId: string | null;
  directoryLoading?: boolean;
  directoryError?: string | null;
  onRetryDirectory?: () => void;
  canWrite: boolean;
  canVerify: boolean;
  onLoadDemo?: () => void;
  cwcStations?: CwcStationSummary[];
  historicalFloods?: HistoricalFloodEvent[];
  districtBoundary?: DistrictBoundaryRecord | null;
  externalFacilities?: ExternalHealthFacilityPoint[];
  externalHazards?: ExternalHazardEvent[];
  viewportFacilities?: FacilityMapPoint[];
  viewportTotalApprox?: number | null;
  onViewportBoundsChange?: (bounds: google.maps.LatLngBoundsLiteral) => void;
}

export const HospitalDirectory: React.FC<HospitalDirectoryProps> = ({
  activeIncident,
  sachetAlerts,
  operationalFacilities,
  discoveredPlaces,
  onDiscoveredPlacesChange,
  dependencies,
  roadDisruptions,
  selectedRoadId,
  onSelectRoad,
  onRoadCreated,
  autoExpandRoadSignal = 0,
  rescueUnits,
  role,
  mapsAvailable,
  quotaExhausted,
  hospitals,
  totalMatchingCount,
  capacityReportedCount,
  page,
  pageSize,
  totalPages,
  onPageChange,
  filters,
  onFiltersChange,
  onResetFilters,
  availableStates,
  availableDistricts,
  activeContextState,
  selectedHospitalId,
  inspectedHospital,
  onSelectHospital,
  onCloseInspector,
  onSelectFacilityIdFromMap,
  onSelectPlaceFromMap,
  onMoveIncidentPin,
  onVerifyHospital,
  onOnboardPlace,
  registeringPlaceId,
  directoryLoading = false,
  directoryError = null,
  onRetryDirectory,
  canWrite,
  canVerify,
  onLoadDemo,
  cwcStations = [],
  historicalFloods = [],
  districtBoundary = null,
  externalFacilities = [],
  externalHazards = [],
  viewportFacilities = [],
  viewportTotalApprox = null,
  onViewportBoundsChange,
}) => {
  const { language, tr } = useLanguage();
  const locale = language === 'hi' ? 'hi-IN' : 'en-IN';
  const verifiedCount = operationalFacilities.filter(
    (f) => !f.id.startsWith('supabase-') && f.verificationStatus === 'Verified'
  ).length;
  const pendingVerificationCount = Math.max(0, totalMatchingCount - verifiedCount);

  // Only pass local SQLite operational facilities (+ selected facility if directory/operational)
  // when clustered viewportFacilities handles the 42k+ reference pins.
  const mapOperationalFacilities = useMemo(() => {
    return operationalFacilities.filter((f) => !f.id.startsWith('supabase-'));
  }, [operationalFacilities]);

  return (
    <div className="space-y-4">
      {/* Compact 4-KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl suraksha-kpi-teal border p-3.5 space-y-1">
          <div className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300">
            <span>{tr('Matching Facilities', 'मिलान करने वाले केंद्र')}</span>
            <Building2 className="w-4 h-4 text-[#0B8793]" />
          </div>
          <div className="suraksha-kpi-value text-[#102A43] dark:text-white tabular-nums">
            {totalMatchingCount > 0
              ? totalMatchingCount.toLocaleString(locale)
              : directoryLoading
                ? tr('Loading…', 'लोड हो रहा है…')
                : (0).toLocaleString(locale)}
          </div>
          <div className="text-xs text-slate-600 dark:text-slate-400">
            {tr('Directory, ESRI & Places records', 'निर्देशिका, ESRI और Places रिकॉर्ड')}
          </div>
        </div>

        <div className="rounded-2xl suraksha-kpi-mint border p-3.5 space-y-1">
          <div className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300">
            <span>{tr('Staff Verified', 'स्टाफ़ द्वारा सत्यापित')}</span>
            <CheckCircle2 className="w-4 h-4 text-[#26966F]" />
          </div>
          <div className="suraksha-kpi-value text-[#26966F] dark:text-[#3FC093] tabular-nums">
            {verifiedCount.toLocaleString(locale)}
          </div>
          <div className="text-xs text-slate-600 dark:text-slate-400">
            {tr('Confirmed by authorised staff', 'अधिकृत स्टाफ़ द्वारा पुष्ट')}
          </div>
        </div>

        <div className="rounded-2xl suraksha-kpi-teal border p-3.5 space-y-1">
          <div className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300">
            <span>{tr('Capacity Info Available', 'क्षमता जानकारी उपलब्ध')}</span>
            <ShieldCheck className="w-4 h-4 text-[#0B8793]" />
          </div>
          <div className="suraksha-kpi-value text-[#0B8793] dark:text-[#12A6A0] tabular-nums">
            {capacityReportedCount.toLocaleString(locale)}
          </div>
          <div className="text-xs text-slate-600 dark:text-slate-400">
            {capacityReportedCount === 0
              ? tr('No capacity snapshots matched', 'कोई क्षमता स्नैपशॉट नहीं मिला')
              : tr('Staff operational or dated snapshot', 'स्टाफ़ रिपोर्ट या दिनांकित स्नैपशॉट')}
          </div>
        </div>

        <div className="rounded-2xl suraksha-kpi-amber border p-3.5 space-y-1">
          <div className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300">
            <span>{tr('Directory Listings', 'निर्देशिका प्रविष्टियाँ')}</span>
            <HelpCircle className="w-4 h-4 text-[#F28C38]" />
          </div>
          <div className="suraksha-kpi-value text-[#102A43] dark:text-white tabular-nums">
            {pendingVerificationCount.toLocaleString(locale)}
          </div>
          <div className="text-xs text-slate-600 dark:text-slate-400">
            {tr('Reference directory, ESRI, or Places', 'संदर्भ निर्देशिका, ESRI या Places')}
          </div>
        </div>
      </div>

      {/* Dedicated State Healthcare Capacity Baseline (March 2022) — strictly separate from hospital rows */}
      <StateCapacityBaselinePanel activeState={activeContextState} />

      {/* 2-Column Split Workspace: Left Road Conditions + Search & Directory, Right Sticky Clustered Map */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-6 space-y-4">
          <RoadConditionsPanel
            roadDisruptions={roadDisruptions}
            activeIncident={activeIncident}
            selectedRoadId={selectedRoadId}
            onSelectRoad={onSelectRoad}
            onCreated={onRoadCreated}
            autoExpandSignal={autoExpandRoadSignal}
          />

          <HospitalFilters
            filters={filters}
            onChange={onFiltersChange}
            onReset={onResetFilters}
            availableStates={availableStates}
            availableDistricts={availableDistricts}
            totalMatchingCount={totalMatchingCount}
            page={page}
            pageSize={pageSize}
            visibleCount={hospitals.length}
          />

          <HospitalList
            hospitals={hospitals}
            selectedHospitalId={selectedHospitalId}
            canVerify={canVerify}
            canWrite={canWrite}
            registeringPlaceId={registeringPlaceId}
            directoryLoading={directoryLoading}
            directoryError={directoryError}
            onRetryDirectory={onRetryDirectory}
            onSelectHospital={onSelectHospital}
            onVerifyHospital={onVerifyHospital}
            onOnboardPlace={onOnboardPlace}
            onLoadDemo={onLoadDemo}
            onResetFilters={onResetFilters}
            page={page}
            totalPages={totalPages}
            onPageChange={onPageChange}
          />
        </div>

        <div className="lg:col-span-6 lg:sticky lg:top-20">
          <HospitalMap
            activeIncident={activeIncident}
            sachetAlerts={sachetAlerts}
            operationalFacilities={mapOperationalFacilities}
            discoveredPlaces={discoveredPlaces}
            onDiscoveredPlacesChange={onDiscoveredPlacesChange}
            rescueUnits={rescueUnits}
            roadDisruptions={roadDisruptions}
            role={role}
            mapsAvailable={mapsAvailable}
            quotaExhausted={quotaExhausted}
            selectedFacilityId={selectedHospitalId}
            selectedRoadDisruptionId={selectedRoadId}
            onSelectFacilityId={onSelectFacilityIdFromMap}
            onSelectRoadDisruption={onSelectRoad}
            onSelectPlace={onSelectPlaceFromMap}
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
      </div>

      {/* Sliding Right Hospital Inspector Drawer */}
      <HospitalInspector
        hospital={inspectedHospital}
        dependencies={dependencies}
        canWrite={canWrite}
        canVerify={canVerify}
        registering={
          Boolean(
            inspectedHospital?.discoveredRecord &&
              registeringPlaceId === inspectedHospital.discoveredRecord.placeId
          )
        }
        onClose={onCloseInspector}
        onVerify={onVerifyHospital}
        onOnboard={onOnboardPlace}
      />
    </div>
  );
};
