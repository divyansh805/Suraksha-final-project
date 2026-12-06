import React from 'react';
import { CheckCircle2, Lock, ShieldCheck, UserCheck } from 'lucide-react';
import type {
  FamilyLinkCandidateSuggestion,
  FamilyLinkCase,
  FamilyLinkStatus,
} from '../../types/suraksha';
import { useLanguage } from '../../i18n/LanguageContext';
import { formatLocalizedNumber } from '../../i18n/translations';

interface VerificationPanelProps {
  inspectedCase: FamilyLinkCase | null;
  candidateSuggestions: FamilyLinkCandidateSuggestion[];
  isStaff: boolean;
  canVerifyHumanGate: boolean;
  notifyNote: string | null;
  onTransitionCase: (
    caseId: string,
    payload: {
      status: FamilyLinkStatus;
      linkedCandidateCaseId?: string;
      candidateMatchNote?: string;
    }
  ) => Promise<void>;
  onOpenAuthModal: () => void;
}

export const VerificationPanel: React.FC<VerificationPanelProps> = ({
  inspectedCase,
  candidateSuggestions,
  isStaff,
  canVerifyHumanGate,
  notifyNote,
  onTransitionCase,
  onOpenAuthModal,
}) => {
  const { language, tr } = useLanguage();
  const relevantSuggestions = inspectedCase
    ? candidateSuggestions.filter(
        (s) => s.missingCaseId === inspectedCase.id || s.rescuedCaseId === inspectedCase.id
      )
    : candidateSuggestions;

  return (
    <div className="space-y-3.5">
      {/* Verification Checklist & Coordinator Controls */}
      <div className="rounded-2xl bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E] p-4 space-y-3.5 shadow-xs">
        <div className="flex items-center justify-between border-b border-[#DCE6EE] dark:border-[#234B6E] pb-2.5">
          <h2 className="suraksha-card-title text-[#102A43] dark:text-white flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#087E8B]" />
            <span>{tr('Verification & Match Review', 'सत्यापन एवं मिलान समीक्षा')}</span>
          </h2>
        </div>

        {/* Checklist */}
        <div className="space-y-2 text-xs">
          <div className="p-2.5 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] flex items-center justify-between">
            <span className="text-slate-600 dark:text-slate-300">
              {tr('Notification Consent', 'सूचना सहमति')}
            </span>
            <strong
              className={
                inspectedCase?.consentForNotification
                  ? 'text-[#26966F] dark:text-[#3FC093]'
                  : 'text-slate-500'
              }
            >
              {inspectedCase
                ? inspectedCase.consentForNotification
                  ? tr('Granted', 'स्वीकृत')
                  : tr('Not granted', 'अस्वीकृत')
                : '—'}
            </strong>
          </div>
          <div className="p-2.5 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] flex items-center justify-between">
            <span className="text-slate-600 dark:text-slate-300">
              {tr('Human Coordinator Gate', 'समन्वयक मानवीय सत्यापन')}
            </span>
            <strong
              className={
                inspectedCase?.humanVerifiedBy
                  ? 'text-[#26966F] dark:text-[#3FC093]'
                  : 'text-[#C26518] dark:text-[#FDBA74]'
              }
            >
              {inspectedCase
                ? inspectedCase.humanVerifiedBy
                  ? tr('Verified', 'सत्यापित')
                  : tr('Pending review', 'समीक्षा लंबित')
                : tr('Required', 'आवश्यक')}
            </strong>
          </div>
          <div className="p-2.5 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] flex items-center justify-between">
            <span className="text-slate-600 dark:text-slate-300">
              {tr('Address Privacy', 'पता गोपनीयता')}
            </span>
            <strong className="text-[#087E8B] dark:text-[#12A6A0] inline-flex items-center gap-1">
              <Lock className="w-3.5 h-3.5" />
              <span>{tr('Protected', 'सुरक्षित')}</span>
            </strong>
          </div>
        </div>

        {notifyNote && (
          <div className="p-2.5 rounded-xl bg-[#26966F]/12 border border-[#26966F]/35 text-xs font-semibold text-[#1F7D5C] dark:text-[#3FC093]">
            {notifyNote}
          </div>
        )}

        {/* Coordinator Action Buttons */}
        {isStaff && inspectedCase ? (
          canVerifyHumanGate ? (
            <div className="space-y-2 pt-2 border-t border-[#DCE6EE] dark:border-[#234B6E]">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                {tr('Coordinator Decision Actions', 'समन्वयक निर्णय कार्यवाही')}
              </div>
              <div className="flex flex-col gap-2">
                {inspectedCase.status !== 'verified_match' &&
                  inspectedCase.status !== 'family_notified' &&
                  inspectedCase.status !== 'reunified' &&
                  inspectedCase.status !== 'closed' && (
                    <button
                      type="button"
                      onClick={() =>
                        void onTransitionCase(inspectedCase.id, { status: 'verified_match' })
                      }
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#26966F] hover:bg-[#1f7d5c] text-white text-xs font-semibold"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      <span>{tr('Confirm Human Match', 'मानवीय मिलान की पुष्टि करें')}</span>
                    </button>
                  )}

                {inspectedCase.status === 'verified_match' && inspectedCase.consentForNotification && (
                  <button
                    type="button"
                    onClick={() =>
                      void onTransitionCase(inspectedCase.id, { status: 'family_notified' })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-[#087E8B] hover:bg-[#066974] text-white text-xs font-semibold"
                  >
                    {tr('Mark Family Notified', 'परिवार को सूचित चिह्नित करें')}
                  </button>
                )}

                {inspectedCase.status === 'family_notified' && (
                  <button
                    type="button"
                    onClick={() => void onTransitionCase(inspectedCase.id, { status: 'reunified' })}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#102A43] hover:bg-[#173B57] text-white text-xs font-semibold"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{tr('Mark Reunified', 'पुनर्मिलन पूर्ण चिह्नित करें')}</span>
                  </button>
                )}

                {inspectedCase.status !== 'closed' && (
                  <button
                    type="button"
                    onClick={() => void onTransitionCase(inspectedCase.id, { status: 'closed' })}
                    className="w-full px-3 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] text-xs font-semibold text-slate-600 dark:text-slate-300 hover:border-[#087E8B]"
                  >
                    {tr('Close Case', 'केस बंद करें')}
                  </button>
                )}
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {tr(
                'Only Coordinator or Admin accounts can confirm human match disclosure.',
                'केवल समन्वयक या एडमिन खाते ही मानवीय मिलान की पुष्टि कर सकते हैं।'
              )}
            </p>
          )
        ) : !isStaff ? (
          <button
            type="button"
            onClick={onOpenAuthModal}
            className="w-full px-3 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] text-xs font-semibold text-[#102A43] dark:text-white hover:border-[#087E8B]"
          >
            {tr('Coordinator Sign-In', 'समन्वयक साइन-इन')}
          </button>
        ) : null}
      </div>

      {/* Candidate Match Hints */}
      {isStaff && (
        <div className="rounded-2xl bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E] p-4 space-y-3 shadow-xs">
          <div className="text-sm font-semibold text-[#102A43] dark:text-white">
            {tr('Candidate Match Suggestions', 'संभावित मिलान सुझाव')} (
            {formatLocalizedNumber(relevantSuggestions.length, language)})
          </div>
          {relevantSuggestions.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {tr(
                'No automated candidate suggestions pending human review.',
                'मानवीय समीक्षा के लिए कोई स्वचालित मिलान सुझाव लंबित नहीं है।'
              )}
            </p>
          ) : (
            <div className="space-y-2">
              {relevantSuggestions.map((s) => (
                <div
                  key={`${s.missingCaseId}-${s.rescuedCaseId}`}
                  className="p-3 rounded-xl bg-[#E7F0F4]/70 dark:bg-[#0D2134] border border-[#087E8B]/30 space-y-2 text-xs"
                >
                  <div>
                    <div className="font-semibold text-[#102A43] dark:text-white">
                      {s.missingTrackingCode} &harr; {s.rescuedTrackingCode}
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                      {s.matchReasons.join(', ')}
                    </div>
                  </div>
                  {canVerifyHumanGate && (
                    <button
                      type="button"
                      onClick={() =>
                        void onTransitionCase(s.missingCaseId, {
                          status: 'human_verification_pending',
                          linkedCandidateCaseId: s.rescuedCaseId,
                          candidateMatchNote: s.matchReasons.join('; '),
                        })
                      }
                      className="w-full px-3 py-1.5 rounded-lg bg-[#102A43] hover:bg-[#173B57] text-white text-xs font-semibold"
                    >
                      {tr('Stage for Human Review', 'मानवीय समीक्षा हेतु भेजें')}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

