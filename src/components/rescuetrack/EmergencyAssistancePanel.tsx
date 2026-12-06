import React, { useEffect, useRef, useState } from 'react';
import {
  Ambulance,
  Camera,
  CheckCircle2,
  LocateFixed,
  MapPin,
  PhoneCall,
  RefreshCw,
  ShieldAlert,
  WifiOff,
  X,
} from 'lucide-react';
import { ALL_INDIAN_STATES } from '../../data/indianStatesDistricts';
import { useLanguage } from '../../i18n/LanguageContext';
import {
  translateRescueCategory,
  translateRescueStatus,
  translateRescueUnitStatus,
} from '../../i18n/translations';
import { enqueueOfflineRescueRequest } from '../../services/offlineQueue';
import {
  createRescueRequest,
  reverseGeocodeIndiaLocation,
  trackRescueRequest,
} from '../../services/surakshaApi';
import type {
  IncidentContext,
  RescueCategory,
  RescueRequest,
  RescueUnit,
  UrgencyLevel,
} from '../../types/suraksha';
import { CenteredModal } from '../ui/CenteredModal';
import { formatRelativeAge, formatTimestamp } from '../ui/EvidenceBadge';

export const RESCUETRACK_SESSION_STORAGE_KEY = 'suraksha_rescuetrack_active_request_v1';
export const RESCUETRACK_DEMO_SESSION_STORAGE_KEY = 'suraksha_rescuetrack_demo_request_v1';

export function getRescueTrackStorageKey(isTraining?: boolean): string {
  return isTraining ? RESCUETRACK_DEMO_SESSION_STORAGE_KEY : RESCUETRACK_SESSION_STORAGE_KEY;
}

const INCIDENT_TYPES: Array<{ value: RescueCategory; labelEn: string; labelHi: string }> = [
  { value: 'Medical emergency', labelEn: 'Medical Emergency / Ambulance', labelHi: 'चिकित्सीय आपात स्थिति / एम्बुलेंस' },
  { value: 'Trapped / evacuation', labelEn: 'Trapped / Evacuation (SDRF / NDRF)', labelHi: 'फँसे हुए लोग / निकासी (SDRF / NDRF)' },
  { value: 'Oxygen / dialysis urgent', labelEn: 'Oxygen / Dialysis Urgent', labelHi: 'तत्काल ऑक्सीजन / डायलिसिस' },
  { value: 'Medicine / maternal care', labelEn: 'Maternal / Critical Medicine Care', labelHi: 'मातृ / गंभीर दवा देखभाल' },
  { value: 'Food / water / shelter', labelEn: 'Shelter / Food / Water Relief', labelHi: 'आश्रय / भोजन / पानी राहत' },
];

const INJURY_ASSISTANCE_OPTIONS: Array<{ value: string; labelHi: string }> = [
  { value: 'Trauma / Bleeding', labelHi: 'चोट / रक्तस्राव' },
  { value: 'Breathing / Oxygen Support', labelHi: 'साँस लेने में कठिनाई / ऑक्सीजन' },
  { value: 'Cardiac / Chest Pain', labelHi: 'हृदय / सीने में दर्द' },
  { value: 'Pregnancy / Maternal Care', labelHi: 'गर्भावस्था / मातृ देखभाल' },
  { value: 'Dialysis Urgent', labelHi: 'तत्काल डायलिसिस' },
  { value: 'Stranded / Mobility Aid', labelHi: 'फँसे हुए / चलने में असमर्थ' },
];

const HELPLINES = [
  { code: '112', labelEn: 'Police / Emergency', labelHi: 'पुलिस / आपातकाल', primary: true },
  { code: '108', labelEn: 'Ambulance', labelHi: 'एम्बुलेंस', primary: true },
  { code: '1070', labelEn: 'Disaster Relief', labelHi: 'आपदा राहत', primary: false },
  { code: '1078', labelEn: 'NDMA Control', labelHi: 'NDMA नियंत्रण', primary: false },
] as const;

export interface TrackedEmergencySession {
  referenceCode: string;
  claimCode: string;
  request: RescueRequest;
  assignedUnit?: RescueUnit | null;
}

async function compressPhotoToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 960;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas unavailable'));
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      };
      img.onerror = () => reject(new Error('Invalid image file'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.readAsDataURL(file);
  });
}

interface EmergencyAssistancePanelProps {
  activeIncident: IncidentContext | null;
  onSubmitted: () => Promise<void>;
  externalOpen?: boolean;
  onExternalOpenChange?: (open: boolean) => void;
  pickedPinCoords?: { lat: number; lng: number } | null;
  onRequestMapPinPick?: () => void;
  trackedSession?: TrackedEmergencySession | null;
  onTrackedSessionChange?: (session: TrackedEmergencySession | null) => void;
}

export const EmergencyAssistancePanel: React.FC<EmergencyAssistancePanelProps> = ({
  activeIncident,
  onSubmitted,
  externalOpen,
  onExternalOpenChange,
  pickedPinCoords = null,
  onRequestMapPinPick,
  trackedSession,
  onTrackedSessionChange,
}) => {
  const { language, tr } = useLanguage();
  const [internalOpen, setInternalOpen] = useState(false);
  const drawerOpen = externalOpen !== undefined ? externalOpen : internalOpen;

  const setDrawerOpen = (open: boolean) => {
    if (onExternalOpenChange) onExternalOpenChange(open);
    else setInternalOpen(open);
  };

  const storageKey = getRescueTrackStorageKey(Boolean(activeIncident?.isTraining));
  const [internalTracked, setInternalTracked] = useState<TrackedEmergencySession | null>(() => {
    try {
      const raw = sessionStorage.getItem(getRescueTrackStorageKey(Boolean(activeIncident?.isTraining)));
      return raw ? (JSON.parse(raw) as TrackedEmergencySession) : null;
    } catch {
      return null;
    }
  });
  const tracked = trackedSession !== undefined ? trackedSession : internalTracked;

  const [refreshingStatus, setRefreshingStatus] = useState(false);
  const [offlineQueuedNotice, setOfflineQueuedNotice] = useState<string | null>(null);
  const [justSubmittedRef, setJustSubmittedRef] = useState<string | null>(null);

  // Form fields
  const [incidentType, setIncidentType] = useState<RescueCategory>('Medical emergency');
  const [stateName, setStateName] = useState(activeIncident?.stateName || '');
  const [district, setDistrict] = useState(activeIncident?.districtName || '');
  const [locationText, setLocationText] = useState(activeIncident?.locationName || '');
  const [lat, setLat] = useState<number | null>(activeIncident?.lat ?? null);
  const [lng, setLng] = useState<number | null>(activeIncident?.lng ?? null);
  const [locSource, setLocSource] = useState<'browser_gps' | 'manual_map_pin' | 'zone_text_only'>(
    activeIncident ? 'manual_map_pin' : 'zone_text_only'
  );
  const [locatingGps, setLocatingGps] = useState(false);

  const [peopleAffected, setPeopleAffected] = useState('1');
  const [urgency, setUrgency] = useState<UrgencyLevel>('critical');
  const [selectedInjuries, setSelectedInjuries] = useState<string[]>([]);
  const [injuryDetail, setInjuryDetail] = useState('');
  const [additionalInfo, setAdditionalInfo] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [callerName, setCallerName] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const prevIncidentIdRef = useRef<string | null>(activeIncident?.id ?? null);

  useEffect(() => {
    const nextId = activeIncident?.id ?? null;
    if (prevIncidentIdRef.current !== nextId) {
      prevIncidentIdRef.current = nextId;
      if (activeIncident) {
        setStateName(activeIncident.stateName || '');
        setDistrict(activeIncident.districtName || '');
        setLocationText(activeIncident.locationName || '');
        setLat(activeIncident.lat ?? null);
        setLng(activeIncident.lng ?? null);
        setLocSource(activeIncident.lat != null ? 'manual_map_pin' : 'zone_text_only');
      } else {
        setStateName('');
        setDistrict('');
        setLocationText('');
        setLat(null);
        setLng(null);
        setLocSource('zone_text_only');
      }
      if (trackedSession === undefined) {
        try {
          const raw = sessionStorage.getItem(storageKey);
          setInternalTracked(raw ? (JSON.parse(raw) as TrackedEmergencySession) : null);
        } catch {
          setInternalTracked(null);
        }
      }
      return;
    }
    if (activeIncident) {
      if (!stateName) setStateName(activeIncident.stateName);
      if (!district) setDistrict(activeIncident.districtName);
      if (!locationText) setLocationText(activeIncident.locationName);
      if (lat === null && lng === null) {
        setLat(activeIncident.lat);
        setLng(activeIncident.lng);
        setLocSource('manual_map_pin');
      }
    }
  }, [activeIncident, stateName, district, locationText, lat, lng, storageKey, trackedSession]);

  // Apply coordinates when picked from interactive India map
  useEffect(() => {
    if (!pickedPinCoords) return;
    setLat(pickedPinCoords.lat);
    setLng(pickedPinCoords.lng);
    setLocSource('manual_map_pin');
    let cancelled = false;
    reverseGeocodeIndiaLocation(pickedPinCoords.lat, pickedPinCoords.lng)
      .then((rev) => {
        if (cancelled) return;
        setStateName(rev.resolved.stateName);
        setDistrict(rev.resolved.districtName);
        setLocationText(rev.resolved.locationName);
      })
      .catch(() => {
        if (!cancelled && !locationText) {
          setLocationText(`Map Pin (${pickedPinCoords.lat.toFixed(4)}, ${pickedPinCoords.lng.toFixed(4)})`);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [pickedPinCoords]);

  const saveTracked = (next: TrackedEmergencySession | null) => {
    if (onTrackedSessionChange) {
      onTrackedSessionChange(next);
    } else {
      setInternalTracked(next);
    }
    try {
      if (next) sessionStorage.setItem(storageKey, JSON.stringify(next));
      else sessionStorage.removeItem(storageKey);
    } catch {
      // Ignore quota errors
    }
  };

  const handleUseGps = () => {
    setFormError(null);
    if (!navigator.geolocation) {
      setFormError(
        tr(
          'Device GPS is unavailable. Pick on the India map or enter your landmark below.',
          'डिवाइस GPS उपलब्ध नहीं है। भारत मानचित्र पर पिन चुनें या नीचे अपना स्थान दर्ज करें।'
        )
      );
      return;
    }
    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const nextLat = Math.round(pos.coords.latitude * 100000) / 100000;
        const nextLng = Math.round(pos.coords.longitude * 100000) / 100000;
        setLat(nextLat);
        setLng(nextLng);
        setLocSource('browser_gps');
        try {
          const rev = await reverseGeocodeIndiaLocation(nextLat, nextLng);
          setStateName(rev.resolved.stateName);
          setDistrict(rev.resolved.districtName);
          setLocationText(rev.resolved.locationName);
        } catch {
          if (!locationText) {
            setLocationText(`GPS Pin (${nextLat.toFixed(4)}, ${nextLng.toFixed(4)})`);
          }
        } finally {
          setLocatingGps(false);
        }
      },
      (err) => {
        setLocatingGps(false);
        setFormError(
          err.message ||
            tr(
              'Location permission declined. Use map pin or enter details manually.',
              'स्थान की अनुमति अस्वीकार की गई। मानचित्र पिन उपयोग करें या विवरण स्वयं दर्ज करें।'
            )
        );
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError(null);
    try {
      const compressed = await compressPhotoToDataUrl(file);
      setPhotoDataUrl(compressed);
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : tr('Unable to attach scene photo.', 'घटनास्थल की फ़ोटो संलग्न करने में असमर्थ।')
      );
    }
  };

  const toggleInjuryTag = (tag: string) => {
    setSelectedInjuries((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setOfflineQueuedNotice(null);

    if (!stateName.trim() || stateName.trim() === 'India' || !district.trim() || !locationText.trim()) {
      setFormError(
        tr(
          'Please select your State / UT and provide both District and exact Location / Landmark.',
          'कृपया अपना राज्य / केंद्र शासित प्रदेश, जिला और सटीक स्थान / लैंडमार्क दर्ज करें।'
        )
      );
      return;
    }
    const countNum = Number.parseInt(peopleAffected, 10);
    if (!Number.isFinite(countNum) || countNum < 1) {
      setFormError(
        tr(
          'Number of people affected must be at least 1.',
          'प्रभावित लोगों की संख्या कम से कम 1 होनी चाहिए।'
        )
      );
      return;
    }
    if (!contactPhone.trim() || contactPhone.trim().replace(/\D/g, '').length < 6) {
      setFormError(
        tr(
          'Please provide a valid contact phone number so responders can verify and reach you.',
          'कृपया एक मान्य संपर्क फ़ोन नंबर दर्ज करें ताकि बचाव दल आपसे संपर्क कर सके।'
        )
      );
      return;
    }
    if (selectedInjuries.length === 0 && !injuryDetail.trim()) {
      setFormError(
        tr(
          'Select or describe the injury or medical assistance required.',
          'चोट या आवश्यक चिकित्सीय सहायता चुनें या लिखें।'
        )
      );
      return;
    }

    const assistanceSummary = [...selectedInjuries, injuryDetail.trim()].filter(Boolean).join(', ');
    const noteParts = [
      `Assistance needed: ${assistanceSummary}`,
      additionalInfo.trim() ? `Details: ${additionalInfo.trim()}` : '',
    ].filter(Boolean);

    const payload = {
      incidentId: activeIncident?.id ?? null,
      citizenAlias: callerName.trim() || 'Citizen Requester',
      contactPhone: contactPhone.trim(),
      category: incidentType,
      peopleCount: Math.min(200, Math.max(1, countNum)),
      stateName: stateName.trim() || activeIncident?.stateName || 'India',
      district: district.trim(),
      zoneName: locationText.trim(),
      urgency,
      clinicalNote: noteParts.join(' · '),
      lat,
      lng,
      locationSource: locSource,
      photoDataUrl,
    };

    setSubmitting(true);
    try {
      if (!navigator.onLine) {
        const queued = await enqueueOfflineRescueRequest(payload);
        setOfflineQueuedNotice(
          tr(
            `Pending sync — saved on this device until connection returns (${queued.clientTempId}). Call 112 or 108 if urgent.`,
            `Pending sync — कनेक्शन लौटने तक इस डिवाइस पर सहेजा गया (${queued.clientTempId})। अत्यंत गंभीर स्थिति में 112 या 108 पर कॉल करें।`
          )
        );
        setDrawerOpen(false);
        return;
      }

      try {
        const res = await createRescueRequest(payload);
        saveTracked({
          referenceCode: res.request.referenceCode,
          claimCode: res.claimCode,
          request: res.request,
          assignedUnit: null,
        });
        setJustSubmittedRef(res.request.referenceCode);
        setInjuryDetail('');
        setAdditionalInfo('');
        setSelectedInjuries([]);
        setPhotoDataUrl(null);
        setDrawerOpen(false);
        await onSubmitted();
      } catch (networkOrServerErr) {
        if (!navigator.onLine) {
          const queued = await enqueueOfflineRescueRequest(payload);
          setOfflineQueuedNotice(
            tr(
              `Pending sync — saved on this device until connection returns (${queued.clientTempId}).`,
              `Pending sync — कनेक्शन लौटने तक इस डिवाइस पर सहेजा गया (${queued.clientTempId})।`
            )
          );
          setDrawerOpen(false);
        } else {
          setFormError(
            networkOrServerErr instanceof Error
              ? networkOrServerErr.message
              : tr(
                  'Unable to submit request right now. Please call 112 or 108 directly.',
                  'अभी अनुरोध सबमिट नहीं हो पा रहा है। कृपया सीधे 112 या 108 पर कॉल करें।'
                )
          );
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleRefreshStatus = async () => {
    if (!tracked) return;
    setRefreshingStatus(true);
    try {
      const res = await trackRescueRequest(tracked.referenceCode, tracked.claimCode);
      saveTracked({
        ...tracked,
        request: res.request,
        assignedUnit: res.assignedUnit ?? null,
      });
    } catch {
      // Keep current snapshot
    } finally {
      setRefreshingStatus(false);
    }
  };

  return (
    <>
      <section className="space-y-3">
        {/* Submission Confirmation & Active Private Claim Receipt */}
        {tracked && (
          <div className="rounded-2xl border border-[#26966F]/40 bg-[#E8F6F0]/80 dark:bg-[#12382B]/70 px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[#1F7D5C] dark:text-[#3FC093]">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {justSubmittedRef === tracked.referenceCode
                      ? tr('Rescue Request Confirmed & Logged', 'बचाव अनुरोध दर्ज और पुष्ट हुआ')
                      : tr('Tracking Active Request', 'सक्रिय अनुरोध ट्रैक किया जा रहा है')}
                  </span>
                </span>
                <span className="text-xs font-mono font-bold text-[#102A43] dark:text-white tabular-nums">
                  {tr('Ref:', 'रेफ़:')} {tracked.referenceCode}
                </span>
                <span className="text-xs font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                  {tr('Claim PIN:', 'क्लेम पिन:')} {tracked.claimCode}
                </span>
                <span className="px-2 py-0.5 rounded-md border bg-white/80 dark:bg-[#102A43] text-slate-600 dark:text-slate-300 border-[#DCE6EE] dark:border-[#234B6E] text-[11px] font-semibold">
                  {tr('Citizen Reported', 'नागरिक द्वारा दर्ज')}
                </span>
              </div>
              <p className="text-xs text-[#102A43] dark:text-slate-200">
                <strong>{translateRescueCategory(language, tracked.request.category)}</strong> ·{' '}
                {tracked.request.zoneName}, {tracked.request.district} ·{' '}
                {tr('Submitted', 'दर्ज')} {formatTimestamp(tracked.request.createdAt, language)} ·{' '}
                {tr('Status:', 'स्थिति:')}{' '}
                <strong>
                  {tracked.assignedUnit
                    ? `${tracked.assignedUnit.callSign} (${translateRescueUnitStatus(language, tracked.assignedUnit.status)})`
                    : tracked.request.status === 'submitted'
                      ? tr(
                          'Submitted — Awaiting Response Assignment',
                          'दर्ज — प्रतिक्रिया नियुक्ति की प्रतीक्षा में'
                        )
                      : translateRescueStatus(language, tracked.request.status)}
                </strong>
              </p>
              {!tracked.assignedUnit && (
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {tr(
                    'Save your Reference ID and Claim PIN. No unit is dispatched until a coordinator confirms assignment.',
                    'अपना रेफ़रेंस ID और क्लेम पिन सहेजें। समन्वयक की पुष्टि के बिना कोई इकाई रवाना नहीं होती है।'
                  )}{' '}
                  · {tr('Updated', 'अद्यतन')} {formatRelativeAge(tracked.request.updatedAt, language)}
                </p>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleRefreshStatus()}
                disabled={refreshingStatus}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-xs font-semibold text-[#102A43] dark:text-white"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-[#087E8B] ${refreshingStatus ? 'animate-spin' : ''}`} />
                <span>{tr('Refresh', 'रीफ़्रेश')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setJustSubmittedRef(null);
                  saveTracked(null);
                }}
                aria-label={tr('Clear tracked emergency session', 'ट्रैक किया गया आपात सत्र हटाएँ')}
                className="h-9 px-2.5 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-slate-500 hover:text-[#102A43]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Offline Queue Notice */}
        {offlineQueuedNotice && (
          <div className="rounded-xl border border-[#F28C38]/40 bg-[#F28C38]/10 px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 text-xs font-semibold text-[#B45309] dark:text-[#FDBA74]">
            <div className="flex items-center gap-2.5 min-w-0">
              <WifiOff className="w-4 h-4 shrink-0" />
              <span>{offlineQueuedNotice}</span>
            </div>
            <span className="px-2 py-0.5 rounded-md bg-[#F28C38]/20 border border-[#F28C38]/40 text-[11px] font-bold uppercase tracking-wide shrink-0">
              {tr('Pending sync', 'Pending sync')}
            </span>
          </div>
        )}

        {/* Single Compact Official Helplines Strip */}
        <div className="rounded-2xl bg-[#E7F0F4]/75 dark:bg-[#0D2134] border border-[#CBE0E8] dark:border-[#234B6E] px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E] flex items-center justify-center shrink-0">
              <PhoneCall className="w-4 h-4 text-[#087E8B]" />
            </div>
            <div>
              <span className="text-xs font-bold text-[#102A43] dark:text-white">
                {tr('Official Emergency Helplines', 'आधिकारिक आपातकालीन हेल्पलाइन')}
              </span>{' '}
              <span className="text-xs text-slate-600 dark:text-slate-300">
                ·{' '}
                {tr(
                  'Call directly for immediate life-threatening emergencies',
                  'तत्काल जानलेवा आपात स्थिति में सीधे कॉल करें'
                )}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {HELPLINES.map((line) => (
              <a
                key={line.code}
                href={`tel:${line.code}`}
                className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl text-xs font-bold transition-colors whitespace-nowrap ${
                  line.primary
                    ? 'bg-[#D94B4B] hover:bg-[#B91C1C] text-white'
                    : 'bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E] text-[#102A43] dark:text-slate-200 hover:border-[#087E8B]'
                }`}
              >
                <PhoneCall className="w-3 h-3 shrink-0" />
                <span className="tabular-nums">
                  {line.code} · {language === 'hi' ? line.labelHi : line.labelEn}
                </span>
              </a>
            ))}
          </div>
        </div>
      </section>

      {/* Centred Modal: Send Rescue Request */}
      <CenteredModal
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        busy={submitting}
        maxWidthClass="max-w-2xl"
        icon={<Ambulance className="w-5 h-5 text-[#D94B4B]" />}
        title={tr('Send Rescue Request', 'बचाव अनुरोध भेजें')}
        subtitle={
          <>
            {tr('For life-threatening emergencies, also dial', 'जानलेवा आपात स्थिति के लिए तुरंत डायल करें:')}{' '}
            <a href="tel:112" className="font-bold text-[#D94B4B] underline">
              112
            </a>{' '}
            {tr('or', 'या')}{' '}
            <a href="tel:108" className="font-bold text-[#D94B4B] underline">
              108
            </a>
            {language === 'hi' ? '।' : ' immediately.'}
          </>
        }
      >
              <form onSubmit={handleSubmit} className="space-y-5">
                {/* Emergency Category */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    {tr('Emergency Category *', 'आपातकाल श्रेणी *')}
                  </label>
                  <select
                    value={incidentType}
                    onChange={(e) => setIncidentType(e.target.value as RescueCategory)}
                    className="w-full h-11 px-3.5 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm text-[#102A43] dark:text-white"
                  >
                    {INCIDENT_TYPES.map((item) => (
                      <option key={item.value} value={item.value}>
                        {language === 'hi' ? item.labelHi : item.labelEn}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Current Location + Device GPS + Map Pin */}
                <div className="space-y-3 pt-2 border-t border-[#DCE6EE] dark:border-[#234B6E]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                      {tr('Current Location *', 'वर्तमान स्थान *')}
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleUseGps}
                        disabled={locatingGps}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#087E8B] text-xs font-semibold text-[#087E8B] dark:text-[#12A6A0] hover:bg-[#087E8B]/10"
                      >
                        <LocateFixed className="w-3.5 h-3.5" />
                        <span>
                          {locatingGps
                            ? tr('Detecting GPS...', 'GPS खोजा जा रहा है...')
                            : tr('Use Current GPS', 'वर्तमान GPS उपयोग करें')}
                        </span>
                      </button>

                      {onRequestMapPinPick && (
                        <button
                          type="button"
                          onClick={onRequestMapPinPick}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] hover:border-[#D94B4B] text-xs font-semibold text-[#102A43] dark:text-white"
                        >
                          <MapPin className="w-3.5 h-3.5 text-[#D94B4B]" />
                          <span>{tr('Pick on India Map', 'मानचित्र पर पिन चुनें')}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                        {tr('State / UT *', 'राज्य / केंद्र शासित प्रदेश *')}
                      </label>
                      <select
                        required
                        value={stateName}
                        onChange={(e) => setStateName(e.target.value)}
                        className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm text-[#102A43] dark:text-white"
                      >
                        <option value="">{tr('Select State / UT', 'राज्य / केंद्र शासित प्रदेश चुनें')}</option>
                        {ALL_INDIAN_STATES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                        {tr('District *', 'जिला *')}
                      </label>
                      <input
                        type="text"
                        required
                        value={district}
                        onChange={(e) => setDistrict(e.target.value)}
                        placeholder={tr('e.g. Puri, Chamoli, Patna', 'जैसे: पुरी, चमोली, पटना')}
                        className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm text-[#102A43] dark:text-white"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      {tr('Exact Address / Village / Landmark *', 'सटीक पता / गाँव / लैंडमार्क *')}
                    </label>
                    <input
                      type="text"
                      required
                      value={locationText}
                      onChange={(e) => setLocationText(e.target.value)}
                      placeholder={tr(
                        'House, street, ward, milestone, or nearest landmark',
                        'मकान, गली, वार्ड, मील का पत्थर या नजदीकी लैंडमार्क'
                      )}
                      className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm text-[#102A43] dark:text-white"
                    />
                  </div>

                  {lat !== null && lng !== null && (
                    <div className="text-xs font-mono text-[#1F7D5C] dark:text-[#3FC093] tabular-nums">
                      {tr('Coordinates attached:', 'निर्देशांक संलग्न:')} {lat.toFixed(5)}, {lng.toFixed(5)} (
                      {locSource.replace(/_/g, ' ')})
                    </div>
                  )}
                </div>

                {/* People Affected & Severity */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#DCE6EE] dark:border-[#234B6E]">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                      {tr('Number of People Affected *', 'प्रभावित लोगों की संख्या *')}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={200}
                      required
                      value={peopleAffected}
                      onChange={(e) => setPeopleAffected(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm text-[#102A43] dark:text-white tabular-nums"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                      {tr('Severity Level *', 'गंभीरता स्तर *')}
                    </label>
                    <select
                      value={urgency}
                      onChange={(e) => setUrgency(e.target.value as UrgencyLevel)}
                      className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm text-[#102A43] dark:text-white"
                    >
                      <option value="critical">{tr('Critical (Immediate)', 'अति गंभीर (तत्काल)')}</option>
                      <option value="high">{tr('High (Urgent)', 'उच्च (त्वरित)')}</option>
                      <option value="moderate">{tr('Moderate', 'मध्यम')}</option>
                    </select>
                  </div>
                </div>

                {/* Medical Assistance Required */}
                <div className="space-y-2 pt-2 border-t border-[#DCE6EE] dark:border-[#234B6E]">
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    {tr('Medical Assistance Required *', 'आवश्यक चिकित्सीय सहायता *')}
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {INJURY_ASSISTANCE_OPTIONS.map((tag) => {
                      const active = selectedInjuries.includes(tag.value);
                      return (
                        <button
                          key={tag.value}
                          type="button"
                          onClick={() => toggleInjuryTag(tag.value)}
                          className={`px-3 py-2 rounded-xl border text-left text-xs font-semibold transition-colors ${
                            active
                              ? 'border-[#087E8B] bg-[#087E8B] text-white'
                              : 'border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-[#102A43] dark:text-slate-200'
                          }`}
                        >
                          {language === 'hi' ? tag.labelHi : tag.value}
                        </button>
                      );
                    })}
                  </div>
                  <input
                    type="text"
                    value={injuryDetail}
                    onChange={(e) => setInjuryDetail(e.target.value)}
                    placeholder={tr(
                      'Other injury or specific medical assistance needed...',
                      'अन्य चोट या आवश्यक विशेष चिकित्सीय सहायता लिखें...'
                    )}
                    className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm text-[#102A43] dark:text-white"
                  />
                </div>

                {/* Description & Optional Scene Photo */}
                <div className="space-y-2.5">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                      {tr('Situation Description & Access Notes', 'स्थिति विवरण और पहुँच संबंधी जानकारी')}
                    </label>
                    <textarea
                      rows={3}
                      value={additionalInfo}
                      onChange={(e) => setAdditionalInfo(e.target.value)}
                      placeholder={tr(
                        'Road access conditions, water level, floor/building details, or special hazards...',
                        'सड़क की स्थिति, पानी का स्तर, भवन/मंजिल का विवरण, या विशेष खतरे...'
                      )}
                      className="w-full p-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm text-[#102A43] dark:text-white"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] hover:border-[#087E8B] text-xs font-semibold text-[#102A43] dark:text-white cursor-pointer">
                      <Camera className="w-4 h-4 text-[#087E8B]" />
                      <span>
                        {photoDataUrl
                          ? tr('Scene Photo Attached (Change)', 'घटनास्थल फ़ोटो संलग्न (बदलें)')
                          : tr('Optional Scene Photo', 'वैकल्पिक घटनास्थल फ़ोटो')}
                      </span>
                      <input type="file" accept="image/*" onChange={(e) => void handlePhotoUpload(e)} className="sr-only" />
                    </label>
                    {photoDataUrl && (
                      <button
                        type="button"
                        onClick={() => setPhotoDataUrl(null)}
                        className="text-xs font-semibold text-[#D94B4B] hover:underline"
                      >
                        {tr('Remove photo', 'फ़ोटो हटाएँ')}
                      </button>
                    )}
                  </div>
                </div>

                {/* Contact Info */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#DCE6EE] dark:border-[#234B6E]">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                      {tr('Contact Number *', 'संपर्क नंबर *')}
                    </label>
                    <input
                      type="tel"
                      required
                      value={contactPhone}
                      onChange={(e) => setContactPhone(e.target.value)}
                      placeholder="+91 98XXXXXXXX"
                      className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm text-[#102A43] dark:text-white tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                      {tr('Caller Name (Optional)', 'कॉलर का नाम (वैकल्पिक)')}
                    </label>
                    <input
                      type="text"
                      value={callerName}
                      onChange={(e) => setCallerName(e.target.value)}
                      placeholder={tr('Your name or initials', 'आपका नाम या संक्षिप्त नाम')}
                      className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm text-[#102A43] dark:text-white"
                    />
                  </div>
                </div>

                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {tr(
                    'Submitting logs your emergency request with a unique Reference ID & Claim PIN. Official dispatch is confirmed separately once a coordinator assigns a unit.',
                    'सबमिट करने पर आपका आपात अनुरोध एक अद्वितीय रेफ़रेंस ID और क्लेम पिन के साथ दर्ज होता है। समन्वयक द्वारा इकाई नियुक्त करने के बाद ही आधिकारिक डिस्पैच पुष्ट होता है।'
                  )}
                </p>

                {formError && (
                  <div className="flex items-start gap-2 rounded-xl border border-[#D94B4B]/40 bg-[#D94B4B]/8 p-3 text-xs font-semibold text-[#B91C1C] dark:text-[#FCA5A5]">
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{formError}</span>
                  </div>
                )}

                <div className="pt-2 flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setDrawerOpen(false)}
                    className="h-11 px-4 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] text-sm font-semibold text-[#102A43] dark:text-white"
                  >
                    {tr('Cancel', 'रद्द करें')}
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="h-11 px-6 rounded-xl bg-[#D94B4B] hover:bg-[#B91C1C] disabled:opacity-60 text-white text-sm font-bold"
                  >
                    {submitting
                      ? tr('Submitting...', 'सबमिट किया जा रहा है...')
                      : tr('Send Rescue Request', 'बचाव अनुरोध भेजें')}
                  </button>
                </div>
              </form>
      </CenteredModal>
    </>
  );
};
