import React, { useMemo } from 'react';
import { HeartHandshake, MapPin } from 'lucide-react';
import { isValidIndiaCoordinate } from '../../data/indianStatesDistricts';
import type { FamilyLinkCase, IncidentContext, UserRole } from '../../types/suraksha';
import { useLanguage } from '../../i18n/LanguageContext';
import { GoogleSurakshaMap } from '../map/GoogleSurakshaMap';
import { StatusBadge, formatTimestamp, type SurakshaStatusTone } from '../ui/EvidenceBadge';
import { FamilyTimeline } from './FamilyTimeline';
import { mapFamilyStatusToUi } from './types';

interface FamilyCaseDetailsProps {
  familyCase: FamilyLinkCase | null;
  activeIncident: IncidentContext | null;
  role: UserRole;
  isStaff: boolean;
  mapsAvailable?: boolean;
  quotaExhausted?: boolean;
}

function getCaseTypeLabel(caseType: string, tr: (en: string, hi: string) => string): string {
  if (caseType === 'i_am_safe') return tr('I Am Safe', 'मैं सुरक्षित हूँ');
  if (caseType === 'missing_person') return tr('Missing Inquiry', 'लापता व्यक्ति खोज');
  if (caseType === 'rescued_person') return tr('Rescued / Shelter', 'बचाया गया / आश्रय');
  return caseType.replace(/_/g, ' ');
}

function getAgeBandLabel(ageBand: string, tr: (en: string, hi: string) => string): string {
  if (ageBand === 'Child (0-12)') return tr('Child (0-12)', 'बच्चा (0-12)');
  if (ageBand === 'Youth (13-17)') return tr('Youth (13-17)', 'किशोर (13-17)');
  if (ageBand === 'Adult (18-59)') return tr('Adult (18-59)', 'वयस्क (18-59)');
  if (ageBand === 'Older Adult (60+)') return tr('Older Adult (60+)', 'वरिष्ठ नागरिक (60+)');
  if (ageBand === 'Unknown') return tr('Unknown', 'अज्ञात');
  return ageBand;
}

export const FamilyCaseDetails: React.FC<FamilyCaseDetailsProps> = ({
  familyCase,
  activeIncident,
  role,
  isStaff,
  mapsAvailable = Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY),
  quotaExhausted = Boolean(typeof window !== 'undefined' && window.__surakshaMapsQuotaExhausted),
}) => {
  const { language, tr } = useLanguage();
  const hasLocation = Boolean(
    familyCase && isValidIndiaCoordinate(familyCase.consentLat, familyCase.consentLng)
  );

  const mapContext = useMemo<IncidentContext | null>(() => {
    if (!familyCase || !isValidIndiaCoordinate(familyCase.consentLat, familyCase.consentLng)) {
      return null;
    }
    return {
      id: `case-loc-${familyCase.id}`,
      locationName: familyCase.lastKnownLocation || familyCase.district,
      stateName: familyCase.stateName,
      districtName: familyCase.district,
      lat: familyCase.consentLat as number,
      lng: familyCase.consentLng as number,
      disasterType: activeIncident?.disasterType || 'Flood',
      radiusKm: 5,
      isTraining: Boolean(activeIncident?.isTraining),
      createdByName: 'Consented Case Pin',
      createdAt: familyCase.createdAt,
      updatedAt: familyCase.updatedAt,
    };
  }, [familyCase, activeIncident]);

  return (
    <div className="rounded-2xl bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E] p-5 space-y-4 shadow-xs">
      <div className="flex items-center justify-between border-b border-[#DCE6EE] dark:border-[#234B6E] pb-3">
        <div className="flex items-center gap-2">
          <HeartHandshake className="w-4 h-4 text-[#087E8B]" />
          <h2 className="suraksha-card-title text-[#102A43] dark:text-white">
            {tr('Case Details & Timeline', 'केस विवरण एवं समयरेखा')}
          </h2>
        </div>
        {familyCase && (
          <StatusBadge status={mapFamilyStatusToUi(familyCase.status) as SurakshaStatusTone} />
        )}
      </div>

      {!familyCase ? (
        <div className="py-12 text-center space-y-2 text-sm text-slate-500 dark:text-slate-400">
          <p className="font-semibold text-[#102A43] dark:text-slate-200">
            {isStaff
              ? tr('Select a FamilyLink dossier to inspect', 'समीक्षा के लिए एक FamilyLink केस चुनें')
              : tr('Track your private case or check in safely', 'अपना निजी केस ट्रैक करें या सुरक्षित चेक-इन दर्ज करें')}
          </p>
          <p className="text-xs max-w-md mx-auto">
            {isStaff
              ? tr(
                  'Click any case on the left or look up a Reference + Claim Code to inspect masked descriptors, consent, and audit history.',
                  'गोपनीय विवरण, सहमति और ऑडिट इतिहास देखने के लिए बाईं ओर किसी भी केस पर क्लिक करें या संदर्भ + क्लेम कोड से खोजें।'
                )
              : tr(
                  'Use Track Case (Ref + Claim Code) on the left to inspect your case timeline and consented location updates.',
                  'अपने केस की समयरेखा और सहमति-आधारित स्थान अपडेट देखने के लिए बाईं ओर "केस ट्रैक करें" का उपयोग करें।'
                )}
          </p>
        </div>
      ) : (
        <div className="space-y-4 text-sm">
          {/* Masked Subject Header Card */}
          <div className="p-4 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-xs font-bold text-[#087E8B] dark:text-[#12A6A0]">
                {familyCase.trackingCode}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {getCaseTypeLabel(familyCase.caseType, tr)}
              </span>
            </div>
            <div className="text-base font-semibold text-[#102A43] dark:text-white">
              {familyCase.maskedSubjectRef} ({getAgeBandLabel(familyCase.ageBand, tr)})
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-300">
              {familyCase.lastKnownLocation} · {familyCase.district}, {familyCase.stateName}
            </div>
          </div>

          {/* Structured Key-Value Metadata */}
          <div className="rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] divide-y divide-[#DCE6EE] dark:divide-[#234B6E] text-xs">
            <div className="p-3 flex justify-between gap-3">
              <span className="text-slate-500 dark:text-slate-400">
                {tr('Last Known Time', 'अंतिम ज्ञात समय')}
              </span>
              <strong className="text-[#102A43] dark:text-white text-right">
                {familyCase.lastKnownTime}
              </strong>
            </div>
            <div className="p-3 flex justify-between gap-3">
              <span className="text-slate-500 dark:text-slate-400">
                {tr('Notification Consent', 'सूचना सहमति')}
              </span>
              <strong className="text-[#102A43] dark:text-white text-right">
                {familyCase.consentForNotification ? tr('Granted', 'स्वीकृत') : tr('Not granted', 'अस्वीकृत')}
              </strong>
            </div>
            <div className="p-3 flex justify-between gap-3">
              <span className="text-slate-500 dark:text-slate-400">
                {tr('Non-Sensitive Descriptors', 'गैर-संवेदनशील पहचान विवरण')}
              </span>
              <strong className="text-[#102A43] dark:text-white text-right max-w-xs">
                {familyCase.nonSensitiveDescriptors}
              </strong>
            </div>
            {familyCase.shelterOrFacilityName && (
              <div className="p-3 flex justify-between gap-3">
                <span className="text-slate-500 dark:text-slate-400">
                  {tr('Protected Shelter / Hospital', 'संरक्षित आश्रय / अस्पताल')}
                </span>
                <strong className="text-[#26966F] dark:text-[#3FC093] text-right">
                  {familyCase.shelterOrFacilityName}
                </strong>
              </div>
            )}
            {familyCase.humanVerifiedBy && (
              <div className="p-3 flex justify-between gap-3">
                <span className="text-slate-500 dark:text-slate-400">
                  {tr('Verified By', 'सत्यापनकर्ता')}
                </span>
                <strong className="text-[#26966F] dark:text-[#3FC093] text-right tabular-nums">
                  {familyCase.humanVerifiedBy} ({formatTimestamp(familyCase.humanVerifiedAt, language)})
                </strong>
              </div>
            )}
          </div>

          {/* Timeline & 6-Step Progress */}
          <FamilyTimeline familyCase={familyCase} />

          {/* Consented GPS Pin Map (Only when valid coordinates were explicitly consented) */}
          <div className="pt-2 border-t border-[#DCE6EE] dark:border-[#234B6E] space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#102A43] dark:text-white flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#087E8B]" />
                <span>{tr('Consented Location Pin', 'सहमति-आधारित स्थान पिन')}</span>
              </span>
              {hasLocation &&
              typeof familyCase.consentLat === 'number' &&
              typeof familyCase.consentLng === 'number' ? (
                <span className="font-mono text-[#087E8B] dark:text-[#12A6A0] tabular-nums">
                  {familyCase.consentLat.toFixed(4)}, {familyCase.consentLng.toFixed(4)}
                </span>
              ) : (
                <span className="text-slate-500 dark:text-slate-400">
                  {tr('Not shared', 'साझा नहीं किया गया')}
                </span>
              )}
            </div>

            {hasLocation && mapContext ? (
              <GoogleSurakshaMap
                activeIncident={mapContext}
                sachetAlerts={[]}
                operationalFacilities={[]}
                discoveredPlaces={[]}
                rescueRequests={[]}
                rescueUnits={[]}
                roadDisruptions={[]}
                role={role}
                heightClass="h-[220px]"
                mapsKeyConfigured={mapsAvailable}
                quotaExhausted={quotaExhausted}
              />
            ) : (
              <div className="p-3 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] text-xs text-slate-500 dark:text-slate-400">
                {tr(
                  'No GPS pin attached — location privacy preserved until consented.',
                  'कोई GPS पिन संलग्न नहीं — सहमति मिलने तक स्थान गोपनीयता सुरक्षित रखी गई है।'
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

