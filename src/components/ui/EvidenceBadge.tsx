import React from 'react';
import { ExternalLink } from 'lucide-react';
import type { EvidenceStatus, FreshnessState, SupportedLanguage } from '../../types/suraksha';
import { getStoredLanguage, useLanguage } from '../../i18n/LanguageContext';
import { translateEvidenceStatus, translateFreshness } from '../../i18n/translations';

function parseTimestampMs(iso: string | null | undefined): number | null {
  if (!iso || typeof iso !== 'string') return null;
  const trimmed = iso.trim();
  if (!trimmed) return null;
  const normalized = trimmed
    .replace(/\bIST\b/g, '+0530')
    .replace(/\bUTC\b/g, '+0000')
    .replace(/\bGMT\b/g, '+0000');
  const ms = Date.parse(normalized);
  return Number.isFinite(ms) ? ms : null;
}

export function formatTimestamp(
  iso: string | null | undefined,
  lang: SupportedLanguage = getStoredLanguage()
): string {
  if (!iso) return lang === 'hi' ? 'दर्ज नहीं' : 'Not Reported';
  const ms = parseTimestampMs(iso);
  if (ms === null) return iso;
  try {
    return new Intl.DateTimeFormat(lang === 'hi' ? 'hi-IN' : 'en-IN', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(ms));
  } catch {
    return iso;
  }
}

export function formatDateShort(
  iso: string | null | undefined,
  lang: SupportedLanguage = getStoredLanguage()
): string {
  if (!iso) return lang === 'hi' ? 'दर्ज नहीं' : 'Not Reported';
  const ms = parseTimestampMs(iso);
  if (ms === null) return iso;
  try {
    return new Intl.DateTimeFormat(lang === 'hi' ? 'hi-IN' : 'en-IN', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
    }).format(new Date(ms));
  } catch {
    return iso;
  }
}

export function formatRelativeAge(
  iso: string | null | undefined,
  lang: SupportedLanguage = getStoredLanguage()
): string {
  const ms = parseTimestampMs(iso);
  if (ms === null) return lang === 'hi' ? 'अज्ञात समय' : 'Unknown age';
  const diffMin = Math.round((Date.now() - ms) / 60000);
  if (diffMin < 1) return lang === 'hi' ? 'अभी-अभी' : 'Just now';
  if (diffMin < 60) return lang === 'hi' ? `${diffMin} मिनट पहले` : `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 48) return lang === 'hi' ? `${diffHr} घंटे पहले` : `${diffHr}h ago`;
  const diffDays = Math.round(diffHr / 24);
  return lang === 'hi' ? `${diffDays} दिन पहले` : `${diffDays}d ago`;
}

const EVIDENCE_STYLES: Record<EvidenceStatus, string> = {
  Verified: 'bg-[#26966F]/12 text-[#1F7D5C] dark:text-[#3FC093] border-[#26966F]/30',
  'Staff verified': 'bg-[#26966F]/12 text-[#1F7D5C] dark:text-[#3FC093] border-[#26966F]/30',
  'Live feed': 'bg-[#26966F]/12 text-[#1F7D5C] dark:text-[#3FC093] border-[#26966F]/30',
  'Official source': 'bg-[#087E8B]/12 text-[#087E8B] dark:text-[#12A6A0] border-[#087E8B]/30',
  'Source Verified': 'bg-[#087E8B]/12 text-[#087E8B] dark:text-[#12A6A0] border-[#087E8B]/30',
  'Official-source directory': 'bg-[#087E8B]/12 text-[#087E8B] dark:text-[#12A6A0] border-[#087E8B]/30',
  Reported: 'bg-[#F28C38]/12 text-[#C26518] dark:text-[#FDBA74] border-[#F28C38]/30',
  Estimated: 'bg-[#173B57]/10 text-[#173B57] dark:text-slate-200 border-[#173B57]/25 dark:border-slate-500/40',
  Unverified: 'bg-amber-500/12 text-amber-800 dark:text-amber-300 border-amber-500/30',
  Unknown: 'bg-slate-500/12 text-slate-700 dark:text-slate-300 border-slate-400/30',
  'Not reported': 'bg-slate-500/12 text-slate-700 dark:text-slate-300 border-slate-400/30',
  Stale: 'bg-amber-600/12 text-amber-800 dark:text-amber-300 border-amber-600/30',
  'Not connected': 'bg-slate-500/12 text-slate-600 dark:text-slate-300 border-slate-400/30',
  'Awaiting credentials': 'bg-amber-500/12 text-amber-800 dark:text-amber-300 border-amber-500/30',
  'Awaiting Staff Entries': 'bg-[#EDF3F8] dark:bg-slate-800/70 text-[#234B6E] dark:text-slate-200 border-[#C7D7E6] dark:border-slate-600',
  Error: 'bg-[#D94B4B]/12 text-[#B91C1C] dark:text-[#FCA5A5] border-[#D94B4B]/30',
  'Historical Reference': 'bg-[#087E8B]/10 text-[#087E8B] dark:text-[#12A6A0] border-[#087E8B]/30',
  Simulation: 'bg-[#F28C38]/15 text-[#C26518] dark:text-[#FDBA74] border-[#F28C38]/40',
};

export const EvidenceBadge: React.FC<{
  status: EvidenceStatus;
  className?: string;
}> = ({ status, className = '' }) => {
  const { language } = useLanguage();
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-md border text-xs font-semibold whitespace-nowrap ${
        EVIDENCE_STYLES[status] || EVIDENCE_STYLES['Unknown']
      } ${className}`}
    >
      {translateEvidenceStatus(language, status)}
    </span>
  );
};

export type SurakshaStatusTone =
  | 'Verified'
  | 'Staff Verified'
  | 'Source Verified'
  | 'Official Source'
  | 'Reported'
  | 'Unverified'
  | 'Latest Reported'
  | 'Historical'
  | 'Live'
  | 'Needs Attention'
  | 'Unavailable'
  | 'Not Reported'
  | 'Not Connected'
  | 'Awaiting Credentials'
  | 'Awaiting Staff Entries'
  | 'Error'
  | 'On Track'
  | 'Due Soon'
  | 'At Risk'
  | 'Interrupted'
  | 'Needs Verification'
  | 'Draft'
  | 'Submitted'
  | 'Pending Verification'
  | 'Verification Pending'
  | 'Match Under Review'
  | 'Match Found — Awaiting Verification'
  | 'Reunited'
  | 'Resolved'
  | 'Closed'
  | 'Available'
  | 'On Duty'
  | 'Busy'
  | 'Offline'
  | 'Unknown';

const STATUS_BADGE_MAP: Record<SurakshaStatusTone, string> = {
  Verified: 'bg-[#26966F]/12 text-[#1F7D5C] dark:text-[#3FC093] border-[#26966F]/30',
  'Staff Verified': 'bg-[#26966F]/12 text-[#1F7D5C] dark:text-[#3FC093] border-[#26966F]/30',
  'Source Verified': 'bg-[#087E8B]/12 text-[#087E8B] dark:text-[#12A6A0] border-[#087E8B]/30',
  'Official Source': 'bg-[#087E8B]/12 text-[#087E8B] dark:text-[#12A6A0] border-[#087E8B]/30',
  Available: 'bg-[#26966F]/12 text-[#1F7D5C] dark:text-[#3FC093] border-[#26966F]/30',
  'On Track': 'bg-[#26966F]/12 text-[#1F7D5C] dark:text-[#3FC093] border-[#26966F]/30',
  Reunited: 'bg-[#26966F]/12 text-[#1F7D5C] dark:text-[#3FC093] border-[#26966F]/30',
  Resolved: 'bg-[#26966F]/12 text-[#1F7D5C] dark:text-[#3FC093] border-[#26966F]/30',
  Live: 'bg-[#26966F]/12 text-[#1F7D5C] dark:text-[#3FC093] border-[#26966F]/30',
  'On Duty': 'bg-[#087E8B]/12 text-[#087E8B] dark:text-[#12A6A0] border-[#087E8B]/30',
  Historical: 'bg-[#087E8B]/10 text-[#087E8B] dark:text-[#12A6A0] border-[#087E8B]/30',
  Submitted: 'bg-[#087E8B]/10 text-[#087E8B] dark:text-[#12A6A0] border-[#087E8B]/30',
  Reported: 'bg-[#F28C38]/12 text-[#C26518] dark:text-[#FDBA74] border-[#F28C38]/30',
  'Latest Reported': 'bg-[#F28C38]/12 text-[#C26518] dark:text-[#FDBA74] border-[#F28C38]/30',
  'Due Soon': 'bg-[#F28C38]/12 text-[#C26518] dark:text-[#FDBA74] border-[#F28C38]/30',
  Busy: 'bg-[#F28C38]/12 text-[#C26518] dark:text-[#FDBA74] border-[#F28C38]/30',
  'Pending Verification': 'bg-[#F28C38]/12 text-[#C26518] dark:text-[#FDBA74] border-[#F28C38]/30',
  'Verification Pending': 'bg-[#F28C38]/12 text-[#C26518] dark:text-[#FDBA74] border-[#F28C38]/30',
  'Match Under Review': 'bg-[#173B57]/10 text-[#173B57] dark:text-slate-200 border-[#173B57]/25 dark:border-slate-500/40',
  'Match Found — Awaiting Verification':
    'bg-[#173B57]/10 text-[#173B57] dark:text-slate-200 border-[#173B57]/25 dark:border-slate-500/40',
  'Needs Verification': 'bg-amber-500/12 text-amber-800 dark:text-amber-300 border-amber-500/30',
  'Awaiting Credentials': 'bg-amber-500/12 text-amber-800 dark:text-amber-300 border-amber-500/30',
  'Awaiting Staff Entries': 'bg-[#EDF3F8] dark:bg-slate-800/70 text-[#234B6E] dark:text-slate-200 border-[#C7D7E6] dark:border-slate-600',
  Unverified: 'bg-amber-500/12 text-amber-800 dark:text-amber-300 border-amber-500/30',
  'Needs Attention': 'bg-[#D94B4B]/12 text-[#B91C1C] dark:text-[#FCA5A5] border-[#D94B4B]/30',
  'At Risk': 'bg-[#D94B4B]/12 text-[#B91C1C] dark:text-[#FCA5A5] border-[#D94B4B]/30',
  Interrupted: 'bg-[#D94B4B]/12 text-[#B91C1C] dark:text-[#FCA5A5] border-[#D94B4B]/30',
  Error: 'bg-[#D94B4B]/12 text-[#B91C1C] dark:text-[#FCA5A5] border-[#D94B4B]/30',
  Unavailable: 'bg-slate-500/12 text-slate-700 dark:text-slate-300 border-slate-400/30',
  'Not Reported': 'bg-slate-500/12 text-slate-700 dark:text-slate-300 border-slate-400/30',
  'Not Connected': 'bg-slate-500/12 text-slate-700 dark:text-slate-300 border-slate-400/30',
  Offline: 'bg-slate-500/12 text-slate-700 dark:text-slate-300 border-slate-400/30',
  Unknown: 'bg-slate-500/12 text-slate-700 dark:text-slate-300 border-slate-400/30',
  Draft: 'bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-600',
  Closed: 'bg-slate-500/12 text-slate-600 dark:text-slate-300 border-slate-400/30',
};

const TONE_HINDI: Record<SurakshaStatusTone, string> = {
  Verified: 'सत्यापित',
  'Staff Verified': 'स्टाफ सत्यापित',
  'Source Verified': 'स्रोत सत्यापित',
  'Official Source': 'आधिकारिक स्रोत',
  Reported: 'सूचित',
  Unverified: 'असत्यापित',
  'Latest Reported': 'ताज़ा रिपोर्ट',
  Historical: 'ऐतिहासिक',
  Live: 'लाइव',
  'Needs Attention': 'ध्यान आवश्यक',
  Unavailable: 'अनुपलब्ध',
  'Not Reported': 'दर्ज नहीं',
  'Not Connected': 'जुड़ा नहीं',
  'Awaiting Credentials': 'प्रमाणीकरण शेष',
  'Awaiting Staff Entries': 'स्टाफ प्रविष्टि प्रतीक्षित',
  Error: 'त्रुटि',
  'On Track': 'सही स्थिति में',
  'Due Soon': 'शीघ्र देय',
  'At Risk': 'जोखिम में',
  Interrupted: 'बाधित',
  'Needs Verification': 'सत्यापन आवश्यक',
  Draft: 'प्रारूप',
  Submitted: 'दर्ज',
  'Pending Verification': 'सत्यापन लंबित',
  'Verification Pending': 'सत्यापन लंबित',
  'Match Under Review': 'मिलान समीक्षाधीन',
  'Match Found — Awaiting Verification': 'मिलान प्राप्त — सत्यापन प्रतीक्षित',
  Reunited: 'पुनर्मिलन पूर्ण',
  Resolved: 'निस्तारित / पुनर्मिलन पूर्ण',
  Closed: 'बंद',
  Available: 'उपलब्ध',
  'On Duty': 'ड्यूटी पर',
  Busy: 'व्यस्त',
  Offline: 'ऑफ़लाइन',
  Unknown: 'अज्ञात',
};

export const StatusBadge: React.FC<{
  status: SurakshaStatusTone;
  className?: string;
}> = ({ status, className = '' }) => {
  const { language } = useLanguage();
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-md border text-xs font-semibold whitespace-nowrap ${
        STATUS_BADGE_MAP[status] || STATUS_BADGE_MAP.Unknown
      } ${className}`}
    >
      {language === 'hi' ? TONE_HINDI[status] || status : status}
    </span>
  );
};

const FRESHNESS_COLORS: Record<FreshnessState, string> = {
  live: 'text-[#26966F] dark:text-[#3FC093]',
  snapshot: 'text-[#087E8B] dark:text-[#12A6A0]',
  stale: 'text-[#F28C38]',
  awaiting_credentials: 'text-amber-700 dark:text-amber-300',
  awaiting_staff: 'text-[#234B6E] dark:text-slate-300',
  error: 'text-[#D94B4B]',
  unavailable: 'text-[#D94B4B]',
  not_connected: 'text-slate-500 dark:text-slate-400',
};

export const FreshnessText: React.FC<{ state: FreshnessState }> = ({ state }) => {
  const { language } = useLanguage();
  const color = FRESHNESS_COLORS[state] || FRESHNESS_COLORS.not_connected;
  return <span className={`text-xs font-semibold ${color}`}>{translateFreshness(language, state)}</span>;
};

export const SourceAttributionLine: React.FC<{
  sourceName: string;
  sourceUrl?: string;
  observedAt?: string | null;
  retrievedAt?: string | null;
  evidenceStatus: EvidenceStatus;
}> = ({ sourceName, sourceUrl, observedAt, retrievedAt, evidenceStatus }) => {
  const { language, tr } = useLanguage();
  return (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
      <EvidenceBadge status={evidenceStatus} />
      <span className="font-medium text-[#102A43] dark:text-slate-200">{sourceName}</span>
      {observedAt && (
        <span className="tabular-nums">
          {tr('Observed:', 'दर्ज समय:')} {formatTimestamp(observedAt, language)}
        </span>
      )}
      {retrievedAt && (
        <span className="tabular-nums">
          {tr('Retrieved:', 'प्राप्त:')} {formatRelativeAge(retrievedAt, language)}
        </span>
      )}
      {sourceUrl && (
        <a
          href={sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-[#087E8B] dark:text-[#12A6A0] hover:underline"
        >
          <span>{tr('Source', 'स्रोत')}</span>
          <ExternalLink className="w-3 h-3" />
        </a>
      )}
    </div>
  );
};
