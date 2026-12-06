import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Lock,
  ShieldAlert,
  Siren,
  X,
} from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import { escalateRescueRequestApi } from '../../services/surakshaApi';
import type { RescueRequest, SupportedLanguage } from '../../types/suraksha';

const DEFAULT_ESCALATION_WINDOW_MS = 12 * 60 * 60 * 1000;

interface RescueEscalationBannerProps {
  request: RescueRequest | null;
  claimCode?: string | null;
  onEscalated: (updatedRequest: RescueRequest) => Promise<void> | void;
}

function formatCountdown(msRemaining: number, language: SupportedLanguage): string {
  const clamped = Math.max(0, Math.floor(msRemaining / 1000));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  if (language === 'hi') {
    return `${hrs}घं ${String(mins).padStart(2, '0')}मि ${String(secs).padStart(2, '0')}से`;
  }
  return `${hrs}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
}

export const RescueEscalationBanner: React.FC<RescueEscalationBannerProps> = ({
  request,
  claimCode = null,
  onEscalated,
}) => {
  const { language, tr } = useLanguage();
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [appealOpen, setAppealOpen] = useState(false);
  const [reasonInput, setReasonInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const deadlineMs = useMemo(() => {
    if (!request) return null;
    if (request.escalationDeadlineAt) {
      const parsed = Date.parse(request.escalationDeadlineAt);
      if (!Number.isNaN(parsed)) return parsed;
    }
    const created = Date.parse(request.createdAt);
    if (!Number.isNaN(created)) return created + DEFAULT_ESCALATION_WINDOW_MS;
    return null;
  }, [request]);

  if (!request) return null;

  const isConfirmedOnSceneOrDone =
    request.status === 'on_scene' || request.status === 'completed' || request.status === 'rejected';

  const msRemaining = deadlineMs !== null ? deadlineMs - nowMs : DEFAULT_ESCALATION_WINDOW_MS;
  const isOverdue = !isConfirmedOnSceneOrDone && deadlineMs !== null && msRemaining <= 0;
  const escalationCount = request.escalationCount ?? 0;

  const handleEscalate = async (reasonText?: string) => {
    setErrorMsg(null);
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await escalateRescueRequestApi(request.id, {
        claimCode: claimCode || undefined,
        reason:
          reasonText?.trim() ||
          (isOverdue
            ? 'Response threshold exceeded without confirmed arrival — priority critical escalation'
            : 'Condition worsening reported — immediate critical assistance escalation'),
      });
      const nextCount = res.request.escalationCount ?? escalationCount + 1;
      setFeedback(
        tr(
          `Escalated to Critical Priority (Appeal #${nextCount}). Dispatcher notified.`,
          `अति गंभीर प्राथमिकता पर भेजा गया (अपील #${nextCount})। डिस्पैचर को सूचित किया गया।`
        )
      );
      setAppealOpen(false);
      setReasonInput('');
      await onEscalated(res.request);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : tr(
              'Unable to escalate right now. Please dial 112 or 108 directly.',
              'अभी एस्केलेट करने में असमर्थ। कृपया सीधे 112 या 108 पर कॉल करें।'
            )
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (isConfirmedOnSceneOrDone) {
    return (
      <section className="rounded-2xl bg-[#E8F6F0] dark:bg-[#12382B] border border-[#B6E2D1] dark:border-[#235F4A] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs font-semibold text-[#1F7D5C] dark:text-[#3FC093]">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>
            {request.status === 'completed'
              ? tr(
                  `Assistance marked completed for ${request.referenceCode}. Escalation timer closed.`,
                  `${request.referenceCode} के लिए सहायता पूर्ण हो गई है। एस्केलेशन टाइमर बंद।`
                )
              : request.status === 'on_scene'
                ? tr(
                    `Response unit arrived on scene for ${request.referenceCode}.`,
                    `${request.referenceCode} के लिए प्रतिक्रिया इकाई घटनास्थल पर पहुँच गई है।`
                  )
                : tr(`Request ${request.referenceCode} is closed.`, `अनुरोध ${request.referenceCode} बंद है।`)}
          </span>
        </div>
        {escalationCount > 0 && (
          <span className="text-xs font-semibold text-[#1F7D5C] dark:text-[#3FC093]">
            {tr('Escalations logged:', 'दर्ज एस्केलेशन:')} {escalationCount}
          </span>
        )}
      </section>
    );
  }

  return (
    <section
      aria-label={tr('Emergency escalation timer', 'आपातकालीन एस्केलेशन टाइमर')}
      className={`rounded-2xl border px-4 py-3.5 space-y-3 shadow-xs ${
        isOverdue
          ? 'bg-[#FDF0F0] dark:bg-[#2F151A] border-[#D94B4B]/60'
          : 'bg-gradient-to-r from-[#FFF7F5] via-[#FFFFFF] to-[#FFF7F5] dark:from-[#1B1F2E] dark:via-[#102A43] dark:to-[#1B1F2E] border-[#F3D5C8] dark:border-[#492A32]'
      }`}
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        {/* Left Notice */}
        <div className="flex items-start gap-3 min-w-0 lg:max-w-md">
          <AlertTriangle
            className={`w-5 h-5 shrink-0 mt-0.5 ${isOverdue ? 'text-[#D94B4B]' : 'text-[#F28C38]'}`}
          />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-[#102A43] dark:text-white">
                {isOverdue
                  ? tr('Response threshold exceeded — OVERDUE', 'प्रतिक्रिया समय सीमा पार — अतिदेय (OVERDUE)')
                  : tr('Still waiting for help?', 'क्या आप अभी भी सहायता की प्रतीक्षा कर रहे हैं?')}
              </h3>
              {escalationCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-[#D94B4B] text-white text-xs font-bold">
                  {tr('Escalated', 'उच्च प्राथमिकता')} ×{escalationCount}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
              {isOverdue
                ? tr(
                    'Configured response window passed without confirmed arrival. Escalate now for priority coordinator review or dial 112 / 108.',
                    'निर्धारित समय सीमा बिना पुष्टि आगमन के बीत गई है। प्राथमिकता समीक्षा के लिए अभी एस्केलेट करें या 112 / 108 डायल करें।'
                  )
                : tr(
                    'If no response arrives within the configured response window (up to 12 hours), you can escalate for priority assistance.',
                    'यदि निर्धारित समय सीमा (12 घंटे तक) में सहायता नहीं पहुँचती है, तो आप प्राथमिकता सहायता के लिए एस्केलेट कर सकते हैं।'
                  )}
            </p>
          </div>
        </div>

        {/* Center Live Countdown */}
        <div className="lg:border-l lg:border-[#ECD4CC] dark:lg:border-[#234B6E] lg:pl-5 flex items-center gap-3 shrink-0">
          <Clock className="w-5 h-5 text-[#D94B4B] shrink-0" />
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {isOverdue
                ? tr('Window status', 'समय सीमा स्थिति')
                : tr('Escalation available in', 'एस्केलेशन उपलब्ध होने में समय')}
            </div>
            <div className="text-xl font-bold text-[#B91C1C] dark:text-[#FCA5A5] tabular-nums leading-tight">
              {isOverdue ? tr('OVERDUE', 'समय सीमा पार') : formatCountdown(msRemaining, language)}
            </div>
          </div>
        </div>

        {/* Right Actions */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={!isOverdue || submitting}
            onClick={() => void handleEscalate()}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl border text-xs font-bold transition-colors ${
              isOverdue
                ? 'bg-[#D94B4B] hover:bg-[#B91C1C] border-[#D94B4B] text-white shadow-xs'
                : 'bg-slate-100 dark:bg-[#0D2134] border-[#DCE6EE] dark:border-[#234B6E] text-slate-500 dark:text-slate-400 cursor-not-allowed'
            }`}
          >
            {isOverdue ? <Siren className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
            <span className="text-left leading-tight">
              <span className="block">
                {tr('Escalate to Critical Help', 'अति गंभीर सहायता के लिए एस्केलेट करें')}
              </span>
              {!isOverdue && (
                <span className="block text-xs font-medium opacity-80">
                  {tr('Available after', 'उपलब्ध होने में:')} {formatCountdown(msRemaining, language)}
                </span>
              )}
            </span>
          </button>

          <button
            type="button"
            disabled={submitting}
            onClick={() => {
              setAppealOpen((v) => !v);
              setErrorMsg(null);
            }}
            className="inline-flex items-center gap-2 h-11 px-4 rounded-xl border border-[#087E8B] bg-white dark:bg-[#0D2134] hover:bg-[#E7F0F4] dark:hover:bg-[#173B57] text-[#087E8B] dark:text-[#12A6A0] text-xs font-bold transition-colors"
          >
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>
              {escalationCount > 0
                ? tr('Submit Additional Appeal', 'अतिरिक्त अपील दर्ज करें')
                : tr('Report worsening condition', 'स्थिति बिगड़ने की सूचना दें')}
            </span>
          </button>
        </div>
      </div>

      {/* Inline Appeal / Worsening Condition Form */}
      {appealOpen && (
        <div className="pt-2.5 border-t border-[#ECD4CC] dark:border-[#234B6E] flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <input
            type="text"
            value={reasonInput}
            onChange={(e) => setReasonInput(e.target.value)}
            placeholder={tr(
              'Describe worsening condition (e.g. rising water, severe hypoxia, unconsciousness)...',
              'बिगड़ती स्थिति का विवरण दें (जैसे: बढ़ता जलस्तर, गंभीर ऑक्सीजन कमी, बेहोशी)...'
            )}
            className="flex-1 h-10 px-3.5 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-xs text-[#102A43] dark:text-white"
          />
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleEscalate(reasonInput)}
              className="h-10 px-4 rounded-xl bg-[#D94B4B] hover:bg-[#B91C1C] disabled:opacity-60 text-white text-xs font-bold whitespace-nowrap"
            >
              {submitting
                ? tr('Escalating...', 'एस्केलेट हो रहा है...')
                : tr('Confirm Escalation', 'एस्केलेशन की पुष्टि करें')}
            </button>
            <button
              type="button"
              onClick={() => setAppealOpen(false)}
              aria-label={tr('Close escalation form', 'एस्केलेशन फॉर्म बंद करें')}
              className="h-10 px-2.5 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-slate-500"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {feedback && (
        <div className="text-xs font-semibold text-[#1F7D5C] dark:text-[#3FC093] flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>{feedback}</span>
        </div>
      )}

      {errorMsg && (
        <div className="text-xs font-semibold text-[#B91C1C] dark:text-[#FCA5A5]">{errorMsg}</div>
      )}
    </section>
  );
};
