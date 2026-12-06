import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { LanguageProvider } from './i18n/LanguageContext';
import './index.css';

// Tier-1 / Case A Google Maps Quota & Auth Error Interceptors
declare global {
  interface Window {
    gm_authFailure?: () => void;
    __surakshaMapsQuotaExhausted?: boolean;
    __surakshaMapsErrorDetail?: string;
  }
}

function classifyAndDispatchMapsError(rawText: string) {
  const lower = rawText.toLowerCase();
  if (
    rawText.includes('OverQuotaMapError') ||
    rawText.includes('QuotaExceededError') ||
    rawText.includes('RESOURCE_EXHAUSTED') ||
    rawText.includes('OVER_QUERY_LIMIT') ||
    lower.includes('exceeded your quota')
  ) {
    window.__surakshaMapsQuotaExhausted = true;
    const msg =
      'Google Maps API daily demo quota reached. Manual search, Indian coordinates, and fallback emergency directory remain fully usable.';
    window.dispatchEvent(new CustomEvent('suraksha-maps-quota-exhausted', { detail: msg }));
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded', { detail: msg }));
    return;
  }

  let diagnostic: string | null = null;
  if (rawText.includes('RefererNotAllowedMapError')) {
    diagnostic =
      'Google Maps HTTP referrer restriction blocked this origin. Allowlist the dev/shared *.run.app domains in Google Cloud API Key restrictions.';
  } else if (rawText.includes('InvalidKeyMapError')) {
    diagnostic =
      'Google Maps API key rejected (InvalidKeyMapError). Check key configuration and active project status.';
  } else if (rawText.includes('ApiNotActivatedMapError') || rawText.includes('ApiProjectMapError')) {
    diagnostic =
      'Maps JavaScript API / Places / Routes service is not enabled on the linked Google Cloud project.';
  } else if (rawText.includes('BillingNotEnabledMapError')) {
    diagnostic =
      'Google Maps billing is not enabled on the API key project; offline coordinate & directory fallback remains active.';
  }

  if (diagnostic) {
    window.__surakshaMapsErrorDetail = diagnostic;
    window.dispatchEvent(new CustomEvent('suraksha-maps-error', { detail: diagnostic }));
  }
}

window.gm_authFailure = () => {
  const detail =
    window.__surakshaMapsErrorDetail ||
    'Google Maps JavaScript API authorization failed (gm_authFailure). Check key validity, API enablement, or referrer restrictions.';
  window.__surakshaMapsErrorDetail = detail;
  window.dispatchEvent(new CustomEvent('suraksha-maps-error', { detail }));
};

const origConsoleError = console.error.bind(console);
console.error = (...args: unknown[]) => {
  origConsoleError(...args);
  const text = args
    .map((a) => (typeof a === 'string' ? a : a instanceof Error ? a.message : String(a)))
    .join(' ');
  classifyAndDispatchMapsError(text);
};

// Register PWA Service Worker cleanly without interrupting critical active forms
registerSW({
  immediate: true,
  onOfflineReady() {
    window.dispatchEvent(new CustomEvent('suraksha-pwa-offline-ready'));
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LanguageProvider>
      <App />
    </LanguageProvider>
  </StrictMode>
);
