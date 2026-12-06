import React from 'react';
import {
  Clock,
  FileText,
  MapPin,
  Siren,
  Stethoscope,
  Users,
} from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import { translateRescueCategory, translateUrgency } from '../../i18n/translations';
import type { RescueRequest, RescueUnit, RequestStatus, SupportedLanguage, UrgencyLevel } from '../../types/suraksha';

interface RescueRequestDetailsBarProps {
  request: RescueRequest | null;
  assignedUnit: RescueUnit | null;
  onOpenSendRequest: () => void;
  onOpenTracker: () => void;
}

function formatSubmittedTimestamp(iso: string, language: SupportedLanguage): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '—';
  return new Date(ts).toLocaleString(language === 'hi' ? 'hi-IN' : 'en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function getUrgencyLabel(
  urgency: UrgencyLevel,
  language: SupportedLanguage,
  escalated?: boolean
): {
  label: string;
  dot: string;
  text: string;
} {
  const base = translateUrgency(language, urgency);
  if (urgency === 'critical') {
    return {
      label: escalated
        ? `${base} · ${language === 'hi' ? 'उच्च प्राथमिकता (Escalated)' : 'Escalated'}`
        : base,
      dot: 'bg-[#D94B4B]',
      text: 'text-[#B91C1C] dark:text-[#FCA5A5]',
    };
  }
  if (urgency === 'high') {
    return {
      label: base,
      dot: 'bg-[#F28C38]',
      text: 'text-[#B45309] dark:text-[#FDBA74]',
    };
  }
  return {
    label: base,
    dot: 'bg-[#087E8B]',
    text: 'text-[#087E8B] dark:text-[#12A6A0]',
  };
}

function getRightStatusSummary(
  status: RequestStatus,
  assignedUnit: RescueUnit | null,
  language: SupportedLanguage,
  targetHospital?: string | null
) {
  const isHi = language === 'hi';
  if (status === 'submitted') {
    return {
      text: isHi ? 'प्रतिक्रिया नियुक्ति की प्रतीक्षा में' : 'Awaiting Response Assignment',
      dot: 'bg-[#D94B4B]',
      wrap: 'bg-[#FDECEC] dark:bg-[#3B171D] border-[#F4C4C4] dark:border-[#6F2A33] text-[#B91C1C] dark:text-[#FCA5A5]',
    };
  }
  if (status === 'verified') {
    return {
      text: isHi
        ? 'अनुरोध प्राप्त — इकाई नियुक्ति की प्रतीक्षा में'
        : 'Request Received — Awaiting Unit Assignment',
      dot: 'bg-[#F28C38]',
      wrap: 'bg-[#FFF5EB] dark:bg-[#3A2411] border-[#F6D3AD] dark:border-[#6D441F] text-[#B45309] dark:text-[#FDBA74]',
    };
  }
  if (status === 'unit_assigned' || status === 'dispatched') {
    return {
      text: assignedUnit
        ? `${assignedUnit.callSign} ${isHi ? 'नियुक्त' : 'Assigned'}${targetHospital ? ` · ${targetHospital}` : ''}`
        : isHi
          ? 'प्रतिक्रिया इकाई नियुक्त'
          : 'Response Unit Assigned',
      dot: 'bg-[#087E8B]',
      wrap: 'bg-[#E7F0F4] dark:bg-[#12334C] border-[#BBD7E2] dark:border-[#234B6E] text-[#087E8B] dark:text-[#12A6A0]',
    };
  }
  if (status === 'en_route') {
    return {
      text: assignedUnit
        ? `${assignedUnit.callSign} ${isHi ? 'रास्ते में' : 'En Route'}`
        : isHi
          ? 'इकाई रास्ते में है'
          : 'Unit En Route',
      dot: 'bg-[#26966F]',
      wrap: 'bg-[#E8F6F0] dark:bg-[#12382B] border-[#B6E2D1] dark:border-[#235F4A] text-[#1F7D5C] dark:text-[#3FC093]',
    };
  }
  if (status === 'on_scene') {
    return {
      text: assignedUnit
        ? `${assignedUnit.callSign} ${isHi ? 'घटनास्थल पर पहुँची' : 'Arrived'}`
        : isHi
          ? 'इकाई घटनास्थल पर पहुँची'
          : 'Unit Arrived on Scene',
      dot: 'bg-[#26966F]',
      wrap: 'bg-[#E8F6F0] dark:bg-[#12382B] border-[#B6E2D1] dark:border-[#235F4A] text-[#1F7D5C] dark:text-[#3FC093]',
    };
  }
  if (status === 'completed') {
    return {
      text: isHi ? 'सहायता पूर्ण' : 'Assistance Completed',
      dot: 'bg-[#26966F]',
      wrap: 'bg-[#E8F6F0] dark:bg-[#12382B] border-[#B6E2D1] dark:border-[#235F4A] text-[#1F7D5C] dark:text-[#3FC093]',
    };
  }
  return {
    text: isHi ? 'बंद' : 'Closed',
    dot: 'bg-slate-400',
    wrap: 'bg-slate-100 dark:bg-[#0D2134] border-[#DCE6EE] dark:border-[#234B6E] text-slate-600 dark:text-slate-300',
  };
}

export const RescueRequestDetailsBar: React.FC<RescueRequestDetailsBarProps> = ({
  request,
  assignedUnit,
  onOpenSendRequest,
  onOpenTracker,
}) => {
  const { language, tr } = useLanguage();

  if (!request) {
    return (
      <section className="rounded-2xl bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#FDF2F2] dark:bg-[#3A161A] border border-[#F5D0D0] dark:border-[#6B272E] flex items-center justify-center shrink-0">
            <Siren className="w-5 h-5 text-[#D94B4B]" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-[#102A43] dark:text-white">
              {tr('No active rescue request selected', 'कोई सक्रिय बचाव अनुरोध चयनित नहीं है')}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
              {tr(
                'Submit a new rescue request to begin coordination or track an existing Reference ID.',
                'समन्वय शुरू करने के लिए नया बचाव अनुरोध भेजें या किसी मौजूदा रेफ़रेंस ID को ट्रैक करें।'
              )}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2.5 shrink-0 text-xs font-semibold">
          <button
            type="button"
            onClick={onOpenTracker}
            className="text-[#087E8B] dark:text-[#12A6A0] hover:underline px-2 py-1.5 whitespace-nowrap"
          >
            {tr('Track Reference ID', 'रेफ़रेंस ID ट्रैक करें')}
          </button>
          <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
            ·
          </span>
          <button
            type="button"
            onClick={onOpenSendRequest}
            className="text-[#D94B4B] hover:underline px-2 py-1.5 whitespace-nowrap"
          >
            {tr('Send Rescue Request', 'बचाव अनुरोध भेजें')}
          </button>
        </div>
      </section>
    );
  }

  const rightStatus = getRightStatusSummary(
    request.status,
    assignedUnit,
    language,
    request.targetFacilityName
  );
  const urgencyInfo = getUrgencyLabel(request.urgency, language, Boolean(request.escalatedAt));

  return (
    <section
      aria-label={tr('Selected emergency request details', 'चयनित आपातकालीन अनुरोध विवरण')}
      className="rounded-2xl bg-[#FDF6F6] dark:bg-[#1A2232] border border-[#F2D5D5] dark:border-[#492A32] px-5 py-3.5"
    >
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3.5">
        {/* Structured Telemetry Strip */}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2.5 min-w-0">
          <div className="flex items-center gap-3 shrink-0">
            <div className="w-10 h-10 rounded-xl bg-[#FCE7E7] dark:bg-[#3A161A] border border-[#F5C6C6] dark:border-[#6B272E] flex items-center justify-center shrink-0">
              <Siren className="w-5 h-5 text-[#D94B4B]" />
            </div>
            <div>
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {tr('Active Request', 'सक्रिय अनुरोध')}
              </div>
              <div className="flex items-center gap-1.5 text-sm font-bold font-mono text-[#102A43] dark:text-white tabular-nums">
                <FileText className="w-3.5 h-3.5 text-[#087E8B]" />
                <span>{request.referenceCode}</span>
              </div>
            </div>
          </div>

          <div className="hidden sm:block h-8 w-px bg-[#EBD0D0] dark:bg-[#2F4158]" />

          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {tr('Emergency Type', 'आपातकाल प्रकार')}
            </div>
            <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[#102A43] dark:text-white mt-0.5">
              <Stethoscope className="w-3.5 h-3.5 text-[#D94B4B] shrink-0" />
              <span className="truncate max-w-[180px]">
                {translateRescueCategory(language, request.category)}
              </span>
            </div>
          </div>

          <div className="hidden md:block h-8 w-px bg-[#EBD0D0] dark:bg-[#2F4158]" />

          <div className="min-w-[130px]">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {tr('Incident Location', 'घटना स्थान')}
            </div>
            <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[#102A43] dark:text-white mt-0.5">
              <MapPin className="w-3.5 h-3.5 text-[#087E8B] shrink-0" />
              <span
                className="truncate max-w-[200px]"
                title={`${request.zoneName}, ${request.district}, ${request.stateName}`}
              >
                {request.zoneName}, {request.district}
              </span>
            </div>
          </div>

          <div className="hidden md:block h-8 w-px bg-[#EBD0D0] dark:bg-[#2F4158]" />

          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {tr('Severity', 'गंभीरता')}
            </div>
            <div className={`inline-flex items-center gap-1.5 text-[13px] font-bold mt-0.5 ${urgencyInfo.text}`}>
              <span className={`w-2 h-2 rounded-full ${urgencyInfo.dot}`} />
              <span>{urgencyInfo.label}</span>
            </div>
          </div>

          <div className="hidden lg:block h-8 w-px bg-[#EBD0D0] dark:bg-[#2F4158]" />

          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {tr('Affected', 'प्रभावित')}
            </div>
            <div className="flex items-center gap-1.5 text-[13px] font-bold text-[#102A43] dark:text-white tabular-nums mt-0.5">
              <Users className="w-3.5 h-3.5 text-slate-500" />
              <span>{request.peopleCount.toLocaleString(language === 'hi' ? 'hi-IN' : 'en-IN')}</span>
            </div>
          </div>

          <div className="hidden lg:block h-8 w-px bg-[#EBD0D0] dark:bg-[#2F4158]" />

          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {tr('Submitted', 'दर्ज समय')}
            </div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#102A43] dark:text-slate-200 tabular-nums mt-0.5">
              <Clock className="w-3.5 h-3.5 text-slate-500" />
              <span>{formatSubmittedTimestamp(request.createdAt, language)}</span>
            </div>
          </div>
        </div>

        {/* Right Current Status */}
        <div
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-semibold shrink-0 ${rightStatus.wrap}`}
        >
          <span className={`w-2 h-2 rounded-full shrink-0 ${rightStatus.dot}`} />
          <span>{rightStatus.text}</span>
        </div>
      </div>
    </section>
  );
};
