import type { SachetCapAlert, SupportedLanguage } from '../types/suraksha';
import { translateDisasterType } from '../i18n/translations';

// Matches Indic regional Unicode blocks (Devanagari, Bengali, Gurmukhi, Gujarati, Odia, Tamil, Telugu, Kannada, Malayalam)
const INDIC_SCRIPT_REGEX = /[\u0900-\u0D7F]/;
const DEVANAGARI_REGEX = /[\u0900-\u097F]/;

export function hasRegionalScript(text: string | null | undefined): boolean {
  if (!text) return false;
  return INDIC_SCRIPT_REGEX.test(text);
}

export function getEnglishAlertSummary(
  alert: SachetCapAlert,
  lang: SupportedLanguage = 'en'
): {
  disasterType: string;
  areaDescription: string;
  alertSource: string;
  summary: string;
  hasRegionalOriginal: boolean;
  originalText: string | null;
} {
  const raw = (alert.warningMessage || '').trim();
  const isRegional = hasRegionalScript(raw);
  const isDevanagari = DEVANAGARI_REGEX.test(raw);

  if (lang === 'hi') {
    const disasterType = hasRegionalScript(alert.disasterType)
      ? alert.disasterType || 'मौसम / आपदा चेतावनी'
      : translateDisasterType('hi', alert.disasterType || 'Weather / Hazard Advisory');
    const areaDescription = alert.areaDescription || 'भारत (चिह्नित चेतावनी क्षेत्र)';
    const alertSource = alert.alertSource || 'NDMA SACHET / राज्य SDMA';

    if (!raw || (isRegional && !isDevanagari)) {
      const levelPart = alert.severityLevel ? ` (${alert.severityLevel})` : '';
      const timePart = alert.effectiveEndTime ? ` ${alert.effectiveEndTime} तक प्रभावी।` : '';
      return {
        disasterType,
        areaDescription,
        alertSource,
        summary: `${areaDescription} के लिए ${alertSource} द्वारा जारी ${disasterType} चेतावनी${levelPart}।${timePart}`,
        hasRegionalOriginal: Boolean(raw && isRegional),
        originalText: raw || null,
      };
    }

    return {
      disasterType,
      areaDescription,
      alertSource,
      summary: raw,
      hasRegionalOriginal: false,
      originalText: null,
    };
  }

  const disasterType = hasRegionalScript(alert.disasterType)
    ? 'Weather / Hazard Advisory'
    : alert.disasterType || 'Weather / Hazard Advisory';
  const areaDescription = hasRegionalScript(alert.areaDescription)
    ? 'Designated Indian Alert Zone'
    : alert.areaDescription || 'India';
  const alertSource = hasRegionalScript(alert.alertSource)
    ? 'NDMA SACHET / State SDMA'
    : alert.alertSource || 'NDMA SACHET';

  if (!raw || isRegional) {
    const levelPart = alert.severityLevel ? ` (${alert.severityLevel})` : '';
    const timePart =
      alert.effectiveEndTime && !hasRegionalScript(alert.effectiveEndTime)
        ? ` Active until ${alert.effectiveEndTime}.`
        : '';
    return {
      disasterType,
      areaDescription,
      alertSource,
      summary: `${disasterType} bulletin${levelPart} issued by ${alertSource} for ${areaDescription}.${timePart}`,
      hasRegionalOriginal: Boolean(raw && isRegional),
      originalText: raw || null,
    };
  }

  return {
    disasterType,
    areaDescription,
    alertSource,
    summary: raw,
    hasRegionalOriginal: false,
    originalText: null,
  };
}
