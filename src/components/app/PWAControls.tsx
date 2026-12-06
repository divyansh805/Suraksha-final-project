import React, { useEffect, useState } from 'react';
import { CheckCircle2, Download, ExternalLink, PhoneCall, RefreshCw, Wifi, WifiOff, X } from 'lucide-react';
import { NATIONAL_EMERGENCY_HELPLINES } from '../../data/indianHelplines';
import { t } from '../../i18n/translations';
import {
  detectNetworkHealth,
  listQueuedOfflineRequests,
  listQueuedSafeCheckIns,
  syncPendingOfflineRequests,
} from '../../services/offlineQueue';
import type { NetworkHealthMode, SupportedLanguage } from '../../types/suraksha';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export const PWAInstallButton: React.FC<{ language: SupportedLanguage }> = ({ language }) => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setInstalled(true);
      setDeferredPrompt(null);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  if (installed || !deferredPrompt) return null;

  return (
    <button
      type="button"
      onClick={async () => {
        await deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice.outcome === 'accepted') setDeferredPrompt(null);
      }}
      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#087E8B]/40 bg-[#087E8B]/10 text-[#087E8B] dark:text-[#12A6A0] text-xs font-semibold hover:bg-[#087E8B]/20 transition-colors"
    >
      <Download className="w-3.5 h-3.5" />
      <span>{t(language, 'installApp')}</span>
    </button>
  );
};

export const OfflineQueueIndicator: React.FC<{
  language?: SupportedLanguage;
  onSynced?: () => void;
}> = ({ language = 'en', onSynced }) => {
  const [pendingCount, setPendingCount] = useState(0);
  const [recentlySynced, setRecentlySynced] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [networkHealth, setNetworkHealth] = useState<NetworkHealthMode>('Online');

  const refreshQueue = async (recentOverride?: number) => {
    try {
      const [reqs, safe] = await Promise.all([
        listQueuedOfflineRequests(),
        listQueuedSafeCheckIns(),
      ]);
      const pending =
        reqs.filter((i) => i.syncState !== 'synced').length +
        safe.filter((i) => i.syncState !== 'synced').length;
      setPendingCount(pending);
      const recent = recentOverride !== undefined ? recentOverride : recentlySynced;
      setNetworkHealth(detectNetworkHealth(pending, recent));
    } catch {
      setPendingCount(0);
      setNetworkHealth(detectNetworkHealth(0, 0));
    }
  };

  const runSync = async () => {
    if (!navigator.onLine) return;
    setSyncing(true);
    try {
      const synced = await syncPendingOfflineRequests();
      if (synced.length > 0) {
        setRecentlySynced(synced.length);
        onSynced?.();
        window.setTimeout(() => setRecentlySynced(0), 12000);
      }
      await refreshQueue(synced.length);
    } finally {
      setSyncing(false);
    }
  };

  useEffect(() => {
    void refreshQueue();
    const handleOnline = () => {
      void runSync();
    };
    const handleOffline = () => {
      void refreshQueue();
    };
    const handleQueueChanged = () => void refreshQueue();

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('suraksha-offline-queue-changed', handleQueueChanged);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('suraksha-offline-queue-changed', handleQueueChanged);
    };
  }, []);

  if (networkHealth === 'Online') {
    return (
      <span
        title={language === 'hi' ? 'ऑनलाइन एवं सक्रिय' : 'Online & operational'}
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#26966F]/30 bg-[#26966F]/10 text-[#26966F] dark:text-[#3FC093] text-xs font-semibold"
      >
        <Wifi className="w-3.5 h-3.5" />
        <span>{t(language, 'networkOnline')}</span>
      </span>
    );
  }

  if (networkHealth === 'Synced') {
    return (
      <span
        title={language === 'hi' ? 'ऑफ़लाइन कतार सिंक हो गई' : 'Offline queue synced cleanly'}
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#26966F]/40 bg-[#26966F]/15 text-[#26966F] dark:text-[#3FC093] text-xs font-bold"
      >
        <CheckCircle2 className="w-3.5 h-3.5" />
        <span>
          {t(language, 'networkSynced')} ({recentlySynced})
        </span>
      </span>
    );
  }

  const queuedLabel = language === 'hi' ? `${pendingCount} कतार में` : `${pendingCount} queued`;

  return (
    <div
      className={`inline-flex items-center gap-2 px-2.5 py-1 rounded-lg border text-xs font-semibold ${
        networkHealth === 'Offline'
          ? 'bg-[#D94B4B]/12 border-[#D94B4B]/40 text-[#D94B4B]'
          : 'bg-[#F28C38]/15 border-[#F28C38]/40 text-[#C26518] dark:text-[#F28C38]'
      }`}
    >
      {networkHealth === 'Offline' ? (
        <WifiOff className="w-3.5 h-3.5 shrink-0" />
      ) : (
        <Wifi className="w-3.5 h-3.5 shrink-0" />
      )}
      <span className="tabular-nums">
        {networkHealth === 'Offline'
          ? `${t(language, 'networkOffline')}${pendingCount > 0 ? ` · ${queuedLabel}` : ''}`
          : networkHealth === 'Weak Connection'
            ? `${t(language, 'networkWeak')}${pendingCount > 0 ? ` · ${queuedLabel}` : ''}`
            : `${t(language, 'networkSyncPending')} (${pendingCount})`}
      </span>
      {navigator.onLine && pendingCount > 0 && (
        <button
          type="button"
          onClick={() => void runSync()}
          disabled={syncing}
          className="inline-flex items-center gap-1 underline hover:no-underline font-bold"
        >
          <RefreshCw className={`w-3 h-3 ${syncing ? 'animate-spin' : ''}`} />
          <span>{syncing ? (language === 'hi' ? 'सिंक हो रहा...' : 'Syncing') : (language === 'hi' ? 'सिंक करें' : 'Sync')}</span>
        </button>
      )}
    </div>
  );
};

export const IndiaHelplinesModal: React.FC<{
  open: boolean;
  language: SupportedLanguage;
  onClose: () => void;
}> = ({ open, language, onClose }) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-xl rounded-2xl bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E] shadow-2xl overflow-hidden">
        <div className="p-5 bg-[#D94B4B] text-white flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <PhoneCall className="w-6 h-6 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-base font-bold">
                {language === 'hi' ? 'आधिकारिक भारतीय आपातकालीन हेल्पलाइन' : 'Official Indian Emergency Helplines'}
              </h2>
              <p className="text-xs text-white/90 mt-1">{t(language, 'helplineWarning')}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={language === 'hi' ? 'हेल्पलाइन विंडो बंद करें' : 'Close helpline modal'}
            className="p-1.5 rounded-lg hover:bg-white/15 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3 max-h-[65vh] overflow-y-auto">
          {NATIONAL_EMERGENCY_HELPLINES.map((h) => (
            <div
              key={h.number}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134]"
            >
              <div>
                <div className="text-sm font-bold text-[#102A43] dark:text-white">
                  {language === 'hi' ? h.labelHi : h.labelEn}
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{h.scope}</div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={`tel:${h.number}`}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#102A43] dark:bg-[#087E8B] text-white text-sm font-bold tabular-nums hover:opacity-90"
                >
                  <PhoneCall className="w-3.5 h-3.5" />
                  <span>{h.number}</span>
                </a>
                {h.officialPortal && (
                  <a
                    href={h.officialPortal}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-2 rounded-lg border border-slate-300 dark:border-[#234B6E] text-[#087E8B] dark:text-[#12A6A0]"
                    title={language === 'hi' ? 'आधिकारिक सरकारी पोर्टल' : 'Official Government Portal'}
                  >
                    <ExternalLink className="w-4 h-4" />
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
