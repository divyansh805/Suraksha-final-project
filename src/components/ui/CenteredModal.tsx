import React, { useEffect } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { X } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';

export interface CenteredModalProps {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidthClass?: string;
  busy?: boolean;
  headerBadge?: React.ReactNode;
}

export const CenteredModal: React.FC<CenteredModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
  icon,
  children,
  footer,
  maxWidthClass = 'max-w-2xl',
  busy = false,
  headerBadge,
}) => {
  const { tr } = useLanguage();
  const prefersReduced = useReducedMotion();

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', handleKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, busy, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="centered-modal-backdrop"
          initial={prefersReduced ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={prefersReduced ? undefined : { opacity: 0 }}
          transition={{ duration: prefersReduced ? 0 : 0.16, ease: 'easeOut' }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#102A43]/60 backdrop-blur-sm p-3 sm:p-5 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) {
              onClose();
            }
          }}
        >
          <motion.div
            key="centered-modal-card"
            initial={prefersReduced ? false : { opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={prefersReduced ? undefined : { opacity: 0, scale: 0.97, y: 6 }}
            transition={{ duration: prefersReduced ? 0 : 0.18, ease: 'easeOut' }}
            className={`relative w-full ${maxWidthClass} max-h-[90vh] flex flex-col rounded-2xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] shadow-[0_24px_60px_-12px_rgba(16,42,67,0.38)] overflow-hidden`}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Sticky Modal Header */}
            <div className="shrink-0 px-5 py-4 border-b border-[#DCE6EE] dark:border-[#1E3F5E] bg-gradient-to-r from-[#F4F9FC] via-[#F8FBFE] to-[#EDF8FA] dark:from-[#0D2134] dark:via-[#0F2438] dark:to-[#112A3E] flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                {icon && (
                  <div className="w-9 h-9 rounded-xl bg-[#087E8B]/12 text-[#087E8B] dark:text-[#12A6A0] flex items-center justify-center shrink-0 mt-0.5 ring-1 ring-[#087E8B]/15">
                    {icon}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base sm:text-lg font-bold text-[#102A43] dark:text-white leading-snug">
                      {title}
                    </h3>
                    {headerBadge}
                  </div>
                  {subtitle && (
                    <p className="text-xs text-[#526D82] dark:text-slate-300 mt-0.5 leading-relaxed">
                      {subtitle}
                    </p>
                  )}
                </div>
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={onClose}
                aria-label={tr('Close modal', 'मोडल बंद करें')}
                className="p-2 rounded-xl text-slate-500 hover:text-[#102A43] dark:text-slate-300 dark:hover:text-white hover:bg-white/90 dark:hover:bg-[#173B57] transition-colors disabled:opacity-40 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Modal Body */}
            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
              {children}
            </div>

            {/* Optional Sticky Footer */}
            {footer && (
              <div className="shrink-0 px-5 py-3.5 border-t border-[#DCE6EE] dark:border-[#1E3F5E] bg-[#F7FAFC] dark:bg-[#0D2134] flex flex-wrap items-center justify-end gap-2.5">
                {footer}
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
