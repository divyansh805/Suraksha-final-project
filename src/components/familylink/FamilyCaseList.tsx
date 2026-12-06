import React from 'react';
import { Lock, RotateCcw, Search, ShieldCheck, UserPlus } from 'lucide-react';
import type { FamilyLinkCase } from '../../types/suraksha';
import { useLanguage } from '../../i18n/LanguageContext';
import { formatLocalizedNumber } from '../../i18n/translations';
import { EmptyState } from '../ui/StateViews';
import { FamilyCaseCard } from './FamilyCaseCard';
import type { FamilyUiStatus } from './types';

interface FamilyCaseListProps {
  isStaff: boolean;
  cases: FamilyLinkCase[];
  selectedCaseId: string | null;
  onSelectCase: (c: FamilyLinkCase) => void;
  searchQuery: string;
  onSearchChange: (v: string) => void;
  statusFilter: 'all' | FamilyUiStatus;
  onStatusFilterChange: (v: 'all' | FamilyUiStatus) => void;
  districtFilter: string;
  onDistrictFilterChange: (v: string) => void;
  districtOptions: string[];
  dateFilter: string;
  onDateFilterChange: (v: string) => void;
  onResetFilters: () => void;
  onOpenSafeCheckIn: () => void;
  onOpenFindFamily: () => void;
  onOpenTracker: () => void;
  onOpenAuthModal?: () => void;
  onLoadDemo?: () => void;
}

export const FamilyCaseList: React.FC<FamilyCaseListProps> = ({
  isStaff,
  cases,
  selectedCaseId,
  onSelectCase,
  searchQuery,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  districtFilter,
  onDistrictFilterChange,
  districtOptions,
  dateFilter,
  onDateFilterChange,
  onResetFilters,
  onOpenSafeCheckIn,
  onOpenFindFamily,
  onOpenTracker,
}) => {
  const { language, tr } = useLanguage();

  return (
    <div className="rounded-2xl bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E] flex flex-col overflow-hidden shadow-xs">
      <div className="p-3.5 border-b border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA]/70 dark:bg-[#0D2134] space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#102A43] dark:text-white">
            {isStaff
              ? `${tr('Reunification Cases', 'पुनर्मिलन मामले')} (${formatLocalizedNumber(cases.length, language)})`
              : tr('Citizen Check-In & Tracking', 'नागरिक चेक-इन एवं ट्रैकिंग')}
          </h2>
          {isStaff && (
            <button
              type="button"
              onClick={onResetFilters}
              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-[#087E8B]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{tr('Reset', 'रीसेट')}</span>
            </button>
          )}
        </div>

        {isStaff && (
          <div className="space-y-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={tr('Search ref, initials, location...', 'संदर्भ कोड, नाम संकेताक्षर, स्थान खोजें...')}
                className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-xs min-h-[36px]"
              />
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <select
                value={statusFilter}
                onChange={(e) => onStatusFilterChange(e.target.value as 'all' | FamilyUiStatus)}
                aria-label={tr('Case status filter', 'केस स्थिति फ़िल्टर')}
                className="w-full min-w-0 px-2.5 py-1.5 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-xs min-h-[36px]"
              >
                <option value="all">{tr('All Statuses', 'सभी स्थितियाँ')}</option>
                <option value="Submitted">{tr('Submitted', 'दर्ज')}</option>
                <option value="Verification Pending">{tr('Verification Pending', 'सत्यापन लंबित')}</option>
                <option value="Match Found — Awaiting Verification">
                  {tr('Match Found — Awaiting Verification', 'मिलान प्राप्त — सत्यापन प्रतीक्षित')}
                </option>
                <option value="Verified">{tr('Verified', 'सत्यापित')}</option>
                <option value="Resolved">{tr('Resolved', 'निस्तारित')}</option>
                <option value="Closed">{tr('Closed', 'बंद')}</option>
              </select>

              <select
                value={districtFilter}
                onChange={(e) => onDistrictFilterChange(e.target.value)}
                aria-label={tr('District filter', 'जिला फ़िल्टर')}
                className="w-full min-w-0 px-2.5 py-1.5 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-xs min-h-[36px]"
              >
                <option value="all">{tr('All Districts', 'सभी जिले')}</option>
                {districtOptions.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <input
              type="date"
              value={dateFilter}
              onChange={(e) => onDateFilterChange(e.target.value)}
              aria-label={tr('Filter by date', 'तिथि के अनुसार फ़िल्टर')}
              className="w-full px-2.5 py-1.5 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-xs min-h-[36px]"
            />
          </div>
        )}
      </div>

      <div className="p-3 space-y-2.5 lg:max-h-[540px] overflow-y-auto">
        {!isStaff ? (
          <div className="p-4 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] space-y-3 text-xs">
            <div className="flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#087E8B]/12 text-[#087E8B] flex items-center justify-center shrink-0">
                <Lock className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[#102A43] dark:text-white">
                  {tr('Privacy-Protected Directory', 'गोपनीयता-सुरक्षित निर्देशिका')}
                </h3>
                <p className="text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                  {tr(
                    'Missing-person inquiries and shelter check-ins are never publicly listed to protect family safety.',
                    'परिवार की सुरक्षा के लिए लापता व्यक्तियों की पूछताछ और आश्रय चेक-इन कभी भी सार्वजनिक रूप से सूचीबद्ध नहीं किए जाते।'
                  )}
                </p>
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={onOpenSafeCheckIn}
                className="w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#26966F] hover:bg-[#1f7d5c] text-white text-xs font-semibold"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{tr('I Am Safe (Quick Check-In)', 'मैं सुरक्षित हूँ (त्वरित चेक-इन)')}</span>
              </button>
              <button
                type="button"
                onClick={onOpenFindFamily}
                className="w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#087E8B] hover:bg-[#066974] text-white text-xs font-semibold"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>{tr('Find My Family (Inquiry)', 'मेरे परिवार को खोजें (पूछताछ)')}</span>
              </button>
              <button
                type="button"
                onClick={onOpenTracker}
                className="w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-[#102A43] dark:text-white text-xs font-semibold hover:border-[#087E8B]"
              >
                <Search className="w-3.5 h-3.5 text-[#087E8B]" />
                <span>{tr('Track Case (Ref + Claim Code)', 'केस ट्रैक करें (संदर्भ + क्लेम कोड)')}</span>
              </button>
            </div>
          </div>
        ) : cases.length === 0 ? (
          <EmptyState
            title={tr('No FamilyLink dossiers match', 'कोई FamilyLink केस मेल नहीं खाता')}
            description={tr(
              'Safe check-ins, missing-person inquiries, and shelter admissions appear here.',
              'सुरक्षित चेक-इन, लापता व्यक्तियों की पूछताछ और आश्रय प्रविष्टियाँ यहाँ दिखाई देती हैं।'
            )}
            reason={tr('No cases match the active filters yet.', 'सक्रिय फ़िल्टर से कोई केस मेल नहीं खाया।')}
            nextAction={tr(
              'Submit a masked check-in/inquiry or reset the active filters.',
              'गोपनीय चेक-इन/पूछताछ दर्ज करें या सक्रिय फ़िल्टर रीसेट करें।'
            )}
          />
        ) : (
          cases.map((c) => (
            <FamilyCaseCard
              key={c.id}
              familyCase={c}
              selected={selectedCaseId === c.id}
              onSelect={() => onSelectCase(c)}
            />
          ))
        )}
      </div>
    </div>
  );
};

