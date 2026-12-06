import React, { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Ambulance, ChevronDown, Lock } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import type { RescueRequest, RescueUnit } from '../../types/suraksha';
import { StatusBadge } from '../ui/EvidenceBadge';
import { EmptyState } from '../ui/StateViews';
import { RescueRequestCard } from './RescueRequestCard';
import type { RequestTabFilter, UnifiedResourceRow } from './types';

interface RescueRequestListProps {
  paneTab: 'requests' | 'resources';
  onChangePaneTab: (tab: 'requests' | 'resources') => void;
  requests: RescueRequest[];
  units: RescueUnit[];
  resources: UnifiedResourceRow[];
  requestTabFilter: RequestTabFilter;
  onRequestTabFilterChange: (f: RequestTabFilter) => void;
  selectedRequestId: string | null;
  selectedResourceId: string | null;
  onSelectRequest: (req: RescueRequest) => void;
  onSelectResource: (res: UnifiedResourceRow) => void;
  isStaff: boolean;
  onOpenSendRequest: () => void;
  onOpenTracker: () => void;
  onOpenAuthModal?: () => void;
  onLoadDemo?: () => void;
  hideStaffSignIn?: boolean;
}

const REQUEST_FILTER_TABS: Array<{ id: RequestTabFilter; labelEn: string; labelHi: string }> = [
  { id: 'all', labelEn: 'All', labelHi: 'सभी' },
  { id: 'open', labelEn: 'Open', labelHi: 'खुले' },
  { id: 'critical', labelEn: 'Critical', labelHi: 'अति गंभीर' },
  { id: 'assigned', labelEn: 'Assigned', labelHi: 'नियुक्त' },
  { id: 'completed', labelEn: 'Completed', labelHi: 'पूर्ण' },
];

export const RescueRequestList: React.FC<RescueRequestListProps> = ({
  paneTab,
  onChangePaneTab,
  requests,
  units,
  resources,
  requestTabFilter,
  onRequestTabFilterChange,
  selectedRequestId,
  selectedResourceId,
  onSelectRequest,
  onSelectResource,
  isStaff,
  onOpenSendRequest,
  onOpenTracker,
  onLoadDemo,
}) => {
  const { language, tr } = useLanguage();
  const prefersReduced = useReducedMotion();
  const [resourceLimit, setResourceLimit] = useState(6);
  const [requestLimit, setRequestLimit] = useState(8);

  useEffect(() => {
    setResourceLimit(6);
  }, [resources.length, resources[0]?.id]);

  useEffect(() => {
    setRequestLimit(8);
  }, [requests.length, requestTabFilter]);

  const filteredByTab = requests.filter((req) => {
    if (requestTabFilter === 'all') return true;
    if (requestTabFilter === 'open') {
      return req.status === 'submitted' || req.status === 'verified';
    }
    if (requestTabFilter === 'critical') {
      return req.urgency === 'critical' && req.status !== 'completed' && req.status !== 'rejected';
    }
    if (requestTabFilter === 'assigned') {
      return ['unit_assigned', 'dispatched', 'en_route', 'on_scene'].includes(req.status);
    }
    return req.status === 'completed';
  });

  const unitMap = new Map<string, string>();
  units.forEach((u) => unitMap.set(u.id, u.callSign));

  const locale = language === 'hi' ? 'hi-IN' : 'en-IN';

  return (
    <div className="rounded-2xl bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E] flex flex-col overflow-hidden">
      {/* Clean Segmented Tab Header */}
      <div className="p-3 border-b border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA]/70 dark:bg-[#0D2134] space-y-2.5">
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E]">
          <button
            type="button"
            onClick={() => onChangePaneTab('requests')}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              paneTab === 'requests'
                ? 'bg-[#087E8B] text-white'
                : 'text-slate-600 dark:text-slate-300 hover:text-[#102A43] dark:hover:text-white'
            }`}
          >
            {tr('Rescue Queue', 'बचाव कतार')}{' '}
            {isStaff ? `(${requests.length.toLocaleString(locale)})` : ''}
          </button>
          <button
            type="button"
            onClick={() => onChangePaneTab('resources')}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              paneTab === 'resources'
                ? 'bg-[#087E8B] text-white'
                : 'text-slate-600 dark:text-slate-300 hover:text-[#102A43] dark:hover:text-white'
            }`}
          >
            {tr('Nearby Resources', 'नजदीकी संसाधन')} ({resources.length.toLocaleString(locale)})
          </button>
        </div>

        {paneTab === 'requests' && isStaff && (
          <div className="flex flex-wrap gap-1 pt-0.5">
            {REQUEST_FILTER_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => onRequestTabFilterChange(tab.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                  requestTabFilter === tab.id
                    ? 'bg-[#102A43] dark:bg-[#12A6A0] text-white'
                    : 'bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E] text-slate-600 dark:text-slate-300 hover:border-[#087E8B]'
                }`}
              >
                {language === 'hi' ? tab.labelHi : tab.labelEn}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Focused Scrollable Body */}
      <div className="p-3 space-y-2.5 lg:max-h-[480px] overflow-y-auto">
        {paneTab === 'requests' ? (
          !isStaff ? (
            <div className="p-4 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] space-y-3 text-xs">
              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#087E8B]/12 text-[#087E8B] flex items-center justify-center shrink-0">
                  <Lock className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-semibold text-[#102A43] dark:text-white">
                    {tr('Protected Rescue Queue', 'सुरक्षित बचाव कतार')}
                  </h3>
                  <p className="text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                    {tr(
                      "Other citizens' emergency details remain private. Use",
                      'अन्य नागरिकों का आपातकालीन विवरण गोपनीय रहता है। अपनी घटना के लिए'
                    )}{' '}
                    <button
                      type="button"
                      onClick={onOpenSendRequest}
                      className="font-semibold text-[#087E8B] dark:text-[#12A6A0] hover:underline"
                    >
                      {tr('Send Rescue Request', 'बचाव अनुरोध भेजें')}
                    </button>{' '}
                    {tr('or', 'या')}{' '}
                    <button
                      type="button"
                      onClick={onOpenTracker}
                      className="font-semibold text-[#087E8B] dark:text-[#12A6A0] hover:underline"
                    >
                      {tr('Track Reference ID', 'रेफ़रेंस ID ट्रैक करें')}
                    </button>{' '}
                    {tr('for your own incident.', 'का उपयोग करें।')}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={onOpenSendRequest}
                  className="w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#D94B4B] hover:bg-[#B91C1C] text-white text-xs font-semibold transition-colors"
                >
                  <span>{tr('Send Rescue Request', 'बचाव अनुरोध भेजें')}</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenTracker}
                  className="w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-[#102A43] dark:text-white text-xs font-semibold hover:border-[#087E8B] transition-colors"
                >
                  <span>{tr('Track Reference ID', 'रेफ़रेंस ID ट्रैक करें')}</span>
                </button>
              </div>
            </div>
          ) : filteredByTab.length === 0 ? (
            <EmptyState
              title={tr('No active rescue requests', 'कोई सक्रिय बचाव अनुरोध नहीं')}
              description={tr(
                'Submitted rescue requests matching your filters appear here.',
                'आपके फ़िल्टर से मेल खाने वाले दर्ज बचाव अनुरोध यहाँ दिखेंगे।'
              )}
              reason={tr(
                'No active requests match the current filter criteria.',
                'वर्तमान फ़िल्टर मानदंड से कोई सक्रिय अनुरोध मेल नहीं खाता।'
              )}
              nextAction={tr(
                'Clear filters or send a new rescue request.',
                'फ़िल्टर हटाएँ या नया बचाव अनुरोध भेजें।'
              )}
              onLoadDemo={onLoadDemo}
            />
          ) : (
            <>
              {filteredByTab.slice(0, requestLimit).map((req) => (
                <RescueRequestCard
                  key={req.id}
                  request={req}
                  assignedUnitCallSign={req.assignedUnitId ? unitMap.get(req.assignedUnitId) || null : null}
                  selected={selectedRequestId === req.id}
                  isStaff={isStaff}
                  onSelect={() => onSelectRequest(req)}
                />
              ))}
              {filteredByTab.length > requestLimit && (
                <button
                  type="button"
                  onClick={() => setRequestLimit((prev) => prev + 10)}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] text-xs font-semibold text-[#087E8B] dark:text-[#12A6A0] hover:border-[#087E8B]"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                  <span>
                    {tr(
                      `Show More (${filteredByTab.length - requestLimit} remaining)`,
                      `और दिखाएँ (${(filteredByTab.length - requestLimit).toLocaleString(locale)} शेष)`
                    )}
                  </span>
                </button>
              )}
            </>
          )
        ) : resources.length === 0 ? (
          <EmptyState
            title={tr('No relevant nearby resources', 'कोई संबंधित नजदीकी संसाधन नहीं')}
            description={tr(
              'Response units and verified emergency hospitals for your active district or selected emergency appear here.',
              'आपके सक्रिय जिले या चयनित आपातकाल के लिए प्रतिक्रिया इकाइयाँ और सत्यापित आपातकालीन अस्पताल यहाँ दिखेंगे।'
            )}
            reason={tr(
              'No matching units or emergency facilities found in this zone.',
              'इस क्षेत्र में कोई मेल खाती इकाई या आपातकालीन सुविधा नहीं मिली।'
            )}
            nextAction={tr(
              'Select an active zone, adjust filters, or submit a rescue request.',
              'कोई सक्रिय क्षेत्र चुनें, फ़िल्टर बदलें, या बचाव अनुरोध भेजें।'
            )}
            onLoadDemo={onLoadDemo}
          />
        ) : (
          <>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400 px-1 flex items-center justify-between">
              <span>
                {tr(
                  `Showing ${Math.min(resourceLimit, resources.length)} of ${resources.length} relevant resources`,
                  `${resources.length.toLocaleString(locale)} में से ${Math.min(resourceLimit, resources.length).toLocaleString(locale)} संसाधन प्रदर्शित`
                )}
              </span>
              <span>{tr('Units prioritized', 'इकाइयाँ प्राथमिकता में')}</span>
            </div>
            {resources.slice(0, resourceLimit).map((res) => {
              const isSelected = selectedResourceId === res.id;
              return (
                <motion.button
                  key={res.id}
                  type="button"
                  onClick={() => onSelectResource(res)}
                  whileHover={prefersReduced ? undefined : { scale: 1.006 }}
                  whileTap={prefersReduced ? undefined : { scale: 0.995 }}
                  transition={{ duration: 0.15 }}
                  className={`w-full text-left rounded-xl bg-white dark:bg-[#102A43] border p-3.5 space-y-1.5 transition-colors ${
                    isSelected
                      ? 'border-[#087E8B] ring-2 ring-[#087E8B]/20 shadow-xs'
                      : 'border-[#DCE6EE] dark:border-[#234B6E] hover:border-[#087E8B]/60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <Ambulance className="w-3.5 h-3.5 text-[#087E8B] shrink-0" />
                        <span className="text-sm font-bold text-[#102A43] dark:text-white truncate">
                          {res.title}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {res.subtitle}
                      </div>
                    </div>
                    <StatusBadge status={res.badgeTone} />
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs pt-1.5 border-t border-[#DCE6EE]/70 dark:border-[#1E3A56]">
                    <span className="text-slate-600 dark:text-slate-300 truncate">
                      {res.district}
                      {res.stateName && res.stateName !== 'India' ? `, ${res.stateName}` : ''}
                    </span>
                    {res.gpsAvailable && (
                      <span className="font-semibold text-[#26966F] dark:text-[#3FC093] shrink-0">
                        {tr('Live GPS', 'लाइव GPS')}
                      </span>
                    )}
                  </div>
                </motion.button>
              );
            })}
            {resources.length > resourceLimit && (
              <button
                type="button"
                onClick={() => setResourceLimit((prev) => prev + 10)}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] text-xs font-semibold text-[#087E8B] dark:text-[#12A6A0] hover:border-[#087E8B]"
              >
                <ChevronDown className="w-3.5 h-3.5" />
                <span>
                  {tr(
                    `Show More (${resources.length - resourceLimit} remaining)`,
                    `और दिखाएँ (${(resources.length - resourceLimit).toLocaleString(locale)} शेष)`
                  )}
                </span>
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
};
