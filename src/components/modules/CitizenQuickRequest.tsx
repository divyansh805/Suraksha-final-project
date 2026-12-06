import React, { useEffect, useState } from 'react';
import { Camera, CheckCircle2, LocateFixed, PhoneCall, Send, WifiOff } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import { t, translateRescueCategory } from '../../i18n/translations';
import {
  enqueueOfflineRescueRequest,
  listQueuedOfflineRequests,
  type QueuedOfflineRescueItem,
} from '../../services/offlineQueue';
import { createRescueRequest } from '../../services/surakshaApi';
import type {
  IncidentContext,
  RescueCategory,
  SupportedLanguage,
  UrgencyLevel,
} from '../../types/suraksha';

const CATEGORIES: RescueCategory[] = [
  'Medical emergency',
  'Trapped / evacuation',
  'Oxygen / dialysis urgent',
  'Medicine / maternal care',
  'Food / water / shelter',
];

const URGENCIES: Array<{ value: UrgencyLevel; labelEn: string; labelHi: string; tone: string }> = [
  { value: 'critical', labelEn: 'Critical (Immediate)', labelHi: 'अति गंभीर (तत्काल)', tone: 'border-[#D94B4B] bg-[#D94B4B]/10 text-[#D94B4B]' },
  { value: 'high', labelEn: 'High (Urgent)', labelHi: 'उच्च (त्वरित)', tone: 'border-[#F28C38] bg-[#F28C38]/10 text-[#C26518] dark:text-[#F28C38]' },
  { value: 'moderate', labelEn: 'Moderate', labelHi: 'मध्यम', tone: 'border-[#087E8B] bg-[#087E8B]/10 text-[#087E8B]' },
];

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

interface CitizenQuickRequestProps {
  language: SupportedLanguage;
  activeIncident: IncidentContext | null;
  pickedCoords?: { lat: number; lng: number } | null;
  onSubmitted: () => Promise<void>;
  onOpenHelplines: () => void;
}

export const CitizenQuickRequest: React.FC<CitizenQuickRequestProps> = ({
  language,
  activeIncident,
  pickedCoords = null,
  onSubmitted,
  onOpenHelplines,
}) => {
  const { language: ctxLanguage, tr } = useLanguage();
  const activeLang = ctxLanguage || language;
  const [category, setCategory] = useState<RescueCategory>('Medical emergency');
  const [urgency, setUrgency] = useState<UrgencyLevel>('critical');
  const [peopleCount, setPeopleCount] = useState(1);
  const [citizenAlias, setCitizenAlias] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [district, setDistrict] = useState(activeIncident?.districtName || '');
  const [stateName, setStateName] = useState(activeIncident?.stateName || '');
  const [zoneName, setZoneName] = useState('');
  const [clinicalNote, setClinicalNote] = useState('');
  const [lat, setLat] = useState<number | null>(activeIncident?.lat ?? null);
  const [lng, setLng] = useState<number | null>(activeIncident?.lng ?? null);
  const [locSource, setLocSource] = useState<'browser_gps' | 'manual_map_pin' | 'zone_text_only'>('zone_text_only');
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{
    mode: 'online' | 'offline';
    refCode: string;
    claimCode?: string;
    message: string;
  } | null>(null);
  const [queuedList, setQueuedList] = useState<QueuedOfflineRescueItem[]>([]);

  const loadQueue = async () => {
    try {
      const items = await listQueuedOfflineRequests();
      setQueuedList(items);
    } catch {
      setQueuedList([]);
    }
  };

  useEffect(() => {
    if (activeIncident) {
      if (!district) setDistrict(activeIncident.districtName);
      if (!stateName) setStateName(activeIncident.stateName);
    }
  }, [activeIncident, district, stateName]);

  useEffect(() => {
    if (pickedCoords) {
      setLat(pickedCoords.lat);
      setLng(pickedCoords.lng);
      setLocSource('manual_map_pin');
    }
  }, [pickedCoords]);

  useEffect(() => {
    void loadQueue();
    const handler = () => void loadQueue();
    window.addEventListener('suraksha-offline-queue-changed', handler);
    return () => window.removeEventListener('suraksha-offline-queue-changed', handler);
  }, []);

  const handleGetGps = () => {
    setErrorMsg(null);
    if (!navigator.geolocation) {
      setErrorMsg(
        tr(
          'Browser GPS unavailable; enter landmark/zone text.',
          'ब्राउज़र GPS उपलब्ध नहीं है; कृपया नजदीकी स्थान/लैंडमार्क दर्ज करें।'
        )
      );
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(Math.round(pos.coords.latitude * 100000) / 100000);
        setLng(Math.round(pos.coords.longitude * 100000) / 100000);
        setLocSource('browser_gps');
      },
      (err) =>
        setErrorMsg(
          err.message || tr('Location permission declined.', 'स्थान की अनुमति अस्वीकार की गई।')
        ),
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressPhotoToDataUrl(file);
      setPhotoDataUrl(compressed);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : tr('Unable to attach image.', 'फ़ोटो संलग्न करने में असमर्थ।')
      );
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setReceipt(null);
    if (!district.trim() || !zoneName.trim()) {
      setErrorMsg(
        tr(
          'Please enter District and nearest Landmark / Locality.',
          'कृपया जिला और नजदीकी लैंडमार्क / क्षेत्र दर्ज करें।'
        )
      );
      return;
    }

    const payload = {
      incidentId: activeIncident?.id ?? null,
      citizenAlias: citizenAlias.trim() || 'Citizen Requester',
      contactPhone: contactPhone.trim() || undefined,
      category,
      peopleCount,
      stateName: stateName.trim() || activeIncident?.stateName || 'India',
      district: district.trim(),
      zoneName: zoneName.trim(),
      urgency,
      clinicalNote: clinicalNote.trim() || `${category} reported at ${zoneName.trim()}`,
      lat,
      lng,
      locationSource: locSource,
      photoDataUrl,
    };

    setSubmitting(true);
    try {
      if (!navigator.onLine) {
        const queued = await enqueueOfflineRescueRequest(payload);
        setReceipt({
          mode: 'offline',
          refCode: queued.clientTempId,
          message: t(activeLang, 'offlineWaiting'),
        });
      } else {
        try {
          const res = await createRescueRequest(payload);
          setReceipt({
            mode: 'online',
            refCode: res.request.referenceCode,
            claimCode: res.claimCode,
            message: tr(
              'Submitted to SURAKSHA EOC & RescueTrack queue. Save your Reference + Claim Code to track status.',
              'SURAKSHA EOC और RescueTrack कतार में दर्ज हो गया है। स्थिति ट्रैक करने के लिए अपना रेफ़रेंस + क्लेम कोड सहेजें।'
            ),
          });
          await onSubmitted();
        } catch {
          const queued = await enqueueOfflineRescueRequest(payload);
          setReceipt({
            mode: 'offline',
            refCode: queued.clientTempId,
            message: t(activeLang, 'offlineWaiting'),
          });
        }
      }
      setZoneName('');
      setClinicalNote('');
      setPhotoDataUrl(null);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-[#234B6E] bg-white dark:bg-[#102A43] p-5 shadow-sm space-y-4">
      <div className="p-3.5 rounded-xl bg-[#D94B4B]/10 border border-[#D94B4B]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <p className="text-xs font-semibold text-[#D94B4B]">{t(activeLang, 'helplineWarning')}</p>
        <button
          type="button"
          onClick={onOpenHelplines}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D94B4B] text-white text-xs font-bold shrink-0 self-start"
        >
          <PhoneCall className="w-3.5 h-3.5" />
          <span>112 / 108</span>
        </button>
      </div>

      <div>
        <h3 className="text-base font-bold text-[#102A43] dark:text-white">{t(activeLang, 'quickRescueTitle')}</h3>
        <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{t(activeLang, 'quickRescueSub')}</p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
            {tr('1. What help is needed?', '1. किस प्रकार की सहायता चाहिए?')}
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`min-h-[44px] px-3 py-2 rounded-xl border text-left text-xs font-semibold transition-colors ${
                  category === cat
                    ? 'border-[#087E8B] bg-[#087E8B] text-white'
                    : 'border-slate-300 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-[#102A43] dark:text-slate-200'
                }`}
              >
                {translateRescueCategory(activeLang, cat)}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
              {tr('2. Urgency Level', '2. तात्कालिकता स्तर')}
            </label>
            <div className="grid grid-cols-3 gap-2">
              {URGENCIES.map((u) => (
                <button
                  key={u.value}
                  type="button"
                  onClick={() => setUrgency(u.value)}
                  className={`min-h-[44px] px-2.5 py-2 rounded-xl border text-xs font-bold transition-colors ${
                    urgency === u.value
                      ? u.tone
                      : 'border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {activeLang === 'hi' ? u.labelHi : u.labelEn}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
              {tr('3. Number of People & Callback', '3. प्रभावित लोगों की संख्या और फ़ोन नंबर')}
            </label>
            <div className="flex items-center gap-2">
              <div className="inline-flex items-center border border-slate-300 dark:border-[#234B6E] rounded-xl overflow-hidden bg-white dark:bg-[#0D2134]">
                <button
                  type="button"
                  onClick={() => setPeopleCount((n) => Math.max(1, n - 1))}
                  className="px-3.5 min-h-[44px] text-sm font-bold hover:bg-slate-100 dark:hover:bg-[#173B57]"
                >
                  -
                </button>
                <span className="px-3 text-sm font-bold tabular-nums">{peopleCount}</span>
                <button
                  type="button"
                  onClick={() => setPeopleCount((n) => Math.min(100, n + 1))}
                  className="px-3.5 min-h-[44px] text-sm font-bold hover:bg-slate-100 dark:hover:bg-[#173B57]"
                >
                  +
                </button>
              </div>
              <input
                type="tel"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder={tr('Mobile number (masked)', 'मोबाइल नंबर (गोपनीय रखा जाएगा)')}
                className="flex-1 min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-xs text-[#102A43] dark:text-white"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <input
            type="text"
            value={district}
            onChange={(e) => setDistrict(e.target.value)}
            placeholder={tr('District (e.g. Puri)', 'जिला (जैसे: पुरी, चमोली)')}
            required
            className="min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-xs text-[#102A43] dark:text-white"
          />
          <input
            type="text"
            value={zoneName}
            onChange={(e) => setZoneName(e.target.value)}
            placeholder={tr('Exact Ward / Village / Landmark', 'सटीक वार्ड / गाँव / लैंडमार्क')}
            required
            className="min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-xs text-[#102A43] dark:text-white"
          />
          <input
            type="text"
            value={citizenAlias}
            onChange={(e) => setCitizenAlias(e.target.value)}
            placeholder={tr('Caller First Name / Initials', 'कॉलर का नाम / संक्षिप्त नाम')}
            className="min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-xs text-[#102A43] dark:text-white"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleGetGps}
            className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-[#234B6E] text-xs font-semibold text-[#102A43] dark:text-slate-100 hover:border-[#087E8B]"
          >
            <LocateFixed className="w-4 h-4 text-[#087E8B]" />
            <span>{tr('Attach Device GPS', 'डिवाइस GPS संलग्न करें')}</span>
          </button>

          <label className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-[#234B6E] text-xs font-semibold text-[#102A43] dark:text-slate-100 hover:border-[#087E8B] cursor-pointer">
            <Camera className="w-4 h-4 text-[#087E8B]" />
            <span>
              {photoDataUrl
                ? tr('Photo Attached', 'फ़ोटो संलग्न हो गई')
                : tr('Optional Scene Photo', 'वैकल्पिक घटनास्थल फ़ोटो')}
            </span>
            <input type="file" accept="image/*" onChange={(e) => void handlePhotoUpload(e)} className="sr-only" />
          </label>

          {lat !== null && lng !== null && (
            <span className="text-xs text-[#26966F] dark:text-[#3FC093] font-semibold tabular-nums">
              {tr('Pin', 'पिन')}: {lat.toFixed(4)}, {lng.toFixed(4)} ({locSource.replace(/_/g, ' ')})
            </span>
          )}
        </div>

        <textarea
          rows={2}
          value={clinicalNote}
          onChange={(e) => setClinicalNote(e.target.value)}
          placeholder={tr(
            'Brief critical medical / access note (e.g., dialysis missed 36h, road flooded waist-deep, oxygen < 2h)',
            'संक्षिप्त चिकित्सीय / मार्ग विवरण (जैसे: डायलिसिस 36 घंटे से छूटा, सड़क पर पानी भरा है, ऑक्सीजन 2 घंटे से कम)'
          )}
          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-xs text-[#102A43] dark:text-white"
        />

        {errorMsg && <div className="text-xs font-semibold text-[#D94B4B]">{errorMsg}</div>}

        <button
          type="submit"
          disabled={submitting}
          className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#087E8B] hover:bg-[#066974] disabled:opacity-60 text-white text-sm font-bold transition-colors"
        >
          <Send className="w-4 h-4" />
          <span>
            {submitting
              ? tr('Submitting...', 'सबमिट किया जा रहा है...')
              : t(activeLang, 'submitRescueBtn')}
          </span>
        </button>
      </form>

      {receipt && (
        <div
          className={`p-4 rounded-xl border space-y-1.5 ${
            receipt.mode === 'offline'
              ? 'bg-[#F28C38]/12 border-[#F28C38]/40 text-[#102A43] dark:text-white'
              : 'bg-[#26966F]/12 border-[#26966F]/40 text-[#102A43] dark:text-white'
          }`}
        >
          <div className="flex items-center gap-2 text-xs font-bold">
            {receipt.mode === 'offline' ? (
              <WifiOff className="w-4 h-4 text-[#F28C38]" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-[#26966F]" />
            )}
            <span>{receipt.message}</span>
          </div>
          <div className="text-xs font-mono">
            {receipt.mode === 'offline'
              ? tr('Local Pending ID: ', 'स्थानीय लंबित ID: ')
              : tr('Reference Code: ', 'रेफ़रेंस कोड: ')}
            <strong>{receipt.refCode}</strong>
            {receipt.claimCode && (
              <>
                {' '}
                · {tr('Secret Claim Code:', 'गोपनीय क्लेम कोड:')} <strong>{receipt.claimCode}</strong>
              </>
            )}
          </div>
        </div>
      )}

      {queuedList.length > 0 && (
        <div className="pt-2 border-t border-slate-200 dark:border-[#234B6E] space-y-1.5">
          <div className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase">
            {tr('Device Offline Queue (IndexedDB)', 'डिवाइस ऑफ़लाइन कतार (IndexedDB)')}
          </div>
          {queuedList.slice(0, 4).map((q) => (
            <div
              key={q.clientTempId}
              className="flex items-center justify-between gap-2 text-xs px-3 py-2 rounded-lg bg-[#F4F7FA] dark:bg-[#0D2134]"
            >
              <span className="font-mono font-semibold">{q.syncedReferenceCode || q.clientTempId}</span>
              <span className="text-slate-600 dark:text-slate-300 truncate">{q.payload.zoneName}</span>
              <span className="font-semibold text-[#087E8B] shrink-0">
                {q.syncState === 'synced'
                  ? tr(`Synced (${q.syncedClaimCode || 'OK'})`, `सिंक हो गया (${q.syncedClaimCode || 'OK'})`)
                  : tr('Pending sync', 'Pending sync — इंटरनेट की प्रतीक्षा')}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
