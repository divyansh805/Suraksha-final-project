import React from 'react';
import { CheckCircle2, Clock, MapPin } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import { translateDisasterType, translateRescueStatus } from '../../i18n/translations';
import type { IncidentContext, RequestStatus, RescueRequest } from '../../types/suraksha';
import { formatTimestamp } from '../ui/EvidenceBadge';

interface RescueStatusPanelProps {
  selectedRequest: RescueRequest | null;
  activeIncident: IncidentContext | null;
}

const MILESTONE_ORDER: RequestStatus[] = [
  'submitted',
  'verified',
  'unit_assigned',
  'dispatched',
  'en_route',
  'on_scene',
  'completed',
];

export const RescueStatusPanel: React.FC<RescueStatusPanelProps> = ({
  selectedRequest,
  activeIncident,
}) => {
  const { language, tr } = useLanguage();
  const currentIdx = selectedRequest
    ? MILESTONE_ORDER.indexOf(selectedRequest.status)
    : -1;

  return (
    <div className="space-y-3.5">
      {/* Status Progression Timeline */}
      <div className="rounded-2xl bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E] p-4 space-y-3 shadow-xs">
        <div className="flex items-center justify-between border-b border-[#DCE6EE] dark:border-[#234B6E] pb-2">
          <h3 className="suraksha-card-title text-[#102A43] dark:text-white flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#087E8B]" />
            <span>{tr('Dispatch Status Timeline', 'डिस्पैच स्थिति समयरेखा')}</span>
          </h3>
          {selectedRequest && (
            <span className="font-mono text-xs font-semibold text-[#087E8B] dark:text-[#12A6A0]">
              {selectedRequest.referenceCode}
            </span>
          )}
        </div>

        {!selectedRequest ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {tr(
              'Select a rescue request to inspect verified milestone progression from intake to completion.',
              'पंजीकरण से पूर्ण होने तक की सत्यापित प्रगति देखने के लिए किसी बचाव अनुरोध का चयन करें।'
            )}
          </p>
        ) : selectedRequest.status === 'rejected' ? (
          <div className="p-3 rounded-xl bg-slate-100 dark:bg-[#0D2134] text-xs text-slate-600 dark:text-slate-300">
            {tr('Request closed / marked invalid', 'अनुरोध बंद / अमान्य चिह्नित')} (
            {formatTimestamp(selectedRequest.updatedAt, language)}).
          </div>
        ) : (
          <ol className="space-y-2">
            {MILESTONE_ORDER.map((statusKey, idx) => {
              const done = currentIdx >= idx;
              const isCurrent = currentIdx === idx;
              const label =
                statusKey === 'verified'
                  ? tr('Verified by EOC', 'EOC द्वारा सत्यापित')
                  : translateRescueStatus(language, statusKey);
              return (
                <li key={statusKey} className="flex items-center gap-2.5 text-xs">
                  <span
                    className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 border ${
                      done
                        ? 'bg-[#26966F] border-[#26966F] text-white'
                        : 'bg-[#F4F7FA] dark:bg-[#0D2134] border-[#DCE6EE] dark:border-[#234B6E] text-slate-400'
                    }`}
                  >
                    {done ? (
                      <CheckCircle2 className="w-3 h-3" />
                    ) : (
                      <span className="text-xs font-semibold tabular-nums">{idx + 1}</span>
                    )}
                  </span>
                  <span
                    className={`flex-1 ${
                      isCurrent
                        ? 'font-semibold text-[#102A43] dark:text-white'
                        : done
                          ? 'text-slate-700 dark:text-slate-200'
                          : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {label}
                  </span>
                  {isCurrent && (
                    <span className="text-xs font-semibold text-[#087E8B] dark:text-[#12A6A0] tabular-nums">
                      {tr('Current', 'वर्तमान')}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </div>

      {/* Active District Incident Overview */}
      <div className="rounded-2xl bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E] p-4 space-y-2.5 shadow-xs">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[#102A43] dark:text-white flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-[#087E8B]" />
            <span>{tr('Active Zone Scope', 'सक्रिय क्षेत्र दायरा')}</span>
          </h3>
          {activeIncident?.isTraining && (
            <span className="text-xs font-semibold text-[#C26518] dark:text-[#FDBA74]">
              {tr('Training Drill', 'प्रशिक्षण अभ्यास')}
            </span>
          )}
        </div>

        {!activeIncident ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {tr(
              'No active zone selected. Use Zone Selector above to scope a district.',
              'कोई सक्रिय क्षेत्र चयनित नहीं है। जिला चुनने के लिए ऊपर क्षेत्र चयनकर्ता का उपयोग करें।'
            )}
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="p-2 rounded-lg bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E]">
              <span className="text-slate-500 block text-xs">{tr('Zone', 'क्षेत्र')}</span>
              <strong className="text-[#102A43] dark:text-white truncate block">
                {activeIncident.locationName}
              </strong>
            </div>
            <div className="p-2 rounded-lg bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E]">
              <span className="text-slate-500 block text-xs">{tr('District', 'जिला')}</span>
              <strong className="text-[#102A43] dark:text-white truncate block">
                {activeIncident.districtName}, {activeIncident.stateName}
              </strong>
            </div>
            <div className="p-2 rounded-lg bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E]">
              <span className="text-slate-500 block text-xs">{tr('Hazard & Radius', 'आपदा एवं दायरा')}</span>
              <strong className="text-[#102A43] dark:text-white tabular-nums">
                {translateDisasterType(language, activeIncident.disasterType)} · {activeIncident.radiusKm} km
              </strong>
            </div>
            <div className="p-2 rounded-lg bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E]">
              <span className="text-slate-500 block text-xs">{tr('Updated', 'अद्यतन')}</span>
              <strong className="text-[#102A43] dark:text-white tabular-nums truncate block">
                {formatTimestamp(activeIncident.createdAt, language)}
              </strong>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
