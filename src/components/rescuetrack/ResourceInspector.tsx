import React from 'react';
import {
  AlertTriangle,
  Ambulance,
  CheckCircle2,
  ExternalLink,
  LocateFixed,
  Navigation,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import {
  translateCareCategory,
  translateRescueCategory,
  translateRescueStatus,
  translateRescueUnitStatus,
  translateUrgency,
} from '../../i18n/translations';
import type {
  OperationalFacility,
  PrefilledTransportPlan,
  RequestStatus,
  RescueRequest,
  RescueUnit,
  RescueUnitStatus,
} from '../../types/suraksha';
import { StatusBadge, formatTimestamp } from '../ui/EvidenceBadge';
import { getFacilityTrustPresentation } from '../../utils/trustLabels';
import type { RescueInspectorSelection } from './types';

interface ResourceInspectorProps {
  selection: RescueInspectorSelection;
  units: RescueUnit[];
  operationalFacilities: OperationalFacility[];
  isStaff: boolean;
  canDispatch: boolean;
  canUpdateField: boolean;
  unitChoiceByReq: Record<string, string>;
  facChoiceByReq: Record<string, string>;
  onUnitChoiceChange: (reqId: string, unitId: string) => void;
  onFacChoiceChange: (reqId: string, facId: string) => void;
  onTransitionRequest: (req: RescueRequest, nextStatus: RequestStatus) => Promise<void>;
  onUpdateUnitStatus: (unitId: string, status: RescueUnitStatus) => Promise<void>;
  onShareUnitGps: (unit: RescueUnit) => Promise<void>;
  prefilledTransportPlan: PrefilledTransportPlan | null;
  confirmingPlan: boolean;
  onConfirmPrefilledPlan: () => Promise<void>;
  onClearPrefilledPlan?: () => void;
  onOpenAuthModal: () => void;
  isTraining: boolean;
}

function isReportedValue(val: string | null | undefined): val is string {
  if (!val) return false;
  const trimmed = val.trim().toLowerCase();
  return (
    trimmed.length > 0 &&
    trimmed !== 'not assigned' &&
    trimmed !== 'not reported' &&
    trimmed !== 'unknown' &&
    trimmed !== 'live tracking unavailable' &&
    trimmed !== 'location unknown' &&
    trimmed !== 'regional standby'
  );
}

export const ResourceInspector: React.FC<ResourceInspectorProps> = ({
  selection,
  units,
  operationalFacilities,
  isStaff,
  canDispatch,
  canUpdateField,
  unitChoiceByReq,
  facChoiceByReq,
  onUnitChoiceChange,
  onFacChoiceChange,
  onTransitionRequest,
  onUpdateUnitStatus,
  onShareUnitGps,
  prefilledTransportPlan,
  confirmingPlan,
  onConfirmPrefilledPlan,
  onClearPrefilledPlan,
  onOpenAuthModal,
  isTraining,
}) => {
  const { language, tr } = useLanguage();

  return (
    <div className="space-y-3.5">
      {/* CareClock -> RescueTrack Prefilled Transport Banner (if active) */}
      {prefilledTransportPlan && (
        <div className="rounded-2xl border border-[#087E8B] bg-[#E7F0F4]/80 dark:bg-[#0D2134] p-4 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wide text-[#087E8B] dark:text-[#12A6A0]">
                {tr('CareClock Transfer · Approval Required', 'CareClock स्थानांतरण · अनुमोदन आवश्यक')}
              </div>
              <h3 className="text-[14.5px] font-semibold text-[#102A43] dark:text-white mt-0.5">
                {prefilledTransportPlan.maskedPatientRef} ·{' '}
                {translateCareCategory(language, prefilledTransportPlan.careCategory)}
              </h3>
            </div>
            {onClearPrefilledPlan && (
              <button
                type="button"
                onClick={onClearPrefilledPlan}
                aria-label={tr('Dismiss prefilled plan', 'पूर्व-भरी योजना हटाएँ')}
                className="p-1 rounded-lg text-slate-500 hover:bg-white/60 dark:hover:bg-[#173B57]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="rounded-xl bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E] divide-y divide-[#DCE6EE] dark:divide-[#234B6E] text-xs">
            <div className="p-2.5 flex justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">{tr('Origin', 'प्रारंभिक स्थान')}</span>
              <strong className="text-[#102A43] dark:text-white text-right">
                {prefilledTransportPlan.originFacilityName}
              </strong>
            </div>
            {prefilledTransportPlan.targetHospitalName && (
              <div className="p-2.5 flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">
                  {tr('Target Hospital', 'लक्ष्य अस्पताल')}
                </span>
                <strong className="text-[#26966F] dark:text-[#3FC093] text-right">
                  {prefilledTransportPlan.targetHospitalName}
                </strong>
              </div>
            )}
            {prefilledTransportPlan.recommendedUnit && (
              <div className="p-2.5 flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">
                  {tr('Suggested Unit', 'सुझाई गई इकाई')}
                </span>
                <strong className="text-[#102A43] dark:text-white text-right">
                  {prefilledTransportPlan.recommendedUnit.callSign} (
                  {prefilledTransportPlan.recommendedUnit.unitType})
                </strong>
              </div>
            )}
            {prefilledTransportPlan.recommendedUnit && (
              <div className="p-2.5 flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">{tr('Telemetry', 'टेलीमेट्री')}</span>
                <span className="text-slate-600 dark:text-slate-300 tabular-nums text-right">
                  {prefilledTransportPlan.recommendedUnit.distanceKm !== null
                    ? `~${prefilledTransportPlan.recommendedUnit.distanceKm} ${tr('km', 'किमी')} · `
                    : ''}
                  {prefilledTransportPlan.recommendedUnit.etaMinutesEstimated != null
                    ? `${tr('Est.', 'अनुमानित')} ${prefilledTransportPlan.recommendedUnit.etaMinutesEstimated}${tr('m', 'मि')} · `
                    : ''}
                  {prefilledTransportPlan.recommendedUnit.gpsFreshness}
                  {isTraining ? ' · SIM' : ''}
                </span>
              </div>
            )}
          </div>

          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {prefilledTransportPlan.alternateRouteDisclaimer}
          </p>

          {prefilledTransportPlan.recommendedUnit &&
            (canDispatch ? (
              <button
                type="button"
                disabled={confirmingPlan}
                onClick={() => void onConfirmPrefilledPlan()}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#26966F] hover:bg-[#1f7d5c] text-white text-xs font-semibold transition-colors"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>
                  {confirmingPlan
                    ? tr('Confirming Dispatch...', 'डिस्पैच की पुष्टि हो रही है...')
                    : tr('Confirm Human Dispatch', 'मानवीय डिस्पैच की पुष्टि करें')}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenAuthModal}
                className="w-full px-3.5 py-2 rounded-xl bg-[#102A43] text-white text-xs font-semibold"
              >
                {tr('Coordinator Sign-In to Dispatch', 'डिस्पैच के लिए समन्वयक लॉगिन करें')}
              </button>
            ))}
        </div>
      )}

      {/* Main Inspector Card */}
      <div className="rounded-2xl bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E] p-4 sm:p-5 space-y-3.5">
        <div className="flex items-center justify-between border-b border-[#DCE6EE] dark:border-[#234B6E] pb-2.5">
          <h2 className="text-[15px] font-bold text-[#102A43] dark:text-white flex items-center gap-2">
            <Ambulance className="w-4 h-4 text-[#087E8B]" />
            <span>
              {selection?.type === 'request'
                ? tr('Incident & Dispatch Control', 'घटना एवं डिस्पैच नियंत्रण')
                : tr('Resource & Unit Inspector', 'संसाधन एवं इकाई निरीक्षक')}
            </span>
          </h2>
          {selection?.type === 'resource' && <StatusBadge status={selection.resource.badgeTone} />}
          {selection?.type === 'request' && (
            <span className="text-xs font-semibold text-[#087E8B] dark:text-[#12A6A0]">
              {translateRescueStatus(language, selection.request.status)}
            </span>
          )}
        </div>

        {!selection ? (
          <div className="py-8 text-center space-y-1.5 text-sm text-slate-500 dark:text-slate-400">
            <p className="font-semibold text-[#102A43] dark:text-slate-200">
              {tr('No request or resource selected', 'कोई अनुरोध या संसाधन चयनित नहीं')}
            </p>
            <p className="text-xs max-w-sm mx-auto leading-relaxed">
              {tr(
                'Select an active rescue request, response unit, or nearby hospital from the list or map to inspect verified details.',
                'सत्यापित विवरण देखने के लिए सूची या मानचित्र से कोई सक्रिय बचाव अनुरोध, प्रतिक्रिया इकाई या नजदीकी अस्पताल चुनें।'
              )}
            </p>
          </div>
        ) : selection.type === 'request' ? (
          (() => {
            const req = selection.request;
            const flagged = Boolean(req.possibleDuplicateOf || (req.spamFlags && req.spamFlags.length > 0));
            const assignedUnit = units.find((u) => u.id === req.assignedUnitId) || null;
            const hasCoords = req.lat !== null && req.lng !== null;

            return (
              <div className="space-y-3 text-xs">
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono font-bold text-[#087E8B] dark:text-[#12A6A0] tabular-nums">
                      {req.referenceCode}
                    </span>
                    <span className="font-semibold text-slate-500 dark:text-slate-400">
                      {tr('Severity:', 'गंभीरता:')} {translateUrgency(language, req.urgency)}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-[#102A43] dark:text-white mt-0.5">
                    {translateRescueCategory(language, req.category)} ({req.peopleCount}{' '}
                    {tr(req.peopleCount > 1 ? 'persons' : 'person', 'व्यक्ति')})
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {req.zoneName}, {req.district}
                    {req.stateName && req.stateName !== 'India' ? `, ${req.stateName}` : ''}
                  </p>
                </div>

                {flagged && (
                  <div className="p-2.5 rounded-xl bg-[#F28C38]/12 border border-[#F28C38]/35 text-xs font-semibold text-[#C26518] dark:text-[#FDBA74] flex items-start gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>
                      {tr('Review needed:', 'समीक्षा आवश्यक:')}{' '}
                      {req.spamFlags?.join(' · ') ||
                        tr(`Possible duplicate of ${req.possibleDuplicateOf}`, `${req.possibleDuplicateOf} का संभावित डुप्लिकेट`)}
                    </span>
                  </div>
                )}

                <div className="p-3 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] text-[#102A43] dark:text-slate-200 leading-relaxed">
                  {isStaff ? req.clinicalDetailStaff : req.clinicalSummaryPublic}
                </div>

                <div className="rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] divide-y divide-[#DCE6EE] dark:divide-[#234B6E]">
                  <div className="p-2.5 flex justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">{tr('Caller', 'कॉलर')}</span>
                    <strong className="text-[#102A43] dark:text-white text-right">
                      {req.citizenAlias}
                      {req.contactPhoneMasked ? ` (${req.contactPhoneMasked})` : ''}
                    </strong>
                  </div>
                  {assignedUnit && (
                    <div className="p-2.5 flex justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-400">
                        {tr('Assigned Unit', 'नियुक्त इकाई')}
                      </span>
                      <strong className="text-[#087E8B] dark:text-[#12A6A0] text-right">
                        {assignedUnit.callSign} ({translateRescueUnitStatus(language, assignedUnit.status)})
                      </strong>
                    </div>
                  )}
                  {req.targetFacilityName && (
                    <div className="p-2.5 flex justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-400">
                        {tr('Target Hospital', 'लक्ष्य अस्पताल')}
                      </span>
                      <strong className="text-[#102A43] dark:text-white text-right">
                        {req.targetFacilityName}
                      </strong>
                    </div>
                  )}
                  {hasCoords && (
                    <div className="p-2.5 flex justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-400">
                        {tr('GPS Coordinates', 'GPS निर्देशांक')}
                      </span>
                      <strong className="font-mono tabular-nums text-[#102A43] dark:text-white text-right">
                        {req.lat!.toFixed(4)}, {req.lng!.toFixed(4)}
                      </strong>
                    </div>
                  )}
                  <div className="p-2.5 flex justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">{tr('Last Updated', 'अंतिम अद्यतन')}</span>
                    <strong className="tabular-nums text-[#102A43] dark:text-white text-right">
                      {formatTimestamp(req.updatedAt, language)}
                    </strong>
                  </div>
                </div>

                {hasCoords && (
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&destination=${req.lat},${req.lng}&travelmode=driving`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#087E8B] dark:text-[#12A6A0] hover:underline"
                  >
                    <Navigation className="w-3.5 h-3.5" />
                    <span>{tr('Route to Pin in Google Maps', 'Google Maps में पिन तक मार्ग देखें')}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}

                {canDispatch && (
                  <div className="space-y-2.5 pt-2.5 border-t border-[#DCE6EE] dark:border-[#234B6E]">
                    <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      {tr('Coordinator Dispatch Controls', 'समन्वयक डिस्पैच नियंत्रण')}
                    </div>
                    <div className="space-y-2">
                      <select
                        value={unitChoiceByReq[req.id] || req.assignedUnitId || ''}
                        onChange={(e) => onUnitChoiceChange(req.id, e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-xs"
                      >
                        <option value="">{tr('Select response unit...', 'प्रतिक्रिया इकाई चुनें...')}</option>
                        {units.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.callSign} ({u.unitType} · {translateRescueUnitStatus(language, u.status)})
                          </option>
                        ))}
                      </select>

                      <select
                        value={facChoiceByReq[req.id] || req.targetFacilityId || ''}
                        onChange={(e) => onFacChoiceChange(req.id, e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-xs"
                      >
                        <option value="">{tr('Select target hospital...', 'लक्ष्य अस्पताल चुनें...')}</option>
                        {(() => {
                          const localOps = operationalFacilities.filter((f) => !f.id.startsWith('supabase-'));
                          const localIds = new Set(localOps.map((f) => f.id));
                          const reqDist = (req.district || '').trim().toLowerCase();
                          const reqState = (req.stateName || '').trim().toLowerCase();
                          const dirDistrict = operationalFacilities.filter(
                            (f) =>
                              f.id.startsWith('supabase-') &&
                              !localIds.has(f.id) &&
                              reqDist &&
                              f.districtName.trim().toLowerCase() === reqDist
                          );
                          const dirState = operationalFacilities.filter(
                            (f) =>
                              f.id.startsWith('supabase-') &&
                              !localIds.has(f.id) &&
                              (!reqDist || f.districtName.trim().toLowerCase() !== reqDist) &&
                              reqState &&
                              f.stateName.trim().toLowerCase() === reqState
                          );
                          const currentId = facChoiceByReq[req.id] || req.targetFacilityId || '';
                          const combined = [...localOps, ...dirDistrict, ...dirState].slice(0, 60);
                          if (currentId && !combined.some((f) => f.id === currentId)) {
                            const matched = operationalFacilities.find((f) => f.id === currentId);
                            if (matched) combined.unshift(matched);
                          }
                          return combined.map((f) => (
                            <option key={f.id} value={f.id}>
                              {f.name} ({getFacilityTrustPresentation(f, language).shortSummaryLabel})
                            </option>
                          ));
                        })()}
                      </select>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {req.status === 'submitted' && (
                        <button
                          type="button"
                          onClick={() => void onTransitionRequest(req, 'verified')}
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#26966F] hover:bg-[#1f7d5c] text-white text-xs font-semibold"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{tr('Verify', 'सत्यापित करें')}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void onTransitionRequest(req, 'dispatched')}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#087E8B] hover:bg-[#066974] text-white text-xs font-semibold"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>{tr('Assign & Dispatch Unit', 'इकाई नियुक्त व रवाना करें')}</span>
                      </button>
                    </div>
                  </div>
                )}

                {canUpdateField && (
                  <div className="space-y-1.5 pt-2 border-t border-[#DCE6EE] dark:border-[#234B6E]">
                    <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      {tr('Field Milestones', 'फील्ड चरण')}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(['en_route', 'on_scene', 'completed'] as const).map((ms) => (
                        <button
                          key={ms}
                          type="button"
                          disabled={req.status === ms}
                          onClick={() => void onTransitionRequest(req, ms)}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                            req.status === ms
                              ? 'bg-[#102A43] text-white border-[#102A43]'
                              : 'bg-white dark:bg-[#0D2134] border-[#DCE6EE] dark:border-[#234B6E] hover:border-[#087E8B]'
                          }`}
                        >
                          {translateRescueStatus(language, ms)}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })()
        ) : (
          (() => {
            const res = selection.resource;
            const fac = res.facility;
            const capabilitiesList: string[] = [];
            if (fac) {
              if (fac.icuBedsAvailable !== null) {
                capabilitiesList.push(`${tr('ICU Beds:', 'ICU बेड:')} ${fac.icuBedsAvailable}`);
              }
              if (fac.oxygenAvailableHours !== null) {
                capabilitiesList.push(`${tr('Oxygen:', 'ऑक्सीजन:')} ${fac.oxygenAvailableHours}${tr('h', 'घं')}`);
              }
              if (fac.directoryTotalBeds != null) {
                capabilitiesList.push(`${tr('Ref Beds:', 'संदर्भ बेड:')} ${fac.directoryTotalBeds}`);
              }
              if (fac.directorySpecialties) capabilitiesList.push(fac.directorySpecialties);
            } else if (res.unit) {
              capabilitiesList.push(res.unit.unitType);
              if (res.unit.oxygenUnitStatus) capabilitiesList.push(`O₂: ${res.unit.oxygenUnitStatus}`);
            }

            const statusTranslated = res.unit
              ? translateRescueUnitStatus(language, res.unit.status)
              : res.clearStatus === 'Available'
                ? tr('Available', 'उपलब्ध')
                : res.clearStatus === 'Offline'
                  ? tr('Offline', 'ऑफ़लाइन')
                  : res.clearStatus;

            const verificationLabel = fac
              ? `${getFacilityTrustPresentation(fac, language).shortSummaryLabel} · ${statusTranslated}`
              : statusTranslated;

            const locationText = [
              isReportedValue(res.district) ? res.district : null,
              isReportedValue(res.stateName) && res.stateName !== 'India' ? res.stateName : null,
            ]
              .filter(Boolean)
              .join(', ');

            return (
              <div className="space-y-3 text-xs">
                <div>
                  <h3 className="text-base font-bold text-[#102A43] dark:text-white">{res.title}</h3>
                  <div className="text-xs text-slate-500 dark:text-slate-400">{res.subtitle}</div>
                </div>

                <div className="rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] divide-y divide-[#DCE6EE] dark:divide-[#234B6E]">
                  <div className="p-2.5 flex justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">
                      {tr('Verification & Status', 'सत्यापन व स्थिति')}
                    </span>
                    <strong className="text-[#087E8B] dark:text-[#12A6A0] text-right">
                      {verificationLabel}
                    </strong>
                  </div>

                  {(locationText || res.gpsAvailable) && (
                    <div className="p-2.5 flex justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-400">{tr('Location', 'स्थान')}</span>
                      <strong className="text-right text-[#102A43] dark:text-white tabular-nums">
                        {locationText}
                        {res.gpsAvailable && res.lat !== null && res.lng !== null
                          ? `${locationText ? ' · ' : ''}${res.lat.toFixed(4)}, ${res.lng.toFixed(4)}`
                          : ''}
                      </strong>
                    </div>
                  )}

                  {isReportedValue(res.assignedIncidentText) && (
                    <div className="p-2.5 flex justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-400">
                        {tr('Assigned Emergency', 'सौंपा गया आपातकाल')}
                      </span>
                      <strong className="text-right text-[#102A43] dark:text-white">
                        {res.assignedIncidentText}
                      </strong>
                    </div>
                  )}

                  {isReportedValue(res.assignedHospitalText) && res.kind === 'unit' && (
                    <div className="p-2.5 flex justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-400">
                        {tr('Target Hospital', 'लक्ष्य अस्पताल')}
                      </span>
                      <strong className="text-right text-[#102A43] dark:text-white">
                        {res.assignedHospitalText}
                      </strong>
                    </div>
                  )}

                  {capabilitiesList.length > 0 && (
                    <div className="p-2.5 flex justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-400 shrink-0">
                        {tr('Capabilities', 'क्षमताएं')}
                      </span>
                      <strong
                        className="text-right text-[#102A43] dark:text-white max-w-[230px] truncate"
                        title={capabilitiesList.join(' · ')}
                      >
                        {capabilitiesList.join(' · ')}
                      </strong>
                    </div>
                  )}

                  {res.etaMinutes !== null && (
                    <div className="p-2.5 flex justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-400">
                        {tr('Estimated Transit', 'अनुमानित यात्रा समय')}
                      </span>
                      <strong className="text-[#087E8B] dark:text-[#12A6A0] tabular-nums">
                        ~{res.etaMinutes} {tr('min', 'मिनट')}
                      </strong>
                    </div>
                  )}

                  {res.updatedAt && (
                    <div className="p-2.5 flex justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-400">
                        {tr('Last Updated', 'अंतिम अद्यतन')}
                      </span>
                      <strong className="tabular-nums text-[#102A43] dark:text-white">
                        {formatTimestamp(res.updatedAt, language)}
                      </strong>
                    </div>
                  )}
                </div>

                {res.gpsAvailable && res.lat !== null && res.lng !== null && (
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&destination=${res.lat},${res.lng}&travelmode=driving`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#087E8B] dark:text-[#12A6A0] hover:underline"
                  >
                    <Navigation className="w-3.5 h-3.5" />
                    <span>{tr('Open Route in Google Maps', 'Google Maps में मार्ग खोलें')}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}

                {res.unit && isStaff && (
                  <div className="space-y-2 pt-2 border-t border-[#DCE6EE] dark:border-[#234B6E]">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        {tr('Unit Telemetry & Status', 'इकाई टेलीमेट्री व स्थिति')}
                      </span>
                      {canUpdateField && (
                        <button
                          type="button"
                          onClick={() => void onShareUnitGps(res.unit!)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#DCE6EE] dark:border-[#234B6E] text-xs font-semibold hover:border-[#087E8B]"
                        >
                          <LocateFixed className="w-3 h-3 text-[#087E8B]" />
                          <span>
                            {res.unit.gpsSharingAuthorised
                              ? tr('Update GPS', 'GPS अपडेट करें')
                              : tr('Share GPS', 'GPS साझा करें')}
                          </span>
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {(['available', 'dispatched', 'en_route', 'on_scene', 'completed'] as RescueUnitStatus[]).map(
                        (st) => (
                          <button
                            key={st}
                            type="button"
                            disabled={res.unit?.status === st}
                            onClick={() => void onUpdateUnitStatus(res.unit!.id, st)}
                            className={`px-2.5 py-1 rounded-lg border text-xs font-semibold transition-colors ${
                              res.unit?.status === st
                                ? 'bg-[#102A43] text-white border-[#102A43]'
                                : 'bg-white dark:bg-[#0D2134] border-[#DCE6EE] dark:border-[#234B6E] hover:border-[#087E8B]'
                            }`}
                          >
                            {translateRescueUnitStatus(language, st)}
                          </button>
                        )
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })()
        )}
      </div>
    </div>
  );
};
