import React, { useEffect, useRef, useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import {
  ChevronDown,
  ChevronUp,
  LocateFixed,
  MapPin,
  Search,
  ShieldAlert,
  SlidersHorizontal,
} from 'lucide-react';
import { INDIA_MANUAL_PRESETS, INDIAN_STATE_SUGGESTIONS } from '../../data/indianHelplines';
import { t, translateDisasterType } from '../../i18n/translations';
import type {
  CreateIncidentInput,
  DisasterType,
  IncidentContext,
  RadiusOptionKm,
  SupportedLanguage,
} from '../../types/suraksha';

const DISASTER_TYPES: DisasterType[] = [
  'Flood',
  'Landslide',
  'Earthquake',
  'Cyclone',
  'Heatwave',
  'Drought',
  'Industrial Emergency',
  'Other',
];

const RADIUS_OPTIONS: RadiusOptionKm[] = [5, 10, 25, 50];

export interface IncidentFormDraft {
  locationName: string;
  stateName: string;
  districtName: string;
  latStr: string;
  lngStr: string;
  disasterType: DisasterType;
  radiusKm: RadiusOptionKm;
  dirty?: boolean;
}

interface LocationSelectorBarProps {
  language: SupportedLanguage;
  activeIncident: IncidentContext | null;
  savedIncidents: IncidentContext[];
  mapsAvailable: boolean;
  onSelectExistingIncident: (inc: IncidentContext) => void;
  onAnalyseLocation: (input: CreateIncidentInput) => Promise<void>;
  externalPickedCoords?: { lat: number; lng: number } | null;
  draftState?: IncidentFormDraft | null;
  onDraftChange?: (draft: IncidentFormDraft) => void;
  compact?: boolean;
}

function PlacesAutocompleteInput({
  id,
  value,
  onChange,
  placeholder,
  mapsAvailable,
  onSelectLocation,
}: {
  id: string;
  value: string;
  onChange: (val: string) => void;
  placeholder: string;
  mapsAvailable: boolean;
  onSelectLocation: (picked: {
    locationName: string;
    stateName: string;
    districtName: string;
    lat: number;
    lng: number;
  }) => void;
}) {
  const placesLib = useMapsLibrary('places');
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!placesLib || !mapsAvailable || value.trim().length < 2 || window.__surakshaMapsQuotaExhausted) {
      setSuggestions([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        if (!sessionTokenRef.current) {
          sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
        }
        const res = await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: value.trim(),
          sessionToken: sessionTokenRef.current,
          includedRegionCodes: ['in'],
        });
        if (!cancelled) {
          setSuggestions(res.suggestions.slice(0, 6));
          setOpen(true);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('OVER_QUERY_LIMIT')) {
          window.__surakshaMapsQuotaExhausted = true;
          window.dispatchEvent(new CustomEvent('suraksha-maps-quota-exhausted', { detail: msg }));
        }
        if (!cancelled) setSuggestions([]);
      }
    }, 260);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [placesLib, mapsAvailable, value]);

  const handleChooseSuggestion = async (suggestion: google.maps.places.AutocompleteSuggestion) => {
    if (!suggestion.placePrediction) return;
    try {
      const place = suggestion.placePrediction.toPlace();
      await place.fetchFields({
        fields: ['displayName', 'formattedAddress', 'location', 'addressComponents'],
      });
      const loc = place.location;
      if (!loc) return;
      const comps = place.addressComponents || [];
      const stateComp = comps.find((c) => c.types.includes('administrative_area_level_1'));
      const distComp =
        comps.find((c) => c.types.includes('administrative_area_level_2')) ||
        comps.find((c) => c.types.includes('administrative_area_level_3')) ||
        comps.find((c) => c.types.includes('locality'));

      onSelectLocation({
        locationName: place.displayName || suggestion.placePrediction.text.text,
        stateName: stateComp?.longText || 'India',
        districtName: distComp?.longText || place.displayName || 'District',
        lat: Math.round(loc.lat() * 100000) / 100000,
        lng: Math.round(loc.lng() * 100000) / 100000,
      });
      sessionTokenRef.current = null;
      setSuggestions([]);
      setOpen(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
        window.__surakshaMapsQuotaExhausted = true;
        window.dispatchEvent(new CustomEvent('suraksha-maps-quota-exhausted', { detail: msg }));
      }
    }
  };

  return (
    <div className="relative w-full">
      <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
      <input
        id={id}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => suggestions.length > 0 && setOpen(true)}
        placeholder={placeholder}
        className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-[14px] text-[#102A43] dark:text-white min-h-[42px] focus:outline-none focus:ring-2 focus:ring-[#087E8B]"
      />
      {open && suggestions.length > 0 && (
        <ul className="absolute z-40 left-0 right-0 mt-1 rounded-xl border border-slate-200 dark:border-[#234B6E] bg-white dark:bg-[#102A43] shadow-xl max-h-60 overflow-auto divide-y divide-slate-100 dark:divide-[#234B6E]">
          {suggestions.map((s, idx) => (
            <li key={idx}>
              <button
                type="button"
                onClick={() => void handleChooseSuggestion(s)}
                className="w-full text-left px-3.5 py-2.5 hover:bg-[#E7F0F4] dark:hover:bg-[#173B57] flex items-start gap-2.5 transition-colors"
              >
                <MapPin className="w-4 h-4 text-[#087E8B] shrink-0 mt-0.5" />
                <span className="text-[13px] text-[#102A43] dark:text-slate-100 leading-snug">
                  {s.placePrediction?.text.text}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export const LocationSelectorBar: React.FC<LocationSelectorBarProps> = ({
  language,
  activeIncident,
  savedIncidents,
  mapsAvailable,
  onSelectExistingIncident,
  onAnalyseLocation,
  externalPickedCoords = null,
  draftState = null,
  onDraftChange,
}) => {
  const [locationName, setLocationName] = useState(
    draftState?.locationName ?? activeIncident?.locationName ?? ''
  );
  const [stateName, setStateName] = useState(
    draftState?.stateName ?? activeIncident?.stateName ?? ''
  );
  const [districtName, setDistrictName] = useState(
    draftState?.districtName ?? activeIncident?.districtName ?? ''
  );
  const [latStr, setLatStr] = useState(
    draftState?.latStr ?? (activeIncident ? String(activeIncident.lat) : '')
  );
  const [lngStr, setLngStr] = useState(
    draftState?.lngStr ?? (activeIncident ? String(activeIncident.lng) : '')
  );
  const [disasterType, setDisasterType] = useState<DisasterType>(
    draftState?.disasterType ?? activeIncident?.disasterType ?? 'Flood'
  );
  const [radiusKm, setRadiusKm] = useState<RadiusOptionKm>(
    draftState?.radiusKm ?? activeIncident?.radiusKm ?? 25
  );
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const lastIncidentIdRef = useRef<string | null>(activeIncident?.id ?? null);

  const emitDraft = (patch: Partial<IncidentFormDraft>, dirty = true) => {
    if (!onDraftChange) return;
    onDraftChange({
      locationName: patch.locationName ?? locationName,
      stateName: patch.stateName ?? stateName,
      districtName: patch.districtName ?? districtName,
      latStr: patch.latStr ?? latStr,
      lngStr: patch.lngStr ?? lngStr,
      disasterType: patch.disasterType ?? disasterType,
      radiusKm: patch.radiusKm ?? radiusKm,
      dirty,
    });
  };

  // Sync only when activeIncident ID changes and user hasn't left dirty unsaved draft
  useEffect(() => {
    if (!activeIncident) return;
    const idChanged = lastIncidentIdRef.current !== activeIncident.id;
    if (idChanged && !draftState?.dirty) {
      lastIncidentIdRef.current = activeIncident.id;
      setLocationName(activeIncident.locationName);
      setStateName(activeIncident.stateName);
      setDistrictName(activeIncident.districtName);
      setLatStr(String(activeIncident.lat));
      setLngStr(String(activeIncident.lng));
      setDisasterType(activeIncident.disasterType);
      setRadiusKm(activeIncident.radiusKm);
      onDraftChange?.({
        locationName: activeIncident.locationName,
        stateName: activeIncident.stateName,
        districtName: activeIncident.districtName,
        latStr: String(activeIncident.lat),
        lngStr: String(activeIncident.lng),
        disasterType: activeIncident.disasterType,
        radiusKm: activeIncident.radiusKm,
        dirty: false,
      });
    } else if (!locationName && !draftState?.dirty) {
      lastIncidentIdRef.current = activeIncident.id;
      setLocationName(activeIncident.locationName);
      setStateName(activeIncident.stateName);
      setDistrictName(activeIncident.districtName);
      setLatStr(String(activeIncident.lat));
      setLngStr(String(activeIncident.lng));
      setDisasterType(activeIncident.disasterType);
      setRadiusKm(activeIncident.radiusKm);
    }
  }, [activeIncident]);

  useEffect(() => {
    if (externalPickedCoords) {
      const nextLat = String(externalPickedCoords.lat);
      const nextLng = String(externalPickedCoords.lng);
      const nextLoc = locationName.trim()
        ? locationName
        : `Pinned Coordinate (${externalPickedCoords.lat.toFixed(3)}, ${externalPickedCoords.lng.toFixed(3)})`;
      setLatStr(nextLat);
      setLngStr(nextLng);
      setLocationName(nextLoc);
      emitDraft({ latStr: nextLat, lngStr: nextLng, locationName: nextLoc });
      setShowAdvanced(true);
    }
  }, [externalPickedCoords]);

  const handleUseGps = () => {
    setErrorMsg(null);
    if (!navigator.geolocation) {
      setErrorMsg(
        language === 'hi'
          ? 'इस डिवाइस पर ब्राउज़र लोकेशन उपलब्ध नहीं है।'
          : 'Browser geolocation is unavailable on this device.'
      );
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Math.round(pos.coords.latitude * 100000) / 100000;
        const lng = Math.round(pos.coords.longitude * 100000) / 100000;
        const nextLat = String(lat);
        const nextLng = String(lng);
        const nextLoc =
          locationName.trim() ||
          (language === 'hi'
            ? `डिवाइस GPS क्षेत्र (${lat.toFixed(3)}, ${lng.toFixed(3)})`
            : `Device GPS Zone (${lat.toFixed(3)}, ${lng.toFixed(3)})`);
        const nextDistrict = districtName.trim() || (language === 'hi' ? 'GPS चयनित क्षेत्र' : 'GPS Selected Zone');
        const nextState = stateName.trim() || (language === 'hi' ? 'भारत' : 'India');
        setLatStr(nextLat);
        setLngStr(nextLng);
        setLocationName(nextLoc);
        setDistrictName(nextDistrict);
        setStateName(nextState);
        emitDraft({
          latStr: nextLat,
          lngStr: nextLng,
          locationName: nextLoc,
          districtName: nextDistrict,
          stateName: nextState,
        });
        setShowAdvanced(true);
      },
      (err) => {
        setErrorMsg(
          err.message || (language === 'hi' ? 'लोकेशन अनुमति अस्वीकार की गई।' : 'Location permission was declined.')
        );
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const lat = Number(latStr);
    const lng = Number(lngStr);
    if (!locationName.trim()) {
      setErrorMsg(
        language === 'hi'
          ? 'कृपया भारतीय शहर/जिला/पिन कोड दर्ज करें, त्वरित क्षेत्र चुनें या GPS का उपयोग करें।'
          : 'Enter an Indian town/district/PIN, pick a Quick India Zone, or use GPS.'
      );
      return;
    }
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < 6 || lat > 38.5 || lng < 68 || lng > 98.5) {
      setErrorMsg(
        language === 'hi'
          ? 'मान्य भारतीय निर्देशांक दर्ज करें (अक्षांश 6°–38.5°N, देशांतर 68°–98.5°E) या त्वरित क्षेत्र चुनें।'
          : 'Enter valid India coordinates (Lat 6°–38.5°N, Lng 68°–98.5°E) or choose a Quick India Zone in Filters.'
      );
      setShowAdvanced(true);
      return;
    }
    setSubmitting(true);
    try {
      const submittedPayload: CreateIncidentInput = {
        locationName: locationName.trim(),
        stateName: stateName.trim() || 'India',
        districtName: districtName.trim() || locationName.trim(),
        lat,
        lng,
        disasterType,
        radiusKm,
      };
      await onAnalyseLocation(submittedPayload);
      emitDraft(
        {
          locationName: submittedPayload.locationName,
          stateName: submittedPayload.stateName,
          districtName: submittedPayload.districtName,
          latStr: String(submittedPayload.lat),
          lngStr: String(submittedPayload.lng),
          disasterType: submittedPayload.disasterType,
          radiusKm: submittedPayload.radiusKm,
        },
        false
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : language === 'hi'
            ? 'आपदा क्षेत्र सहेजने में असमर्थ।'
            : 'Unable to save incident zone.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      aria-label="Incident zone input and filters"
      className="rounded-2xl border border-slate-200 dark:border-[#234B6E] bg-white dark:bg-[#102A43] p-5 sm:p-6 shadow-xs"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Top Spacious Grouped Input Form */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          {/* Group 1: Location Search */}
          <div className="md:col-span-6">
            <label
              htmlFor="command-location-input"
              className="suraksha-label block text-[#102A43] dark:text-slate-200 mb-1.5"
            >
              {language === 'hi' ? 'भारतीय स्थान, जिला या पिन कोड' : 'Indian Location, District or PIN'}
            </label>
            {mapsAvailable ? (
              <PlacesAutocompleteInput
                id="command-location-input"
                value={locationName}
                onChange={(val) => {
                  setLocationName(val);
                  emitDraft({ locationName: val });
                }}
                placeholder={t(language, 'incidentPromptPlaceholder')}
                mapsAvailable={mapsAvailable}
                onSelectLocation={(picked) => {
                  setLocationName(picked.locationName);
                  setStateName(picked.stateName);
                  setDistrictName(picked.districtName);
                  setLatStr(String(picked.lat));
                  setLngStr(String(picked.lng));
                  emitDraft({
                    locationName: picked.locationName,
                    stateName: picked.stateName,
                    districtName: picked.districtName,
                    latStr: String(picked.lat),
                    lngStr: String(picked.lng),
                  });
                }}
              />
            ) : (
              <div className="relative w-full">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="command-location-input"
                  type="text"
                  value={locationName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setLocationName(val);
                    emitDraft({ locationName: val });
                  }}
                  placeholder={t(language, 'incidentPromptPlaceholder')}
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-[14.5px] text-[#102A43] dark:text-white min-h-[44px] focus:outline-none focus:ring-2 focus:ring-[#087E8B]"
                />
              </div>
            )}
          </div>

          {/* Group 2: Hazard & Radius */}
          <div className="md:col-span-3">
            <label
              htmlFor="command-hazard-select"
              className="suraksha-label block text-[#102A43] dark:text-slate-200 mb-1.5"
            >
              {language === 'hi' ? 'घटना / आपदा का प्रकार' : 'Incident / Hazard Type'}
            </label>
            <select
              id="command-hazard-select"
              value={disasterType}
              onChange={(e) => {
                const next = e.target.value as DisasterType;
                setDisasterType(next);
                emitDraft({ disasterType: next });
              }}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-[14.5px] font-medium text-[#102A43] dark:text-white min-h-[44px] focus:outline-none focus:ring-2 focus:ring-[#087E8B]"
            >
              {DISASTER_TYPES.map((dt) => (
                <option key={dt} value={dt}>
                  {translateDisasterType(language, dt)}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <label
              htmlFor="command-radius-select"
              className="suraksha-label block text-[#102A43] dark:text-slate-200 mb-1.5"
            >
              {t(language, 'radiusLabel')}
            </label>
            <select
              id="command-radius-select"
              value={radiusKm}
              onChange={(e) => {
                const next = Number(e.target.value) as RadiusOptionKm;
                setRadiusKm(next);
                emitDraft({ radiusKm: next });
              }}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-[14.5px] font-medium text-[#102A43] dark:text-white min-h-[44px] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#087E8B]"
            >
              {RADIUS_OPTIONS.map((r) => (
                <option key={r} value={r}>
                  {language === 'hi' ? `${r} किमी दायरा` : `${r} km radius`}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Clean Action Row: Advanced Options & Primary Submit CTA */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            aria-expanded={showAdvanced}
            className={`inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border text-[13.5px] font-semibold transition-colors min-h-[42px] whitespace-nowrap shrink-0 ${
              showAdvanced
                ? 'border-[#087E8B] bg-[#087E8B]/10 text-[#087E8B] dark:text-[#12A6A0]'
                : 'border-slate-300 dark:border-[#234B6E] text-[#102A43] dark:text-slate-200 hover:border-[#087E8B]'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4 shrink-0" />
            <span>{language === 'hi' ? 'उन्नत विकल्प' : 'Advanced Options'}</span>
            {showAdvanced ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#087E8B] to-[#12A6A0] hover:opacity-95 disabled:opacity-60 text-white text-[14.5px] font-semibold transition-opacity min-h-[44px] whitespace-nowrap shrink-0 shadow-xs"
          >
            <span>
              {submitting
                ? language === 'hi'
                  ? 'क्षेत्र का विश्लेषण हो रहा है...'
                  : 'Analysing Zone...'
                : t(language, 'analyseLocation')}
            </span>
          </button>
        </div>

        {/* Collapsible Secondary / Advanced Filters */}
        {showAdvanced && (
          <div className="pt-4 border-t border-slate-200 dark:border-[#234B6E] space-y-3.5">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
              {savedIncidents.length > 0 && (
                <div className="lg:col-span-5">
                  <label
                    htmlFor="saved-incident-select"
                    className="suraksha-label block text-[#102A43] dark:text-slate-200 mb-1"
                  >
                    {language === 'hi' ? 'सहेजा गया आपदा क्षेत्र चुनें' : 'Switch Saved Incident'}
                  </label>
                  <select
                    id="saved-incident-select"
                    value={activeIncident?.id || ''}
                    onChange={(e) => {
                      const found = savedIncidents.find((i) => i.id === e.target.value);
                      if (found) {
                        onDraftChange?.({
                          locationName: found.locationName,
                          stateName: found.stateName,
                          districtName: found.districtName,
                          latStr: String(found.lat),
                          lngStr: String(found.lng),
                          disasterType: found.disasterType,
                          radiusKm: found.radiusKm,
                          dirty: false,
                        });
                        onSelectExistingIncident(found);
                      }
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-[13.5px] font-medium text-[#102A43] dark:text-white min-h-[40px]"
                  >
                    <option value="" disabled>
                      {language === 'hi' ? 'सहेजा गया क्षेत्र चुनें...' : 'Select saved incident zone...'}
                    </option>
                    {savedIncidents.map((inc) => (
                      <option key={inc.id} value={inc.id}>
                        {inc.isTraining ? (language === 'hi' ? '[अभ्यास] ' : '[DRILL] ') : ''}
                        {inc.locationName} ({translateDisasterType(language, inc.disasterType)} · {inc.radiusKm} {language === 'hi' ? 'किमी' : 'km'})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className={savedIncidents.length > 0 ? 'lg:col-span-7' : 'lg:col-span-12'}>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                  <span className="suraksha-label text-[#102A43] dark:text-slate-200">
                    {language === 'hi' ? 'त्वरित भारतीय क्षेत्र एवं GPS' : 'Quick India Regions & GPS'}
                  </span>
                  <button
                    type="button"
                    onClick={handleUseGps}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-[#234B6E] text-[12.5px] font-semibold text-[#087E8B] dark:text-[#12A6A0] hover:border-[#087E8B]"
                  >
                    <LocateFixed className="w-3.5 h-3.5" />
                    <span>{t(language, 'useMyLocation')}</span>
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {INDIA_MANUAL_PRESETS.slice(0, 6).map((preset) => (
                    <button
                      key={preset.locationName}
                      type="button"
                      onClick={() => {
                        setLocationName(preset.locationName);
                        setDistrictName(preset.districtName);
                        setStateName(preset.stateName);
                        setLatStr(String(preset.lat));
                        setLngStr(String(preset.lng));
                        emitDraft({
                          locationName: preset.locationName,
                          districtName: preset.districtName,
                          stateName: preset.stateName,
                          latStr: String(preset.lat),
                          lngStr: String(preset.lng),
                        });
                      }}
                      className="px-2.5 py-1.5 rounded-lg text-[12.5px] font-medium bg-[#F4F7FA] dark:bg-[#173B57] text-[#102A43] dark:text-slate-200 hover:bg-[#E7F0F4] dark:hover:bg-[#1E4A6D] border border-slate-200 dark:border-[#234B6E] transition-colors"
                    >
                      {preset.districtName}, {preset.stateName}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div>
                <label
                  htmlFor="adv-district-input"
                  className="suraksha-label block text-slate-600 dark:text-slate-300 mb-1"
                >
                  {language === 'hi' ? 'जिला' : 'District'}
                </label>
                <input
                  id="adv-district-input"
                  type="text"
                  value={districtName}
                  onChange={(e) => {
                    setDistrictName(e.target.value);
                    emitDraft({ districtName: e.target.value });
                  }}
                  placeholder={language === 'hi' ? 'जिले का नाम' : 'District name'}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-[13.5px] text-[#102A43] dark:text-white min-h-[38px]"
                />
              </div>
              <div>
                <label
                  htmlFor="adv-state-input"
                  className="suraksha-label block text-slate-600 dark:text-slate-300 mb-1"
                >
                  {language === 'hi' ? 'राज्य / केंद्र शासित प्रदेश' : 'State / UT'}
                </label>
                <input
                  id="adv-state-input"
                  type="text"
                  list="indian-states-datalist"
                  value={stateName}
                  onChange={(e) => {
                    setStateName(e.target.value);
                    emitDraft({ stateName: e.target.value });
                  }}
                  placeholder={language === 'hi' ? 'राज्य / केंद्र शासित प्रदेश का नाम' : 'State / UT name'}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-[13.5px] text-[#102A43] dark:text-white min-h-[38px]"
                />
                <datalist id="indian-states-datalist">
                  {INDIAN_STATE_SUGGESTIONS.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </div>
              <div>
                <label
                  htmlFor="adv-lat-input"
                  className="suraksha-label block text-slate-600 dark:text-slate-300 mb-1"
                >
                  {language === 'hi' ? 'अक्षांश (°N)' : 'Latitude (°N)'}
                </label>
                <input
                  id="adv-lat-input"
                  type="number"
                  step="0.00001"
                  value={latStr}
                  onChange={(e) => {
                    setLatStr(e.target.value);
                    emitDraft({ latStr: e.target.value });
                  }}
                  placeholder={language === 'hi' ? 'उदा. 30.4021' : 'e.g. 30.4021'}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-[13.5px] text-[#102A43] dark:text-white tabular-nums min-h-[38px]"
                />
              </div>
              <div>
                <label
                  htmlFor="adv-lng-input"
                  className="suraksha-label block text-slate-600 dark:text-slate-300 mb-1"
                >
                  {language === 'hi' ? 'देशांतर (°E)' : 'Longitude (°E)'}
                </label>
                <input
                  id="adv-lng-input"
                  type="number"
                  step="0.00001"
                  value={lngStr}
                  onChange={(e) => {
                    setLngStr(e.target.value);
                    emitDraft({ lngStr: e.target.value });
                  }}
                  placeholder={language === 'hi' ? 'उदा. 79.3220' : 'e.g. 79.3220'}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-[13.5px] text-[#102A43] dark:text-white tabular-nums min-h-[38px]"
                />
              </div>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="flex items-center gap-2 text-[13px] text-[#D94B4B] font-medium pt-0.5">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
      </form>
    </section>
  );
};
