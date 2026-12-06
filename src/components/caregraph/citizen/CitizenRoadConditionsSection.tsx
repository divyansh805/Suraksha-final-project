import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  CheckCircle2,
  LocateFixed,
  MapPin,
  Plus,
  Route as RouteIcon,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  ALL_INDIAN_STATES,
  getDistrictsForState,
  isValidIndiaCoordinate,
} from '../../../data/indianStatesDistricts';
import { createRoadDisruption } from '../../../services/surakshaApi';
import type {
  IncidentContext,
  RoadDisruption,
  RoadDisruptionSeverity,
  RoadObstructionType,
} from '../../../types/suraksha';
import { CenteredModal } from '../../ui/CenteredModal';
import { formatRelativeAge, formatTimestamp } from '../../ui/EvidenceBadge';
import { useLanguage } from '../../../i18n/LanguageContext';
import { translateRoadObstruction, translateRoadVerification } from '../../../i18n/translations';
import {
  getCitizenRoadStyle,
  hasVerifiedAlternateRoute,
  isActiveRoadDisruption,
  scopeRoadsToIncident,
} from './citizenUtils';

type RoadFilterTab = 'active_blocked' | 'partial' | 'cleared' | 'reported_unverified' | 'all';

type UiDisruptionType =
  | 'Flooding'
  | 'Landslide'
  | 'Road Closure'
  | 'Accident'
  | 'Bridge Damage'
  | 'Debris'
  | 'Other';

type UiSeverity = 'Low' | 'Moderate' | 'High' | 'Critical';
type UiStatus = 'Blocked' | 'Partially Open' | 'Cleared';

const UI_DISRUPTION_TYPES: Array<{ ui: UiDisruptionType; labelHi: string; backend: RoadObstructionType }> = [
  { ui: 'Flooding', labelHi: 'बाढ़ / जलभराव', backend: 'Flooding / waterlogging' },
  { ui: 'Landslide', labelHi: 'भूस्खलन', backend: 'Landslide / debris' },
  { ui: 'Road Closure', labelHi: 'सड़क बंद', backend: 'Other' },
  { ui: 'Accident', labelHi: 'दुर्घटना / तार गिरा', backend: 'Traffic / fallen powerline' },
  { ui: 'Bridge Damage', labelHi: 'पुल क्षतिग्रस्त', backend: 'Bridge / culvert washout' },
  { ui: 'Debris', labelHi: 'मलबा', backend: 'Landslide / debris' },
  { ui: 'Other', labelHi: 'अन्य', backend: 'Other' },
];

async function compressPhoto(file: File): Promise<string> {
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

function getDefaultLocalDateTime(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 16);
}

interface CitizenRoadConditionsSectionProps {
  incident: IncidentContext;
  roadDisruptions: RoadDisruption[];
  selectedRoadId: string | null;
  onSelectRoadOnMap: (roadId: string) => void;
  onClearSelectedRoad?: () => void;
  onRefresh: () => Promise<void>;
}

function formatRoadSeverityLabel(sev: RoadDisruptionSeverity | undefined, isHi: boolean): string {
  if (sev === 'blocked') return isHi ? 'पूर्ण अवरोध (उच्च)' : 'Full Blockage (Critical)';
  if (sev === 'partial') return isHi ? 'आंशिक बाधा (मध्यम)' : 'Partial Disruption (Moderate)';
  return isHi ? 'चेतावनी / असत्यापित' : 'Caution / Unverified';
}

export const CitizenRoadConditionsSection: React.FC<CitizenRoadConditionsSectionProps> = ({
  incident,
  roadDisruptions,
  selectedRoadId,
  onSelectRoadOnMap,
  onClearSelectedRoad,
  onRefresh,
}) => {
  const { language, isHi, tr } = useLanguage();
  const [filterTab, setFilterTab] = useState<RoadFilterTab>('all');
  const [listOpen, setListOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);

  // Structured Form State
  const [stateName, setStateName] = useState(incident.stateName);
  const [districtName, setDistrictName] = useState(incident.districtName);
  const [roadName, setRoadName] = useState('');
  const [fromLocation, setFromLocation] = useState('');
  const [toLocation, setToLocation] = useState('');
  const [latStr, setLatStr] = useState(incident.lat.toFixed(5));
  const [lngStr, setLngStr] = useState(incident.lng.toFixed(5));

  const [disruptionType, setDisruptionType] = useState<UiDisruptionType>('Flooding');
  const [uiSeverity, setUiSeverity] = useState<UiSeverity>('High');
  const [uiStatus, setUiStatus] = useState<UiStatus>('Blocked');
  const [description, setDescription] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);

  const [reporterContact, setReporterContact] = useState('');
  const [observedAt, setObservedAt] = useState(getDefaultLocalDateTime);

  const [locatingGps, setLocatingGps] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);

  const districtOptions = useMemo(
    () => getDistrictsForState(stateName, [incident.districtName]),
    [stateName, incident.districtName]
  );

  const scopedRoads = useMemo(
    () => scopeRoadsToIncident(roadDisruptions, incident),
    [roadDisruptions, incident]
  );

  const counts = useMemo(() => {
    let activeBlocked = 0;
    let partial = 0;
    let cleared = 0;
    let unverified = 0;

    for (const d of scopedRoads) {
      const cat = getCitizenRoadStyle(d, language).category;
      if (cat === 'cleared_reopened') cleared++;
      else if (cat === 'confirmed_blocked') activeBlocked++;
      else if (cat === 'partially_blocked') partial++;
      else unverified++;
    }
    return {
      all: scopedRoads.length,
      activeBlocked,
      partial,
      cleared,
      unverified,
    };
  }, [scopedRoads, language]);

  const filteredRoads = useMemo(() => {
    return scopedRoads.filter((d) => {
      const cat = getCitizenRoadStyle(d, language).category;
      if (filterTab === 'active_blocked') return cat === 'confirmed_blocked';
      if (filterTab === 'partial') return cat === 'partially_blocked';
      if (filterTab === 'cleared') return cat === 'cleared_reopened';
      if (filterTab === 'reported_unverified') return cat === 'caution_unverified';
      return true;
    });
  }, [scopedRoads, filterTab, language]);

  const openReportDrawer = () => {
    setStateName(incident.stateName);
    setDistrictName(incident.districtName);
    setLatStr(incident.lat.toFixed(5));
    setLngStr(incident.lng.toFixed(5));
    setObservedAt(getDefaultLocalDateTime());
    setFormError(null);
    setSubmitSuccess(null);
    setReportOpen(true);
  };

  const handleUseGpsCoords = () => {
    setFormError(null);
    if (!navigator.geolocation) {
      setFormError(
        tr(
          'Device GPS is unavailable. Enter latitude and longitude or use area center.',
          'डिवाइस GPS उपलब्ध नहीं है। अक्षांश और देशांतर दर्ज करें या चयनित क्षेत्र केंद्र का उपयोग करें।'
        )
      );
      return;
    }
    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatStr((Math.round(pos.coords.latitude * 100000) / 100000).toString());
        setLngStr((Math.round(pos.coords.longitude * 100000) / 100000).toString());
        setLocatingGps(false);
      },
      (err) => {
        setLocatingGps(false);
        setFormError(err.message || tr('Location permission declined.', 'लोकेशन अनुमति अस्वीकार की गई।'));
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressPhoto(file);
      setPhotoDataUrl(dataUrl);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : tr('Unable to attach selected image.', 'चयनित फ़ोटो संलग्न नहीं हो सकी।'));
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!stateName.trim() || !districtName.trim() || !roadName.trim()) {
      setFormError(tr('State, District, and Road / Highway Name are required.', 'राज्य, जिला और सड़क / राजमार्ग का नाम आवश्यक है।'));
      return;
    }

    const lat = Number.parseFloat(latStr);
    const lng = Number.parseFloat(lngStr);
    if (!isValidIndiaCoordinate(lat, lng)) {
      setFormError(
        tr(
          'Enter valid coordinates within India (or click "Use Selected Area Center").',
          'भारत के भीतर मान्य निर्देशांक दर्ज करें (या "चयनित क्षेत्र केंद्र उपयोग करें" पर क्लिक करें)।'
        )
      );
      return;
    }

    const typeMeta = UI_DISRUPTION_TYPES.find((t) => t.ui === disruptionType)!;
    const mappedSeverity: RoadDisruptionSeverity =
      uiStatus === 'Partially Open'
        ? 'partial'
        : uiStatus === 'Cleared'
          ? 'caution'
          : uiSeverity === 'Low' || uiSeverity === 'Moderate'
            ? 'partial'
            : 'blocked';

    const segmentText =
      fromLocation.trim() && toLocation.trim()
        ? `${fromLocation.trim()} to ${toLocation.trim()}`
        : fromLocation.trim() || toLocation.trim() || `${incident.locationName} corridor`;

    const noteDetails = [
      `Type: ${disruptionType}`,
      `Severity: ${uiSeverity}`,
      `Reported passability: ${uiStatus}`,
      observedAt ? `Observed: ${observedAt.replace('T', ' ')}` : '',
      reporterContact.trim() ? `Reporter contact: ${reporterContact.trim()}` : '',
      description.trim() ? description.trim() : '',
    ]
      .filter(Boolean)
      .join(' · ');

    setSubmitting(true);
    try {
      await createRoadDisruption({
        incidentId: incident.id,
        roadName: roadName.trim(),
        segmentLabel: segmentText,
        fromLocation: fromLocation.trim() || undefined,
        toLocation: toLocation.trim() || undefined,
        districtName: districtName.trim(),
        stateName: stateName.trim(),
        obstructionType: typeMeta.backend,
        severity: mappedSeverity,
        pathCoords: [
          { lat, lng },
          { lat: lat + 0.004, lng: lng + 0.004 },
        ],
        verificationStatus: 'Reported — awaiting verification',
        sourceName: 'Citizen Field Report (Unverified)',
        notes: noteDetails,
        photoDataUrl,
      });
      await onRefresh();
      setRoadName('');
      setFromLocation('');
      setToLocation('');
      setDescription('');
      setPhotoDataUrl(null);
      setReporterContact('');
      setReportOpen(false);
      setSubmitSuccess(
        tr(
          'Road report saved as "Reported — Unverified". Authorised responders must confirm before marking it verified.',
          'सड़क रिपोर्ट "सूचित — असत्यापित" के रूप में सहेजी गई है। अधिकृत टीम की पुष्टि के बाद ही यह सत्यापित मानी जाएगी।'
        )
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : tr('Unable to submit road report right now.', 'अभी सड़क रिपोर्ट सबमिट नहीं हो सकी।'));
    } finally {
      setSubmitting(false);
    }
  };

  const featuredDisruption = useMemo(() => {
    const blocked = scopedRoads.find((d) => getCitizenRoadStyle(d, language).category === 'confirmed_blocked');
    if (blocked) return blocked;
    const active = scopedRoads.find((d) => isActiveRoadDisruption(d));
    return active || null;
  }, [scopedRoads, language]);

  const selectedRoadDetail = useMemo(
    () => (selectedRoadId ? scopedRoads.find((r) => r.id === selectedRoadId) || null : null),
    [scopedRoads, selectedRoadId]
  );

  const openListWithFilter = (tab: RoadFilterTab) => {
    setFilterTab(tab);
    setListOpen(true);
  };

  return (
    <section
      aria-label={tr('Road Conditions', 'सड़क स्थिति')}
      className="h-full suraksha-card p-4 sm:p-5 flex flex-col justify-between gap-3.5"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-[#E7F0F4] dark:bg-[#0D2134] text-[#0B8793] dark:text-[#12A6A0] flex items-center justify-center shrink-0">
            <RouteIcon className="w-4 h-4" />
          </div>
          <h2 className="text-base font-bold text-[#102A43] dark:text-white">
            {tr('Road Conditions', 'सड़क स्थिति')}
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={openReportDrawer}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg suraksha-gradient-pill text-xs font-semibold whitespace-nowrap transition-all cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{tr('Report', 'रिपोर्ट करें')}</span>
          </button>
          <button
            type="button"
            onClick={() => openListWithFilter('all')}
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-semibold text-[#0B8793] dark:text-[#12A6A0] hover:bg-[#E7F0F4]/60 dark:hover:bg-[#0D2134] whitespace-nowrap transition-colors cursor-pointer"
          >
            <span>{tr('View All', 'सभी देखें')}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {submitSuccess && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-[#26966F]/30 bg-[#26966F]/8 px-3 py-2 text-xs font-medium text-[#1F7D5C] dark:text-[#3FC093]">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>{submitSuccess}</span>
          </span>
          <button type="button" onClick={() => setSubmitSuccess(null)} aria-label={tr('Dismiss confirmation', 'संदेश बंद करें')}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 4 Status Summary Cards (Blocked / Partially Open / Caution-Unverified / Cleared) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <button
          type="button"
          onClick={() => openListWithFilter('active_blocked')}
          className="text-left rounded-xl suraksha-kpi-rose border px-3 py-2.5 transition-all hover:-translate-y-[1px] cursor-pointer"
        >
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-lg bg-[#E04444] text-white flex items-center justify-center shrink-0">
              <AlertTriangle className="w-3.5 h-3.5" />
            </span>
            <span className="text-lg font-bold text-[#102A43] dark:text-white tabular-nums">
              {counts.activeBlocked}
            </span>
          </div>
          <div className="text-xs font-semibold text-[#B91C1C] dark:text-[#FCA5A5] mt-1 truncate">
            {tr('Blocked', 'अवरुद्ध')}
          </div>
        </button>

        <button
          type="button"
          onClick={() => openListWithFilter('partial')}
          className="text-left rounded-xl suraksha-kpi-amber border px-3 py-2.5 transition-all hover:-translate-y-[1px] cursor-pointer"
        >
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-lg bg-[#F28C38] text-white flex items-center justify-center shrink-0">
              <ShieldAlert className="w-3.5 h-3.5" />
            </span>
            <span className="text-lg font-bold text-[#102A43] dark:text-white tabular-nums">
              {counts.partial}
            </span>
          </div>
          <div className="text-xs font-semibold text-[#C26518] dark:text-[#FDBA74] mt-1 truncate">
            {tr('Partially Open', 'आंशिक खुला')}
          </div>
        </button>

        <button
          type="button"
          onClick={() => openListWithFilter('reported_unverified')}
          className="text-left rounded-xl bg-[#EAB308]/10 hover:bg-[#EAB308]/15 border border-[#EAB308]/30 px-3 py-2.5 transition-colors"
        >
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-lg bg-[#EAB308] text-white flex items-center justify-center shrink-0">
              <AlertTriangle className="w-3.5 h-3.5" />
            </span>
            <span className="text-lg font-bold text-[#102A43] dark:text-white tabular-nums">
              {counts.unverified}
            </span>
          </div>
          <div className="text-xs font-semibold text-[#A16207] dark:text-[#FDE047] mt-1 truncate">
            {tr('Caution / Unverified', 'चेतावनी / असत्यापित')}
          </div>
        </button>

        <button
          type="button"
          onClick={() => openListWithFilter('cleared')}
          className="text-left rounded-xl bg-[#64748B]/10 hover:bg-[#64748B]/15 border border-[#64748B]/25 px-3 py-2.5 transition-colors"
        >
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-lg bg-[#64748B] text-white flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-3.5 h-3.5" />
            </span>
            <span className="text-lg font-bold text-[#102A43] dark:text-white tabular-nums">
              {counts.cleared}
            </span>
          </div>
          <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 mt-1 truncate">
            {tr('Cleared', 'साफ़ / खुला')}
          </div>
        </button>
      </div>

      {/* Compact Selected Road Detail Panel OR Featured Road Notice */}
      {selectedRoadDetail ? (
        (() => {
          const style = getCitizenRoadStyle(selectedRoadDetail, language);
          const hasAlt = hasVerifiedAlternateRoute(selectedRoadDetail);
          const stretchLabel =
            selectedRoadDetail.fromLocation && selectedRoadDetail.toLocation
              ? `${selectedRoadDetail.fromLocation} → ${selectedRoadDetail.toLocation}`
              : selectedRoadDetail.segmentLabel || selectedRoadDetail.districtName;
          return (
            <div className="rounded-xl border border-[#087E8B]/35 bg-[#F4F7FA] dark:bg-[#0D2134] p-3.5 space-y-2 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: style.dotColor }}
                    />
                    <span className="font-bold text-sm text-[#102A43] dark:text-white">
                      {selectedRoadDetail.roadName}
                    </span>
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold ${style.badgeClass}`}
                    >
                      {translateRoadVerification(language, selectedRoadDetail.verificationStatus)}
                    </span>
                  </div>
                  <div className="text-slate-600 dark:text-slate-300 mt-1">
                    <strong>{tr('Stretch:', 'प्रभावित खंड:')}</strong> {stretchLabel}
                  </div>
                </div>
                {onClearSelectedRoad && (
                  <button
                    type="button"
                    onClick={onClearSelectedRoad}
                    aria-label={tr('Close road details', 'सड़क विवरण बंद करें')}
                    className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs pt-1 border-t border-[#DCE6EE] dark:border-[#234B6E]">
                <div>
                  <span className="text-slate-500 dark:text-slate-400">{tr('Severity:', 'गंभीरता:')} </span>
                  <span className="font-semibold text-[#102A43] dark:text-white">
                    {formatRoadSeverityLabel(selectedRoadDetail.severity, isHi)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">{tr('Updated:', 'अंतिम अद्यतन:')} </span>
                  <span className="font-semibold tabular-nums text-[#102A43] dark:text-white">
                    {formatTimestamp(selectedRoadDetail.updatedAt, language)}
                  </span>
                </div>
              </div>

              {hasAlt ? (
                <div className="rounded-lg bg-[#26966F]/10 border border-[#26966F]/30 px-2.5 py-1.5 text-[#1F7D5C] dark:text-[#3FC093] font-semibold">
                  {tr('Verified safe alternative route:', 'सत्यापित सुरक्षित वैकल्पिक मार्ग:')}{' '}
                  {selectedRoadDetail.alternateRouteLabel}
                </div>
              ) : (
                <div className="rounded-lg bg-white/80 dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E] px-2.5 py-1.5 text-slate-600 dark:text-slate-300 font-medium">
                  {tr('Route verification unavailable', 'वैकल्पिक मार्ग सत्यापन उपलब्ध नहीं है')}
                  {selectedRoadDetail.alternateRouteLabel
                    ? ` · ${tr('Suggested note:', 'सुझाव:')} ${selectedRoadDetail.alternateRouteLabel}`
                    : ''}
                </div>
              )}
            </div>
          );
        })()
      ) : featuredDisruption ? (
        (() => {
          const style = getCitizenRoadStyle(featuredDisruption, language);
          return (
            <button
              type="button"
              onClick={() => {
                if (featuredDisruption.pathCoords?.length) {
                  onSelectRoadOnMap(featuredDisruption.id);
                } else {
                  openListWithFilter('all');
                }
              }}
              className="w-full text-left rounded-xl bg-[#D94B4B]/8 hover:bg-[#D94B4B]/12 border border-[#D94B4B]/20 px-3.5 py-2.5 flex items-center justify-between gap-2 transition-colors"
            >
              <span className="inline-flex items-center gap-2 min-w-0 text-xs font-medium text-[#102A43] dark:text-slate-100">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: style.dotColor }}
                />
                <span className="truncate">
                  <strong className="font-semibold">{featuredDisruption.roadName}</strong>
                  {' – '}
                  {featuredDisruption.segmentLabel || featuredDisruption.districtName}:{' '}
                  {translateRoadObstruction(language, featuredDisruption.obstructionType)}
                </span>
              </span>
              <span className="text-xs font-semibold text-[#B91C1C] dark:text-[#FCA5A5] whitespace-nowrap shrink-0">
                {style.verificationLabel}
              </span>
            </button>
          );
        })()
      ) : (
        <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
          <span className="truncate">
            {isHi ? (
              <>
                <strong>{incident.districtName}</strong> के पास कोई सक्रिय सड़क अवरोध दर्ज नहीं है
                {counts.unverified > 0 ? ` (${counts.unverified} असत्यापित रिपोर्ट समीक्षाधीन हैं)` : '।'}
              </>
            ) : (
              <>
                No active road blockages reported near <strong>{incident.districtName}</strong>
                {counts.unverified > 0 ? ` (${counts.unverified} unverified report pending review)` : '.'}
              </>
            )}
          </span>
          <button
            type="button"
            onClick={openReportDrawer}
            className="text-[#087E8B] dark:text-[#12A6A0] font-semibold hover:underline whitespace-nowrap shrink-0"
          >
            {tr('Report disruption', 'बाधा रिपोर्ट करें')}
          </button>
        </div>
      )}

      {/* Centered Modal: Full Road Conditions List */}
      <CenteredModal
        open={listOpen}
        onClose={() => setListOpen(false)}
        maxWidthClass="max-w-2xl"
        icon={<RouteIcon className="w-5 h-5" />}
        title={`${tr('Road Conditions & Blockages', 'सड़क स्थिति एवं अवरोध')} — ${incident.districtName}`}
        subtitle={tr(
          'Distinguishes authority-confirmed closures, partial access, reopened roads, and unverified citizen reports.',
          'प्रशासन-पुष्ट अवरोध, आंशिक मार्ग, पुनः खुली सड़कों और असत्यापित नागरिक रिपोर्टों को स्पष्ट रूप से अलग दिखाता है।'
        )}
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#DCE6EE] dark:border-[#234B6E]">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: `${tr('All', 'सभी')} (${counts.all})` },
                  { id: 'active_blocked', label: `${tr('Active Blockages', 'सक्रिय अवरोध')} (${counts.activeBlocked})` },
                  { id: 'partial', label: `${tr('Partially Open', 'आंशिक खुला')} (${counts.partial})` },
                  { id: 'cleared', label: `${tr('Cleared', 'साफ़')} (${counts.cleared})` },
                  { id: 'reported_unverified', label: `${tr('Unverified', 'असत्यापित')} (${counts.unverified})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterTab(tab.id)}
                  className={`px-2.5 py-1 rounded-lg border text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                    filterTab === tab.id
                      ? 'suraksha-gradient-pill border-transparent'
                      : 'bg-[#F4F7FA] dark:bg-[#0D2134] text-slate-600 dark:text-slate-300 border-[#DCE6EE] dark:border-[#234B6E]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                setListOpen(false);
                openReportDrawer();
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg suraksha-gradient-pill text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{tr('Report Disruption', 'बाधा रिपोर्ट करें')}</span>
            </button>
          </div>

          <div className="space-y-3">
            {filteredRoads.length === 0 ? (
              <div className="rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA]/60 dark:bg-[#0D2134]/60 p-5 text-center space-y-2">
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {isHi ? (
                    <>
                      इस फ़िल्टर के लिए <strong>{incident.districtName}</strong> के पास कोई सड़क रिपोर्ट दर्ज नहीं है।
                    </>
                  ) : (
                    <>
                      No road reports recorded near <strong>{incident.districtName}</strong> for this filter.
                    </>
                  )}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setListOpen(false);
                    openReportDrawer();
                  }}
                  className="text-xs font-semibold text-[#0B8793] hover:underline cursor-pointer"
                >
                  {tr('Submit a road condition report →', 'सड़क स्थिति रिपोर्ट सबमिट करें →')}
                </button>
              </div>
            ) : (
              filteredRoads.map((d) => {
                const style = getCitizenRoadStyle(d, language);
                const hasAlt = hasVerifiedAlternateRoute(d);
                const hasCoords = d.pathCoords && d.pathCoords.length > 0;
                const isSelected = selectedRoadId === d.id;
                return (
                  <div
                    key={d.id}
                    className={`rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
                      isSelected
                        ? 'bg-[#E8F4FA]/70 dark:bg-[#173B57]/60 border-[#0B8793]'
                        : 'bg-white dark:bg-[#0D2134]'
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: style.dotColor }}
                        />
                        <span className="text-sm font-bold text-[#102A43] dark:text-white">
                          {d.roadName}
                        </span>
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md border text-xs font-semibold whitespace-nowrap ${style.badgeClass}`}
                        >
                          {style.label}
                        </span>
                        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                          {style.verificationLabel}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600 dark:text-slate-300">
                        <span>{d.segmentLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {d.districtName}, {d.stateName}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-[#102A43] dark:text-slate-200">
                          {translateRoadObstruction(language, d.obstructionType)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums text-slate-500 dark:text-slate-400">
                          {tr('Updated', 'अपडेट')} {formatRelativeAge(d.updatedAt, language)}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {hasAlt ? (
                          <span className="font-semibold text-[#1F7D5C] dark:text-[#3FC093]">
                            {tr('Verified safe alternative route:', 'सत्यापित वैकल्पिक मार्ग:')}{' '}
                            {d.alternateRouteLabel}
                          </span>
                        ) : (
                          <span>
                            {tr('Route verification unavailable', 'वैकल्पिक मार्ग सत्यापन उपलब्ध नहीं है')}
                          </span>
                        )}
                        {d.notes ? ` · ${d.notes}` : ''}
                      </div>
                    </div>

                    {hasCoords && (
                      <button
                        type="button"
                        onClick={() => {
                          onSelectRoadOnMap(d.id);
                          setListOpen(false);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#102A43] hover:border-[#0B8793] text-xs font-semibold text-[#102A43] dark:text-white whitespace-nowrap self-start sm:self-center shrink-0 cursor-pointer"
                      >
                        <MapPin className="w-3.5 h-3.5 text-[#0B8793]" />
                        <span>{tr('Focus on Map', 'मैप पर देखें')}</span>
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </CenteredModal>

      {/* Centred Modal for Report Road Disruption */}
      <CenteredModal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        busy={submitting}
        maxWidthClass="max-w-2xl"
        icon={<RouteIcon className="w-5 h-5" />}
        title={tr('Report Road Disruption', 'सड़क अवरोध रिपोर्ट करें')}
        subtitle={
          isHi ? (
            <>
              नागरिक रिपोर्ट <strong>सूचित — असत्यापित</strong> के रूप में दर्ज होती है जब तक स्थानीय टीम इसकी पुष्टि न करे।
            </>
          ) : (
            <>
              Submissions are clearly tagged <strong>Reported — Unverified</strong> until confirmed by local responders.
            </>
          )
        }
      >
              <form onSubmit={handleSubmitReport} className="space-y-5">
                {/* 1. Location Section */}
                <fieldset className="space-y-3.5">
                  <legend className="text-xs font-bold uppercase tracking-wider text-[#087E8B] dark:text-[#12A6A0]">
                    {tr('1. Location', '1. स्थान विवरण')}
                  </legend>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-[#102A43] dark:text-slate-200 mb-1">
                        {tr('State *', 'राज्य *')}
                      </label>
                      <select
                        value={stateName}
                        onChange={(e) => {
                          setStateName(e.target.value);
                          setDistrictName('');
                        }}
                        required
                        className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm text-[#102A43] dark:text-white"
                      >
                        {ALL_INDIAN_STATES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#102A43] dark:text-slate-200 mb-1">
                        {tr('District *', 'जिला *')}
                      </label>
                      {districtOptions.length > 0 ? (
                        <select
                          value={districtOptions.includes(districtName) ? districtName : '__custom__'}
                          onChange={(e) => {
                            if (e.target.value === '__custom__') setDistrictName('');
                            else setDistrictName(e.target.value);
                          }}
                          className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm text-[#102A43] dark:text-white"
                        >
                          {districtOptions.map((d) => (
                            <option key={d} value={d}>
                              {d}
                            </option>
                          ))}
                          <option value="__custom__">{tr('Other District (enter manually)', 'अन्य जिला (स्वयं लिखें)')}</option>
                        </select>
                      ) : null}
                      {(!districtOptions.length || !districtOptions.includes(districtName)) && (
                        <input
                          type="text"
                          required
                          value={districtName}
                          onChange={(e) => setDistrictName(e.target.value)}
                          placeholder={tr('Enter district name', 'जिले का नाम दर्ज करें')}
                          className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm text-[#102A43] dark:text-white mt-2"
                        />
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#102A43] dark:text-slate-200 mb-1">
                      {tr('Road / Highway Name *', 'सड़क / राजमार्ग का नाम *')}
                    </label>
                    <input
                      type="text"
                      required
                      value={roadName}
                      onChange={(e) => setRoadName(e.target.value)}
                      placeholder={tr('e.g. NH-7 Badrinath Highway, Gandhi Chowk Underpass', 'जैसे NH-7 बद्रीनाथ राजमार्ग, गांधी चौक अंडरपास')}
                      className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm text-[#102A43] dark:text-white"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-[#102A43] dark:text-slate-200 mb-1">
                        {tr('Start Location', 'प्रारंभिक स्थान')}
                      </label>
                      <input
                        type="text"
                        value={fromLocation}
                        onChange={(e) => setFromLocation(e.target.value)}
                        placeholder={tr('e.g. Joshimath Market', 'जैसे जोशीमठ बाज़ार')}
                        className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm text-[#102A43] dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#102A43] dark:text-slate-200 mb-1">
                        {tr('End Location', 'अंतिम स्थान')}
                      </label>
                      <input
                        type="text"
                        value={toLocation}
                        onChange={(e) => setToLocation(e.target.value)}
                        placeholder={tr('e.g. Pipalkoti Bridge', 'जैसे पीपलकोटी पुल')}
                        className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm text-[#102A43] dark:text-white"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-[#102A43] dark:text-slate-200">
                        {tr('GPS Coordinates (India) *', 'GPS निर्देशांक (भारत) *')}
                      </label>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={handleUseGpsCoords}
                          disabled={locatingGps}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#087E8B] text-xs font-semibold text-[#087E8B] dark:text-[#12A6A0] hover:bg-[#087E8B]/10"
                        >
                          <LocateFixed className="w-3.5 h-3.5" />
                          <span>{locatingGps ? tr('Detecting...', 'खोज रहे हैं...') : tr('Use Current GPS', 'वर्तमान GPS उपयोग करें')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setLatStr(incident.lat.toFixed(5));
                            setLngStr(incident.lng.toFixed(5));
                          }}
                          className="px-3 py-1.5 rounded-lg border border-[#DCE6EE] dark:border-[#234B6E] text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-[#102A43]"
                        >
                          {tr('Use Selected Area Center', 'चयनित क्षेत्र केंद्र उपयोग करें')}
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3.5">
                      <input
                        type="text"
                        required
                        value={latStr}
                        onChange={(e) => setLatStr(e.target.value)}
                        aria-label={tr('Latitude', 'अक्षांश')}
                        placeholder={tr('Latitude', 'अक्षांश')}
                        className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm font-mono tabular-nums text-[#102A43] dark:text-white"
                      />
                      <input
                        type="text"
                        required
                        value={lngStr}
                        onChange={(e) => setLngStr(e.target.value)}
                        aria-label={tr('Longitude', 'देशांतर')}
                        placeholder={tr('Longitude', 'देशांतर')}
                        className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm font-mono tabular-nums text-[#102A43] dark:text-white"
                      />
                    </div>
                  </div>
                </fieldset>

                {/* 2. Disruption Details Section */}
                <fieldset className="space-y-3.5 pt-4 border-t border-[#DCE6EE] dark:border-[#234B6E]">
                  <legend className="text-xs font-bold uppercase tracking-wider text-[#087E8B] dark:text-[#12A6A0]">
                    {tr('2. Disruption Details', '2. अवरोध विवरण')}
                  </legend>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-[#102A43] dark:text-slate-200 mb-1">
                        {tr('Type *', 'प्रकार *')}
                      </label>
                      <select
                        value={disruptionType}
                        onChange={(e) => setDisruptionType(e.target.value as UiDisruptionType)}
                        className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm text-[#102A43] dark:text-white"
                      >
                        {UI_DISRUPTION_TYPES.map((t) => (
                          <option key={t.ui} value={t.ui}>
                            {isHi ? t.labelHi : t.ui}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#102A43] dark:text-slate-200 mb-1">
                        {tr('Severity *', 'गंभीरता *')}
                      </label>
                      <select
                        value={uiSeverity}
                        onChange={(e) => setUiSeverity(e.target.value as UiSeverity)}
                        className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm text-[#102A43] dark:text-white"
                      >
                        <option value="Low">{tr('Low', 'कम')}</option>
                        <option value="Moderate">{tr('Moderate', 'मध्यम')}</option>
                        <option value="High">{tr('High', 'उच्च')}</option>
                        <option value="Critical">{tr('Critical', 'अति गंभीर')}</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#102A43] dark:text-slate-200 mb-1">
                        {tr('Status *', 'स्थिति *')}
                      </label>
                      <select
                        value={uiStatus}
                        onChange={(e) => setUiStatus(e.target.value as UiStatus)}
                        className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm text-[#102A43] dark:text-white"
                      >
                        <option value="Blocked">{tr('Blocked', 'अवरुद्ध')}</option>
                        <option value="Partially Open">{tr('Partially Open', 'आंशिक खुला')}</option>
                        <option value="Cleared">{tr('Cleared', 'साफ़ / खुला')}</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#102A43] dark:text-slate-200 mb-1">
                      {tr('Description *', 'विवरण *')}
                    </label>
                    <textarea
                      rows={3}
                      required
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder={tr(
                        'Describe water depth, landslide debris, damaged span, or safe vehicle clearance...',
                        'जलभराव स्तर, भूस्खलन मलबा, क्षतिग्रस्त हिस्सा या वाहन निकलने की स्थिति लिखें...'
                      )}
                      className="w-full p-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm text-[#102A43] dark:text-white"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <label className="inline-flex items-center gap-2 h-10 px-4 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] hover:border-[#087E8B] text-xs font-semibold text-[#102A43] dark:text-white cursor-pointer">
                      <Camera className="w-4 h-4 text-[#087E8B]" />
                      <span>
                        {photoDataUrl
                          ? tr('Change Scene Photo', 'फ़ोटो बदलें')
                          : tr('Attach Scene Photo (Optional)', 'घटनास्थल फ़ोटो जोड़ें (वैकल्पिक)')}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => void handlePhotoChange(e)}
                        className="sr-only"
                      />
                    </label>
                    {photoDataUrl && (
                      <div className="flex items-center gap-2">
                        <img
                          src={photoDataUrl}
                          alt={tr('Road disruption attachment', 'सड़क अवरोध संलग्न फ़ोटो')}
                          className="w-10 h-10 rounded-lg object-cover border border-[#DCE6EE]"
                        />
                        <button
                          type="button"
                          onClick={() => setPhotoDataUrl(null)}
                          className="text-xs font-semibold text-[#D94B4B] hover:underline"
                        >
                          {tr('Remove', 'हटाएँ')}
                        </button>
                      </div>
                    )}
                  </div>
                </fieldset>

                {/* 3. Report Information Section */}
                <fieldset className="space-y-3.5 pt-4 border-t border-[#DCE6EE] dark:border-[#234B6E]">
                  <legend className="text-xs font-bold uppercase tracking-wider text-[#087E8B] dark:text-[#12A6A0]">
                    {tr('3. Report Information', '3. रिपोर्ट जानकारी')}
                  </legend>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-[#102A43] dark:text-slate-200 mb-1">
                        {tr('Reporter Contact (Optional)', 'संपर्क सूत्र (वैकल्पिक)')}
                      </label>
                      <input
                        type="text"
                        value={reporterContact}
                        onChange={(e) => setReporterContact(e.target.value)}
                        placeholder={tr('Phone or name for responder follow-up', 'संपर्क फ़ोन या नाम')}
                        className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm text-[#102A43] dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#102A43] dark:text-slate-200 mb-1">
                        {tr('Observation Time *', 'देखने का समय *')}
                      </label>
                      <input
                        type="datetime-local"
                        required
                        value={observedAt}
                        onChange={(e) => setObservedAt(e.target.value)}
                        className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm text-[#102A43] dark:text-white tabular-nums"
                      />
                    </div>
                  </div>
                </fieldset>

                <div className="flex items-start gap-2 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] p-3 text-xs text-slate-600 dark:text-slate-300">
                  <AlertTriangle className="w-4 h-4 text-[#F28C38] shrink-0 mt-0.5" />
                  <span>
                    {isHi ? (
                      <>
                        नागरिक रिपोर्ट तुरंत <strong>सूचित — असत्यापित</strong> के रूप में दिखती हैं और प्रशासन द्वारा पुष्ट अवरोधों से अलग रहती हैं।
                      </>
                    ) : (
                      <>
                        Citizen submissions are published immediately as <strong>Reported — Unverified</strong> and remain distinct from authority-confirmed road closures.
                      </>
                    )}
                  </span>
                </div>

                {formError && (
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#B91C1C]">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>{formError}</span>
                  </div>
                )}

                <div className="flex justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setReportOpen(false)}
                    className="h-11 px-4 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] text-sm font-semibold text-[#102A43] dark:text-white"
                  >
                    {tr('Cancel', 'रद्द करें')}
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="h-11 px-6 rounded-xl bg-[#087E8B] hover:bg-[#066974] disabled:opacity-60 text-white text-sm font-bold"
                  >
                    {submitting ? tr('Submitting...', 'सबमिट हो रहा है...') : tr('Submit Report', 'रिपोर्ट सबमिट करें')}
                  </button>
                </div>
              </form>
      </CenteredModal>
    </section>
  );
};
