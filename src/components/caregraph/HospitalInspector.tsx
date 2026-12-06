import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Ambulance,
  BedDouble,
  ChevronDown,
  ChevronUp,
  Cross,
  Droplet,
  ExternalLink,
  FileCheck2,
  Globe,
  HeartPulse,
  Mail,
  MapPin,
  Navigation,
  Phone,
  Plus,
  RefreshCw,
  ShieldCheck,
  Stethoscope,
  Wind,
} from 'lucide-react';
import { fetchHospitalDetail } from '../../services/surakshaApi';
import type {
  AuthorisedFacilityDependency,
  HospitalDetailResult,
} from '../../types/suraksha';
import { CenteredModal } from '../ui/CenteredModal';
import { StatusBadge, formatTimestamp } from '../ui/EvidenceBadge';
import { useLanguage } from '../../i18n/LanguageContext';
import type { UnifiedHospitalItem } from './types';

interface HospitalInspectorProps {
  hospital: UnifiedHospitalItem | null;
  dependencies: AuthorisedFacilityDependency[];
  canWrite: boolean;
  canVerify: boolean;
  registering: boolean;
  onClose: () => void;
  onVerify: (facilityId: string) => Promise<void>;
  onOnboard: (hospital: UnifiedHospitalItem) => Promise<void>;
  onFindSafeRoute?: (hospital: UnifiedHospitalItem) => void;
}

interface HighlightBlock {
  label: string;
  value: string;
  sublabel?: string;
  reported: boolean;
  tone: 'red' | 'teal' | 'green' | 'amber';
  icon: React.ComponentType<{ className?: string }>;
}

const HospitalHeaderIllustration: React.FC = () => (
  <svg
    viewBox="0 0 640 132"
    aria-hidden="true"
    className="w-full h-28 object-cover block"
    preserveAspectRatio="xMidYMid slice"
  >
    <defs>
      <linearGradient id="hospBg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#E7F0F4" />
        <stop offset="60%" stopColor="#F4F7FA" />
        <stop offset="100%" stopColor="#D6EAEF" />
      </linearGradient>
    </defs>
    <rect width="640" height="132" fill="url(#hospBg)" />
    {/* Subtle sky & hills */}
    <path d="M0 108 Q160 88 320 104 T640 96 L640 132 L0 132 Z" fill="#087E8B" fillOpacity="0.08" />
    {/* Main Hospital Building */}
    <rect x="190" y="34" width="260" height="86" rx="6" fill="#FFFFFF" stroke="#DCE6EE" strokeWidth="1.5" />
    <rect x="278" y="20" width="84" height="100" rx="4" fill="#FFFFFF" stroke="#DCE6EE" strokeWidth="1.5" />
    {/* Teal Hospital Banner + Cross */}
    <rect x="292" y="28" width="56" height="16" rx="4" fill="#087E8B" />
    <path d="M320 31 v10 M315 36 h10" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" />
    {/* Windows grid */}
    <g fill="#E7F0F4">
      <rect x="206" y="48" width="16" height="12" rx="2" />
      <rect x="230" y="48" width="16" height="12" rx="2" />
      <rect x="254" y="48" width="16" height="12" rx="2" />
      <rect x="206" y="68" width="16" height="12" rx="2" />
      <rect x="230" y="68" width="16" height="12" rx="2" />
      <rect x="254" y="68" width="16" height="12" rx="2" />
      <rect x="372" y="48" width="16" height="12" rx="2" />
      <rect x="396" y="48" width="16" height="12" rx="2" />
      <rect x="420" y="48" width="16" height="12" rx="2" />
      <rect x="372" y="68" width="16" height="12" rx="2" />
      <rect x="396" y="68" width="16" height="12" rx="2" />
      <rect x="420" y="68" width="16" height="12" rx="2" />
      <rect x="294" y="54" width="22" height="14" rx="2" />
      <rect x="324" y="54" width="22" height="14" rx="2" />
    </g>
    {/* Entrance Canopy */}
    <rect x="298" y="92" width="44" height="28" rx="3" fill="#087E8B" fillOpacity="0.14" stroke="#087E8B" strokeOpacity="0.3" />
    <rect x="308" y="98" width="24" height="22" rx="2" fill="#087E8B" />
    {/* Subtle trees */}
    <circle cx="152" cy="96" r="14" fill="#26966F" fillOpacity="0.22" />
    <circle cx="486" cy="94" r="16" fill="#26966F" fillOpacity="0.22" />
  </svg>
);

export const HospitalInspector: React.FC<HospitalInspectorProps> = ({
  hospital,
  dependencies,
  canWrite,
  canVerify,
  registering,
  onClose,
  onVerify,
  onOnboard,
  onFindSafeRoute,
}) => {
  const { language, tr } = useLanguage();
  const locale = language === 'hi' ? 'hi-IN' : 'en-IN';
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailData, setDetailData] = useState<HospitalDetailResult | null>(null);
  const [showSpecialties, setShowSpecialties] = useState(true);
  const [showSourceInfo, setShowSourceInfo] = useState(false);
  const [showWardBreakdown, setShowWardBreakdown] = useState(false);

  useEffect(() => {
    setShowWardBreakdown(false);
    setShowSpecialties(true);
    setShowSourceInfo(false);
    if (!hospital) {
      setDetailData(null);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    fetchHospitalDetail({ id: hospital.id, name: hospital.name })
      .then((res) => {
        if (!cancelled) setDetailData(res);
      })
      .catch(() => {
        if (!cancelled) setDetailData(null);
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [hospital?.id, hospital?.name]);

  const linkedDeps = useMemo(
    () =>
      hospital
        ? dependencies.filter(
            (d) =>
              d.facilityId === hospital.id ||
              d.facilityName.toLowerCase() === hospital.name.toLowerCase()
          )
        : [],
    [hospital, dependencies]
  );

  const rec = detailData?.facility || hospital?.serverRecord || null;
  const capSummary = rec?.capacitySummary || hospital?.capacitySummary || null;
  const capacityUnits = detailData?.capacityUnits || [];

  const contacts: Array<{ label: string; value: string; kind: 'tel' | 'mail' | 'url' }> = [];
  if (rec?.emergencyNumber) contacts.push({ label: tr('Emergency', 'आपातकालीन'), value: rec.emergencyNumber, kind: 'tel' });
  if (rec?.ambulancePhone) contacts.push({ label: tr('Ambulance', 'एम्बुलेंस'), value: rec.ambulancePhone, kind: 'tel' });
  if (rec?.bloodbankPhone) contacts.push({ label: tr('Blood Bank', 'ब्लड बैंक'), value: rec.bloodbankPhone, kind: 'tel' });
  if (rec?.helpline) contacts.push({ label: tr('Helpline', 'हेल्पलाइन'), value: rec.helpline, kind: 'tel' });
  if (rec?.mobileNumber) contacts.push({ label: tr('Mobile', 'मोबाइल'), value: rec.mobileNumber, kind: 'tel' });
  if (rec?.telephone) contacts.push({ label: tr('Telephone', 'टेलीफोन'), value: rec.telephone, kind: 'tel' });
  if (contacts.length === 0 && hospital?.phone) {
    contacts.push({ label: tr('Hospital Phone', 'अस्पताल फ़ोन'), value: hospital.phone, kind: 'tel' });
  }
  if (rec?.primaryEmail) contacts.push({ label: tr('Email', 'ईमेल'), value: rec.primaryEmail, kind: 'mail' });
  if (rec?.website) contacts.push({ label: tr('Website', 'वेबसाइट'), value: rec.website, kind: 'url' });

  const primaryPhone = contacts.find((c) => c.kind === 'tel')?.value || null;

  const hasLiveOperationalMetrics =
    hospital !== null &&
    (hospital.icuBeds !== null ||
      hospital.dialysisStations !== null ||
      hospital.oxygenHours !== null ||
      hospital.backupPowerHours !== null);

  // Build available key information blocks ONLY from real source data (hide unavailable fields)
  const availableHighlights = useMemo<HighlightBlock[]>(() => {
    if (!hospital) return [];

    const combinedServices = `${rec?.specialties || hospital.directorySpecialties || ''} ${
      rec?.facilities || hospital.directoryFacilities || ''
    } ${hospital.facilityType || ''}`.toLowerCase();

    const blocks: HighlightBlock[] = [];

    // 1. Emergency capability
    const emergencyRaw = rec?.emergencyServices?.trim();
    if (emergencyRaw) {
      blocks.push({
        label: tr('Emergency', 'आपातकालीन'),
        value: emergencyRaw,
        reported: true,
        tone: 'red',
        icon: Cross,
      });
    } else if (hospital.emergencyCapable === true) {
      blocks.push({
        label: tr('Emergency', 'आपातकालीन'),
        value: tr('Available', 'उपलब्ध'),
        reported: true,
        tone: 'red',
        icon: Cross,
      });
    }

    // 2. Total beds
    const totalBedsNum =
      hospital.operationalRecord?.icuBedsTotal ??
      capSummary?.totalBeds ??
      hospital.directoryTotalBeds ??
      null;
    if (totalBedsNum !== null && totalBedsNum > 0) {
      blocks.push({
        label: tr('Total Beds', 'कुल बेड'),
        value: `${totalBedsNum.toLocaleString(locale)}`,
        sublabel:
          capSummary?.totalBeds != null
            ? tr(`Snapshot (${capSummary.reportDate})`, `स्नैपशॉट (${capSummary.reportDate})`)
            : tr('Directory', 'निर्देशिका'),
        reported: true,
        tone: 'teal',
        icon: BedDouble,
      });
    }

    // 3. ICU availability
    if (hospital.icuBeds !== null) {
      blocks.push({
        label: tr('ICU', 'आईसीयू'),
        value: `${hospital.icuBeds} ${tr('Available', 'उपलब्ध')}`,
        sublabel: tr('Staff reported', 'स्टाफ़ रिपोर्ट'),
        reported: true,
        tone: 'green',
        icon: Activity,
      });
    } else if (capSummary?.icuBedsVacant != null) {
      blocks.push({
        label: tr('ICU', 'आईसीयू'),
        value: `${capSummary.icuBedsVacant} ${tr('Vacant', 'खाली')}`,
        sublabel: tr(`Snapshot (${capSummary.reportDate})`, `स्नैपशॉट (${capSummary.reportDate})`),
        reported: true,
        tone: 'green',
        icon: Activity,
      });
    } else if (capSummary?.icuBedsTotal != null) {
      blocks.push({
        label: tr('ICU', 'आईसीयू'),
        value: `${capSummary.icuBedsTotal} ${tr('Total', 'कुल')}`,
        sublabel: tr(`Snapshot (${capSummary.reportDate})`, `स्नैपशॉट (${capSummary.reportDate})`),
        reported: true,
        tone: 'green',
        icon: Activity,
      });
    } else if (/\bicu\b|intensive care/.test(combinedServices)) {
      blocks.push({
        label: tr('ICU', 'आईसीयू'),
        value: tr('Listed', 'सूचीबद्ध'),
        sublabel: tr('Directory services', 'निर्देशिका सेवाएँ'),
        reported: true,
        tone: 'green',
        icon: Activity,
      });
    }

    // 4. Oxygen availability
    if (hospital.oxygenHours !== null) {
      blocks.push({
        label: tr('Oxygen', 'ऑक्सीजन'),
        value: tr(`${hospital.oxygenHours}h Reserve`, `${hospital.oxygenHours} घंटे भंडार`),
        sublabel: hospital.operationalRecord?.oxygenStatus || tr('Staff reported', 'स्टाफ़ रिपोर्ट'),
        reported: true,
        tone: 'teal',
        icon: Wind,
      });
    } else if (capSummary?.oxygenBedsTotal != null) {
      blocks.push({
        label: tr('Oxygen', 'ऑक्सीजन'),
        value: `${capSummary.oxygenBedsTotal} ${tr('O₂ Beds', 'ऑक्सीजन बेड')}`,
        sublabel: tr(`Snapshot (${capSummary.reportDate})`, `स्नैपशॉट (${capSummary.reportDate})`),
        reported: true,
        tone: 'teal',
        icon: Wind,
      });
    } else if (/\boxygen\b/.test(combinedServices)) {
      blocks.push({
        label: tr('Oxygen', 'ऑक्सीजन'),
        value: tr('Available', 'उपलब्ध'),
        sublabel: tr('Listed in directory', 'निर्देशिका में सूचीबद्ध'),
        reported: true,
        tone: 'teal',
        icon: Wind,
      });
    }

    // 5. Trauma care
    if (/\btrauma\b|\bcasualty\b|\bemergency medicine\b|\baccident\b/.test(combinedServices)) {
      blocks.push({
        label: tr('Trauma Care', 'ट्रॉमा केयर'),
        value: tr('Yes', 'हाँ'),
        sublabel: tr('Listed in services', 'सेवाओं में सूचीबद्ध'),
        reported: true,
        tone: 'teal',
        icon: HeartPulse,
      });
    }

    // 6. Blood bank
    if (rec?.bloodbankPhone || /\bblood\s*bank\b|\bblood\s*centre\b/.test(combinedServices)) {
      blocks.push({
        label: tr('Blood Bank', 'ब्लड बैंक'),
        value: tr('Yes', 'हाँ'),
        sublabel: rec?.bloodbankPhone || tr('Listed in directory', 'निर्देशिका में सूचीबद्ध'),
        reported: true,
        tone: 'red',
        icon: Droplet,
      });
    }

    // 7. Ambulance availability
    if (rec?.ambulancePhone || /\bambulance\b/.test(combinedServices)) {
      blocks.push({
        label: tr('Ambulance', 'एम्बुलेंस'),
        value: tr('Yes', 'हाँ'),
        sublabel: rec?.ambulancePhone || tr('Listed in directory', 'निर्देशिका में सूचीबद्ध'),
        reported: true,
        tone: 'amber',
        icon: Ambulance,
      });
    }

    return blocks;
  }, [hospital, rec, capSummary, language, locale, tr]);

  const specialtiesText = rec?.specialties || hospital?.directorySpecialties || null;
  const facilitiesText = rec?.facilities || hospital?.directoryFacilities || null;
  const hasSpecialtiesSection = Boolean(
    specialtiesText || facilitiesText || rec?.medicineSystem || rec?.accreditation || rec?.registrationNumber
  );

  const isSourceVerified =
    hospital?.statusTone === 'Staff Verified' ||
    hospital?.statusTone === 'Source Verified';

  const subtitleText = hospital
    ? `${rec?.facilityType || hospital.facilityType}${hospital.ownership ? ` · ${hospital.ownership} ${tr('ownership', 'स्वामित्व')}` : ''} · ${hospital.districtName}`
    : '';

  return (
    <CenteredModal
      open={Boolean(hospital)}
      onClose={onClose}
      maxWidthClass="max-w-2xl"
      icon={<Cross className="w-5 h-5" />}
      title={hospital?.name || ''}
      subtitle={subtitleText}
    >
      {hospital && (
        <div className="space-y-5 text-sm">
          {/* Compact Hospital Banner + Verification Status */}
          <div className="rounded-xl overflow-hidden border border-[#DCE6EE] dark:border-[#234B6E]">
            <HospitalHeaderIllustration />
            <div className="px-4 py-2.5 bg-[#F4F8FC] dark:bg-[#0D2134] border-t border-[#DCE6EE] dark:border-[#234B6E] flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={hospital.statusTone} />
                <span className="text-xs font-semibold text-[#0B8793] dark:text-[#12A6A0]">
                  {hospital.verificationLabel}
                </span>
              </div>
              {isSourceVerified && (
                <span className="inline-flex items-center gap-1 text-xs font-bold text-[#26966F] dark:text-[#6EE7B7]">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>{tr('Verified Source', 'सत्यापित स्रोत')}</span>
                </span>
              )}
            </div>
          </div>

                {detailLoading && (
                  <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#087E8B]" />
                    <span>{tr('Loading complete directory details...', 'पूर्ण निर्देशिका विवरण लोड हो रहा है...')}</span>
                  </div>
                )}

                {/* Key Information (ONLY fields supported by source data) */}
                <section aria-label={tr('Key clinical and facility information', 'प्रमुख नैदानिक और सुविधा जानकारी')} className="space-y-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#102A43] dark:text-white">
                    <HeartPulse className="w-4 h-4 text-[#087E8B]" />
                    <span>{tr('Key Information', 'प्रमुख जानकारी')}</span>
                  </div>

                  {availableHighlights.length > 0 ? (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {availableHighlights.map((block) => {
                        const Icon = block.icon;
                        const iconColor =
                          block.tone === 'red'
                            ? 'text-[#D94B4B]'
                            : block.tone === 'green'
                              ? 'text-[#26966F]'
                              : block.tone === 'amber'
                                ? 'text-[#F28C38]'
                                : 'text-[#087E8B] dark:text-[#12A6A0]';
                        const cardTone =
                          block.tone === 'red'
                            ? 'suraksha-kpi-rose'
                            : block.tone === 'green'
                              ? 'suraksha-kpi-mint'
                              : block.tone === 'amber'
                                ? 'suraksha-kpi-amber'
                                : 'suraksha-kpi-teal';

                        return (
                          <div
                            key={block.label}
                            className={`rounded-xl border px-3 py-3 text-center space-y-1 ${cardTone}`}
                          >
                            <Icon className={`w-4 h-4 mx-auto ${iconColor}`} />
                            <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
                              {block.label}
                            </div>
                            <div className="text-xs sm:text-[13px] font-bold text-[#102A43] dark:text-white tabular-nums">
                              {block.value}
                            </div>
                            {block.sublabel && (
                              <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                {block.sublabel}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA]/70 dark:bg-[#0D2134] px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-300">
                      {tr(
                        'Detailed bed counts, ICU, and equipment telemetry are not listed in this directory source record.',
                        'इस निर्देशिका स्रोत रिकॉर्ड में विस्तृत बेड संख्या, आईसीयू और उपकरण विवरण दर्ज नहीं हैं।'
                      )}
                    </p>
                  )}
                </section>

                {/* Location & Contact */}
                <section className="pt-4 border-t border-[#DCE6EE] dark:border-[#234B6E] space-y-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#102A43] dark:text-white">
                    <MapPin className="w-4 h-4 text-[#087E8B]" />
                    <span>{tr('Location & Contact', 'स्थान और संपर्क')}</span>
                  </div>

                  <p className="text-xs sm:text-[13px] text-[#102A43] dark:text-slate-200 leading-relaxed">
                    {rec?.address || hospital.address || `${hospital.districtName}, ${hospital.stateName}`}
                    {rec?.pincode ? ` – ${rec.pincode}` : ''}
                  </p>

                  {hospital.hasValidCoords && hospital.lat !== null && hospital.lng !== null && (
                    <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {tr('Coordinates:', 'निर्देशांक:')} {hospital.lat.toFixed(5)}, {hospital.lng.toFixed(5)}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {hospital.hasValidCoords && hospital.lat !== null && hospital.lng !== null && (
                      <a
                        href={`https://www.google.com/maps/dir/?api=1&destination=${hospital.lat},${hospital.lng}&travelmode=driving`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#0D2134] hover:border-[#087E8B] text-xs font-semibold text-[#102A43] dark:text-white transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5 text-[#087E8B]" />
                        <span>{tr('Open in Google Maps', 'Google Maps में खोलें')}</span>
                      </a>
                    )}

                    {primaryPhone && (
                      <a
                        href={`tel:${primaryPhone}`}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] hover:border-[#087E8B] text-xs font-semibold text-[#087E8B] dark:text-[#12A6A0] transition-colors"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        <span>{tr('Call Hospital', 'अस्पताल को कॉल करें')}</span>
                      </a>
                    )}
                  </div>

                  {contacts.length > 1 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                      {contacts.map((c) => (
                        <div
                          key={`${c.label}-${c.value}`}
                          className="flex items-center justify-between gap-2 rounded-lg bg-[#F4F7FA] dark:bg-[#0D2134] px-3 py-2 text-xs"
                        >
                          <span className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5 shrink-0">
                            {c.kind === 'tel' ? (
                              <Phone className="w-3 h-3 text-[#087E8B]" />
                            ) : c.kind === 'mail' ? (
                              <Mail className="w-3 h-3 text-[#087E8B]" />
                            ) : (
                              <Globe className="w-3 h-3 text-[#087E8B]" />
                            )}
                            <span>{c.label}</span>
                          </span>
                          {c.kind === 'tel' ? (
                            <a
                              href={`tel:${c.value}`}
                              className="font-semibold text-[#087E8B] dark:text-[#12A6A0] hover:underline tabular-nums truncate"
                            >
                              {c.value}
                            </a>
                          ) : c.kind === 'mail' ? (
                            <a
                              href={`mailto:${c.value}`}
                              className="font-semibold text-[#087E8B] dark:text-[#12A6A0] hover:underline truncate"
                            >
                              {c.value}
                            </a>
                          ) : (
                            <a
                              href={c.value.startsWith('http') ? c.value : `https://${c.value}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-semibold text-[#087E8B] dark:text-[#12A6A0] hover:underline truncate"
                            >
                              {tr('Website', 'वेबसाइट')}
                            </a>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* Capacity & Ward Details (only when snapshot or live operational metrics exist) */}
                {(hasLiveOperationalMetrics || capSummary || linkedDeps.length > 0) && (
                  <section className="pt-4 border-t border-[#DCE6EE] dark:border-[#234B6E] space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-[#102A43] dark:text-white">
                        <Activity className="w-4 h-4 text-[#087E8B]" />
                        <span>{tr('Reported Capacity Details', 'रिपोर्ट किया गया क्षमता विवरण')}</span>
                      </div>
                      {capSummary && (
                        <span className="text-xs font-medium text-[#087E8B] dark:text-[#12A6A0] tabular-nums">
                          {tr('Snapshot', 'स्नैपशॉट')} {capSummary.reportDate}
                        </span>
                      )}
                    </div>

                    {capSummary && (
                      <div className="grid grid-cols-3 gap-2.5 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] px-3.5 py-2.5 text-xs tabular-nums">
                        {capSummary.totalBeds != null && (
                          <div>
                            <span className="text-slate-500 dark:text-slate-400 block">{tr('Total', 'कुल')}</span>
                            <strong className="text-[#102A43] dark:text-white">
                              {capSummary.totalBeds}
                            </strong>
                          </div>
                        )}
                        {capSummary.occupiedBeds != null && (
                          <div>
                            <span className="text-slate-500 dark:text-slate-400 block">{tr('Occupied', 'भरे हुए')}</span>
                            <strong className="text-[#102A43] dark:text-white">
                              {capSummary.occupiedBeds}
                            </strong>
                          </div>
                        )}
                        {capSummary.vacantBeds != null && (
                          <div>
                            <span className="text-slate-500 dark:text-slate-400 block">{tr('Vacant', 'खाली')}</span>
                            <strong className="text-[#102A43] dark:text-white">
                              {capSummary.vacantBeds}
                            </strong>
                          </div>
                        )}
                      </div>
                    )}

                    {capacityUnits.length > 0 && (
                      <div>
                        <button
                          type="button"
                          onClick={() => setShowWardBreakdown((v) => !v)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#087E8B] dark:text-[#12A6A0] hover:underline"
                        >
                          {showWardBreakdown ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {showWardBreakdown
                              ? tr(`Hide ward breakdown (${capacityUnits.length})`, `वार्ड विवरण छिपाएँ (${capacityUnits.length})`)
                              : tr(`Show ward breakdown (${capacityUnits.length})`, `वार्ड विवरण देखें (${capacityUnits.length})`)}
                          </span>
                        </button>

                        {showWardBreakdown && (
                          <div className="mt-2 overflow-x-auto max-h-44 overflow-y-auto rounded-xl border border-[#DCE6EE] dark:border-[#234B6E]">
                            <table className="w-full text-left text-xs border-collapse">
                              <thead className="bg-[#F4F7FA] dark:bg-[#0D2134] text-slate-500 dark:text-slate-400">
                                <tr>
                                  <th className="py-2 px-3 font-semibold">{tr('Unit / Ward', 'इकाई / वार्ड')}</th>
                                  <th className="py-2 px-2.5 font-semibold text-right">{tr('Total', 'कुल')}</th>
                                  <th className="py-2 px-2.5 font-semibold text-right">{tr('Occupied', 'भरे')}</th>
                                  <th className="py-2 px-3 font-semibold text-right">{tr('Vacant', 'खाली')}</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-[#DCE6EE] dark:divide-[#234B6E]">
                                {capacityUnits.map((u) => (
                                  <tr key={u.id}>
                                    <td className="py-2 px-3 text-[#102A43] dark:text-white">
                                      {u.departmentOrUnit || u.bedCategory || tr('General Unit', 'सामान्य इकाई')}
                                    </td>
                                    <td className="py-2 px-2.5 text-right font-mono tabular-nums">
                                      {u.totalBeds ?? '—'}
                                    </td>
                                    <td className="py-2 px-2.5 text-right font-mono tabular-nums">
                                      {u.occupiedBeds ?? '—'}
                                    </td>
                                    <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold">
                                      {u.vacantBeds ?? '—'}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    )}

                    {linkedDeps.length > 0 && (
                      <div className="space-y-1.5 pt-1">
                        <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                          {tr('Utility Dependencies', 'उपयोगिता निर्भरताएँ')} ({linkedDeps.length})
                        </div>
                        <div className="divide-y divide-[#DCE6EE] dark:divide-[#234B6E] border-y border-[#DCE6EE] dark:border-[#234B6E]">
                          {linkedDeps.map((dep) => (
                            <div key={dep.id} className="py-1.5 flex items-center justify-between gap-2 text-xs">
                              <span className="text-[#102A43] dark:text-white capitalize truncate">
                                {dep.dependencyType.replace(/_/g, ' ')} · {dep.supplierOrAssetName}
                              </span>
                              <span className="font-semibold capitalize text-[#087E8B] shrink-0 tabular-nums">
                                {dep.status.replace(/_/g, ' ')}
                                {dep.reserveHours !== null ? ` (${dep.reserveHours}${tr('h', 'घं')})` : ''}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </section>
                )}

              {/* Specialties & Services (Collapsible Accordion — Only when available) */}
              {hasSpecialtiesSection && (
                <section className="pt-4 border-t border-[#DCE6EE] dark:border-[#234B6E] space-y-2">
                  <button
                    type="button"
                    onClick={() => setShowSpecialties((v) => !v)}
                    className="w-full flex items-center justify-between gap-2 text-left"
                  >
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#102A43] dark:text-white">
                      <Stethoscope className="w-4 h-4 text-[#087E8B]" />
                      <span>{tr('Specialties & Services', 'विशेषज्ञताएँ और सेवाएँ')}</span>
                    </span>
                    {showSpecialties ? (
                      <ChevronUp className="w-4 h-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-400" />
                    )}
                  </button>

                  {showSpecialties && (
                    <div className="space-y-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed pt-1">
                      {specialtiesText && (
                        <div>
                          <span className="font-semibold text-[#102A43] dark:text-slate-200">
                            {tr('Specialties:', 'विशेषज्ञताएँ:')}{' '}
                          </span>
                          <span>{specialtiesText}</span>
                        </div>
                      )}
                      {facilitiesText && (
                        <div>
                          <span className="font-semibold text-[#102A43] dark:text-slate-200">
                            {tr('Facilities:', 'सुविधाएँ:')}{' '}
                          </span>
                          <span>{facilitiesText}</span>
                        </div>
                      )}
                      {rec?.medicineSystem && (
                        <div>
                          <span className="font-semibold text-[#102A43] dark:text-slate-200">
                            {tr('Medicine System:', 'चिकित्सा प्रणाली:')}{' '}
                          </span>
                          <span>{rec.medicineSystem}</span>
                        </div>
                      )}
                      {(rec?.accreditation || rec?.registrationNumber) && (
                        <div className="tabular-nums">
                          <span className="font-semibold text-[#102A43] dark:text-slate-200">
                            {tr('Registration:', 'पंजीकरण:')}{' '}
                          </span>
                          <span>
                            {[rec?.accreditation, rec?.registrationNumber].filter(Boolean).join(' · ')}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </section>
              )}

              {/* Source & Last Updated (Collapsible Accordion) */}
              <section className="pt-4 border-t border-[#DCE6EE] dark:border-[#234B6E] space-y-2">
                <button
                  type="button"
                  onClick={() => setShowSourceInfo((v) => !v)}
                  className="w-full flex items-center justify-between gap-2 text-left"
                >
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#102A43] dark:text-white">
                    <FileCheck2 className="w-4 h-4 text-[#087E8B]" />
                    <span>{tr('Source & Last Updated', 'स्रोत और अंतिम अद्यतन')}</span>
                  </span>
                  {showSourceInfo ? (
                    <ChevronUp className="w-4 h-4 text-slate-400" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-400" />
                  )}
                </button>

                <div className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                  {hospital.sourceLabel}
                  {capSummary?.reportDate
                    ? ` · ${tr('Snapshot:', 'स्नैपशॉट:')} ${capSummary.reportDate}`
                    : rec?.sourceAsOf || hospital.directorySourceAsOf
                      ? ` · ${tr('Updated:', 'अद्यतन:')} ${rec?.sourceAsOf || hospital.directorySourceAsOf}`
                      : hospital.updatedAt
                        ? ` · ${tr('Updated:', 'अद्यतन:')} ${formatTimestamp(hospital.updatedAt, language)}`
                        : ''}
                </div>

                {showSourceInfo && (
                  <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] p-3 text-xs space-y-1 text-slate-600 dark:text-slate-300">
                    {(rec?.sourceFile || hospital.directorySourceFile) && (
                      <div>{tr('Dataset:', 'डेटासेट:')} {rec?.sourceFile || hospital.directorySourceFile}</div>
                    )}
                    <div>{tr('Verification:', 'सत्यापन:')} {hospital.verificationLabel}</div>
                    {(rec?.sourceUrl || hospital.sourceUrl) &&
                      (rec?.sourceUrl || hospital.sourceUrl)!.startsWith('https://') && (
                        <a
                          href={(rec?.sourceUrl || hospital.sourceUrl)!}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[#087E8B] dark:text-[#12A6A0] font-semibold hover:underline pt-1"
                        >
                          <span>{tr('Open Official Source Record', 'आधिकारिक स्रोत रिकॉर्ड खोलें')}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                  </div>
                )}
              </section>
            {/* Action Footer */}
            <footer className="pt-4 border-t border-[#DCE6EE] dark:border-[#234B6E] flex flex-wrap items-center gap-2.5">
              {hospital.kind === 'discovered' && hospital.discoveredRecord && canWrite && (
                <button
                  type="button"
                  disabled={registering}
                  onClick={() => void onOnboard(hospital)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#0B8793] text-[#0B8793] hover:bg-[#0B8793]/10 text-xs font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{registering ? tr('Onboarding...', 'पंजीकरण हो रहा है...') : tr('Onboard', 'पंजीकृत करें')}</span>
                </button>
              )}

              {hospital.kind === 'operational' &&
                hospital.operationalRecord &&
                canVerify &&
                hospital.operationalRecord.verificationStatus !== 'Verified' && (
                  <button
                    type="button"
                    onClick={() => void onVerify(hospital.operationalRecord!.id)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#26966F] hover:bg-[#1f7d5c] text-white text-xs font-semibold"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>{tr('Verify Data', 'डेटा सत्यापित करें')}</span>
                  </button>
                )}

              {onFindSafeRoute && hospital.hasValidCoords ? (
                <button
                  type="button"
                  onClick={() => {
                    onFindSafeRoute(hospital);
                    onClose();
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl suraksha-gradient-pill text-xs sm:text-sm font-bold shadow-sm transition-all cursor-pointer"
                >
                  <Navigation className="w-4 h-4" />
                  <span>{tr('Get Safe Route', 'सुरक्षित मार्ग प्राप्त करें')}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 px-5 py-2.5 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] text-xs font-semibold text-[#102A43] dark:text-white hover:bg-[#F4F7FA] dark:hover:bg-[#0D2134] cursor-pointer"
                >
                  {tr('Close Details', 'विवरण बंद करें')}
                </button>
              )}
            </footer>
        </div>
      )}
    </CenteredModal>
  );
};
