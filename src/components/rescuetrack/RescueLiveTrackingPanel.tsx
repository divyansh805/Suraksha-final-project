import React from 'react';
import {
  Activity,
  Check,
  Clock,
  Crosshair,
  Flag,
  Hourglass,
  MapPin,
  Maximize2,
  Minimize2,
  Navigation,
  ShieldCheck,
  Siren,
  Truck,
} from 'lucide-react';
import { isValidIndiaCoordinate } from '../../data/indianStatesDistricts';
import { useLanguage } from '../../i18n/LanguageContext';
import { translateRescueCategory } from '../../i18n/translations';
import type { IncidentContext, RequestStatus, RescueRequest, RescueUnit, SupportedLanguage } from '../../types/suraksha';
import { formatTimestamp } from '../ui/EvidenceBadge';

export interface RouteTrackingMetrics {
  distanceKm: number;
  durationMins: number | null;
  source: 'google_routes' | 'haversine';
}

interface RescueLiveTrackingPanelProps {
  request: RescueRequest | null;
  assignedUnit: RescueUnit | null;
  activeIncident: IncidentContext | null;
  routeMetrics: RouteTrackingMetrics | null;
  mapExpanded: boolean;
  onToggleExpandMap: () => void;
  onOpenSendRequest?: () => void;
}

function getUnitStatusSummary(
  unit: RescueUnit | null,
  request: RescueRequest | null,
  language: SupportedLanguage
) {
  const isHi = language === 'hi';
  if (request?.status === 'completed') {
    return {
      label: isHi ? 'सहायता पूर्ण' : 'Assistance Completed',
      classes:
        'bg-[#E8F6F0] dark:bg-[#12382B] text-[#1F7D5C] dark:text-[#3FC093] border-[#B6E2D1] dark:border-[#235F4A]',
      dot: 'bg-[#26966F]',
    };
  }
  if (request?.status === 'rejected') {
    return {
      label: isHi ? 'अस्वीकृत / बंद' : 'Closed / Rejected',
      classes:
        'bg-slate-100 dark:bg-[#0D2134] text-slate-600 dark:text-slate-300 border-[#DCE6EE] dark:border-[#234B6E]',
      dot: 'bg-slate-400',
    };
  }
  if (!unit) {
    return {
      label:
        request?.status === 'verified'
          ? isHi
            ? 'अनुरोध प्राप्त · इकाई नियुक्ति जारी'
            : 'Request Received · Assigning Unit'
          : isHi
            ? 'अनुरोध प्राप्त · इकाई प्रतीक्षित'
            : 'Request Received · Awaiting Assignment',
      classes:
        'bg-[#F4F7FA] dark:bg-[#0D2134] text-slate-600 dark:text-slate-300 border-[#DCE6EE] dark:border-[#234B6E]',
      dot: 'bg-slate-400',
    };
  }
  if (unit.status === 'en_route') {
    return {
      label: isHi ? 'इकाई रास्ते में है' : 'En Route',
      classes:
        'bg-[#E8F6F0] dark:bg-[#12382B] text-[#1F7D5C] dark:text-[#3FC093] border-[#B6E2D1] dark:border-[#235F4A]',
      dot: 'bg-[#26966F]',
    };
  }
  if (unit.status === 'on_scene') {
    return {
      label: isHi ? 'इकाई स्थान पर पहुँची' : 'Reached Location',
      classes:
        'bg-[#E8F6F0] dark:bg-[#12382B] text-[#1F7D5C] dark:text-[#3FC093] border-[#B6E2D1] dark:border-[#235F4A]',
      dot: 'bg-[#26966F]',
    };
  }
  if (unit.status === 'dispatched' || unit.status === 'assigned') {
    return {
      label: isHi ? 'इकाई नियुक्त' : 'Unit Assigned',
      classes:
        'bg-[#E7F0F4] dark:bg-[#12334C] text-[#087E8B] dark:text-[#12A6A0] border-[#BBD7E2] dark:border-[#234B6E]',
      dot: 'bg-[#087E8B]',
    };
  }
  if (unit.status === 'completed') {
    return {
      label: isHi ? 'सहायता पूर्ण' : 'Assistance Completed',
      classes:
        'bg-[#E8F6F0] dark:bg-[#12382B] text-[#1F7D5C] dark:text-[#3FC093] border-[#B6E2D1] dark:border-[#235F4A]',
      dot: 'bg-[#26966F]',
    };
  }
  if (unit.status === 'available') {
    return {
      label: isHi ? 'उपलब्ध' : 'Available',
      classes:
        'bg-[#E8F6F0] dark:bg-[#12382B] text-[#1F7D5C] dark:text-[#3FC093] border-[#B6E2D1] dark:border-[#235F4A]',
      dot: 'bg-[#26966F]',
    };
  }
  return {
    label: isHi ? 'ऑफ़लाइन' : 'Offline',
    classes:
      'bg-slate-100 dark:bg-[#0D2134] text-slate-500 border-[#DCE6EE] dark:border-[#234B6E]',
    dot: 'bg-slate-400',
  };
}

interface TrackingStep {
  id: string;
  label: string;
  state: 'completed' | 'active' | 'pending';
  icon: 'received' | 'assigned' | 'en_route' | 'arrived' | 'completed';
}

function buildFiveMilestoneTimeline(
  request: RescueRequest | null,
  language: SupportedLanguage
): TrackingStep[] {
  const status: RequestStatus | null = request?.status ?? null;
  const isHi = language === 'hi';

  const baseSteps: Array<{
    id: string;
    label: string;
    rank: number;
    icon: TrackingStep['icon'];
  }> = [
    { id: 'received', label: isHi ? 'अनुरोध प्राप्त' : 'Request Received', rank: 1, icon: 'received' },
    { id: 'assigned', label: isHi ? 'इकाई नियुक्त' : 'Unit Assigned', rank: 2, icon: 'assigned' },
    { id: 'en_route', label: isHi ? 'रास्ते में' : 'En Route', rank: 3, icon: 'en_route' },
    { id: 'arrived', label: isHi ? 'स्थान पर पहुँची' : 'Reached Location', rank: 4, icon: 'arrived' },
    { id: 'completed', label: isHi ? 'सहायता पूर्ण' : 'Assistance Completed', rank: 5, icon: 'completed' },
  ];

  if (!status || status === 'rejected') {
    return baseSteps.map((s) => ({
      id: s.id,
      label: s.label,
      icon: s.icon,
      state: status === 'rejected' && s.rank === 1 ? 'completed' : 'pending',
    }));
  }

  let currentRank = 1;
  if (status === 'submitted' || status === 'verified') currentRank = 1;
  else if (status === 'unit_assigned' || status === 'dispatched') currentRank = 2;
  else if (status === 'en_route') currentRank = 3;
  else if (status === 'on_scene') currentRank = 4;
  else if (status === 'completed') currentRank = 5;

  return baseSteps.map((s) => ({
    id: s.id,
    label: s.label,
    icon: s.icon,
    state:
      s.rank < currentRank || (status === 'completed' && s.rank === 5)
        ? 'completed'
        : s.rank === currentRank
          ? 'active'
          : 'pending',
  }));
}

const AmbulanceVectorHero: React.FC<{ hasUnit: boolean }> = ({ hasUnit }) => (
  <div className="w-20 h-20 rounded-full bg-[#E7F0F4] dark:bg-[#13334D] border border-[#DCE6EE] dark:border-[#234B6E] flex items-center justify-center shrink-0">
    <svg
      width="62"
      height="46"
      viewBox="0 0 88 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <ellipse cx="44" cy="54" rx="34" ry="4" fill="#CBD5E1" fillOpacity="0.55" />
      <rect x="34" y="10" width="12" height="5" rx="2.5" fill={hasUnit ? '#087E8B' : '#94A3B8'} />
      <rect x="37" y="11.2" width="6" height="2.6" rx="1.2" fill="#D94B4B" />
      <path
        d="M8 20C8 17.2386 10.2386 15 13 15H52.5L65 26H75C77.7614 26 80 28.2386 80 31V44C80 45.6569 78.6569 47 77 47H11C9.34315 47 8 45.6569 8 44V20Z"
        fill="#FFFFFF"
        stroke="#102A43"
        strokeWidth="2.2"
      />
      <rect x="9.5" y="34" width="69" height="6" fill={hasUnit ? '#087E8B' : '#94A3B8'} />
      <path
        d="M52.5 18L63 26H52.5V18Z"
        fill="#BAE6FD"
        stroke="#102A43"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <rect x="14" y="20" width="14" height="9" rx="2" fill="#E0F2FE" stroke="#102A43" strokeWidth="1.4" />
      <rect x="36.5" y="20" width="4.2" height="10.5" rx="1" fill="#D94B4B" />
      <rect x="33.3" y="23.2" width="10.5" height="4.2" rx="1" fill="#D94B4B" />
      <circle cx="24" cy="48" r="6.5" fill="#102A43" stroke="#FFFFFF" strokeWidth="2.2" />
      <circle cx="24" cy="48" r="2.2" fill="#E2E8F0" />
      <circle cx="64" cy="48" r="6.5" fill="#102A43" stroke="#FFFFFF" strokeWidth="2.2" />
      <circle cx="64" cy="48" r="2.2" fill="#E2E8F0" />
    </svg>
  </div>
);

export const RescueLiveTrackingPanel: React.FC<RescueLiveTrackingPanelProps> = ({
  request,
  assignedUnit,
  activeIncident,
  routeMetrics,
  mapExpanded,
  onToggleExpandMap,
  onOpenSendRequest,
}) => {
  const { language, tr } = useLanguage();
  const statusSummary = getUnitStatusSummary(assignedUnit, request, language);
  const timeline = buildFiveMilestoneTimeline(request, language);

  const hasUnitGps =
    Boolean(assignedUnit?.gpsSharingAuthorised) &&
    isValidIndiaCoordinate(assignedUnit?.lastLat ?? null, assignedUnit?.lastLng ?? null);

  const hasRequestGps =
    request !== null && isValidIndiaCoordinate(request.lat, request.lng);

  const exactIncidentLocation = request
    ? `${request.zoneName}, ${request.district}${request.stateName && request.stateName !== 'India' ? `, ${request.stateName}` : ''}`
    : activeIncident
      ? `${activeIncident.locationName}, ${activeIncident.districtName}`
      : null;

  const hasReliableDistance = routeMetrics !== null && (hasUnitGps || hasRequestGps);
  const hasReliableEta =
    routeMetrics !== null &&
    routeMetrics.source === 'google_routes' &&
    routeMetrics.durationMins !== null &&
    hasUnitGps;

  const isSimulatedTelemetry = Boolean(
    assignedUnit?.incidentId?.startsWith('TRN-') ||
      request?.incidentId?.startsWith('TRN-') ||
      activeIncident?.isTraining
  );

  const renderStepIcon = (step: TrackingStep) => {
    if (step.state === 'completed') return <Check className="w-3.5 h-3.5" />;
    if (step.icon === 'assigned') return <Truck className="w-3.5 h-3.5" />;
    if (step.icon === 'en_route') return <Navigation className="w-3.5 h-3.5" />;
    if (step.icon === 'arrived') return <Flag className="w-3.5 h-3.5" />;
    if (step.icon === 'completed') return <ShieldCheck className="w-3.5 h-3.5" />;
    return <Check className="w-3.5 h-3.5" />;
  };

  return (
    <section
      aria-label={tr('Dispatch Status and Live Tracking', 'डिस्पैच स्थिति और लाइव ट्रैकिंग')}
      className="suraksha-card p-5 flex flex-col justify-between gap-4 h-full"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#DCE6EE] dark:border-[#234B6E]">
        <div className="flex items-center gap-2 min-w-0">
          <Activity className="w-4 h-4 text-[#0B8793] dark:text-[#12A6A0] shrink-0" />
          <h2 className="text-[16px] font-bold text-[#102A43] dark:text-white truncate">
            {tr('Live Tracking & Dispatch', 'लाइव ट्रैकिंग और डिस्पैच')}
          </h2>
          {isSimulatedTelemetry && (
            <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700 text-[10px] font-bold uppercase tracking-wider shrink-0">
              {tr('DEMO / SIMULATED', 'डेमो / सिम्युलेटेड')}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleExpandMap}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] hover:border-[#0B8793] text-xs font-semibold text-[#102A43] dark:text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span>
            {mapExpanded
              ? tr('Standard Map', 'सामान्य मानचित्र')
              : tr('Expand Map', 'मानचित्र बड़ा करें')}
          </span>
          {mapExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
        </button>
      </div>

      {/* Empty State when No Request is Selected / Tracked */}
      {!request ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center py-6 px-4 space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-[#FDF2F2] dark:bg-[#3A161A] border border-[#F5D0D0] dark:border-[#6B272E] flex items-center justify-center">
            <Siren className="w-6 h-6 text-[#D94B4B]" />
          </div>
          <div className="space-y-1 max-w-sm">
            <h3 className="text-base font-bold text-[#102A43] dark:text-white">
              {tr('Awaiting Rescue Request', 'बचाव अनुरोध की प्रतीक्षा है')}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {tr(
                'Submit an emergency request or track your Reference ID to monitor official assignment milestones and real-time unit GPS movement on the India map.',
                'आधिकारिक इकाई नियुक्ति चरण और भारत मानचित्र पर रीयल-टाइम GPS गति देखने के लिए आपातकालीन अनुरोध भेजें या अपना रेफ़रेंस ID ट्रैक करें।'
              )}
            </p>
          </div>
          {onOpenSendRequest && (
            <button
              type="button"
              onClick={onOpenSendRequest}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#E04444] hover:bg-[#C53030] text-white text-xs font-bold transition-colors cursor-pointer"
            >
              <span>{tr('Send Rescue Request', 'बचाव अनुरोध भेजें')}</span>
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Confirmed Response Unit or Awaiting Assignment */}
          <div className="flex items-center gap-4">
            <AmbulanceVectorHero hasUnit={Boolean(assignedUnit)} />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-mono font-bold text-[#087E8B] dark:text-[#12A6A0] tabular-nums">
                  {request.referenceCode}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-medium text-[#102A43] dark:text-slate-200 truncate">
                  {translateRescueCategory(language, request.category)}
                </span>
              </div>

              <div className="text-xl font-bold tracking-tight text-[#102A43] dark:text-white truncate">
                {assignedUnit
                  ? assignedUnit.callSign
                  : tr('Awaiting Response Assignment', 'प्रतिक्रिया इकाई नियुक्ति शेष')}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-xs font-semibold ${statusSummary.classes}`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${statusSummary.dot}`} />
                  <span>{statusSummary.label}</span>
                </span>
                {assignedUnit && (
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {assignedUnit.unitType}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Real Telemetry Grid (Only display genuine available data) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-3 border-t border-[#DCE6EE] dark:border-[#234B6E]">
            {exactIncidentLocation && (
              <div className="flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-[#D94B4B] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {tr('Incident Location', 'घटना स्थान')}
                  </div>
                  <div
                    className="text-[13px] font-bold text-[#102A43] dark:text-white truncate"
                    title={exactIncidentLocation}
                  >
                    {exactIncidentLocation}
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-start gap-2.5">
              <Clock className="w-4 h-4 text-[#087E8B] shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {hasUnitGps
                    ? tr('Last GPS Update', 'अंतिम GPS अपडेट')
                    : tr('Last Status Update', 'अंतिम स्थिति अपडेट')}
                </div>
                <div className="text-[13px] font-bold text-[#102A43] dark:text-white tabular-nums">
                  {hasUnitGps && assignedUnit?.lastLocationAt
                    ? formatTimestamp(assignedUnit.lastLocationAt, language)
                    : formatTimestamp(request.updatedAt, language)}
                </div>
              </div>
            </div>

            {hasUnitGps && assignedUnit && (
              <div className="flex items-start gap-2.5">
                <Crosshair className="w-4 h-4 text-[#26966F] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {tr('Unit GPS Position', 'इकाई की GPS स्थिति')}
                  </div>
                  <div className="text-[13px] font-bold font-mono text-[#102A43] dark:text-white tabular-nums">
                    {assignedUnit.lastLat!.toFixed(4)}, {assignedUnit.lastLng!.toFixed(4)}
                  </div>
                </div>
              </div>
            )}

            {(hasReliableDistance || hasReliableEta) && (
              <div className="flex items-start gap-2.5">
                <Hourglass className="w-4 h-4 text-[#087E8B] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {hasReliableEta
                      ? tr('Verified Route Distance & ETA', 'सत्यापित मार्ग दूरी व अनुमानित समय')
                      : tr('Distance to Incident', 'घटनास्थल से दूरी')}
                  </div>
                  <div className="text-[13px] font-bold text-[#102A43] dark:text-white tabular-nums">
                    {hasReliableDistance ? `~${routeMetrics!.distanceKm} ${tr('km', 'किमी')}` : ''}
                    {hasReliableDistance && hasReliableEta ? ' · ' : ''}
                    {hasReliableEta ? `~${routeMetrics!.durationMins} ${tr('min', 'मिनट')}` : ''}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Clear 5-Milestone Tracking Timeline */}
          <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] px-3 py-4">
            <div className="overflow-x-auto">
              <div className="min-w-[380px] grid grid-cols-5 gap-1.5 relative">
                {timeline.map((step, idx) => {
                  const isDone = step.state === 'completed';
                  const isActive = step.state === 'active';
                  return (
                    <div key={step.id} className="relative flex flex-col items-center text-center px-0.5">
                      {idx < timeline.length - 1 && (
                        <span
                          aria-hidden="true"
                          className={`absolute top-4 left-1/2 w-full h-[2px] ${
                            isDone ? 'bg-[#087E8B]' : 'bg-[#DCE6EE] dark:bg-[#234B6E]'
                          }`}
                        />
                      )}
                      <span
                        className={`relative z-10 w-8 h-8 rounded-full border-2 flex items-center justify-center transition-colors ${
                          isDone
                            ? 'bg-gradient-to-br from-[#0B8793] to-[#12A6A0] border-[#0B8793] text-white'
                            : isActive
                              ? 'bg-white dark:bg-[#102A43] border-[#0B8793] text-[#0B8793] ring-4 ring-[#0B8793]/15'
                              : 'bg-white dark:bg-[#102A43] border-[#DCE6EE] dark:border-[#234B6E] text-slate-400'
                        }`}
                      >
                        {renderStepIcon(step)}
                      </span>
                      <span
                        className={`mt-1.5 text-xs leading-tight ${
                          isActive
                            ? 'font-bold text-[#087E8B] dark:text-[#12A6A0]'
                            : isDone
                              ? 'font-semibold text-[#102A43] dark:text-white'
                              : 'font-medium text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {step.label}
                      </span>
                      {isActive && (
                        <span className="mt-0.5 text-xs font-bold uppercase tracking-wider text-[#087E8B] dark:text-[#12A6A0]">
                          {tr('Current', 'वर्तमान')}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  );
};
