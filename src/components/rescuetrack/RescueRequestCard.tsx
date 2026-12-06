import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { AlertTriangle, Ambulance, MapPin } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import { translateRescueCategory, translateUrgency } from '../../i18n/translations';
import type { RescueRequest } from '../../types/suraksha';
import { StatusBadge, formatRelativeAge, type SurakshaStatusTone } from '../ui/EvidenceBadge';

interface RescueRequestCardProps {
  request: RescueRequest;
  assignedUnitCallSign?: string | null;
  selected: boolean;
  isStaff: boolean;
  onSelect: () => void;
}

function mapRequestStatusToTone(status: RescueRequest['status']): SurakshaStatusTone {
  if (status === 'completed') return 'Available';
  if (status === 'dispatched' || status === 'en_route' || status === 'unit_assigned') return 'On Duty';
  if (status === 'on_scene') return 'Busy';
  if (status === 'verified') return 'Verified';
  if (status === 'rejected') return 'Closed';
  return 'Submitted';
}

function getSeverityColor(urgency: RescueRequest['urgency']): string {
  if (urgency === 'critical') return 'text-[#B91C1C] dark:text-[#FCA5A5]';
  if (urgency === 'high') return 'text-[#C26518] dark:text-[#FDBA74]';
  return 'text-[#087E8B] dark:text-[#12A6A0]';
}

export const RescueRequestCard: React.FC<RescueRequestCardProps> = ({
  request,
  assignedUnitCallSign = null,
  selected,
  isStaff,
  onSelect,
}) => {
  const { language, tr } = useLanguage();
  const prefersReduced = useReducedMotion();
  const flagged = Boolean(request.possibleDuplicateOf || (request.spamFlags && request.spamFlags.length > 0));

  return (
    <motion.article
      onClick={onSelect}
      whileHover={prefersReduced ? undefined : { scale: 1.006 }}
      whileTap={prefersReduced ? undefined : { scale: 0.995 }}
      transition={{ duration: 0.15 }}
      className={`rounded-xl bg-white dark:bg-[#102A43] border p-3.5 space-y-2 cursor-pointer transition-colors ${
        selected
          ? 'border-[#087E8B] ring-2 ring-[#087E8B]/20 shadow-xs'
          : 'border-[#DCE6EE] dark:border-[#234B6E] hover:border-[#087E8B]/60'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-semibold flex-wrap">
            <span className="font-mono text-[#087E8B] dark:text-[#12A6A0] tabular-nums">
              {request.referenceCode}
            </span>
            <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
              ·
            </span>
            <span className={getSeverityColor(request.urgency)}>
              {translateUrgency(language, request.urgency)}
            </span>
            {flagged && (
              <>
                <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                  ·
                </span>
                <span
                  title={tr('Flagged for coordinator review', 'समन्वयक समीक्षा के लिए चिह्नित')}
                  className="inline-flex items-center gap-0.5 text-[#C26518] dark:text-[#FDBA74]"
                >
                  <AlertTriangle className="w-3 h-3" />
                  {tr('Review', 'समीक्षा')}
                </span>
              </>
            )}
          </div>
          <h3 className="text-sm font-bold text-[#102A43] dark:text-white truncate mt-0.5">
            {translateRescueCategory(language, request.category)}
          </h3>
        </div>
        <StatusBadge status={mapRequestStatusToTone(request.status)} />
      </div>

      <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
        {isStaff ? request.clinicalDetailStaff : request.clinicalSummaryPublic}
      </p>

      <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#DCE6EE]/70 dark:border-[#1E3A56] text-xs text-slate-500 dark:text-slate-400">
        <span className="inline-flex items-center gap-1 truncate">
          <MapPin className="w-3 h-3 text-[#087E8B] shrink-0" />
          <span className="truncate">
            {request.zoneName}, {request.district}
          </span>
        </span>
        <span className="shrink-0 tabular-nums">{formatRelativeAge(request.createdAt, language)}</span>
      </div>

      {assignedUnitCallSign && (
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1F7D5C] dark:text-[#3FC093]">
          <Ambulance className="w-3.5 h-3.5 shrink-0" />
          <span>
            {tr('Assigned:', 'नियुक्त इकाई:')} {assignedUnitCallSign}
          </span>
        </div>
      )}
    </motion.article>
  );
};
