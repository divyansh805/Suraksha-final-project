import React, { useEffect } from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight, RefreshCw, RotateCcw } from 'lucide-react';
import { EmptyState } from '../ui/StateViews';
import { useLanguage } from '../../i18n/LanguageContext';
import { HospitalCard } from './HospitalCard';
import type { UnifiedHospitalItem } from './types';

interface HospitalListProps {
  hospitals: UnifiedHospitalItem[];
  selectedHospitalId: string | null;
  canVerify: boolean;
  canWrite: boolean;
  registeringPlaceId: string | null;
  directoryLoading?: boolean;
  directoryError?: string | null;
  onRetryDirectory?: () => void;
  onSelectHospital: (hospital: UnifiedHospitalItem) => void;
  onVerifyHospital: (facilityId: string) => Promise<void>;
  onOnboardPlace: (hospital: UnifiedHospitalItem) => Promise<void>;
  onLoadDemo?: () => void;
  onResetFilters?: () => void;
  page?: number;
  totalPages?: number;
  onPageChange?: (nextPage: number) => void;
}

export const HospitalList: React.FC<HospitalListProps> = ({
  hospitals,
  selectedHospitalId,
  canVerify,
  canWrite,
  registeringPlaceId,
  directoryLoading = false,
  directoryError = null,
  onRetryDirectory,
  onSelectHospital,
  onVerifyHospital,
  onOnboardPlace,
  onLoadDemo,
  onResetFilters,
  page = 1,
  totalPages = 1,
  onPageChange,
}) => {
  const { language, tr } = useLanguage();
  const locale = language === 'hi' ? 'hi-IN' : 'en-IN';
  // Scroll card into view when selected from the map
  useEffect(() => {
    if (!selectedHospitalId) return;
    const timer = window.setTimeout(() => {
      const targetId = selectedHospitalId.replace(/"/g, '\\"');
      const el = document.querySelector(`[data-hospital-id="${targetId}"]`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [selectedHospitalId, hospitals]);

  if (directoryLoading && hospitals.length === 0) {
    return (
      <div className="space-y-2.5" aria-label={tr('Loading healthcare facilities', 'स्वास्थ्य केंद्र लोड हो रहे हैं')}>
        {[1, 2, 3, 4].map((idx) => (
          <div
            key={idx}
            className="rounded-xl bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E] p-4 space-y-2.5 animate-pulse"
          >
            <div className="flex justify-between gap-4">
              <div className="h-4 w-3/5 rounded bg-slate-200 dark:bg-[#173B57]" />
              <div className="h-4 w-20 rounded bg-slate-100 dark:bg-[#0D2134]" />
            </div>
            <div className="h-3 w-2/5 rounded bg-slate-100 dark:bg-[#0D2134]" />
            <div className="h-3 w-1/2 rounded bg-slate-100 dark:bg-[#0D2134]" />
          </div>
        ))}
      </div>
    );
  }

  if (hospitals.length === 0) {
    return (
      <div className="space-y-3">
        {directoryError && (
          <div className="rounded-xl border border-[#D94B4B]/30 bg-[#D94B4B]/8 px-4 py-3 text-xs text-[#B91C1C] dark:text-[#FCA5A5] flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{directoryError}</span>
            </span>
            {onRetryDirectory && (
              <button
                type="button"
                onClick={onRetryDirectory}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-[#0D2134] border border-[#D94B4B]/30 font-semibold shrink-0"
              >
                <RefreshCw className="w-3 h-3" />
                <span>{tr('Retry', 'पुनः प्रयास')}</span>
              </button>
            )}
          </div>
        )}
        <EmptyState
          title={tr('No healthcare facilities match these filters', 'इन फ़िल्टर से कोई स्वास्थ्य केंद्र नहीं मिला')}
          description={tr(
            'Adjust State, District, Category, Source, or Coordinates filters to view hospitals and health centres.',
            'अस्पताल और स्वास्थ्य केंद्र देखने के लिए राज्य, जिला, श्रेणी, स्रोत या निर्देशांक फ़िल्टर बदलें।'
          )}
          reason={tr(
            'No hospital directory entries, ESRI geocoded health facilities, or Google Places listings matched your current filter.',
            'आपके वर्तमान फ़िल्टर से कोई निर्देशिका प्रविष्टि, ESRI स्वास्थ्य केंद्र या Google Places सूची मेल नहीं खाई।'
          )}
          nextAction={
            canWrite
              ? tr(
                  'Reset filters, select an Indian incident zone, or register/import hospitals.',
                  'फ़िल्टर रीसेट करें, कोई भारतीय घटना क्षेत्र चुनें, या अस्पताल पंजीकृत/आयात करें।'
                )
              : tr(
                  'Reset filters or choose another Indian district.',
                  'फ़िल्टर रीसेट करें या कोई अन्य भारतीय जिला चुनें।'
                )
          }
          onLoadDemo={onLoadDemo}
        />
        {onResetFilters && (
          <div className="flex justify-center">
            <button
              type="button"
              onClick={onResetFilters}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#087E8B] hover:bg-[#066974] text-white text-xs font-semibold"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{tr('Reset All Filters', 'सभी फ़िल्टर रीसेट करें')}</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {directoryError && (
        <div className="rounded-xl border border-[#D94B4B]/30 bg-[#D94B4B]/8 px-3 py-2 text-xs text-[#B91C1C] dark:text-[#FCA5A5] flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>{directoryError}</span>
          </span>
          {onRetryDirectory && (
            <button
              type="button"
              onClick={onRetryDirectory}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#D94B4B]/30 font-semibold shrink-0"
            >
              <RefreshCw className="w-3 h-3" />
              <span>{tr('Retry', 'पुनः प्रयास')}</span>
            </button>
          )}
        </div>
      )}

      {directoryLoading && (
        <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] px-3 py-2 text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2">
          <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#087E8B]" />
          <span>{tr('Updating directory page from server...', 'सर्वर से निर्देशिका पृष्ठ अपडेट हो रहा है...')}</span>
        </div>
      )}

      <div className="space-y-2.5">
        {hospitals.map((h) => (
          <HospitalCard
            key={h.id}
            hospital={h}
            selected={selectedHospitalId === h.id || selectedHospitalId === h.discoveredRecord?.placeId}
            canVerify={canVerify}
            canWrite={canWrite}
            registering={
              Boolean(h.discoveredRecord && registeringPlaceId === h.discoveredRecord.placeId)
            }
            onSelect={() => onSelectHospital(h)}
            onVerify={
              h.operationalRecord
                ? () => void onVerifyHospital(h.operationalRecord!.id)
                : undefined
            }
            onOnboard={
              h.discoveredRecord ? () => void onOnboardPlace(h) : undefined
            }
          />
        ))}
      </div>

      {/* Server-side Pagination Controls */}
      {totalPages > 1 && onPageChange && (
        <div className="rounded-xl bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E] px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
          <button
            type="button"
            disabled={page <= 1 || directoryLoading}
            onClick={() => onPageChange(Math.max(1, page - 1))}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#DCE6EE] dark:border-[#234B6E] font-semibold text-[#102A43] dark:text-white hover:border-[#087E8B] disabled:opacity-45"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>{tr('Previous', 'पिछला')}</span>
          </button>

          <span className="text-slate-600 dark:text-slate-300 tabular-nums">
            {tr('Page', 'पृष्ठ')}{' '}
            <strong className="text-[#102A43] dark:text-white">{page.toLocaleString(locale)}</strong>{' '}
            {tr('of', 'कुल')}{' '}
            <strong className="text-[#102A43] dark:text-white">
              {totalPages.toLocaleString(locale)}
            </strong>
          </span>

          <button
            type="button"
            disabled={page >= totalPages || directoryLoading}
            onClick={() => onPageChange(Math.min(totalPages, page + 1))}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#DCE6EE] dark:border-[#234B6E] font-semibold text-[#102A43] dark:text-white hover:border-[#087E8B] disabled:opacity-45"
          >
            <span>{tr('Next', 'अगला')}</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};
