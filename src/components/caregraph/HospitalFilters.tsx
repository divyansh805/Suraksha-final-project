import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, RotateCcw, Search, SlidersHorizontal, X } from 'lucide-react';
import type { FacilityCategoryFilter, HospitalOwnershipFilter } from '../../data/indianStatesDistricts';
import { useLanguage } from '../../i18n/LanguageContext';
import type { CareGraphFiltersState, FacilitySourceFilter } from './types';

interface HospitalFiltersProps {
  filters: CareGraphFiltersState;
  onChange: (next: CareGraphFiltersState) => void;
  onReset: () => void;
  availableStates: string[];
  availableDistricts: string[];
  totalMatchingCount: number;
  page: number;
  pageSize: number;
  visibleCount: number;
}

interface FilterChip {
  key: string;
  label: string;
  onRemove: () => void;
}

const CATEGORY_LABELS_MAP: Record<FacilityCategoryFilter, { en: string; hi: string }> = {
  all: { en: 'All Categories', hi: 'सभी श्रेणियाँ' },
  hospital: { en: 'Hospitals', hi: 'अस्पताल' },
  clinic_emergency: { en: 'PHC / CHC / Sub-centre', hi: 'पीएचसी / सीएचसी / उप-केंद्र' },
  blood_pharmacy: { en: 'Blood Bank / Pharmacy', hi: 'ब्लड बैंक / फ़ार्मेसी' },
};

const SOURCE_LABELS_MAP: Record<FacilitySourceFilter, { en: string; hi: string }> = {
  all: { en: 'All Sources', hi: 'सभी स्रोत' },
  operational: { en: 'SURAKSHA Staff', hi: 'SURAKSHA स्टाफ़' },
  hospital_directory: { en: 'National Directory', hi: 'राष्ट्रीय निर्देशिका' },
  esri_external: { en: 'ESRI Health Points', hi: 'ESRI स्वास्थ्य बिंदु' },
  google_places: { en: 'Google Places', hi: 'Google Places' },
};

const OWNERSHIP_LABELS_MAP: Record<HospitalOwnershipFilter, { en: string; hi: string }> = {
  all: { en: 'All Ownership', hi: 'सभी स्वामित्व' },
  government: { en: 'Government / Public', hi: 'सरकारी / सार्वजनिक' },
  private: { en: 'Private / Trust', hi: 'निजी / ट्रस्ट' },
  other: { en: 'Other', hi: 'अन्य' },
};

export const HospitalFilters: React.FC<HospitalFiltersProps> = ({
  filters,
  onChange,
  onReset,
  availableStates,
  availableDistricts,
  totalMatchingCount,
  page,
  pageSize,
  visibleCount,
}) => {
  const { language, tr } = useLanguage();
  const locale = language === 'hi' ? 'hi-IN' : 'en-IN';
  const [drawerOpen, setDrawerOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (
        popoverRef.current &&
        !popoverRef.current.contains(e.target as Node) &&
        window.innerWidth >= 768
      ) {
        setDrawerOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrawerOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const advancedCount =
    (filters.coordsFilter !== 'all' ? 1 : 0) +
    (filters.contactFilter !== 'all' ? 1 : 0) +
    (filters.capacityFilter !== 'all' ? 1 : 0) +
    (filters.ownershipFilter !== 'all' ? 1 : 0);

  const activeChips: FilterChip[] = [];
  if (filters.searchQuery.trim()) {
    activeChips.push({
      key: 'q',
      label: `${tr('Search:', 'खोज:')} "${filters.searchQuery.trim()}"`,
      onRemove: () => onChange({ ...filters, searchQuery: '' }),
    });
  }
  if (filters.stateFilter !== 'all') {
    activeChips.push({
      key: 'state',
      label: `${tr('State:', 'राज्य:')} ${filters.stateFilter}`,
      onRemove: () => onChange({ ...filters, stateFilter: 'all', districtFilter: 'all' }),
    });
  }
  if (filters.districtFilter !== 'all') {
    activeChips.push({
      key: 'district',
      label: `${tr('District:', 'जिला:')} ${filters.districtFilter}`,
      onRemove: () => onChange({ ...filters, districtFilter: 'all' }),
    });
  }
  if (filters.categoryFilter !== 'all') {
    const cat = CATEGORY_LABELS_MAP[filters.categoryFilter];
    activeChips.push({
      key: 'category',
      label: `${tr('Category:', 'श्रेणी:')} ${tr(cat.en, cat.hi)}`,
      onRemove: () => onChange({ ...filters, categoryFilter: 'all' }),
    });
  }
  if (filters.sourceFilter !== 'all') {
    const src = SOURCE_LABELS_MAP[filters.sourceFilter];
    activeChips.push({
      key: 'source',
      label: `${tr('Source:', 'स्रोत:')} ${tr(src.en, src.hi)}`,
      onRemove: () => onChange({ ...filters, sourceFilter: 'all' }),
    });
  }
  if (filters.coordsFilter !== 'all') {
    activeChips.push({
      key: 'coords',
      label:
        filters.coordsFilter === 'with_coords'
          ? tr('Has map coordinates', 'मानचित्र निर्देशांक उपलब्ध')
          : tr('Missing coordinates', 'निर्देशांक अनुपलब्ध'),
      onRemove: () => onChange({ ...filters, coordsFilter: 'all' }),
    });
  }
  if (filters.contactFilter !== 'all') {
    activeChips.push({
      key: 'contact',
      label: tr('Has contact details', 'संपर्क विवरण उपलब्ध'),
      onRemove: () => onChange({ ...filters, contactFilter: 'all' }),
    });
  }
  if (filters.capacityFilter !== 'all') {
    activeChips.push({
      key: 'beds',
      label:
        filters.capacityFilter === 'reported'
          ? tr('Has reported bed info', 'रिपोर्ट की गई बेड जानकारी')
          : tr('No bed info reported', 'बेड जानकारी दर्ज नहीं'),
      onRemove: () => onChange({ ...filters, capacityFilter: 'all' }),
    });
  }
  if (filters.ownershipFilter !== 'all') {
    const own = OWNERSHIP_LABELS_MAP[filters.ownershipFilter];
    activeChips.push({
      key: 'ownership',
      label: `${tr('Ownership:', 'स्वामित्व:')} ${tr(own.en, own.hi)}`,
      onRemove: () => onChange({ ...filters, ownershipFilter: 'all' }),
    });
  }

  const startIdx = totalMatchingCount === 0 ? 0 : (page - 1) * pageSize + 1;
  const endIdx =
    totalMatchingCount === 0
      ? 0
      : Math.min((page - 1) * pageSize + visibleCount, totalMatchingCount);

  const renderAdvancedFields = () => (
    <div className="space-y-3">
      <div>
        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
          {tr('Map Coordinates', 'मानचित्र निर्देशांक')}
        </label>
        <select
          value={filters.coordsFilter}
          onChange={(e) =>
            onChange({
              ...filters,
              coordsFilter: e.target.value as CareGraphFiltersState['coordsFilter'],
            })
          }
          className="w-full h-9 px-2.5 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-xs text-[#102A43] dark:text-white"
        >
          <option value="all">{tr('All Records', 'सभी रिकॉर्ड')}</option>
          <option value="with_coords">{tr('Has map coordinates', 'मानचित्र निर्देशांक उपलब्ध')}</option>
          <option value="without_coords">{tr('Missing coordinates', 'निर्देशांक अनुपलब्ध')}</option>
        </select>
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
          {tr('Contact Details', 'संपर्क विवरण')}
        </label>
        <select
          value={filters.contactFilter}
          onChange={(e) =>
            onChange({
              ...filters,
              contactFilter: e.target.value as CareGraphFiltersState['contactFilter'],
            })
          }
          className="w-full h-9 px-2.5 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-xs text-[#102A43] dark:text-white"
        >
          <option value="all">{tr('All Facilities', 'सभी केंद्र')}</option>
          <option value="available">{tr('Has contact details', 'संपर्क विवरण उपलब्ध')}</option>
        </select>
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
          {tr('Reported Bed Information', 'रिपोर्ट की गई बेड जानकारी')}
        </label>
        <select
          value={filters.capacityFilter}
          onChange={(e) =>
            onChange({
              ...filters,
              capacityFilter: e.target.value as CareGraphFiltersState['capacityFilter'],
            })
          }
          className="w-full h-9 px-2.5 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-xs text-[#102A43] dark:text-white"
        >
          <option value="all">{tr('All Facilities', 'सभी केंद्र')}</option>
          <option value="reported">{tr('Has reported bed information', 'बेड जानकारी उपलब्ध')}</option>
          <option value="not_reported">{tr('No bed data reported', 'कोई बेड डेटा दर्ज नहीं')}</option>
        </select>
      </div>

      <div>
        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
          {tr('Ownership', 'स्वामित्व')}
        </label>
        <select
          value={filters.ownershipFilter}
          onChange={(e) =>
            onChange({
              ...filters,
              ownershipFilter: e.target.value as HospitalOwnershipFilter,
            })
          }
          className="w-full h-9 px-2.5 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-xs text-[#102A43] dark:text-white"
        >
          <option value="all">{tr('All Ownership', 'सभी स्वामित्व')}</option>
          <option value="government">{tr('Government / Public', 'सरकारी / सार्वजनिक')}</option>
          <option value="private">{tr('Private / Trust', 'निजी / ट्रस्ट')}</option>
          <option value="other">{tr('Other', 'अन्य')}</option>
        </select>
      </div>
    </div>
  );

  return (
    <div className="rounded-2xl bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E] p-3.5 sm:p-4 shadow-xs space-y-3">
      {/* Row 1: Prominent standalone search field */}
      <div>
        <label
          htmlFor="caregraph-facility-search"
          className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5"
        >
          {tr('Search Facility Directory', 'स्वास्थ्य केंद्र निर्देशिका खोजें')}
        </label>
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            id="caregraph-facility-search"
            type="text"
            value={filters.searchQuery}
            onChange={(e) => onChange({ ...filters, searchQuery: e.target.value })}
            placeholder={tr(
              'Search hospital name, PHC/CHC/Sub-centre, district, or address...',
              'अस्पताल नाम, पीएचसी/सीएचसी/उप-केंद्र, जिला या पता खोजें...'
            )}
            className="w-full h-10 pl-10 pr-9 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-[13.5px] text-[#102A43] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#087E8B]/35 focus:border-[#087E8B] transition-shadow"
          />
          {filters.searchQuery && (
            <button
              type="button"
              onClick={() => onChange({ ...filters, searchQuery: '' })}
              aria-label={tr('Clear search query', 'खोज साफ़ करें')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-[#102A43] dark:hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Row 2: Desktop aligned filter toolbar */}
      <div className="hidden md:grid md:grid-cols-12 gap-2.5 items-end">
        <div className="md:col-span-3">
          <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
            {tr('State / UT', 'राज्य / केंद्र शासित प्रदेश')}
          </label>
          <select
            value={filters.stateFilter}
            onChange={(e) =>
              onChange({ ...filters, stateFilter: e.target.value, districtFilter: 'all' })
            }
            className="w-full h-9 px-2.5 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-[12.5px] text-[#102A43] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#087E8B]/35"
          >
            <option value="all">{tr('All States', 'सभी राज्य')}</option>
            {availableStates.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-3">
          <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
            {tr('District', 'जिला')}
          </label>
          <select
            value={filters.districtFilter}
            onChange={(e) => onChange({ ...filters, districtFilter: e.target.value })}
            className="w-full h-9 px-2.5 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-[12.5px] text-[#102A43] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#087E8B]/35"
          >
            <option value="all">{tr('All Districts', 'सभी जिले')}</option>
            {availableDistricts.map((dist) => (
              <option key={dist} value={dist}>
                {dist}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2">
          <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
            {tr('Category', 'श्रेणी')}
          </label>
          <select
            value={filters.categoryFilter}
            onChange={(e) =>
              onChange({ ...filters, categoryFilter: e.target.value as FacilityCategoryFilter })
            }
            className="w-full h-9 px-2.5 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-[12.5px] text-[#102A43] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#087E8B]/35"
          >
            <option value="all">{tr('All Categories', 'सभी श्रेणियाँ')}</option>
            <option value="hospital">{tr('Hospitals', 'अस्पताल')}</option>
            <option value="clinic_emergency">{tr('PHC / CHC / Clinic', 'पीएचसी / सीएचसी / क्लिनिक')}</option>
            <option value="blood_pharmacy">{tr('Blood / Pharmacy', 'ब्लड / फ़ार्मेसी')}</option>
          </select>
        </div>

        <div className="md:col-span-2">
          <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
            {tr('Data Source', 'डेटा स्रोत')}
          </label>
          <select
            value={filters.sourceFilter}
            onChange={(e) =>
              onChange({ ...filters, sourceFilter: e.target.value as FacilitySourceFilter })
            }
            className="w-full h-9 px-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-[12.5px] text-[#102A43] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#087E8B]/35"
          >
            <option value="all">{tr('All Sources', 'सभी स्रोत')}</option>
            <option value="operational">{tr('SURAKSHA Staff', 'SURAKSHA स्टाफ़')}</option>
            <option value="hospital_directory">{tr('National Directory', 'राष्ट्रीय निर्देशिका')}</option>
            <option value="esri_external">{tr('ESRI Health', 'ESRI स्वास्थ्य')}</option>
            <option value="google_places">{tr('Google Places', 'Google Places')}</option>
          </select>
        </div>

        <div className="md:col-span-2 relative" ref={popoverRef}>
          <button
            type="button"
            onClick={() => setDrawerOpen((v) => !v)}
            className={`w-full h-9 px-2.5 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
              advancedCount > 0 || drawerOpen
                ? 'border-[#087E8B] bg-[#087E8B]/10 text-[#087E8B] dark:text-[#12A6A0]'
                : 'border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-slate-700 dark:text-slate-200 hover:border-[#087E8B]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
            <span>{tr('Filters', 'फ़िल्टर')}</span>
            {advancedCount > 0 && (
              <span className="min-w-4 h-4 px-1 rounded-full bg-[#087E8B] text-white text-xs flex items-center justify-center tabular-nums">
                {advancedCount}
              </span>
            )}
            <ChevronDown className="w-3 h-3 shrink-0" />
          </button>

          {drawerOpen && (
            <div className="hidden md:block absolute right-0 mt-2 w-72 rounded-2xl bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E] shadow-xl p-4 space-y-3 z-40">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#102A43] dark:text-white">
                  {tr('Advanced Directory Filters', 'उन्नत निर्देशिका फ़िल्टर')}
                </span>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label={tr('Close advanced filters', 'उन्नत फ़िल्टर बंद करें')}
                  className="p-1 rounded-md text-slate-400 hover:text-[#102A43] dark:hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              {renderAdvancedFields()}
            </div>
          )}
        </div>
      </div>

      {/* Row 2 Mobile: Horizontal scrollable filter strip + slide-over button */}
      <div className="md:hidden space-y-2">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className={`h-8 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 ${
              advancedCount > 0 || filters.stateFilter !== 'all' || filters.districtFilter !== 'all'
                ? 'border-[#087E8B] bg-[#087E8B]/10 text-[#087E8B] dark:text-[#12A6A0]'
                : 'border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-slate-700 dark:text-slate-200'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>{tr('Filters', 'फ़िल्टर')}</span>
            {activeChips.length > 0 && (
              <span className="min-w-4 h-4 px-1 rounded-full bg-[#087E8B] text-white text-xs flex items-center justify-center tabular-nums">
                {activeChips.length}
              </span>
            )}
          </button>

          <select
            aria-label={tr('State filter', 'राज्य फ़िल्टर')}
            value={filters.stateFilter}
            onChange={(e) =>
              onChange({ ...filters, stateFilter: e.target.value, districtFilter: 'all' })
            }
            className="h-8 px-2.5 rounded-lg border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-xs text-[#102A43] dark:text-white shrink-0 max-w-[160px]"
          >
            <option value="all">{tr('State: All', 'राज्य: सभी')}</option>
            {availableStates.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <select
            aria-label={tr('Category filter', 'श्रेणी फ़िल्टर')}
            value={filters.categoryFilter}
            onChange={(e) =>
              onChange({ ...filters, categoryFilter: e.target.value as FacilityCategoryFilter })
            }
            className="h-8 px-2.5 rounded-lg border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-xs text-[#102A43] dark:text-white shrink-0"
          >
            <option value="all">{tr('Category: All', 'श्रेणी: सभी')}</option>
            <option value="hospital">{tr('Hospitals', 'अस्पताल')}</option>
            <option value="clinic_emergency">{tr('PHC / CHC / Clinic', 'पीएचसी / सीएचसी / क्लिनिक')}</option>
            <option value="blood_pharmacy">{tr('Blood / Pharmacy', 'ब्लड / फ़ार्मेसी')}</option>
          </select>

          <button
            type="button"
            onClick={() =>
              onChange({
                ...filters,
                coordsFilter: filters.coordsFilter === 'with_coords' ? 'all' : 'with_coords',
              })
            }
            className={`h-8 px-2.5 rounded-lg border text-xs font-semibold shrink-0 whitespace-nowrap ${
              filters.coordsFilter === 'with_coords'
                ? 'border-[#087E8B] bg-[#087E8B] text-white'
                : 'border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-slate-700 dark:text-slate-200'
            }`}
          >
            {tr('Has Coordinates', 'निर्देशांक उपलब्ध')}
          </button>
        </div>
      </div>

      {/* Active filter chips */}
      {activeChips.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {activeChips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              onClick={chip.onRemove}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#E7F0F4] dark:bg-[#173B57] text-[#102A43] dark:text-white text-xs font-medium hover:bg-[#DCE6EE] dark:hover:bg-[#1E4A6D] transition-colors"
            >
              <span className="truncate max-w-[200px]">{chip.label}</span>
              <X className="w-3 h-3 text-slate-500 dark:text-slate-300 shrink-0" />
            </button>
          ))}
        </div>
      )}

      {/* Row 3: Single canonical result count + Reset Filters */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#DCE6EE]/70 dark:border-[#234B6E] text-xs">
        <span className="text-slate-600 dark:text-slate-300 tabular-nums">
          {totalMatchingCount === 0 ? (
            tr('0 matching facilities', '0 मेल खाने वाले केंद्र')
          ) : language === 'hi' ? (
            <>
              <strong className="text-[#102A43] dark:text-white">
                {totalMatchingCount.toLocaleString(locale)}
              </strong>{' '}
              में से{' '}
              <strong className="text-[#102A43] dark:text-white">
                {startIdx.toLocaleString(locale)}–{endIdx.toLocaleString(locale)}
              </strong>{' '}
              केंद्र दिखाए जा रहे हैं
            </>
          ) : (
            <>
              Showing{' '}
              <strong className="text-[#102A43] dark:text-white">
                {startIdx.toLocaleString(locale)}–{endIdx.toLocaleString(locale)}
              </strong>{' '}
              of{' '}
              <strong className="text-[#102A43] dark:text-white">
                {totalMatchingCount.toLocaleString(locale)}
              </strong>{' '}
              facilities
            </>
          )}
        </span>

        <button
          type="button"
          onClick={onReset}
          disabled={activeChips.length === 0}
          className="inline-flex items-center gap-1 text-xs font-semibold text-[#087E8B] dark:text-[#12A6A0] hover:underline disabled:opacity-45 disabled:no-underline"
        >
          <RotateCcw className="w-3 h-3" />
          <span>{tr('Reset Filters', 'फ़िल्टर रीसेट करें')}</span>
        </button>
      </div>

      {/* Mobile slide-over filters panel */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 md:hidden flex justify-end"
          role="dialog"
          aria-modal="true"
        >
          <div
            onClick={() => setDrawerOpen(false)}
            className="fixed inset-0 bg-[#102A43]/50 backdrop-blur-[1px]"
          />
          <div className="relative z-10 w-full max-w-xs bg-white dark:bg-[#102A43] h-full shadow-2xl border-l border-[#DCE6EE] dark:border-[#234B6E] flex flex-col">
            <div className="px-4 py-3.5 border-b border-[#DCE6EE] dark:border-[#234B6E] flex items-center justify-between">
              <span className="text-sm font-bold text-[#102A43] dark:text-white">
                {tr('Filter Healthcare Directory', 'स्वास्थ्य निर्देशिका फ़िल्टर करें')}
              </span>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label={tr('Close mobile filters', 'मोबाइल फ़िल्टर बंद करें')}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-[#173B57]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 overflow-y-auto flex-1">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {tr('State / UT', 'राज्य / केंद्र शासित प्रदेश')}
                </label>
                <select
                  value={filters.stateFilter}
                  onChange={(e) =>
                    onChange({ ...filters, stateFilter: e.target.value, districtFilter: 'all' })
                  }
                  className="w-full h-9 px-2.5 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-xs"
                >
                  <option value="all">{tr('All States', 'सभी राज्य')}</option>
                  {availableStates.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {tr('District', 'जिला')}
                </label>
                <select
                  value={filters.districtFilter}
                  onChange={(e) => onChange({ ...filters, districtFilter: e.target.value })}
                  className="w-full h-9 px-2.5 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-xs"
                >
                  <option value="all">{tr('All Districts', 'सभी जिले')}</option>
                  {availableDistricts.map((dist) => (
                    <option key={dist} value={dist}>
                      {dist}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {tr('Data Source', 'डेटा स्रोत')}
                </label>
                <select
                  value={filters.sourceFilter}
                  onChange={(e) =>
                    onChange({ ...filters, sourceFilter: e.target.value as FacilitySourceFilter })
                  }
                  className="w-full h-9 px-2.5 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-xs"
                >
                  <option value="all">{tr('All Sources', 'सभी स्रोत')}</option>
                  <option value="operational">{tr('SURAKSHA Staff / Operational', 'SURAKSHA स्टाफ़ / परिचालन')}</option>
                  <option value="hospital_directory">{tr('National Hospital Directory', 'राष्ट्रीय अस्पताल निर्देशिका')}</option>
                  <option value="esri_external">{tr('ESRI Health Facilities', 'ESRI स्वास्थ्य केंद्र')}</option>
                  <option value="google_places">{tr('Google Places Discovery', 'Google Places खोज')}</option>
                </select>
              </div>
              {renderAdvancedFields()}
            </div>
            <div className="p-4 border-t border-[#DCE6EE] dark:border-[#234B6E] flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  onReset();
                  setDrawerOpen(false);
                }}
                className="px-3 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] text-xs font-semibold text-slate-600 dark:text-slate-300"
              >
                {tr('Reset All', 'सभी रीसेट करें')}
              </button>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="px-4 py-2 rounded-xl bg-[#087E8B] text-white text-xs font-semibold"
              >
                {tr('Apply Filters', 'फ़िल्टर लागू करें')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
