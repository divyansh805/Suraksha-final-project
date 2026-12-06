import React, { useState } from 'react';
import { Building2, Crosshair, ExternalLink, MapPin } from 'lucide-react';
import type {
  CreateIncidentInput,
  DiscoveredPlaceFacility,
  IncidentContext,
  IndiaSourcesPayload,
  OperationalFacility,
  RescueRequest,
  RescueUnit,
  RoadDisruption,
  SupportedLanguage,
  UserRole,
} from '../../types/suraksha';
import { LocationSelectorBar } from '../incident/LocationSelectorBar';
import { GoogleSurakshaMap } from '../map/GoogleSurakshaMap';
import { EvidenceBadge } from '../ui/EvidenceBadge';

interface DistrictMapPageProps {
  language: SupportedLanguage;
  role: UserRole;
  activeIncident: IncidentContext | null;
  savedIncidents: IncidentContext[];
  indiaSources: IndiaSourcesPayload | null;
  operationalFacilities: OperationalFacility[];
  discoveredPlaces: DiscoveredPlaceFacility[];
  onDiscoveredPlacesChange: (places: DiscoveredPlaceFacility[]) => void;
  rescueRequests: RescueRequest[];
  rescueUnits: RescueUnit[];
  roadDisruptions?: RoadDisruption[];
  mapsAvailable: boolean;
  quotaExhausted: boolean;
  onSelectExistingIncident: (inc: IncidentContext) => void;
  onAnalyseLocation: (input: CreateIncidentInput) => Promise<void>;
  onMoveIncidentPin?: (coords: { lat: number; lng: number }) => void;
}

export const DistrictMapPage: React.FC<DistrictMapPageProps> = ({
  language,
  role,
  activeIncident,
  savedIncidents,
  indiaSources,
  operationalFacilities,
  discoveredPlaces,
  onDiscoveredPlacesChange,
  rescueRequests,
  rescueUnits,
  roadDisruptions = [],
  mapsAvailable,
  quotaExhausted,
  onSelectExistingIncident,
  onAnalyseLocation,
  onMoveIncidentPin,
}) => {
  const [pickCoordsMode, setPickCoordsMode] = useState(false);
  const [pickedCoords, setPickedCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [selectedFacilityId, setSelectedFacilityId] = useState<string | null>(null);

  const isHi = language === 'hi';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#102A43] dark:text-white">
            {isHi ? 'भारत आपदा एवं स्वास्थ्य सेवा मानचित्र' : 'India Disaster & Healthcare Continuity Map'}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {isHi
              ? 'भारत में कहीं भी आपदा निर्देशांक अपडेट करने के लिए मानचित्र पर क्लिक करें या सक्रिय पिन को खींचें।'
              : 'Click on the map or drag the active incident marker to refine disaster coordinates anywhere in India.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setPickCoordsMode((v) => !v)}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold border transition-colors ${
            pickCoordsMode
              ? 'bg-[#087E8B] text-white border-[#087E8B]'
              : 'bg-white dark:bg-[#102A43] text-[#102A43] dark:text-white border-slate-300 dark:border-[#234B6E]'
          }`}
        >
          <Crosshair className="w-4 h-4" />
          <span>
            {pickCoordsMode
              ? isHi
                ? 'पिन चयन रद्द करें'
                : 'Cancel Map Pin Mode'
              : isHi
                ? 'मानचित्र पर स्थान चुनें'
                : 'Pick Incident Pin on Map'}
          </span>
        </button>
      </div>

      <LocationSelectorBar
        language={language}
        activeIncident={activeIncident}
        savedIncidents={savedIncidents}
        mapsAvailable={mapsAvailable}
        onSelectExistingIncident={onSelectExistingIncident}
        onAnalyseLocation={onAnalyseLocation}
        externalPickedCoords={pickedCoords}
        compact
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8">
          <GoogleSurakshaMap
            activeIncident={activeIncident}
            sachetAlerts={indiaSources?.sachetAlerts || []}
            operationalFacilities={operationalFacilities}
            discoveredPlaces={discoveredPlaces}
            onDiscoveredPlacesChange={onDiscoveredPlacesChange}
            rescueRequests={role !== 'citizen' ? rescueRequests : []}
            rescueUnits={role !== 'citizen' || activeIncident?.isTraining ? rescueUnits : []}
            roadDisruptions={roadDisruptions}
            role={role}
            heightClass="h-[560px]"
            pickCoordsMode={pickCoordsMode}
            pickedCoords={pickedCoords}
            onPickCoords={(coords) => {
              setPickedCoords(coords);
              setPickCoordsMode(false);
            }}
            onMoveIncidentPin={onMoveIncidentPin}
            selectedFacilityId={selectedFacilityId}
            onSelectFacilityId={setSelectedFacilityId}
            quotaExhausted={quotaExhausted}
            mapsKeyConfigured={mapsAvailable}
          />
        </div>

        <div className="lg:col-span-4 space-y-4">
          <div className="rounded-2xl bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E] p-4 space-y-3">
            <h3 className="text-sm font-bold text-[#102A43] dark:text-white flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#087E8B]" />
              <span>
                {isHi ? 'सक्रिय स्वास्थ्य केंद्र' : 'Operational Facilities'} ({operationalFacilities.length})
              </span>
            </h3>
            {operationalFacilities.length === 0 ? (
              <p className="text-xs text-slate-500">
                {isHi
                  ? 'इस स्थान के लिए अभी कोई सत्यापित या आयातित अस्पताल दर्ज नहीं है।'
                  : 'No verified/imported facilities entered for this location yet.'}
              </p>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {operationalFacilities.map((fac) => (
                  <button
                    key={fac.id}
                    type="button"
                    onClick={() => setSelectedFacilityId(fac.id)}
                    className={`w-full text-left p-3 rounded-xl border text-xs transition-colors ${
                      selectedFacilityId === fac.id
                        ? 'border-[#087E8B] bg-[#087E8B]/8'
                        : 'border-slate-200 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#102A43] dark:text-white truncate">{fac.name}</span>
                      <EvidenceBadge status={fac.verificationStatus} />
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                      ICU: {fac.icuBedsAvailable ?? (isHi ? 'दर्ज नहीं' : 'Not recorded')} · O₂:{' '}
                      {fac.oxygenAvailableHours !== null
                        ? `${fac.oxygenAvailableHours}${isHi ? ' घंटे' : 'h'}`
                        : isHi
                          ? 'दर्ज नहीं'
                          : 'Not recorded'}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E] p-4 space-y-3">
            <h3 className="text-sm font-bold text-[#102A43] dark:text-white flex items-center gap-2">
              <MapPin className="w-4 h-4 text-[#0284C7]" />
              <span>
                {isHi ? 'Google Places द्वारा खोजे गए केंद्र' : 'Google Places Discovery'} ({discoveredPlaces.length})
              </span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isHi
                ? 'केवल स्थान सूची — अस्पताल स्टाफ के सत्यापन के बिना बेड व क्षमता अज्ञात रहती है।'
                : 'Location listing only — disaster readiness & beds remain unverified until hospital staff confirm.'}
            </p>
            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {discoveredPlaces.map((pl) => (
                <div
                  key={pl.placeId}
                  className="p-2.5 rounded-xl border border-slate-200 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] flex items-start justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-[#102A43] dark:text-white truncate">{pl.name}</div>
                    <div className="text-xs text-slate-500 truncate">{pl.address}</div>
                    {pl.distanceKm !== null && (
                      <div className="text-xs font-semibold text-[#0284C7]">
                        {pl.distanceKm} {isHi ? 'किमी दूर' : 'km away'}
                      </div>
                    )}
                  </div>
                  {pl.googleMapsUri && (
                    <a
                      href={pl.googleMapsUri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1.5 rounded-lg border border-slate-300 dark:border-[#234B6E] text-[#087E8B] shrink-0"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
