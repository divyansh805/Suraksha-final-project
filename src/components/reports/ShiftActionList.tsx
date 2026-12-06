import React from 'react';
import { AlertCircle, CheckSquare } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import { formatLocalizedNumber } from '../../i18n/translations';

interface ShiftActionListProps {
  actions: string[];
  warnings: string[];
  isStaff: boolean;
}

export const ShiftActionList: React.FC<ShiftActionListProps> = ({
  actions,
  warnings,
  isStaff,
}) => {
  const { language, tr } = useLanguage();

  return (
    <div className="rounded-2xl bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E] p-4 sm:p-5 space-y-3.5 shadow-xs">
      <div className="border-b border-[#DCE6EE] dark:border-[#234B6E] pb-2.5">
        <h3 className="suraksha-card-title text-[#102A43] dark:text-white flex items-center gap-1.5">
          <CheckSquare className="w-4 h-4 text-[#087E8B]" />
          <span>{tr('Next Shift Priority Actions', 'अगली शिफ्ट के प्राथमिकता कार्य')}</span>
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          {tr('Clear action items for incoming shift leads', 'आने वाले शिफ्ट प्रमुखों के लिए स्पष्ट कार्य बिंदु')}
        </p>
      </div>

      {!isStaff ? (
        <div className="p-3.5 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          {tr(
            'Detailed shift handover actions and escalation checklists are restricted to signed-in coordinators and hospital workers.',
            'विस्तृत शिफ्ट हैंडओवर कार्य और एस्केलेशन जांच सूचियां केवल लॉग-इन समन्वयकों और अस्पताल कर्मियों तक सीमित हैं।',
          )}
        </div>
      ) : actions.length === 0 ? (
        <div className="p-3.5 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] text-sm text-slate-500 dark:text-slate-400">
          {tr(
            'No immediate escalation actions flagged in the current scope.',
            'वर्तमान दायरे में कोई तत्काल एस्केलेशन कार्य चिह्नित नहीं है।',
          )}
        </div>
      ) : (
        <ol className="space-y-2">
          {actions.map((act, idx) => (
            <li
              key={`${idx}-${act.slice(0, 20)}`}
              className="flex items-start gap-2.5 p-2.5 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] text-sm"
            >
              <span className="w-5 h-5 rounded-full bg-[#087E8B] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                {formatLocalizedNumber(idx + 1, language)}
              </span>
              <span className="text-[#102A43] dark:text-slate-200 leading-snug">{act}</span>
            </li>
          ))}
        </ol>
      )}

      {isStaff && warnings.length > 0 && (
        <div className="pt-2 border-t border-[#DCE6EE] dark:border-[#234B6E] space-y-1.5">
          <div className="text-xs font-semibold uppercase tracking-wide text-[#C26518] dark:text-[#FDBA74] flex items-center gap-1">
            <AlertCircle className="w-3.5 h-3.5" />
            <span>{tr('Verification & Data Warnings', 'सत्यापन और डेटा चेतावनियाँ')}</span>
          </div>
          {warnings.slice(0, 3).map((w, i) => (
            <p key={i} className="text-xs text-slate-600 dark:text-slate-300 leading-snug">
              &bull; {w}
            </p>
          ))}
        </div>
      )}
    </div>
  );
};
