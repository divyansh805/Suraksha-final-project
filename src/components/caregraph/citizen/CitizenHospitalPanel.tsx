import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  ArrowRight,
  ChevronDown,
  Cross,
  Filter,
  MapPin,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Stethoscope,
  X,
} from 'lucide-react';
import type { UnifiedHospitalItem } from '../types';
import type { CitizenFacilityFilter, CitizenHospitalEntry } from './citizenUtils';
import { useLanguage } from '../../../i18n/LanguageContext';

interface CitizenHospitalPanelProps {
  hospitals: CitizenHospitalEntry[];
  totalCountInRadius: number;
  radiusKm: number;
  activeFilter: CitizenFacilityFilter;
  searchQuery: string;
  selectedHospitalId: string | null;
  routeTargetHospitalId: string | null;
  loading: boolean;
  error: string | null;
  onFilterChange: (filter: CitizenFacilityFilter) => void;
  onSearchChange: (q: string) => void;
  onSelectHospital: (entry: CitizenHospitalEntry) => void;
  onViewDetails: (unified: UnifiedHospitalItem) => void;
  onFindSafeRoute: (entry: CitizenHospitalEntry) => void;
  onRetry: () => void;
}

const INITIAL_VISIBLE_COUNT = 4;

const PRIMARY_TABS: Array<{ id: CitizenFacilityFilter; label: string }> = [
  { id: 'all', label: 'Nearby Healthcare' },
  { id: 'hospitals', label: 'Hospitals' },
  { id: 'emergency', label: 'Emergency Facilities' },
];

export const CitizenHospitalPanel: React.FC<CitizenHospitalPanelProps> = ({
  hospitals,
  totalCountInRadius,
  radiusKm,
  activeFilter,
  searchQuery,
  selectedHospitalId,
  routeTargetHospitalId,
  loading,
  error,
  onFilterChange,
  onSearchChange,
  onSelectHospital,
  onViewDetails,
  onRetry,
}) => {
  const prefersReduced = useReducedMotion();
  const { isHi, tr } = useLanguage();
  const [filterOpen, setFilterOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);

  // Reset pagination to compact view when filter/search/list changes substantially
  useEffect(() => {
    setShowAll(false);
  }, [activeFilter, searchQuery, radiusKm]);

  const visibleHospitals = showAll ? hospitals : hospitals.slice(0, INITIAL_VISIBLE_COUNT);
  const hasMore = hospitals.length > INITIAL_VISIBLE_COUNT;

  const hasSecondaryFilterActive = activeFilter === 'phc_chc' || searchQuery.trim().length > 0;
  const localizedTabs = PRIMARY_TABS.map((tab) => ({
    ...tab,
    label:
      tab.id === 'all'
        ? tr('Nearby Healthcare', 'नजदीकी स्वास्थ्य केंद्र')
        : tab.id === 'hospitals'
          ? tr('Hospitals', 'अस्पताल')
          : tr('Emergency Facilities', 'आपातकालीन केंद्र'),
  }));

  return (
    <section
      aria-label={tr('Nearby Healthcare Facilities', 'नजदीकी स्वास्थ्य सुविधाएँ')}
      className="suraksha-card p-4 flex flex-col h-full space-y-3"
    >
      {/* Top Tabs + Filter Dropdown Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {localizedTabs.map((tab) => {
            const active = activeFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onFilterChange(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap border transition-all duration-150 cursor-pointer ${
                  active
                    ? 'suraksha-gradient-pill border-transparent'
                    : 'bg-[#F4F7FA] dark:bg-[#0D2134] text-[#102A43]/80 dark:text-slate-300 border-[#DCE6EE] dark:border-[#234B6E] hover:border-[#0B8793]/50 hover:text-[#102A43] dark:hover:text-white'
                }`}
              >
                {tab.id === 'all' && <Stethoscope className="w-3.5 h-3.5 shrink-0" />}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setFilterOpen((v) => !v)}
          aria-expanded={filterOpen}
          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-semibold whitespace-nowrap transition-colors ${
            filterOpen || hasSecondaryFilterActive
              ? 'border-[#087E8B] bg-[#E7F0F4] dark:bg-[#173B57] text-[#087E8B] dark:text-[#12A6A0]'
              : 'border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-slate-600 dark:text-slate-300 hover:text-[#102A43]'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>{tr('Filter', 'फ़िल्टर')}</span>
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform duration-150 ${
              filterOpen ? 'rotate-180' : ''
            }`}
          />
        </button>
      </div>

      {/* Smooth Filter Dropdown Panel (Search + PHC/CHC) */}
      <AnimatePresence>
        {filterOpen && (
          <motion.div
            initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReduced ? { opacity: 1 } : { opacity: 0, y: -6 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA]/80 dark:bg-[#0D2134] p-3 space-y-2.5"
          >
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={tr('Search hospital, PHC/CHC, or street...', 'अस्पताल, PHC/CHC या सड़क खोजें...')}
                aria-label={tr('Filter nearby healthcare facilities', 'नजदीकी स्वास्थ्य सुविधाएँ फ़िल्टर करें')}
                className="w-full h-9 pl-8 pr-8 rounded-lg border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-xs text-[#102A43] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#087E8B]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  aria-label={tr('Clear search', 'खोज साफ़ करें')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() =>
                  onFilterChange(activeFilter === 'phc_chc' ? 'all' : 'phc_chc')
                }
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold transition-colors ${
                  activeFilter === 'phc_chc'
                    ? 'bg-[#087E8B] text-white border-[#087E8B]'
                    : 'bg-white dark:bg-[#102A43] text-slate-600 dark:text-slate-300 border-[#DCE6EE] dark:border-[#234B6E]'
                }`}
              >
                <Filter className="w-3 h-3" />
                <span>{tr('PHC / CHC Only', 'केवल PHC / CHC')}</span>
              </button>

              {(activeFilter !== 'all' || searchQuery) && (
                <button
                  type="button"
                  onClick={() => {
                    onFilterChange('all');
                    onSearchChange('');
                  }}
                  className="text-xs font-semibold text-[#087E8B] dark:text-[#12A6A0] hover:underline"
                >
                  {tr('Reset Filters', 'फ़िल्टर रीसेट करें')}
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Single Facility Count Line */}
      <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 px-0.5">
        <span className="inline-flex items-center gap-1.5 tabular-nums">
          <MapPin className="w-3.5 h-3.5 text-[#087E8B] shrink-0" />
          <span>
            {loading && hospitals.length === 0
              ? tr('Loading nearby facilities...', 'नजदीकी सुविधाएँ लोड हो रही हैं...')
              : hospitals.length === totalCountInRadius
                ? isHi
                  ? `${radiusKm} किमी दायरे में ${totalCountInRadius} में से ${visibleHospitals.length} सुविधाएँ दिख रही हैं`
                  : `Showing ${visibleHospitals.length} of ${totalCountInRadius} nearby facilities (${radiusKm} km)`
                : isHi
                  ? `${hospitals.length} मेल खाती सुविधाओं में से ${visibleHospitals.length} दिख रही हैं`
                  : `Showing ${visibleHospitals.length} of ${hospitals.length} matching facilities`}
          </span>
        </span>
      </div>

      {/* Compact Prioritized Cards List */}
      <div className="flex-1 space-y-2.5 overflow-y-auto pr-0.5 max-h-[540px]">
        {loading && hospitals.length === 0 ? (
          <div className="space-y-2.5">
            {[1, 2, 3, 4].map((idx) => (
              <div
                key={idx}
                className="h-24 rounded-2xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE]/70 dark:border-[#234B6E] animate-pulse"
              />
            ))}
          </div>
        ) : error && hospitals.length === 0 ? (
          <div className="rounded-2xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA]/60 dark:bg-[#0D2134] p-6 text-center space-y-3">
            <AlertCircle className="w-6 h-6 text-[#D94B4B] mx-auto" />
            <div className="space-y-1">
              <p className="text-xs font-semibold text-[#102A43] dark:text-white">
                {tr('Unable to load nearby healthcare directory', 'नजदीकी स्वास्थ्य निर्देशिका लोड नहीं हो सकी')}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">{error}</p>
            </div>
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#087E8B] text-white text-xs font-semibold"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{tr('Retry', 'पुनः प्रयास करें')}</span>
            </button>
          </div>
        ) : hospitals.length === 0 ? (
          <div className="rounded-2xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA]/60 dark:bg-[#0D2134] p-6 text-center space-y-2">
            <p className="text-xs font-semibold text-[#102A43] dark:text-white">
              {isHi
                ? `${radiusKm} किमी दायरे में इस फ़िल्टर से कोई सुविधा नहीं मिली`
                : `No facilities match this filter within ${radiusKm} km`}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {tr(
                'Try selecting “Nearby Healthcare”, clearing filters, or expanding your radius.',
                '“नजदीकी स्वास्थ्य केंद्र” चुनें, फ़िल्टर हटाएँ, या खोज दायरा बढ़ाएँ।'
              )}
            </p>
          </div>
        ) : (
          <>
            {visibleHospitals.map((item, idx) => {
              const isSelected =
                selectedHospitalId === item.id ||
                (!selectedHospitalId && idx === 0);
              const isRouting = routeTargetHospitalId === item.id;

              // Build up to 3 honest capability indicators strictly from real DB fields
              const realIndicators: Array<{ label: string; tone: 'green' | 'teal' | 'slate' }> = [];
              if (item.verificationTier === 'staff_verified') {
                realIndicators.push({ label: tr('Staff Verified', 'स्टाफ सत्यापित'), tone: 'green' });
              } else if (item.verificationTier === 'official_directory') {
                realIndicators.push({ label: tr('Verified Directory', 'सत्यापित निर्देशिका'), tone: 'green' });
              }
              if (item.isEmergencyCapable) {
                realIndicators.push({ label: tr('Emergency Ready', 'आपातकाल तैयार'), tone: 'green' });
              }
              if (item.hasIcu) {
                realIndicators.push({
                  label:
                    item.unified.icuBeds !== null
                      ? isHi
                        ? `${item.unified.icuBeds} ICU उपलब्ध`
                        : `${item.unified.icuBeds} ICU Avail.`
                      : tr('ICU Listed', 'ICU दर्ज'),
                  tone: 'teal',
                });
              }
              if (item.hasOxygen && realIndicators.length < 3) {
                realIndicators.push({
                  label:
                    item.unified.oxygenHours !== null
                      ? isHi
                        ? `ऑक्सीजन ${item.unified.oxygenHours} घंटे`
                        : `Oxygen ${item.unified.oxygenHours}h`
                      : tr('Oxygen Listed', 'ऑक्सीजन दर्ज'),
                  tone: 'teal',
                });
              }
              if (item.hasTrauma && realIndicators.length < 3) {
                realIndicators.push({ label: tr('Trauma Care', 'ट्रॉमा देखभाल'), tone: 'slate' });
              }
              if (item.hasBloodBank && realIndicators.length < 3) {
                realIndicators.push({ label: tr('Blood Bank', 'ब्लड बैंक'), tone: 'slate' });
              }
              if (realIndicators.length === 0) {
                realIndicators.push({ label: item.verificationLabel, tone: 'slate' });
              }

              return (
                <div
                  key={item.id}
                  onClick={() => onSelectHospital(item)}
                  className={`rounded-2xl border p-3.5 transition-all duration-150 cursor-pointer hover:-translate-y-[1px] ${
                    isRouting || isSelected
                      ? 'border-[#0B8793] bg-[#E8F4FA]/70 dark:bg-[#173B57]/70 shadow-xs'
                      : 'border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#0D2134]/80 hover:border-[#0B8793]/50 hover:bg-[#F4F8FC]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                          isRouting || isSelected
                            ? 'suraksha-gradient-pill'
                            : 'bg-[#E7F0F4] dark:bg-[#173B57] text-[#0B8793] dark:text-[#12A6A0]'
                        }`}
                      >
                        <Cross className="w-4 h-4" />
                      </div>

                      <div className="min-w-0">
                        <h3 className="text-[13.5px] font-bold text-[#102A43] dark:text-white leading-snug truncate">
                          {item.name}
                        </h3>
                        <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 truncate">
                          {item.facilityType} <span aria-hidden="true">·</span> {item.districtName}
                        </p>
                      </div>
                    </div>

                    <span className="inline-flex items-center gap-1 text-xs font-bold tabular-nums text-[#087E8B] dark:text-[#12A6A0] whitespace-nowrap shrink-0">
                      <MapPin className="w-3 h-3" />
                      <span>
                        {item.distanceKm !== null
                          ? `${item.distanceKm.toFixed(1)} ${tr('km', 'किमी')}`
                          : tr('Distance N/A', 'दूरी उपलब्ध नहीं')}
                      </span>
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 mt-3 pt-2 border-t border-[#DCE6EE]/60 dark:border-[#234B6E]/60">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      {realIndicators.slice(0, 3).map((ind) => (
                        <span
                          key={ind.label}
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium whitespace-nowrap ${
                            ind.tone === 'green'
                              ? 'bg-[#26966F]/10 text-[#1F7D5C] dark:text-[#3FC093]'
                              : ind.tone === 'teal'
                                ? 'bg-[#087E8B]/10 text-[#087E8B] dark:text-[#12A6A0]'
                                : 'bg-[#F4F7FA] dark:bg-[#102A43] text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {ind.label}
                        </span>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onViewDetails(item.unified);
                      }}
                      className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all shrink-0 cursor-pointer ${
                        isRouting || isSelected
                          ? 'suraksha-gradient-pill'
                          : 'border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#102A43] hover:border-[#0B8793] text-[#102A43] dark:text-white'
                      }`}
                    >
                      <span>{tr('View Details', 'विवरण देखें')}</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}

            {hasMore && (
              <div className="pt-1 flex justify-center">
                <button
                  type="button"
                  onClick={() => setShowAll((v) => !v)}
                  className="w-full py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] hover:border-[#087E8B] text-xs font-semibold text-[#087E8B] dark:text-[#12A6A0] transition-colors"
                >
                  {showAll
                    ? tr('Show Fewer Facilities', 'कम सुविधाएँ दिखाएँ')
                    : isHi
                      ? `और दिखाएँ (${hospitals.length - INITIAL_VISIBLE_COUNT} अधिक)`
                      : `Show More (${hospitals.length - INITIAL_VISIBLE_COUNT} more)`}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
};
