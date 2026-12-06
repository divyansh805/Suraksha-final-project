import React, { useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Ambulance,
  Check,
  ChevronRight,
  Clock,
  Lock,
  MapPin,
  Radio,
  ShieldCheck,
} from 'lucide-react';
import type { SituationReportPayload, SituationRescueItem } from '../../types/suraksha';
import { useLanguage } from '../../i18n/LanguageContext';
import {
  formatLocalizedNumber,
  translateRescueCategory,
  translateUrgency,
} from '../../i18n/translations';
import { CenteredModal } from '../ui/CenteredModal';
import { formatTimestamp } from '../ui/EvidenceBadge';

interface ReportRescueOpsSectionProps {
  rescueOperations: SituationReportPayload['rescueOperations'];
  kpis: SituationReportPayload['kpis']['rescueProgress'];
  onLocateCoords?: (lat: number, lng: number) => void;
  onOpenAuthModal: () => void;
}

function getUrgencyBadge(urgency: SituationRescueItem['urgency']): string {
  if (urgency === 'critical') return 'bg-[#D94B4B]/12 text-[#B91C1C] dark:text-[#FCA5A5]';
  if (urgency === 'high') return 'bg-[#F28C38]/15 text-[#B45309] dark:text-[#FDBA74]';
  return 'bg-[#087E8B]/12 text-[#087E8B] dark:text-[#12A6A0]';
}

export const ReportRescueOpsSection: React.FC<ReportRescueOpsSectionProps> = ({
  rescueOperations,
  kpis,
  onLocateCoords,
  onOpenAuthModal,
}) => {
  const prefersReduced = useReducedMotion();
  const { language, tr } = useLanguage();
  const [selectedId, setSelectedId] = useState<string | null>(
    rescueOperations.requests[0]?.id ?? null
  );
  const [allModalOpen, setAllModalOpen] = useState(false);

  const stepLabels: Record<1 | 2 | 3 | 4 | 5, string> = {
    1: tr('Request Received', 'अनुरोध प्राप्त'),
    2: tr('Unit Assigned', 'टीम असाइन'),
    3: tr('En Route', 'रास्ते में'),
    4: tr('Reached Location', 'स्थान पर पहुँचे'),
    5: tr('Assistance Completed', 'सहायता पूर्ण'),
  };

  useEffect(() => {
    if (
      rescueOperations.requests.length > 0 &&
      !rescueOperations.requests.some((r) => r.id === selectedId)
    ) {
      setSelectedId(rescueOperations.requests[0].id);
    } else if (rescueOperations.requests.length === 0) {
      setSelectedId(null);
    }
  }, [rescueOperations.requests, selectedId]);

  const selectedRequest = useMemo(
    () => rescueOperations.requests.find((r) => r.id === selectedId) ?? rescueOperations.requests[0] ?? null,
    [rescueOperations.requests, selectedId]
  );

  const progressPct = selectedRequest
    ? ((selectedRequest.milestoneStep - 1) / 4) * 100
    : 0;

  return (
    <motion.section
      initial={prefersReduced ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, delay: 0.06 }}
      className="suraksha-card overflow-hidden flex flex-col"
    >
      <div className="px-4 py-3 border-b border-[#DCE6EE] dark:border-[#234B6E] bg-gradient-to-r from-[#F4F9FC] to-[#EDF8FA] dark:from-[#0D2134] dark:to-[#102A43] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Ambulance className="w-4 h-4 text-[#087E8B]" />
          <h2 className="text-sm font-bold text-[#102A43] dark:text-white">
            {tr('Rescue Operations', 'बचाव अभियान')}
          </h2>
        </div>

        <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
          <span>
            {tr('Active:', 'सक्रिय:')} {formatLocalizedNumber(kpis.total - kpis.completed, language)}
          </span>
          <span>·</span>
          <span>
            {tr('Done:', 'पूर्ण:')} {formatLocalizedNumber(kpis.completed, language)}
          </span>
          {!rescueOperations.restrictedForCitizen && rescueOperations.requests.length > 1 && (
            <button
              type="button"
              onClick={() => setAllModalOpen(true)}
              className="ml-1 text-[#087E8B] dark:text-[#12A6A0] hover:underline inline-flex items-center gap-0.5"
            >
              <span>
                {tr('View All', 'सभी देखें')} ({formatLocalizedNumber(rescueOperations.requests.length, language)})
              </span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {rescueOperations.restrictedForCitizen ? (
        <div className="p-4 flex-1 flex flex-col justify-center gap-3">
          <div className="flex items-start gap-2.5 text-xs">
            <Lock className="w-4 h-4 text-[#087E8B] shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-[#102A43] dark:text-white">
                {tr(
                  'Individual Rescue Dispatch Details Restricted',
                  'व्यक्तिगत बचाव प्रेषण विवरण सीमित हैं'
                )}
              </div>
              <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                {tr('Scope totals:', 'क्षेत्रीय कुल:')}{' '}
                {formatLocalizedNumber(kpis.total, language)} {tr('total', 'कुल')} ·{' '}
                {formatLocalizedNumber(kpis.assigned, language)} {tr('assigned', 'असाइन')} ·{' '}
                {formatLocalizedNumber(kpis.enRoute + kpis.arrived, language)}{' '}
                {tr('en route/on scene', 'रास्ते में / स्थल पर')} ·{' '}
                {formatLocalizedNumber(kpis.completed, language)} {tr('completed', 'पूर्ण')}।
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenAuthModal}
            className="suraksha-gradient-pill self-start inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold hover:opacity-95 transition-opacity cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{tr('Authorised Staff Sign-In', 'अधिकृत स्टाफ साइन-इन')}</span>
          </button>
        </div>
      ) : !selectedRequest ? (
        <div className="p-5 flex-1 flex items-center justify-center text-xs sm:text-sm text-slate-500 dark:text-slate-400">
          {tr('No active records for this incident.', 'इस घटना के लिए कोई सक्रिय रिकॉर्ड नहीं है।')}
        </div>
      ) : (
        <div className="p-4 space-y-3.5 flex-1 flex flex-col justify-between">
          {/* Request Selector Tabs (compact, up to 3 top items) */}
          {rescueOperations.requests.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {rescueOperations.requests.slice(0, 3).map((req) => (
                <button
                  key={req.id}
                  type="button"
                  onClick={() => setSelectedId(req.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-mono font-semibold border transition-all cursor-pointer ${
                    req.id === selectedRequest.id
                      ? 'suraksha-gradient-pill border-transparent'
                      : 'bg-[#F4F7FA] dark:bg-[#0D2134] text-[#102A43] dark:text-slate-200 border-[#DCE6EE] dark:border-[#234B6E] hover:border-[#087E8B]/50'
                  }`}
                >
                  {req.referenceCode}
                </button>
              ))}
            </div>
          )}

          {/* Selected Request Compact Summary */}
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-bold text-[#087E8B] dark:text-[#12A6A0]">
                  {selectedRequest.referenceCode}
                </span>
                <span className={`px-2 py-0.5 rounded text-xs font-bold uppercase ${getUrgencyBadge(selectedRequest.urgency)}`}>
                  {translateUrgency(language, selectedRequest.urgency)}
                </span>
                {selectedRequest.status !== 'completed' && selectedRequest.status !== 'rejected' && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#D94B4B]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#D94B4B] animate-pulse" />
                    {tr('Active', 'सक्रिय')}
                  </span>
                )}
              </div>
              <div className="text-sm font-bold text-[#102A43] dark:text-white mt-0.5 truncate">
                {translateRescueCategory(language, selectedRequest.category)} — {selectedRequest.zoneName}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {selectedRequest.district} · {tr('Submitted', 'दर्ज:')}{' '}
                {formatTimestamp(selectedRequest.submittedAt, language)}
              </div>
            </div>

            <div className="text-right text-xs">
              <div className="font-semibold text-[#102A43] dark:text-white">
                {selectedRequest.assignedUnitCallSign
                  ? `${selectedRequest.assignedUnitCallSign} (${selectedRequest.assignedUnitType})`
                  : tr('Awaiting Response Assignment', 'प्रतिक्रिया टीम असाइनमेंट प्रतीक्षित')}
              </div>
              <div className="text-slate-500 dark:text-slate-400 tabular-nums">
                {tr('Updated', 'अद्यतन:')} {formatTimestamp(selectedRequest.updatedAt, language)}
              </div>
            </div>
          </div>

          {/* Animated 5-Stage Progress Timeline */}
          <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] p-3">
            <div className="relative pt-1 pb-2">
              <div className="absolute left-[10%] right-[10%] top-[15px] h-1 rounded-full bg-[#DCE6EE] dark:bg-[#234B6E]" />
              <motion.div
                className="absolute left-[10%] top-[15px] h-1 rounded-full bg-[#087E8B]"
                initial={prefersReduced ? { width: `${progressPct * 0.8}%` } : { width: 0 }}
                animate={{ width: `${progressPct * 0.8}%` }}
                transition={{ duration: 0.45, ease: 'easeOut' }}
              />
              <div className="relative grid grid-cols-5 gap-1">
                {selectedRequest.timeline.map((step) => (
                  <div key={step.step} className="flex flex-col items-center text-center">
                    <div
                      className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold border transition-colors ${
                        step.current
                          ? 'bg-[#087E8B] text-white border-[#087E8B] ring-4 ring-[#087E8B]/20'
                          : step.reached
                            ? 'bg-[#26966F] text-white border-[#26966F]'
                            : 'bg-white dark:bg-[#102A43] text-slate-400 border-[#DCE6EE] dark:border-[#234B6E]'
                      }`}
                    >
                      {step.reached && !step.current ? <Check className="w-3.5 h-3.5" /> : step.step}
                    </div>
                    <div
                      className={`text-xs font-semibold mt-1.5 leading-tight ${
                        step.reached ? 'text-[#102A43] dark:text-white' : 'text-slate-400'
                      }`}
                    >
                      {stepLabels[step.step]}
                    </div>
                    {step.timestamp && (
                      <div className="text-xs text-slate-400 tabular-nums mt-0.5">
                        {new Date(step.timestamp).toLocaleTimeString(language === 'hi' ? 'hi-IN' : 'en-IN', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* GPS Status Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            {selectedRequest.unitGpsAuthorised &&
            selectedRequest.unitLastLat != null &&
            selectedRequest.unitLastLng != null ? (
              <>
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#087E8B] dark:text-[#12A6A0]">
                  <Radio className="w-3.5 h-3.5" />
                  <span>
                    {tr('GPS active', 'GPS सक्रिय')} · {selectedRequest.unitLastLat.toFixed(4)},{' '}
                    {selectedRequest.unitLastLng.toFixed(4)}
                    {selectedRequest.unitLastLocationAt
                      ? ` (${formatTimestamp(selectedRequest.unitLastLocationAt, language)})`
                      : ''}
                  </span>
                </span>
                {onLocateCoords && (
                  <button
                    type="button"
                    onClick={() =>
                      onLocateCoords(selectedRequest.unitLastLat!, selectedRequest.unitLastLng!)
                    }
                    className="inline-flex items-center gap-1 font-semibold text-[#087E8B] hover:underline"
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    <span>{tr('Show on Map', 'मानचित्र पर दिखाएँ')}</span>
                  </button>
                )}
              </>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                <Clock className="w-3.5 h-3.5" />
                <span>
                  {selectedRequest.assignedUnitCallSign
                    ? `${tr('GPS unavailable · Last status:', 'GPS अनुपलब्ध · अंतिम स्थिति:')} ${selectedRequest.arrivalLabel}`
                    : tr('Awaiting Response Assignment · GPS not active', 'टीम असाइनमेंट प्रतीक्षित · GPS सक्रिय नहीं')}
                </span>
              </span>
            )}
          </div>
        </div>
      )}

      {/* View All Requests Centered Modal */}
      <CenteredModal
        open={allModalOpen}
        onClose={() => setAllModalOpen(false)}
        maxWidthClass="max-w-2xl"
        icon={<Ambulance className="w-5 h-5" />}
        title={`${tr('All Rescue Requests in Scope', 'क्षेत्र में सभी बचाव अनुरोध')} (${formatLocalizedNumber(
          rescueOperations.requests.length,
          language
        )})`}
      >
        <div className="-mx-5 -my-4 divide-y divide-[#DCE6EE] dark:divide-[#234B6E]">
          {rescueOperations.requests.map((req) => (
            <button
              key={req.id}
              type="button"
              onClick={() => {
                setSelectedId(req.id);
                setAllModalOpen(false);
              }}
              className="w-full text-left px-5 py-3 hover:bg-[#F4F7FA] dark:hover:bg-[#0D2134] flex items-center justify-between gap-3 text-xs cursor-pointer transition-colors"
            >
              <div>
                <div className="font-mono font-bold text-[#087E8B]">{req.referenceCode}</div>
                <div className="font-semibold text-[#102A43] dark:text-white">
                  {translateRescueCategory(language, req.category)} · {req.zoneName}
                </div>
              </div>
              <div className="text-right">
                <div className="font-semibold text-[#102A43] dark:text-white">{req.arrivalLabel}</div>
                <div className="text-xs text-slate-500 tabular-nums">
                  {formatTimestamp(req.updatedAt, language)}
                </div>
              </div>
            </button>
          ))}
        </div>
      </CenteredModal>
    </motion.section>
  );
};

