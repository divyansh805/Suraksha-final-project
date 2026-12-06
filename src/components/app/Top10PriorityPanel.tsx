import React, { useState } from 'react';
import { ArrowRight, CheckCircle2, Flame } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import { t, translateUrgency } from '../../i18n/translations';
import { actOnTop10Priority } from '../../services/surakshaApi';
import type { NavSectionId, Top10ActionState, Top10PriorityItem, UserRole } from '../../types/suraksha';
import { formatRelativeAge } from '../ui/EvidenceBadge';

interface Top10PriorityPanelProps {
  items: Top10PriorityItem[];
  role: UserRole;
  onNavigate?: (section: NavSectionId) => void;
  onInspectItem?: (item: Top10PriorityItem) => void;
  onRefresh: () => Promise<void>;
  compact?: boolean;
}

const TEAMS = ['DDMA Control Desk', '108 Medical Dispatch', 'Hospital Engineering', 'NDRF / SDRF Water Rescue', 'FamilyLink Desk'];
const TEAMS_HI: Record<string, string> = {
  'DDMA Control Desk': 'DDMA नियंत्रण कक्ष',
  '108 Medical Dispatch': '108 चिकित्सा डिस्पैच',
  'Hospital Engineering': 'अस्पताल अभियांत्रिकी',
  'NDRF / SDRF Water Rescue': 'NDRF / SDRF जल बचाव दल',
  'FamilyLink Desk': 'FamilyLink सहायता डेस्क',
};

export const Top10PriorityPanel: React.FC<Top10PriorityPanelProps> = ({
  items,
  role,
  onNavigate,
  onInspectItem,
  onRefresh,
  compact = false,
}) => {
  const { language } = useLanguage();
  const isHi = language === 'hi';
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [assigningId, setAssigningId] = useState<string | null>(null);
  const [selectedTeam, setSelectedTeam] = useState<string>(TEAMS[0]);

  const handleStateAction = async (
    entityId: string,
    actionState: Top10ActionState,
    assignedTeam?: string,
    note?: string
  ) => {
    setBusyKey(`${entityId}:${actionState}`);
    try {
      await actOnTop10Priority(entityId, actionState, assignedTeam, note);
      setAssigningId(null);
      await onRefresh();
    } finally {
      setBusyKey(null);
    }
  };

  const handleOpenTarget = (item: Top10PriorityItem) => {
    if (onInspectItem) {
      onInspectItem(item);
      return;
    }
    if (!onNavigate) return;
    if (item.recommendedAction === 'dispatch_rescue') onNavigate('rescuetrack');
    else if (item.recommendedAction === 'open_careclock') onNavigate('careclock');
    else if (item.recommendedAction === 'verify_facility') onNavigate('caregraph');
    else if (item.recommendedAction === 'verify_family') onNavigate('familylink');
    else if (item.recommendedAction === 'inspect_road') onNavigate('district-map');
    else onNavigate('reports');
  };

  const canAct = role !== 'citizen';

  const translateActionState = (state: string) => {
    if (!isHi) return state;
    const map: Record<string, string> = {
      open: 'सक्रिय',
      acknowledged: 'स्वीकृत',
      assigned: 'नियुक्त',
      escalated: 'उच्च स्तर पर भेजा गया',
      closed: 'बंद',
    };
    return map[state] || state;
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-[#234B6E] bg-white dark:bg-[#102A43]">
      <div className="px-4 py-3 border-b border-slate-200 dark:border-[#234B6E] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Flame className="w-4 h-4 text-[#D94B4B] shrink-0" />
          <div className="min-w-0">
            <h3 className="text-[16px] font-semibold text-[#102A43] dark:text-white truncate">
              {t(language, 'top10Title')}
            </h3>
            {!compact && (
              <p className="suraksha-meta-label text-slate-500 dark:text-slate-400">
                {isHi
                  ? 'उपचार समयसीमा, रोगी संख्या, प्रभावित लोगों एवं सड़क अवरोध के आधार पर क्रमबद्ध'
                  : 'Ranked by treatment deadline, patient load, affected people & road disruptions'}
              </p>
            )}
          </div>
        </div>
        <span className="text-[12.5px] font-mono font-semibold text-slate-600 dark:text-slate-300 tabular-nums shrink-0">
          {items.length} {isHi ? 'सक्रिय' : 'active'}
        </span>
      </div>

      {items.length === 0 ? (
        <div className="py-8 px-4 text-center text-[13.5px] text-slate-500 dark:text-slate-400">
          {isHi
            ? 'इस कार्यक्षेत्र में कोई सक्रिय प्राथमिकता अलर्ट या बाधा दर्ज नहीं है।'
            : 'No active priority alerts or disruptions queued in this operational scope.'}
        </div>
      ) : (
        <div className="divide-y divide-slate-200 dark:divide-[#234B6E]">
          {items.map((item) => {
            const urgencyColor =
              item.urgency === 'critical'
                ? 'text-[#D94B4B]'
                : item.urgency === 'high'
                  ? 'text-[#F28C38]'
                  : 'text-[#087E8B] dark:text-[#12A6A0]';

            return (
              <div key={item.id} className="p-3.5 space-y-2 hover:bg-[#F4F7FA]/60 dark:hover:bg-[#0D2134]/50 transition-colors">
                <div className="flex items-start justify-between gap-2.5">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5 text-[12.5px] font-semibold">
                      <span className="font-mono text-slate-400 tabular-nums">#{item.rank}</span>
                      <span className={`capitalize ${urgencyColor}`}>{translateUrgency(language, item.urgency)}</span>
                      <span className="text-slate-400">·</span>
                      <span className="text-slate-600 dark:text-slate-300">{item.sourceLabel || item.entityType.replace(/_/g, ' ')}</span>
                      {item.actionState && item.actionState !== 'open' && (
                        <>
                          <span className="text-slate-400">·</span>
                          <span className="text-[#26966F] dark:text-[#3FC093] capitalize">
                            {translateActionState(item.actionState)}
                            {item.assignedTeam ? ` (${isHi ? TEAMS_HI[item.assignedTeam] || item.assignedTeam : item.assignedTeam})` : ''}
                          </span>
                        </>
                      )}
                    </div>
                    <div className="text-[15px] font-semibold text-[#102A43] dark:text-white leading-snug">
                      {item.title}
                    </div>
                    <div className="text-[13px] text-slate-600 dark:text-slate-300">
                      {item.locationLabel} · <span className="tabular-nums">{formatRelativeAge(item.timestamp, language)}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleOpenTarget(item)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#087E8B] hover:bg-[#066974] text-white text-[13px] font-semibold shrink-0 whitespace-nowrap"
                  >
                    <span>{compact ? (isHi ? 'जाँचें' : 'Inspect') : item.actionLabel}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="text-[13.5px] text-slate-600 dark:text-slate-300 leading-[1.55]">
                  {item.reasons.join(' · ')}
                  {item.responsibleTeam && (
                    <span className="text-slate-500 dark:text-slate-400">
                      {' '}
                      · {isHi ? 'ज़िम्मेदार टीम:' : 'Owner:'} {item.responsibleTeam}
                    </span>
                  )}
                </div>

                {canAct && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {item.acknowledgedAt ? (
                      <span className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-[#26966F] dark:text-[#3FC093] mr-2">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>
                          {isHi ? `स्वीकृत: ${item.acknowledgedBy}` : `Ack by ${item.acknowledgedBy}`}
                        </span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={Boolean(busyKey)}
                        onClick={() => void handleStateAction(item.entityId, 'acknowledged')}
                        className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-[#234B6E] text-[12.5px] font-semibold text-slate-700 dark:text-slate-200 hover:border-[#087E8B]"
                      >
                        {busyKey === `${item.entityId}:acknowledged`
                          ? '...'
                          : isHi
                            ? 'स्वीकार करें'
                            : 'Acknowledge'}
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={Boolean(busyKey)}
                      onClick={() => setAssigningId(assigningId === item.entityId ? null : item.entityId)}
                      className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-[#234B6E] text-[12.5px] font-semibold text-slate-700 dark:text-slate-200 hover:border-[#087E8B]"
                    >
                      {isHi ? 'टीम नियुक्त करें' : 'Assign Team'}
                    </button>

                    <button
                      type="button"
                      disabled={Boolean(busyKey)}
                      onClick={() => void handleStateAction(item.entityId, 'escalated', undefined, 'Escalated to District EOC')}
                      className="px-2.5 py-1 rounded-md border border-[#F28C38]/50 text-[12.5px] font-semibold text-[#C26518] dark:text-[#F28C38] hover:bg-[#F28C38]/10"
                    >
                      {busyKey === `${item.entityId}:escalated`
                        ? '...'
                        : isHi
                          ? 'उच्च स्तर पर भेजें'
                          : 'Escalate'}
                    </button>

                    <button
                      type="button"
                      disabled={Boolean(busyKey)}
                      onClick={() => void handleStateAction(item.entityId, 'closed')}
                      className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-[#234B6E] text-[12.5px] font-semibold text-slate-600 dark:text-slate-300 hover:text-[#D94B4B]"
                    >
                      {isHi ? 'बंद करें' : 'Close'}
                    </button>
                  </div>
                )}

                {assigningId === item.entityId && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <select
                      value={selectedTeam}
                      onChange={(e) => setSelectedTeam(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-[13px]"
                    >
                      {TEAMS.map((tm) => (
                        <option key={tm} value={tm}>
                          {isHi ? TEAMS_HI[tm] || tm : tm}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => void handleStateAction(item.entityId, 'assigned', selectedTeam)}
                      className="px-3 py-1.5 rounded-lg bg-[#102A43] text-white text-[13px] font-semibold"
                    >
                      {isHi ? 'नियुक्ति सहेजें' : 'Save Assignment'}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
