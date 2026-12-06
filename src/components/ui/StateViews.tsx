import React from 'react';
import { AlertCircle, Info, Inbox, RefreshCw } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';

export const SkeletonBlock: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div
    aria-hidden="true"
    className={`animate-pulse rounded-xl bg-[#E3EFF6] dark:bg-[#173B57] ${className}`}
  />
);

export const DashboardSkeleton: React.FC = () => {
  const { tr } = useLanguage();
  return (
    <div className="space-y-6" aria-busy="true" aria-label={tr('Loading operational workspace', 'कार्यक्षेत्र लोड हो रहा है')}>
      <div className="suraksha-card p-6 space-y-3">
        <SkeletonBlock className="h-4 w-48" />
        <SkeletonBlock className="h-8 w-80" />
        <SkeletonBlock className="h-4 w-full max-w-xl" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {Array.from({ length: 5 }).map((_, i) => (
          <div
            key={i}
            className="suraksha-card p-4 space-y-2.5"
          >
            <SkeletonBlock className="h-3.5 w-28" />
            <SkeletonBlock className="h-7 w-16" />
            <SkeletonBlock className="h-3 w-24" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 suraksha-card p-5">
          <SkeletonBlock className="h-72 w-full rounded-xl" />
        </div>
        <div className="lg:col-span-5 suraksha-card p-5 space-y-3">
          <SkeletonBlock className="h-5 w-44" />
          <SkeletonBlock className="h-16 w-full" />
          <SkeletonBlock className="h-16 w-full" />
          <SkeletonBlock className="h-16 w-full" />
        </div>
      </div>
    </div>
  );
};

export const ModuleJobBanner: React.FC<{ job: string; accentClassName?: string }> = ({
  job,
  accentClassName = 'border-[#CBE9EE] dark:border-[#234B6E] bg-[#EDF8FA]/90 dark:bg-[#0D2134] text-[#102A43] dark:text-slate-200',
}) => {
  const { tr } = useLanguage();
  return (
    <div className={`px-4 py-2.5 rounded-xl border text-sm leading-relaxed flex items-center gap-2.5 ${accentClassName}`}>
      <span className="w-6 h-6 rounded-lg bg-[#087E8B]/12 text-[#087E8B] dark:text-[#5EEAD4] flex items-center justify-center shrink-0">
        <Info className="w-3.5 h-3.5" />
      </span>
      <span>
        <strong className="font-semibold text-[#087E8B] dark:text-[#12A6A0]">
          {tr('Your job here:', 'यहाँ आपका कार्य:')}
        </strong>{' '}
        {job}
      </span>
    </div>
  );
};

interface EmptyStateProps {
  title: string;
  description: string;
  reason?: string;
  nextAction?: string;
  actionLabel?: string;
  onAction?: () => void;
  demoActionLabel?: string;
  onLoadDemo?: () => void;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  title,
  description,
  reason,
  nextAction,
  actionLabel,
  onAction,
}) => {
  const { tr } = useLanguage();
  return (
    <div className="flex flex-col items-center justify-center text-center py-9 px-6 rounded-2xl border border-dashed border-[#C7DAE6] dark:border-[#234B6E] bg-white/85 dark:bg-[#102A43]/70 shadow-2xs">
      <div className="w-11 h-11 rounded-xl bg-[#EDF8FA] dark:bg-[#173B57] border border-[#CBE9EE] dark:border-[#234B6E] flex items-center justify-center text-[#087E8B] dark:text-[#12A6A0] mb-3">
        <Inbox className="w-5 h-5" />
      </div>
      <h3 className="suraksha-card-title text-[#102A43] dark:text-white">{title}</h3>
      <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md mt-1 leading-relaxed">{description}</p>
      {(reason || nextAction) && (
        <div className="mt-3 text-left max-w-md w-full p-3.5 rounded-xl bg-[#F4F8FC] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] text-[13px] leading-relaxed space-y-1 text-slate-600 dark:text-slate-300">
          {reason && (
            <div>
              <strong className="text-[#102A43] dark:text-white">
                {tr('Why this is empty:', 'यह अनुभाग अभी खाली क्यों है:')}
              </strong>{' '}
              {reason}
            </div>
          )}
          {nextAction && (
            <div>
              <strong className="text-[#087E8B] dark:text-[#12A6A0]">
                {tr('Next action:', 'अगला कदम:')}
              </strong>{' '}
              {nextAction}
            </div>
          )}
        </div>
      )}
      {actionLabel && onAction && (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={onAction}
            className="px-4 py-2 rounded-xl text-sm font-bold suraksha-gradient-pill hover:opacity-95 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
          >
            {actionLabel}
          </button>
        </div>
      )}
    </div>
  );
};

interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
}

export const ErrorState: React.FC<ErrorStateProps> = ({
  title,
  message,
  onRetry,
}) => {
  const { tr } = useLanguage();
  return (
    <div
      role="alert"
      className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-2xl suraksha-kpi-rose text-[#102A43] dark:text-[#E7F0F4]"
    >
      <div className="flex items-start gap-3">
        <span className="w-9 h-9 rounded-xl bg-[#D94B4B]/12 text-[#D94B4B] flex items-center justify-center shrink-0">
          <AlertCircle className="w-5 h-5" />
        </span>
        <div>
          <h3 className="text-base font-semibold">
            {title || tr('Unable to load coordination feed', 'समन्वय डेटा लोड नहीं हो सका')}
          </h3>
          <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300 mt-0.5">{message}</p>
        </div>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold bg-[#D94B4B] text-white hover:bg-[#c03b3b] transition-colors whitespace-nowrap shrink-0 self-start sm:self-center cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" />
          <span>{tr('Retry Sync', 'पुनः प्रयास करें')}</span>
        </button>
      )}
    </div>
  );
};
