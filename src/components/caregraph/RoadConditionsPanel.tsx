import React, { useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Clock,
  FlaskConical,
  Navigation,
  Plus,
  Route,
  ShieldAlert,
  X,
} from 'lucide-react';
import { ALL_INDIAN_STATES } from '../../data/indianStatesDistricts';
import { createRoadDisruption } from '../../services/surakshaApi';
import type {
  IncidentContext,
  RoadDisruption,
  RoadDisruptionSeverity,
  RoadObstructionType,
} from '../../types/suraksha';
import { CenteredModal } from '../ui/CenteredModal';
import { formatTimestamp } from '../ui/EvidenceBadge';
import { useLanguage } from '../../i18n/LanguageContext';
import { translateRoadObstruction } from '../../i18n/translations';

interface RoadConditionsPanelProps {
  roadDisruptions: RoadDisruption[];
  activeIncident: IncidentContext | null;
  selectedRoadId: string | null;
  onSelectRoad: (road: RoadDisruption) => void;
  onCreated: () => Promise<void>;
  autoExpandSignal?: number;
}

const OBSTRUCTION_TYPES: RoadObstructionType[] = [
  'Landslide / debris',
  'Flooding / waterlogging',
  'Bridge / culvert washout',
  'Structural collapse',
  'Traffic / fallen powerline',
  'Other',
];

function getRoadSeverity(road: RoadDisruption): RoadDisruptionSeverity {
  if (road.severity === 'blocked' || road.severity === 'partial' || road.severity === 'caution') {
    return road.severity;
  }
  if (road.verificationStatus === 'Partially disrupted') return 'partial';
  if (
    road.verificationStatus === 'Under verification' ||
    road.verificationStatus === 'Unknown' ||
    road.verificationStatus === 'Reported — awaiting verification'
  ) {
    return 'caution';
  }
  return 'blocked';
}

function getRoadStatusDisplay(
  road: RoadDisruption,
  tr: (en: string, hi: string) => string
): {
  label: string;
  toneClass: string;
} {
  if (road.verificationStatus === 'Reopened') {
    return {
      label: tr('Cleared', 'साफ़ / पुनः खुला'),
      toneClass: 'bg-slate-500/12 text-slate-700 dark:text-slate-300 border-slate-400/35',
    };
  }
  if (road.isSimulated || road.incidentId?.startsWith('TRN-')) {
    return {
      label: tr('Simulated', 'अभ्यास डेटा'),
      toneClass: 'bg-[#F28C38]/12 text-[#C26518] dark:text-[#FDBA74] border-[#F28C38]/35',
    };
  }
  if (road.verificationStatus === 'Confirmed blocked') {
    return {
      label: tr('Active', 'सक्रिय'),
      toneClass: 'bg-[#D94B4B]/12 text-[#B91C1C] dark:text-[#FCA5A5] border-[#D94B4B]/30',
    };
  }
  if (road.verificationStatus === 'Partially disrupted') {
    return {
      label: tr('Active (Partial)', 'सक्रिय (आंशिक)'),
      toneClass: 'bg-[#F28C38]/12 text-[#C26518] dark:text-[#FDBA74] border-[#F28C38]/35',
    };
  }
  return {
    label: tr('Reported — awaiting verification', 'सूचित — सत्यापन शेष'),
    toneClass: 'bg-amber-500/12 text-amber-800 dark:text-amber-300 border-amber-500/30',
  };
}

const SEVERITY_META: Record<
  RoadDisruptionSeverity,
  { labelEn: string; labelHi: string; dotClass: string; textClass: string; borderClass: string }
> = {
  blocked: {
    labelEn: 'Fully Blocked',
    labelHi: 'पूरी तरह अवरुद्ध',
    dotClass: 'bg-[#D94B4B]',
    textClass: 'text-[#B91C1C] dark:text-[#FCA5A5]',
    borderClass: 'border-[#D94B4B]/35',
  },
  partial: {
    labelEn: 'Partial Disruption',
    labelHi: 'आंशिक बाधा',
    dotClass: 'bg-[#F28C38]',
    textClass: 'text-[#C26518] dark:text-[#FDBA74]',
    borderClass: 'border-[#F28C38]/35',
  },
  caution: {
    labelEn: 'Caution / Unverified',
    labelHi: 'सावधानी / असत्यापित',
    dotClass: 'bg-[#EAB308]',
    textClass: 'text-[#A16207] dark:text-[#FDE047]',
    borderClass: 'border-[#EAB308]/35',
  },
};

export const RoadConditionsPanel: React.FC<RoadConditionsPanelProps> = ({
  roadDisruptions,
  activeIncident,
  selectedRoadId,
  onSelectRoad,
  onCreated,
  autoExpandSignal = 0,
}) => {
  const { language, tr } = useLanguage();
  const [severityFilter, setSeverityFilter] = useState<'all' | RoadDisruptionSeverity>('all');
  const [collapsed, setCollapsed] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);

  // Report Road Disruption form state
  const [roadName, setRoadName] = useState('');
  const [districtName, setDistrictName] = useState(activeIncident?.districtName || 'Chamoli');
  const [stateName, setStateName] = useState(activeIncident?.stateName || 'Uttarakhand');
  const [fromLocation, setFromLocation] = useState('');
  const [toLocation, setToLocation] = useState('');
  const [obstructionType, setObstructionType] = useState<RoadObstructionType>('Flooding / waterlogging');
  const [severity, setSeverity] = useState<RoadDisruptionSeverity>('blocked');
  const [latInput, setLatInput] = useState(activeIncident ? activeIncident.lat.toFixed(4) : '30.4090');
  const [lngInput, setLngInput] = useState(activeIncident ? activeIncident.lng.toFixed(4) : '79.3210');
  const [notes, setNotes] = useState('');
  const [evidenceUrl, setEvidenceUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  React.useEffect(() => {
    if (autoExpandSignal > 0) setCollapsed(false);
  }, [autoExpandSignal]);

  React.useEffect(() => {
    if (activeIncident) {
      setDistrictName(activeIncident.districtName);
      setStateName(activeIncident.stateName);
      setLatInput(activeIncident.lat.toFixed(4));
      setLngInput(activeIncident.lng.toFixed(4));
    }
  }, [activeIncident?.id]);

  const activeRoads = useMemo(
    () => roadDisruptions.filter((r) => r.verificationStatus !== 'Reopened'),
    [roadDisruptions]
  );

  const summary = useMemo(() => {
    let blocked = 0;
    let partial = 0;
    let caution = 0;
    let latestMs = 0;
    let latestIso: string | null = null;

    for (const r of activeRoads) {
      const sev = getRoadSeverity(r);
      if (sev === 'blocked') blocked += 1;
      else if (sev === 'partial') partial += 1;
      else caution += 1;

      const ms = Date.parse(r.updatedAt || r.reportedAt);
      if (!Number.isNaN(ms) && ms > latestMs) {
        latestMs = ms;
        latestIso = r.updatedAt || r.reportedAt;
      }
    }

    return {
      total: activeRoads.length,
      blocked,
      partial,
      caution,
      lastUpdated: latestIso,
    };
  }, [activeRoads]);

  const visibleRoads = useMemo(() => {
    if (severityFilter === 'all') return roadDisruptions;
    return roadDisruptions.filter((r) => getRoadSeverity(r) === severityFilter);
  }, [roadDisruptions, severityFilter]);

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roadName.trim() || !districtName.trim()) {
      setFormError(tr('Road name and district are required.', 'सड़क का नाम और जिला आवश्यक है।'));
      return;
    }
    const lat = Number(latInput);
    const lng = Number(lngInput);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < 6 || lat > 38.5 || lng < 68 || lng > 98.5) {
      setFormError(tr('Enter valid Indian latitude (6–38.5) and longitude (68–98.5).', 'मान्य भारतीय अक्षांश (6–38.5) और देशांतर (68–98.5) दर्ज करें।'));
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      const segmentLabel =
        fromLocation.trim() && toLocation.trim()
          ? `${fromLocation.trim()} – ${toLocation.trim()}`
          : roadName.trim();

      const res = await createRoadDisruption({
        incidentId: activeIncident?.id ?? null,
        roadName: roadName.trim(),
        segmentLabel,
        fromLocation: fromLocation.trim() || undefined,
        toLocation: toLocation.trim() || undefined,
        districtName: districtName.trim(),
        stateName: stateName.trim(),
        obstructionType,
        severity,
        pathCoords: [
          { lat, lng },
          { lat: Math.round((lat + 0.012) * 100000) / 100000, lng: Math.round((lng + 0.015) * 100000) / 100000 },
        ],
        verificationStatus: 'Reported — awaiting verification',
        notes: notes.trim() || 'Reported via SURAKSHA CareGraph Road Conditions desk.',
        evidenceUrl: evidenceUrl.trim() || null,
      });
      setRoadName('');
      setFromLocation('');
      setToLocation('');
      setNotes('');
      setEvidenceUrl('');
      setModalOpen(false);
      await onCreated();
      onSelectRoad(res.disruption);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : tr('Unable to submit road disruption report.', 'सड़क बाधा रिपोर्ट सबमिट नहीं हो सकी।'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      aria-label={tr('Road Conditions and Blocked Routes', 'सड़क स्थिति और अवरुद्ध मार्ग')}
      className="rounded-2xl bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E] shadow-xs overflow-hidden"
    >
      {/* Header */}
      <div className="px-4 py-3 bg-[#F8FAFC] dark:bg-[#0D2134] border-b border-[#DCE6EE] dark:border-[#234B6E] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#D94B4B]/10 text-[#D94B4B] flex items-center justify-center shrink-0">
            <Route className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-sm sm:text-[15px] font-bold text-[#102A43] dark:text-white truncate">
                {tr('Road Conditions & Blocked Routes', 'सड़क स्थिति एवं अवरुद्ध मार्ग')}
              </h2>
              {activeIncident?.isTraining && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F28C38] text-white text-xs font-bold uppercase tracking-wide">
                  <FlaskConical className="w-3 h-3" />
                  {tr('DEMO / SIMULATED', 'डेमो / सिम्युलेटेड')}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {summary.lastUpdated
                ? `${tr('Last updated', 'अंतिम अपडेट')} ${formatTimestamp(summary.lastUpdated, language)}`
                : activeIncident
                  ? `${tr('Monitoring', 'निगरानी:')} ${activeIncident.districtName}, ${activeIncident.stateName}`
                  : tr('Click a road disruption to focus its corridor and alternate route on the map', 'मानचित्र पर मार्ग और वैकल्पिक रास्ता देखने के लिए किसी बाधा पर क्लिक करें')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#087E8B] hover:bg-[#066974] text-white text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{tr('Report Road Disruption', 'सड़क बाधा रिपोर्ट करें')}</span>
          </button>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="px-2.5 py-1.5 rounded-lg border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-xs font-semibold text-slate-600 dark:text-slate-300 hover:border-[#087E8B]"
          >
            {collapsed ? tr('Expand', 'विस्तार करें') : tr('Compact', 'संक्षिप्त')}
          </button>
        </div>
      </div>

      {/* Summary Indicators Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#DCE6EE]/80 dark:divide-[#234B6E] border-b border-[#DCE6EE] dark:border-[#234B6E] text-xs">
        <button
          type="button"
          onClick={() => setSeverityFilter('all')}
          className={`px-3.5 py-2.5 text-left transition-colors ${
            severityFilter === 'all' ? 'bg-[#F4F7FA] dark:bg-[#0D2134]/70' : 'hover:bg-[#F8FAFC] dark:hover:bg-[#0D2134]/40'
          }`}
        >
          <div className="text-xs text-slate-500 dark:text-slate-400">{tr('Reported Roadblocks', 'रिपोर्ट किए गए अवरोध')}</div>
          <div className="text-base font-bold text-[#102A43] dark:text-white tabular-nums mt-0.5">
            {summary.total.toLocaleString(language === 'hi' ? 'hi-IN' : 'en-IN')}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setSeverityFilter('blocked')}
          className={`px-3.5 py-2.5 text-left transition-colors ${
            severityFilter === 'blocked' ? 'bg-[#D94B4B]/8' : 'hover:bg-[#F8FAFC] dark:hover:bg-[#0D2134]/40'
          }`}
        >
          <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#D94B4B]" />
            <span>{tr('Fully Blocked', 'पूरी तरह अवरुद्ध')}</span>
          </div>
          <div className="text-base font-bold text-[#B91C1C] dark:text-[#FCA5A5] tabular-nums mt-0.5">
            {summary.blocked.toLocaleString(language === 'hi' ? 'hi-IN' : 'en-IN')}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setSeverityFilter('partial')}
          className={`px-3.5 py-2.5 text-left transition-colors ${
            severityFilter === 'partial' ? 'bg-[#F28C38]/8' : 'hover:bg-[#F8FAFC] dark:hover:bg-[#0D2134]/40'
          }`}
        >
          <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#F28C38]" />
            <span>{tr('Partial Disruption', 'आंशिक बाधा')}</span>
          </div>
          <div className="text-base font-bold text-[#C26518] dark:text-[#FDBA74] tabular-nums mt-0.5">
            {summary.partial.toLocaleString(language === 'hi' ? 'hi-IN' : 'en-IN')}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setSeverityFilter('caution')}
          className={`px-3.5 py-2.5 text-left transition-colors ${
            severityFilter === 'caution' ? 'bg-[#CA8A04]/10' : 'hover:bg-[#F8FAFC] dark:hover:bg-[#0D2134]/40'
          }`}
        >
          <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#EAB308]" />
            <span>{tr('Caution Routes', 'सावधानी मार्ग')}</span>
          </div>
          <div className="text-base font-bold text-[#A16207] dark:text-[#FDE047] tabular-nums mt-0.5">
            {summary.caution.toLocaleString(language === 'hi' ? 'hi-IN' : 'en-IN')}
          </div>
        </button>
      </div>

      {/* Roadblock Entries */}
      {!collapsed && (
        <div className="p-3.5 space-y-2.5 max-h-[340px] overflow-y-auto">
          {visibleRoads.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#DCE6EE] dark:border-[#234B6E] bg-[#F8FAFC] dark:bg-[#0D2134]/60 p-4 text-center space-y-2">
              <div className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-slate-200/70 dark:bg-[#173B57] text-slate-500 dark:text-slate-300">
                <ShieldAlert className="w-4 h-4" />
              </div>
              <div className="text-xs font-bold text-[#102A43] dark:text-white">
                {tr('No verified road disruption feed connected', 'कोई सत्यापित सड़क बाधा फ़ीड उपलब्ध नहीं है')}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                {tr(
                  'SURAKSHA displays only source-reported or citizen-submitted disruptions. No live highway closure feed is connected right now.',
                  'SURAKSHA केवल स्रोत-रिपोर्ट या नागरिक-सबमिट सड़क बाधाएँ दिखाता है। अभी कोई लाइव राजमार्ग बंद फ़ीड जुड़ा नहीं है।'
                )}
              </p>
              <button
                type="button"
                onClick={() => setModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#087E8B] text-[#087E8B] dark:text-[#12A6A0] hover:bg-[#087E8B]/10 text-xs font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{tr('Report Road Disruption', 'सड़क बाधा रिपोर्ट करें')}</span>
              </button>
            </div>
          ) : (
            visibleRoads.map((road) => {
              const sev = getRoadSeverity(road);
              const sevMeta = SEVERITY_META[sev];
              const statusMeta = getRoadStatusDisplay(road, tr);
              const isSelected = selectedRoadId === road.id;
              const fromTo =
                road.fromLocation && road.toLocation
                  ? `${road.fromLocation} → ${road.toLocation}`
                  : road.segmentLabel;

              return (
                <article
                  key={road.id}
                  onClick={() => onSelectRoad(road)}
                  className={`rounded-xl border p-3 cursor-pointer transition-colors space-y-2 ${
                    isSelected
                      ? 'border-[#087E8B] ring-2 ring-[#087E8B]/20 bg-[#F8FAFC] dark:bg-[#0D2134]'
                      : `${sevMeta.borderClass} bg-white dark:bg-[#0D2134]/70 hover:border-[#087E8B]/70`
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${sevMeta.dotClass}`} />
                        <h3 className="text-[13px] font-bold text-[#102A43] dark:text-white truncate">
                          {road.roadName}
                        </h3>
                        {(road.isSimulated || road.incidentId?.startsWith('TRN-')) && (
                          <span className="px-1.5 py-0.5 rounded bg-[#F28C38]/15 text-[#C26518] dark:text-[#FDBA74] text-xs font-bold uppercase">
                            {tr('DEMO / SIMULATED', 'डेमो')}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                        {road.districtName}{road.stateName ? `, ${road.stateName}` : ''} · {fromTo}
                      </div>
                    </div>

                    <span
                      className={`px-2 py-0.5 rounded-md border text-xs font-semibold whitespace-nowrap shrink-0 ${statusMeta.toneClass}`}
                    >
                      {statusMeta.label}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                    <span className={`font-semibold ${sevMeta.textClass}`}>
                      {language === 'hi' ? sevMeta.labelHi : sevMeta.labelEn}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{translateRoadObstruction(language, road.obstructionType)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Clock className="w-3 h-3" />
                      {formatTimestamp(road.reportedAt, language)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="truncate max-w-[240px]" title={road.sourceName}>
                      {tr('Source:', 'स्रोत:')} {road.sourceName}
                    </span>
                  </div>

                  {road.notes && (
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-snug">
                      {road.notes}
                    </p>
                  )}

                  {road.alternateRouteLabel && (
                    <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#DCE6EE]/70 dark:border-[#234B6E] text-xs">
                      <span className="inline-flex items-center gap-1.5 text-[#1F7D5C] dark:text-[#3FC093] font-medium min-w-0">
                        <Navigation className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{tr('Alternate:', 'वैकल्पिक मार्ग:')} {road.alternateRouteLabel}</span>
                      </span>
                      <span className="text-xs font-semibold text-[#087E8B] dark:text-[#12A6A0] shrink-0">
                        {tr('Focus on Map →', 'मानचित्र पर देखें →')}
                      </span>
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      )}

      {/* Report Road Disruption Modal */}
      <CenteredModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        busy={submitting}
        maxWidthClass="max-w-lg"
        icon={<Route className="w-5 h-5" />}
        title={tr('Report Road Disruption', 'सड़क बाधा रिपोर्ट करें')}
        subtitle={tr(
          'Submissions are saved as "Reported — awaiting verification" until reviewed.',
          'समीक्षा होने तक प्रविष्टियाँ "सूचित — सत्यापन शेष" के रूप में सहेजी जाती हैं।'
        )}
      >
        <form onSubmit={handleReportSubmit} className="space-y-3 text-xs">
              {formError && (
                <div className="p-2.5 rounded-lg bg-[#D94B4B]/10 border border-[#D94B4B]/30 text-[#B91C1C] dark:text-[#FCA5A5] font-medium flex items-center gap-2">
                  <AlertOctagon className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    {tr('Road / Highway Name *', 'सड़क / राजमार्ग का नाम *')}
                  </label>
                  <input
                    type="text"
                    required
                    value={roadName}
                    onChange={(e) => setRoadName(e.target.value)}
                    placeholder={tr('e.g. NH-7 Badrinath Highway near Pipalkoti', 'उदा. पीपलकोटी के पास NH-7 बद्रीनाथ राजमार्ग')}
                    className="w-full h-9 px-3 rounded-lg border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134]"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    {tr('State / UT', 'राज्य / केंद्र शासित प्रदेश')}
                  </label>
                  <select
                    value={stateName}
                    onChange={(e) => setStateName(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134]"
                  >
                    {ALL_INDIAN_STATES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    {tr('District *', 'जिला *')}
                  </label>
                  <input
                    type="text"
                    required
                    value={districtName}
                    onChange={(e) => setDistrictName(e.target.value)}
                    placeholder={tr('e.g. Chamoli', 'उदा. चमोली')}
                    className="w-full h-9 px-3 rounded-lg border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134]"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    {tr('From Location', 'कहाँ से')}
                  </label>
                  <input
                    type="text"
                    value={fromLocation}
                    onChange={(e) => setFromLocation(e.target.value)}
                    placeholder={tr('Start point / landmark', 'प्रारंभ बिंदु / लैंडमार्क')}
                    className="w-full h-9 px-3 rounded-lg border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134]"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    {tr('To Location', 'कहाँ तक')}
                  </label>
                  <input
                    type="text"
                    value={toLocation}
                    onChange={(e) => setToLocation(e.target.value)}
                    placeholder={tr('End point / bridge', 'अंतिम बिंदु / पुल')}
                    className="w-full h-9 px-3 rounded-lg border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134]"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    {tr('Obstruction Type', 'बाधा का प्रकार')}
                  </label>
                  <select
                    value={obstructionType}
                    onChange={(e) => setObstructionType(e.target.value as RoadObstructionType)}
                    className="w-full h-9 px-2.5 rounded-lg border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134]"
                  >
                    {OBSTRUCTION_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {translateRoadObstruction(language, t)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    {tr('Reported Severity', 'सूचित गंभीरता')}
                  </label>
                  <select
                    value={severity}
                    onChange={(e) => setSeverity(e.target.value as RoadDisruptionSeverity)}
                    className="w-full h-9 px-2.5 rounded-lg border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134]"
                  >
                    <option value="blocked">{tr('Fully Blocked (Red)', 'पूरी तरह अवरुद्ध (लाल)')}</option>
                    <option value="partial">{tr('Partial Disruption (Orange)', 'आंशिक बाधा (नारंगी)')}</option>
                    <option value="caution">{tr('Caution / Restricted (Yellow)', 'सावधानी / सीमित (पीला)')}</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    {tr('Latitude', 'अक्षांश (Latitude)')}
                  </label>
                  <input
                    type="number"
                    step="0.0001"
                    required
                    value={latInput}
                    onChange={(e) => setLatInput(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] tabular-nums"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    {tr('Longitude', 'देशांतर (Longitude)')}
                  </label>
                  <input
                    type="number"
                    step="0.0001"
                    required
                    value={lngInput}
                    onChange={(e) => setLngInput(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] tabular-nums"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    {tr('Condition Details', 'स्थिति का विवरण')}
                  </label>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder={tr('Describe water level, landslide debris, ambulance passability...', 'जल स्तर, भूस्खलन मलबा, एम्बुलेंस मार्ग की स्थिति लिखें...')}
                    className="w-full p-2.5 rounded-lg border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    {tr('Optional Evidence URL / Official Bulletin Link', 'वैकल्पिक साक्ष्य URL / आधिकारिक बुलेटिन लिंक')}
                  </label>
                  <input
                    type="url"
                    value={evidenceUrl}
                    onChange={(e) => setEvidenceUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full h-9 px-3 rounded-lg border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134]"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-[#DCE6EE] dark:border-[#234B6E] flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 text-xs text-amber-700 dark:text-amber-300">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  {tr('Saved as Reported — awaiting verification', 'सूचित — सत्यापन शेष के रूप में सहेजा जाएगा')}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="px-3.5 py-1.5 rounded-lg border border-[#DCE6EE] dark:border-[#234B6E] font-semibold text-slate-600 dark:text-slate-300"
                  >
                    {tr('Cancel', 'रद्द करें')}
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#087E8B] hover:bg-[#066974] text-white font-semibold disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{submitting ? tr('Submitting...', 'सबमिट हो रहा है...') : tr('Submit Report', 'रिपोर्ट सबमिट करें')}</span>
                  </button>
                </div>
              </div>
        </form>
      </CenteredModal>
    </section>
  );
};
