import React, { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { CheckCircle2, ChevronDown, ChevronUp, MapPin, Phone, Plus } from 'lucide-react';
import { StatusBadge } from '../ui/EvidenceBadge';
import { useLanguage } from '../../i18n/LanguageContext';
import type { UnifiedHospitalItem } from './types';

interface HospitalCardProps {
  hospital: UnifiedHospitalItem;
  selected: boolean;
  canVerify: boolean;
  canWrite: boolean;
  registering: boolean;
  onSelect: () => void;
  onVerify?: () => void;
  onOnboard?: () => void;
}

export const HospitalCard: React.FC<HospitalCardProps> = ({
  hospital,
  selected,
  canVerify,
  canWrite,
  registering,
  onSelect,
  onVerify,
  onOnboard,
}) => {
  const { tr } = useLanguage();
  const prefersReduced = useReducedMotion();
  const [expanded, setExpanded] = useState(false);

  const hasRealAddress =
    Boolean(hospital.address) &&
    hospital.address.trim().toLowerCase() !==
      `${hospital.districtName}, ${hospital.stateName}`.trim().toLowerCase();

  const cap = hospital.capacitySummary ?? null;
  const hasOperationalMetrics =
    hospital.icuBeds !== null ||
    hospital.dialysisStations !== null ||
    hospital.oxygenHours !== null ||
    hospital.backupPowerHours !== null;

  const hasAnyCapacity = hasOperationalMetrics || Boolean(cap) || hospital.directoryTotalBeds != null;
  const hasExtraDetails = Boolean(
    hospital.directorySpecialties ||
      hospital.directoryFacilities ||
      hospital.serverRecord?.medicineSystem ||
      hospital.serverRecord?.accreditation ||
      hospital.serverRecord?.emergencyNumber
  );

  const referenceDateLabel =
    hospital.capacitySummary?.reportDate ||
    hospital.directorySourceAsOf ||
    (hospital.updatedAt ? hospital.updatedAt.slice(0, 10) : null);

  return (
    <motion.article
      data-hospital-id={hospital.id}
      onClick={onSelect}
      whileHover={prefersReduced ? undefined : { scale: 1.003 }}
      whileTap={prefersReduced ? undefined : { scale: 0.997 }}
      transition={{ duration: 0.14 }}
      className={`rounded-xl bg-white dark:bg-[#102A43] border p-3.5 sm:p-4 space-y-2.5 cursor-pointer transition-colors ${
        selected
          ? 'border-[#F28C38] ring-2 ring-[#F28C38]/25 shadow-sm'
          : 'border-[#DCE6EE] dark:border-[#234B6E] hover:border-[#087E8B]/70'
      }`}
    >
      {/* 1. Facility name & Status badge + 2. Facility category + 3. District & state + 4. Address */}
      <div className="flex items-start justify-between gap-2.5">
        <div className="min-w-0 space-y-0.5">
          <h3 className="text-[14.5px] font-bold leading-snug text-[#102A43] dark:text-white break-words">
            {hospital.name}
          </h3>
          <div className="text-[12.5px] font-medium text-[#087E8B] dark:text-[#12A6A0]">
            {hospital.facilityType}
          </div>
          <div className="text-[12px] text-slate-600 dark:text-slate-300">
            {hospital.districtName}, {hospital.stateName}
          </div>
          {hasRealAddress && (
            <div className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
              {hospital.address}
            </div>
          )}
        </div>
        <StatusBadge status={hospital.statusTone} />
      </div>

      {/* 5. Contact number (only prominent when present) & 6. Map coordinates status */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-slate-600 dark:text-slate-300">
        {hospital.phone ? (
          <a
            href={`tel:${hospital.phone}`}
            onClick={(e) => e.stopPropagation()}
            className="inline-flex items-center gap-1.5 font-semibold text-[#087E8B] dark:text-[#12A6A0] hover:underline tabular-nums"
          >
            <Phone className="w-3.5 h-3.5 shrink-0" />
            <span>{hospital.phone}</span>
          </a>
        ) : null}

        <span className="inline-flex items-center gap-1.5 tabular-nums">
          <MapPin
            className={`w-3.5 h-3.5 shrink-0 ${
              hospital.hasValidCoords ? 'text-[#26966F]' : 'text-slate-400'
            }`}
          />
          <span>
            {hospital.hasValidCoords && hospital.lat !== null && hospital.lng !== null
              ? `${hospital.lat.toFixed(4)}, ${hospital.lng.toFixed(4)}`
              : tr('Map coordinates not listed', 'मानचित्र निर्देशांक दर्ज नहीं')}
          </span>
        </span>
      </div>

      {/* Capacity block ONLY when operational or snapshot capacity exists; otherwise 1 clean line */}
      {hasAnyCapacity ? (
        <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE]/80 dark:border-[#1E3A56] px-3 py-2 space-y-1.5">
          {hasOperationalMetrics && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs tabular-nums">
              {hospital.icuBeds !== null && (
                <span>
                  <span className="text-slate-500 dark:text-slate-400">{tr('ICU Beds:', 'आईसीयू बेड:')} </span>
                  <strong className="text-[#102A43] dark:text-white">{hospital.icuBeds}</strong>
                </span>
              )}
              {hospital.dialysisStations !== null && (
                <span>
                  <span className="text-slate-500 dark:text-slate-400">{tr('Dialysis:', 'डायलिसिस:')} </span>
                  <strong className="text-[#102A43] dark:text-white">
                    {hospital.dialysisStations} {tr('stn', 'स्टेशन')}
                  </strong>
                </span>
              )}
              {hospital.oxygenHours !== null && (
                <span>
                  <span className="text-slate-500 dark:text-slate-400">{tr('O₂ Reserve:', 'ऑक्सीजन भंडार:')} </span>
                  <strong className="text-[#102A43] dark:text-white">{hospital.oxygenHours}{tr('h', ' घंटे')}</strong>
                </span>
              )}
              {hospital.backupPowerHours !== null && (
                <span>
                  <span className="text-slate-500 dark:text-slate-400">{tr('Power:', 'बैकअप बिजली:')} </span>
                  <strong className="text-[#102A43] dark:text-white">
                    {hospital.backupPowerHours}{tr('h', ' घंटे')}
                  </strong>
                </span>
              )}
            </div>
          )}

          {cap && (
            <div className="space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[#087E8B] dark:text-[#12A6A0]">
                <span>{tr('Historical Hospital Capacity Snapshot (Not Live)', 'ऐतिहासिक अस्पताल क्षमता स्नैपशॉट (लाइव नहीं)')}</span>
                <span className="tabular-nums">{tr('Reported:', 'रिपोर्ट तिथि:')} {cap.reportDate}</span>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs tabular-nums text-[#102A43] dark:text-slate-200">
                {cap.totalBeds !== null && (
                  <span>
                    {tr('Total Beds:', 'कुल बेड:')} <strong>{cap.totalBeds}</strong>
                  </span>
                )}
                {cap.icuBedsTotal !== null && (
                  <span>
                    {tr('ICU:', 'आईसीयू:')} <strong>{cap.icuBedsTotal}</strong>
                  </span>
                )}
                {cap.oxygenBedsTotal !== null && (
                  <span>
                    {tr('O₂ Beds:', 'ऑक्सीजन बेड:')} <strong>{cap.oxygenBedsTotal}</strong>
                  </span>
                )}
                {cap.vacantBeds !== null && (
                  <span>
                    {tr(`Vacant (as of ${cap.reportDate}):`, `खाली (${cap.reportDate} तक):`)} <strong>{cap.vacantBeds}</strong>
                  </span>
                )}
              </div>
            </div>
          )}

          {!cap && hospital.directoryTotalBeds != null && (
            <div className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
              <span>{tr('Directory Reference Total Beds (Not live availability)', 'निर्देशिका संदर्भ कुल बेड (लाइव उपलब्धता नहीं)')}</span>
              <strong className="text-[#087E8B] dark:text-[#12A6A0]">
                {hospital.directoryTotalBeds}
              </strong>
            </div>
          )}
        </div>
      ) : (
        <div className="text-xs text-slate-500 dark:text-slate-400 pt-1 border-t border-[#DCE6EE]/60 dark:border-[#1E3A56]">
          {tr('Hospital capacity data not reported by source.', 'स्रोत द्वारा अस्पताल क्षमता डेटा दर्ज नहीं किया गया है।')}
        </div>
      )}

      {/* Progressive disclosure for specialties & extra details when present */}
      {hasExtraDetails && expanded && (
        <div className="rounded-xl bg-[#F4F7FA]/70 dark:bg-[#0D2134]/70 border border-[#DCE6EE]/70 dark:border-[#1E3A56] px-3 py-2 space-y-1 text-xs text-slate-600 dark:text-slate-300">
          {hospital.directorySpecialties && (
            <div>
              <strong className="text-[#102A43] dark:text-white">{tr('Specialties:', 'विशेषज्ञताएँ:')} </strong>
              <span>{hospital.directorySpecialties}</span>
            </div>
          )}
          {hospital.directoryFacilities && (
            <div>
              <strong className="text-[#102A43] dark:text-white">{tr('Services / Facilities:', 'सेवाएँ / सुविधाएँ:')} </strong>
              <span>{hospital.directoryFacilities}</span>
            </div>
          )}
          {hospital.serverRecord?.medicineSystem && (
            <div>
              <strong className="text-[#102A43] dark:text-white">{tr('System:', 'चिकित्सा प्रणाली:')} </strong>
              <span>{hospital.serverRecord.medicineSystem}</span>
            </div>
          )}
        </div>
      )}

      {/* 7. Source & reference date + quick actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-xs">
        <span className="text-slate-500 dark:text-slate-400 truncate max-w-full">
          {hospital.sourceLabel}
          {referenceDateLabel ? ` · ${tr('Ref:', 'संदर्भ:')} ${referenceDateLabel}` : ''}
        </span>

        <div className="flex items-center gap-1.5 shrink-0">
          {hasExtraDetails && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setExpanded((v) => !v);
              }}
              className="inline-flex items-center gap-0.5 px-2 py-1 rounded-lg border border-[#DCE6EE] dark:border-[#234B6E] text-slate-600 dark:text-slate-300 hover:border-[#087E8B] text-xs font-semibold"
            >
              <span>{expanded ? tr('Hide details', 'विवरण छिपाएँ') : tr('Show details', 'विवरण देखें')}</span>
              {expanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </button>
          )}
          {hospital.kind === 'discovered' && canWrite && onOnboard && (
            <button
              type="button"
              disabled={registering}
              onClick={(e) => {
                e.stopPropagation();
                onOnboard();
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#087E8B] hover:bg-[#066974] text-white text-xs font-semibold"
            >
              <Plus className="w-3 h-3" />
              <span>{registering ? '...' : tr('Onboard', 'पंजीकृत करें')}</span>
            </button>
          )}
          {hospital.kind === 'operational' &&
            canVerify &&
            hospital.operationalRecord?.verificationStatus !== 'Verified' &&
            onVerify && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onVerify();
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#26966F] hover:bg-[#1f7d5c] text-white text-xs font-semibold"
              >
                <CheckCircle2 className="w-3 h-3" />
                <span>{tr('Verify', 'सत्यापित करें')}</span>
              </button>
            )}
          <span className="px-2.5 py-1 rounded-lg border border-[#DCE6EE] dark:border-[#234B6E] text-[#087E8B] dark:text-[#12A6A0] font-semibold">
            {hospital.hasValidCoords ? tr('Inspect & Focus', 'विवरण और मानचित्र') : tr('Inspect', 'विवरण देखें')}
          </span>
        </div>
      </div>
    </motion.article>
  );
};
