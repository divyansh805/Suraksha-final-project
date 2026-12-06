import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowRight,
  LocateFixed,
  MapPin,
  RefreshCw,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import { ALL_INDIAN_STATES, getDistrictsForState } from '../../../data/indianStatesDistricts';
import { resolveIndiaLocation, reverseGeocodeIndiaLocation } from '../../../services/surakshaApi';
import type {
  CreateIncidentInput,
  IncidentContext,
  RadiusOptionKm,
  ResolvedLocationResult,
} from '../../../types/suraksha';
import { formatRelativeAge } from '../../ui/EvidenceBadge';
import { useLanguage } from '../../../i18n/LanguageContext';

const RADIUS_OPTIONS: RadiusOptionKm[] = [5, 10, 25, 50];

interface CitizenLocationGateProps {
  confirmedIncident: IncidentContext | null;
  mapsAvailable: boolean;
  lastSyncedAt: string | null;
  refreshing: boolean;
  onActivateLocation: (input: CreateIncidentInput, sourceLabel?: string) => Promise<void>;
  onRadiusChange: (radiusKm: RadiusOptionKm) => Promise<void>;
  onRefreshAll: () => Promise<void>;
}

const LocationPinIllustration: React.FC = () => (
  <div
    aria-hidden="true"
    className="w-24 h-20 rounded-2xl bg-gradient-to-br from-[#E7F0F4] via-[#F4F7FA] to-[#D6EAEF] dark:from-[#0D2134] dark:to-[#173B57] border border-[#DCE6EE] dark:border-[#234B6E] flex items-center justify-center shrink-0 overflow-hidden relative"
  >
    <svg viewBox="0 0 96 80" className="w-full h-full">
      <path
        d="M8 62 L28 48 L48 56 L68 42 L88 52 L88 74 L8 74 Z"
        fill="currentColor"
        className="text-[#087E8B]/12 dark:text-[#12A6A0]/18"
      />
      <path
        d="M12 58 L32 45 L50 53 L72 38 L86 48"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        className="text-[#087E8B]/35"
      />
      <circle cx="48" cy="48" r="14" className="fill-[#087E8B]/14" />
      <circle cx="48" cy="48" r="7" className="fill-[#087E8B]/24" />
      <path
        d="M48 18 C40.8 18 35 23.8 35 31 C35 40.2 48 52 48 52 C48 52 61 40.2 61 31 C61 23.8 55.2 18 48 18 Z"
        className="fill-[#087E8B]"
      />
      <circle cx="48" cy="31" r="4.5" className="fill-white" />
    </svg>
  </div>
);

export const CitizenLocationGate: React.FC<CitizenLocationGateProps> = ({
  confirmedIncident,
  mapsAvailable,
  lastSyncedAt,
  refreshing,
  onActivateLocation,
  onRadiusChange,
  onRefreshAll,
}) => {
  const prefersReduced = useReducedMotion();
  const { language, tr } = useLanguage();
  const placesLib = useMapsLibrary('places');
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);

  const [modalOpen, setModalOpen] = useState<boolean>(() => !confirmedIncident);
  const [selectedState, setSelectedState] = useState<string>(confirmedIncident?.stateName || '');
  const [selectedDistrict, setSelectedDistrict] = useState<string>(
    confirmedIncident?.districtName || ''
  );
  const [customQuery, setCustomQuery] = useState('');
  const [showLocalitySearch, setShowLocalitySearch] = useState(false);
  const [radiusKm, setRadiusKm] = useState<RadiusOptionKm>(confirmedIncident?.radiusKm ?? 25);
  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [locatingGps, setLocatingGps] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!confirmedIncident) {
      setModalOpen(true);
    }
  }, [confirmedIncident]);

  useEffect(() => {
    if (confirmedIncident) {
      setSelectedState(confirmedIncident.stateName || '');
      setSelectedDistrict(confirmedIncident.districtName || '');
      setRadiusKm(confirmedIncident.radiusKm || 25);
    }
  }, [confirmedIncident?.id, confirmedIncident?.stateName, confirmedIncident?.districtName, confirmedIncident?.radiusKm]);

  const districtOptions = useMemo(() => {
    if (!selectedState) return [];
    const extras =
      confirmedIncident?.stateName === selectedState && confirmedIncident.districtName
        ? [confirmedIncident.districtName]
        : [];
    return getDistrictsForState(selectedState, extras);
  }, [selectedState, confirmedIncident?.stateName, confirmedIncident?.districtName]);

  useEffect(() => {
    if (!selectedState) {
      setSelectedDistrict('');
      return;
    }
    if (districtOptions.length > 0 && !districtOptions.includes(selectedDistrict)) {
      setSelectedDistrict(districtOptions[0]);
    }
  }, [selectedState, districtOptions, selectedDistrict]);

  // Google Places Autocomplete for optional locality search
  useEffect(() => {
    const trimmed = customQuery.trim();
    if (
      !showLocalitySearch ||
      !placesLib ||
      !mapsAvailable ||
      trimmed.length < 2 ||
      (typeof window !== 'undefined' && window.__surakshaMapsQuotaExhausted)
    ) {
      setSuggestions([]);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        if (!sessionTokenRef.current) {
          sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
        }
        const res = await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: trimmed,
          sessionToken: sessionTokenRef.current,
          includedRegionCodes: ['in'],
        });
        if (!cancelled) {
          setSuggestions(res.suggestions.slice(0, 6));
          setDropdownOpen(res.suggestions.length > 0);
        }
      } catch {
        if (!cancelled) setSuggestions([]);
      }
    }, 240);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [showLocalitySearch, placesLib, mapsAvailable, customQuery]);

  const submitResolved = async (resolved: ResolvedLocationResult) => {
    await onActivateLocation({
      locationName: resolved.locationName,
      stateName: resolved.stateName,
      districtName: resolved.districtName,
      lat: resolved.lat,
      lng: resolved.lng,
      pincode: resolved.pincode ?? null,
      disasterType: confirmedIncident?.disasterType ?? 'Medical Emergency',
      radiusKm,
    });
    setCustomQuery('');
    setSuggestions([]);
    setDropdownOpen(false);
    setErrorMsg(null);
    setModalOpen(false);
  };

  const handleChooseSuggestion = async (suggestion: google.maps.places.AutocompleteSuggestion) => {
    if (!suggestion.placePrediction) return;
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const place = suggestion.placePrediction.toPlace();
      await place.fetchFields({
        fields: ['displayName', 'formattedAddress', 'location', 'addressComponents'],
      });
      const loc = place.location;
      if (!loc) throw new Error(tr('Unable to read coordinates.', 'निर्देशांक पढ़े नहीं जा सके।'));
      const comps = place.addressComponents || [];
      const stateComp = comps.find((c) => c.types.includes('administrative_area_level_1'));
      const distComp =
        comps.find((c) => c.types.includes('administrative_area_level_2')) ||
        comps.find((c) => c.types.includes('administrative_area_level_3')) ||
        comps.find((c) => c.types.includes('locality'));
      const pinComp = comps.find((c) => c.types.includes('postal_code'));

      sessionTokenRef.current = null;
      await submitResolved({
        locationName: place.displayName || suggestion.placePrediction.text.text,
        stateName: stateComp?.longText || selectedState || 'India',
        districtName: distComp?.longText || place.displayName || 'District',
        lat: Math.round(loc.lat() * 100000) / 100000,
        lng: Math.round(loc.lng() * 100000) / 100000,
        pincode: pinComp?.longText || null,
        formattedAddress: place.formattedAddress || null,
        source: 'places_autocomplete',
      });
    } catch {
      try {
        const res = await resolveIndiaLocation(suggestion.placePrediction.text.text);
        await submitResolved(res.resolved);
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : tr(
                'Could not resolve that locality. Please choose a State and District.',
                'इस क्षेत्र को पहचाना नहीं जा सका। कृपया राज्य और जिला चुनें।'
              )
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleContinue = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const searchPhrase =
      showLocalitySearch && customQuery.trim().length >= 2
        ? customQuery.trim()
        : selectedDistrict && selectedState
          ? `${selectedDistrict}, ${selectedState}, India`
          : selectedState
            ? `${selectedState}, India`
            : '';

    if (!searchPhrase) {
      setErrorMsg(
        tr(
          'Please select your State and District, or use GPS detection to continue.',
          'आगे बढ़ने के लिए कृपया अपना राज्य और जिला चुनें, या GPS का उपयोग करें।'
        )
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await resolveIndiaLocation(searchPhrase);
      await submitResolved({
        ...res.resolved,
        stateName: selectedState || res.resolved.stateName,
        districtName: selectedDistrict || res.resolved.districtName,
        locationName:
          showLocalitySearch && customQuery.trim().length >= 2
            ? res.resolved.locationName
            : selectedDistrict || res.resolved.locationName,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : tr(
              'Unable to locate this district right now. Please try another selection or GPS.',
              'अभी इस जिले का स्थान नहीं मिल सका। कृपया कोई अन्य विकल्प या GPS आज़माएँ।'
            )
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleUseMyLocation = () => {
    setErrorMsg(null);
    if (!navigator.geolocation) {
      setErrorMsg(
        tr(
          'Browser location access is unavailable. Select your State and District below.',
          'ब्राउज़र में लोकेशन सुविधा उपलब्ध नहीं है। नीचे अपना राज्य और जिला चुनें।'
        )
      );
      return;
    }
    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const lat = Math.round(pos.coords.latitude * 100000) / 100000;
          const lng = Math.round(pos.coords.longitude * 100000) / 100000;
          const res = await reverseGeocodeIndiaLocation(lat, lng);
          await submitResolved({ ...res.resolved, source: 'browser_gps' });
        } catch (err) {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : tr(
                  'Could not verify GPS coordinates inside India. Please select State and District.',
                  'भारत के भीतर GPS निर्देशांक सत्यापित नहीं हो सके। कृपया राज्य और जिला चुनें।'
                )
          );
        } finally {
          setLocatingGps(false);
        }
      },
      (geoErr) => {
        setLocatingGps(false);
        setErrorMsg(
          geoErr.code === geoErr.PERMISSION_DENIED
            ? tr(
                'Location permission was declined. Please choose your State and District.',
                'लोकेशन अनुमति अस्वीकार की गई। कृपया अपना राज्य और जिला चुनें।'
              )
            : tr(
                'Unable to detect GPS coordinates. Please choose your State and District.',
                'GPS निर्देशांक प्राप्त नहीं हो सके। कृपया अपना राज्य और जिला चुनें।'
              )
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  };

  const openModal = () => {
    setErrorMsg(null);
    setShowLocalitySearch(false);
    setModalOpen(true);
  };

  return (
    <>
      {/* Pre-selection calm prompt card when modal is dismissed before selecting */}
      {!confirmedIncident && !modalOpen && (
        <div className="suraksha-card px-6 py-12 text-center">
          <div className="max-w-md mx-auto space-y-4">
            <div className="flex justify-center">
              <LocationPinIllustration />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-lg font-bold text-[#102A43] dark:text-white">
                {tr('Where are you located?', 'आप कहाँ स्थित हैं?')}
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                {tr(
                  'Select your state and district to load nearby hospitals, weather outlook, road blockages, and safe routes.',
                  'नजदीकी अस्पताल, मौसम पूर्वानुमान, सड़क अवरोध और सुरक्षित मार्ग देखने के लिए अपना राज्य और जिला चुनें।'
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={openModal}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl suraksha-gradient-pill text-sm font-semibold transition-all cursor-pointer"
            >
              <MapPin className="w-4 h-4" />
              <span>{tr('Select Location', 'स्थान चुनें')}</span>
            </button>
          </div>
        </div>
      )}

      {/* Compact Active Location Context Bar (No duplicate CareGraph heading) */}
      {confirmedIncident && (
        <div className="suraksha-card px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs min-w-0">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#102A43] dark:text-white">
              <MapPin className="w-3.5 h-3.5 text-[#087E8B] shrink-0" />
              <span className="truncate">{confirmedIncident.locationName}</span>
            </span>
            <span className="text-slate-400">·</span>
            <span className="text-slate-600 dark:text-slate-300 truncate">
              {confirmedIncident.districtName}, {confirmedIncident.stateName}
            </span>
            {lastSyncedAt && (
              <>
                <span className="text-slate-400 hidden sm:inline">·</span>
                <span className="text-slate-500 dark:text-slate-400 tabular-nums hidden sm:inline">
                  {tr('Updated', 'अपडेट')} {formatRelativeAge(lastSyncedAt, language)}
                </span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="inline-flex items-center rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] p-0.5">
              {RADIUS_OPTIONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => void onRadiusChange(r)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold tabular-nums whitespace-nowrap transition-colors ${
                    confirmedIncident.radiusKm === r
                      ? 'bg-white dark:bg-[#173B57] text-[#087E8B] dark:text-[#12A6A0] shadow-2xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-[#102A43] dark:hover:text-white'
                  }`}
                >
                  {r} {tr('km', 'किमी')}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={openModal}
              className="h-8 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#0D2134] hover:border-[#087E8B] text-xs font-semibold text-[#102A43] dark:text-white whitespace-nowrap inline-flex items-center gap-1.5 transition-colors"
            >
              <MapPin className="w-3.5 h-3.5 text-[#087E8B]" />
              <span>{tr('Change Location', 'स्थान बदलें')}</span>
            </button>

            <button
              type="button"
              onClick={handleUseMyLocation}
              disabled={locatingGps}
              className="h-8 px-2.5 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#0D2134] hover:border-[#087E8B] text-xs font-semibold text-[#102A43] dark:text-white whitespace-nowrap inline-flex items-center gap-1.5 transition-colors"
            >
              <LocateFixed className="w-3.5 h-3.5 text-[#087E8B]" />
              <span className="hidden sm:inline">{locatingGps ? tr('Detecting...', 'खोज रहे हैं...') : 'GPS'}</span>
            </button>

            <button
              type="button"
              onClick={() => void onRefreshAll()}
              disabled={refreshing}
              aria-label={tr('Refresh CareGraph data', 'CareGraph डेटा रीफ़्रेश करें')}
              className="h-8 px-2.5 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#0D2134] hover:border-[#087E8B] text-xs font-semibold text-[#102A43] dark:text-white whitespace-nowrap inline-flex items-center gap-1.5 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#087E8B] ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden md:inline">{tr('Refresh', 'रीफ़्रेश')}</span>
            </button>
          </div>
        </div>
      )}

      {/* Location Selection Modal ("Where are you located?") */}
      <AnimatePresence>
        {modalOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="caregraph-location-modal-title"
          >
            <motion.div
              initial={prefersReduced ? { opacity: 1 } : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={prefersReduced ? { opacity: 1 } : { opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={() => {
                if (confirmedIncident) setModalOpen(false);
              }}
              className="fixed inset-0 bg-[#102A43]/45 backdrop-blur-[2px]"
            />

            <motion.form
              onSubmit={handleContinue}
              initial={prefersReduced ? { opacity: 1 } : { opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={prefersReduced ? { opacity: 1 } : { opacity: 0, scale: 0.97, y: 6 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 w-full max-w-lg rounded-3xl bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E] shadow-2xl p-6 space-y-5"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-4">
                  <LocationPinIllustration />
                  <div className="space-y-1 pt-0.5">
                    <h2
                      id="caregraph-location-modal-title"
                      className="text-lg font-bold text-[#102A43] dark:text-white leading-snug"
                    >
                      {tr('Where are you located?', 'आप कहाँ स्थित हैं?')}
                    </h2>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {tr(
                        'Select your location to get relevant hospitals, weather and road updates.',
                        'संबंधित अस्पताल, मौसम और सड़क अपडेट पाने के लिए अपना स्थान चुनें।'
                      )}
                    </p>
                  </div>
                </div>

                {confirmedIncident && (
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    aria-label={tr('Close location modal', 'स्थान विंडो बंद करें')}
                    className="p-1.5 rounded-xl text-slate-400 hover:text-[#102A43] dark:hover:text-white hover:bg-[#F4F7FA] dark:hover:bg-[#173B57] shrink-0 transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="space-y-3">
                {/* State Dropdown */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="caregraph-state-select"
                      className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
                    >
                      {tr('State / Union Territory', 'राज्य / केंद्र शासित प्रदेश')}
                    </label>
                    <select
                      id="caregraph-state-select"
                      value={selectedState}
                      onChange={(e) => setSelectedState(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm text-[#102A43] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#087E8B]"
                    >
                      <option value="">{tr('Select State', 'राज्य चुनें')}</option>
                      {ALL_INDIAN_STATES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* District / City Dropdown */}
                  <div>
                    <label
                      htmlFor="caregraph-district-select"
                      className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
                    >
                      {tr('District / City', 'जिला / शहर')}
                    </label>
                    <select
                      id="caregraph-district-select"
                      value={selectedDistrict}
                      onChange={(e) => setSelectedDistrict(e.target.value)}
                      disabled={!selectedState}
                      className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm text-[#102A43] dark:text-white disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-[#087E8B]"
                    >
                      <option value="">
                        {selectedState
                          ? tr('Select District / City', 'जिला / शहर चुनें')
                          : tr('Select a State first', 'पहले राज्य चुनें')}
                      </option>
                      {districtOptions.map((dist) => (
                        <option key={dist} value={dist}>
                          {dist}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Optional Locality / Pincode Search Toggle */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={handleUseMyLocation}
                    disabled={locatingGps || submitting}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] hover:border-[#087E8B] text-xs font-semibold text-[#087E8B] dark:text-[#12A6A0] transition-colors"
                  >
                    <LocateFixed className="w-3.5 h-3.5" />
                    <span>
                      {locatingGps
                        ? tr('Detecting GPS...', 'GPS खोज रहे हैं...')
                        : tr('Detect GPS Location', 'GPS स्थान खोजें')}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowLocalitySearch((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-[#087E8B] transition-colors"
                  >
                    <Search className="w-3.5 h-3.5" />
                    <span>
                      {showLocalitySearch
                        ? tr('Hide locality search', 'क्षेत्र खोज छिपाएँ')
                        : tr('Search town or pincode instead', 'कस्बा या पिनकोड खोजें')}
                    </span>
                  </button>
                </div>

                <AnimatePresence>
                  {showLocalitySearch && (
                    <motion.div
                      initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={prefersReduced ? { opacity: 1 } : { opacity: 0, y: -4 }}
                      transition={{ duration: 0.16 }}
                      className="relative"
                    >
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={customQuery}
                        onChange={(e) => setCustomQuery(e.target.value)}
                        onFocus={() => suggestions.length > 0 && setDropdownOpen(true)}
                        placeholder={tr(
                          'Search city, town, locality, or 6-digit pincode...',
                          'शहर, कस्बा, क्षेत्र या 6-अंकीय पिनकोड खोजें...'
                        )}
                        className="w-full h-10 pl-9 pr-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm text-[#102A43] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#087E8B]"
                      />
                      {dropdownOpen && suggestions.length > 0 && (
                        <ul className="absolute z-40 left-0 right-0 mt-1 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] shadow-lg max-h-48 overflow-auto divide-y divide-[#DCE6EE]/70 dark:divide-[#234B6E]">
                          {suggestions.map((s, idx) => (
                            <li key={idx}>
                              <button
                                type="button"
                                onClick={() => void handleChooseSuggestion(s)}
                                className="w-full text-left px-3 py-2 hover:bg-[#F4F7FA] dark:hover:bg-[#173B57] flex items-start gap-2 text-xs text-[#102A43] dark:text-slate-100"
                              >
                                <MapPin className="w-3.5 h-3.5 text-[#087E8B] shrink-0 mt-0.5" />
                                <span>{s.placePrediction?.text.text}</span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Radius selector */}
                <div className="flex items-center justify-between gap-3 pt-1">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {tr('Search radius', 'खोज दायरा')}
                  </span>
                  <div className="inline-flex rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] p-0.5">
                    {RADIUS_OPTIONS.map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setRadiusKm(r)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold tabular-nums transition-colors ${
                          radiusKm === r
                            ? 'bg-white dark:bg-[#173B57] text-[#087E8B] dark:text-[#12A6A0] shadow-2xs'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {r} {tr('km', 'किमी')}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {errorMsg && (
                <div className="flex items-start gap-2 rounded-xl border border-[#D94B4B]/30 bg-[#D94B4B]/8 px-3 py-2 text-xs text-[#B91C1C] dark:text-[#FCA5A5]">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#DCE6EE]/80 dark:border-[#234B6E]">
                <button
                  type="button"
                  onClick={() => {
                    setModalOpen(false);
                  }}
                  className="px-4 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-xs font-semibold text-[#102A43] dark:text-slate-200 hover:bg-[#E7F0F4] dark:hover:bg-[#173B57] transition-colors"
                >
                  {tr('Cancel', 'रद्द करें')}
                </button>
                <button
                  type="submit"
                  disabled={submitting || locatingGps}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl suraksha-gradient-pill disabled:opacity-60 text-xs font-semibold shadow-sm transition-all cursor-pointer"
                >
                  <span>{submitting ? tr('Loading Area...', 'क्षेत्र लोड हो रहा है...') : tr('Continue', 'आगे बढ़ें')}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </motion.form>
          </div>
        )}
      </AnimatePresence>
    </>
  );
};
