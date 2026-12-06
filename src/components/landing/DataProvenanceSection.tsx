import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ChevronDown,
  CloudRain,
  Database,
  ExternalLink,
  Eye,
  History,
  Hospital,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  Satellite,
  Search,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Waves,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { ALL_INDIAN_STATES } from '../../data/indianStatesDistricts';
import { useLanguage } from '../../i18n/LanguageContext';
import {
  fetchEnvAudit,
  fetchReferenceStatus,
  loginStaffAccount,
  registerStaffAccount,
  saveOperationalFacility,
} from '../../services/surakshaApi';
import type {
  AuthSessionState,
  IndiaSourcesPayload,
  SourceHealthRecord,
  SupabaseDatasetStatus,
  SupabaseReferenceStatusPayload,
  SupportedLanguage,
} from '../../types/suraksha';
import { CenteredModal } from '../ui/CenteredModal';
import { formatRelativeAge, formatTimestamp } from '../ui/EvidenceBadge';

interface DataProvenanceSectionProps {
  indiaSources: IndiaSourcesPayload | null;
  onRefreshSources?: () => Promise<void>;
  refreshingSources?: boolean;
  authSession?: AuthSessionState | null;
  onSessionChanged?: () => Promise<void>;
}

type PrimarySectionTab = 'sources' | 'connectivity';

type SourceFilterTab =
  | 'all'
  | 'official'
  | 'live'
  | 'historical'
  | 'awaiting_or_offline'
  | 'errors';

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

function isHistoricalRecord(src: SourceHealthRecord): boolean {
  const text = `${src.name} ${src.note} ${src.attribution}`.toLowerCase();
  return (
    src.evidenceLabel === 'Historical Reference' ||
    src.status === 'snapshot' ||
    src.status === 'stale' ||
    src.evidenceLabel === 'Estimated' ||
    text.includes('historical')
  );
}

function isOfficialSourceRecord(src: SourceHealthRecord): boolean {
  return (
    src.evidenceLabel === 'Official source' ||
    src.evidenceLabel === 'Official-source directory' ||
    src.evidenceLabel === 'Source Verified' ||
    src.evidenceLabel === 'Staff verified'
  );
}

function isErrorOrUnavailable(src: SourceHealthRecord): boolean {
  return src.status === 'error' || src.status === 'unavailable' || src.evidenceLabel === 'Error';
}

function isAwaitingStaff(src: SourceHealthRecord): boolean {
  return (
    src.status === 'awaiting_staff' ||
    src.evidenceLabel === 'Awaiting Staff Entries' ||
    (src.id === 'health_registry' && src.recordCount === 0)
  );
}

function isAwaitingCredentials(src: SourceHealthRecord): boolean {
  return src.status === 'awaiting_credentials' || src.evidenceLabel === 'Awaiting credentials';
}

function isAwaitingOrOffline(src: SourceHealthRecord): boolean {
  return (
    src.status === 'not_connected' ||
    isAwaitingCredentials(src) ||
    isAwaitingStaff(src) ||
    src.evidenceLabel === 'Not connected'
  );
}

function isConnectedToApp(src: SourceHealthRecord): boolean {
  if (isAwaitingStaff(src)) return false;
  return src.status === 'live' || src.status === 'snapshot';
}

function getAgencyMeta(
  src: SourceHealthRecord,
  lang: SupportedLanguage
): {
  shortCode: string;
  categoryLabel: string;
  agencyIcon: React.ComponentType<{ className?: string }>;
} {
  const tr = (en: string, hi: string) => (lang === 'hi' ? hi : en);
  if (src.id === 'ndma_sachet') {
    return {
      shortCode: tr('NDMA · Govt. of India', 'NDMA · भारत सरकार'),
      categoryLabel: tr('National CAP + RSS Feed', 'राष्ट्रीय CAP + RSS फ़ीड'),
      agencyIcon: ShieldCheck,
    };
  }
  if (src.id === 'imd') {
    return {
      shortCode: tr('IMD · Ministry of Earth Sciences', 'IMD · पृथ्वी विज्ञान मंत्रालय'),
      categoryLabel: tr('Meteorology', 'मौसम विज्ञान'),
      agencyIcon: CloudRain,
    };
  }
  if (src.id === 'cwc' || src.id === 'supabase_cwc_archive') {
    return {
      shortCode: tr('CWC · Ministry of Jal Shakti', 'CWC · जल शक्ति मंत्रालय'),
      categoryLabel:
        src.id === 'supabase_cwc_archive'
          ? tr('Historical Hydrology', 'ऐतिहासिक जल विज्ञान')
          : tr('Live Hydrology', 'लाइव जल स्तर'),
      agencyIcon: Waves,
    };
  }
  if (src.id === 'isro_bhuvan' || src.id === 'supabase_historical_floods') {
    return {
      shortCode:
        src.id === 'isro_bhuvan'
          ? 'ISRO / NRSC'
          : tr('India Flood Inventory & SOI', 'भारत बाढ़ अभिलेख व SOI'),
      categoryLabel:
        src.id === 'isro_bhuvan'
          ? tr('Satellite Hazard', 'उपग्रह आपदा डेटा')
          : tr('Historical Flood Archive', 'ऐतिहासिक बाढ़ अभिलेख'),
      agencyIcon: Satellite,
    };
  }
  if (src.id === 'sdma') {
    return {
      shortCode: tr('State SDMAs & DDMAs', 'राज्य SDMA एवं जिला DDMA'),
      categoryLabel: tr('State Bulletins', 'राज्य बुलेटिन'),
      agencyIcon: Building2,
    };
  }
  if (src.id === 'health_registry' || src.id === 'supabase_hospital_directory') {
    return {
      shortCode:
        src.id === 'supabase_hospital_directory'
          ? tr('Curated National Health Reference', 'राष्ट्रीय स्वास्थ्य संदर्भ निर्देशिका')
          : tr('Hospital Staff & EOC Registry (SQLite)', 'अस्पताल स्टाफ व EOC रजिस्ट्री (SQLite)'),
      categoryLabel:
        src.id === 'supabase_hospital_directory'
          ? tr('Official-source Hospital Directory', 'आधिकारिक स्रोत अस्पताल निर्देशिका')
          : tr('Operational Hospital Registry', 'परिचालन अस्पताल रजिस्ट्री'),
      agencyIcon: Hospital,
    };
  }
  if (src.id === 'supabase_nhm_ambulances') {
    return {
      shortCode: tr('NHM · MoHFW State Aggregates', 'NHM · MoHFW राज्यवार आँकड़े'),
      categoryLabel: tr('Ambulance Baseline', 'एम्बुलेंस आधारभूत संख्या'),
      agencyIcon: Building2,
    };
  }
  if (src.id === 'open_meteo') {
    return {
      shortCode: tr('Open-Meteo Public API', 'Open-Meteo सार्वजनिक API'),
      categoryLabel: tr('Weather Forecast Only', 'मौसम पूर्वानुमान'),
      agencyIcon: CloudRain,
    };
  }
  if (src.id === 'usgs_earthquakes') {
    return {
      shortCode: tr('USGS · Earthquake Hazards Program', 'USGS · भूकंप निगरानी कार्यक्रम'),
      categoryLabel: tr('Live India-Box Seismic Feed', 'लाइव भारत-क्षेत्र भूकंप फ़ीड'),
      agencyIcon: ShieldAlert,
    };
  }
  if (src.id === 'nasa_eonet') {
    return {
      shortCode: tr('NASA EONET · Earth Observatory', 'NASA EONET · पृथ्वी वेधशाला'),
      categoryLabel: tr('Live Satellite Natural Events', 'लाइव उपग्रह प्राकृतिक घटनाएँ'),
      agencyIcon: Satellite,
    };
  }
  if (src.id === 'supabase_external_facilities') {
    return {
      shortCode: tr('ESRI India · Geocoded Directory', 'ESRI भारत · जियोकोडेड निर्देशिका'),
      categoryLabel: tr('External Health Points', 'बाह्य स्वास्थ्य केंद्र'),
      agencyIcon: Hospital,
    };
  }
  if (src.id === 'supabase_disaster_registry') {
    return {
      shortCode: tr('SURAKSHA Source Registry', 'SURAKSHA स्रोत रजिस्ट्री'),
      categoryLabel: tr('Authoritative Source Metadata', 'प्रामाणिक स्रोत विवरण'),
      agencyIcon: Database,
    };
  }
  if (src.id === 'supabase_hazard_observations') {
    return {
      shortCode: tr('Supabase Official Feeds Archive', 'आधिकारिक फ़ीड अभिलेख'),
      categoryLabel: tr('Archived Alerts & Observations', 'संग्रहीत चेतावनियाँ एवं अवलोकन'),
      agencyIcon: ShieldCheck,
    };
  }
  return {
    shortCode: src.authority,
    categoryLabel: tr('Source Record', 'स्रोत रिकॉर्ड'),
    agencyIcon: Database,
  };
}

interface SourceCategoryVisuals {
  topBar: string;
  cardBorder: string;
  iconBox: string;
}

function getSourceCategoryVisuals(src: SourceHealthRecord): SourceCategoryVisuals {
  // 1. Errors -> soft red
  if (isErrorOrUnavailable(src)) {
    return {
      topBar: 'bg-[#D94B4B]/75',
      cardBorder:
        'border-[#D94B4B]/28 hover:border-[#D94B4B]/55 dark:border-[#D94B4B]/35 dark:hover:border-[#D94B4B]/65',
      iconBox:
        'bg-[#D94B4B]/10 text-[#B91C1C] dark:bg-[#D94B4B]/18 dark:text-[#FCA5A5] border-[#D94B4B]/20',
    };
  }

  // 2. Awaiting credentials / stale / reported -> soft amber
  if (isAwaitingCredentials(src) || src.status === 'stale' || Boolean(src.isStale) || src.evidenceLabel === 'Reported') {
    return {
      topBar: 'bg-[#D97706]/70',
      cardBorder:
        'border-[#F28C38]/30 hover:border-[#D97706]/55 dark:border-[#F28C38]/30 dark:hover:border-[#F28C38]/60',
      iconBox:
        'bg-[#F28C38]/12 text-[#B45309] dark:bg-[#F28C38]/18 dark:text-[#FDBA74] border-[#F28C38]/25',
    };
  }

  // 3. Awaiting staff entries / not connected -> neutral slate/blue
  if (isAwaitingStaff(src) || src.status === 'not_connected') {
    return {
      topBar: 'bg-slate-400/70 dark:bg-slate-500/70',
      cardBorder:
        'border-slate-300/80 hover:border-[#234B6E]/55 dark:border-[#234B6E] dark:hover:border-[#38BDF8]/45',
      iconBox:
        'bg-[#EDF3F8] text-[#334155] dark:bg-[#173B57] dark:text-[#BAE6FD] border-slate-200 dark:border-[#234B6E]',
    };
  }

  // 4. Historical references -> muted blue
  if (src.evidenceLabel === 'Historical Reference' || (src.status === 'snapshot' && isHistoricalRecord(src) && !isOfficialSourceRecord(src))) {
    return {
      topBar: 'bg-[#3B82F6]/65',
      cardBorder:
        'border-[#2B6CB0]/25 hover:border-[#2B6CB0]/55 dark:border-[#3B82F6]/30 dark:hover:border-[#60A5FA]/55',
      iconBox:
        'bg-[#EFF6FF] text-[#1D4ED8] dark:bg-[#173B57] dark:text-[#93C5FD] border-[#BFDBFE] dark:border-[#3B82F6]/30',
    };
  }

  // 5. Live / Official sources -> soft teal or green
  if (src.status === 'live') {
    return {
      topBar: 'bg-[#26966F]/80',
      cardBorder:
        'border-[#26966F]/28 hover:border-[#26966F]/55 dark:border-[#26966F]/35 dark:hover:border-[#3FC093]/60',
      iconBox:
        'bg-[#26966F]/10 text-[#1F7D5C] dark:bg-[#26966F]/18 dark:text-[#3FC093] border-[#26966F]/22',
    };
  }

  return {
    topBar: 'bg-[#087E8B]/75',
    cardBorder:
      'border-[#087E8B]/28 hover:border-[#087E8B]/55 dark:border-[#087E8B]/35 dark:hover:border-[#12A6A0]/60',
    iconBox:
      'bg-[#087E8B]/10 text-[#087E8B] dark:bg-[#087E8B]/20 dark:text-[#2DD4BF] border-[#087E8B]/22',
  };
}

function getHonestStatusChip(
  src: SourceHealthRecord,
  lang: SupportedLanguage
): {
  label: string;
  classes: string;
} {
  const tr = (en: string, hi: string) => (lang === 'hi' ? hi : en);
  if (isAwaitingStaff(src)) {
    return {
      label: tr('Awaiting Staff Entries', 'स्टाफ प्रविष्टि प्रतीक्षित'),
      classes:
        'bg-[#EDF3F8] dark:bg-[#173B57] text-[#334155] dark:text-[#BAE6FD] border-slate-300/80 dark:border-[#38BDF8]/30',
    };
  }
  if (src.status === 'live') {
    if (src.evidenceLabel === 'Reported') {
      return {
        label: tr('Latest Reported', 'ताज़ा रिपोर्ट'),
        classes: 'bg-[#F28C38]/12 text-[#B45309] dark:text-[#FDBA74] border-[#F28C38]/30',
      };
    }
    return {
      label:
        src.id === 'ndma_sachet'
          ? tr('Live · Official Source', 'लाइव · आधिकारिक स्रोत')
          : tr('Live', 'लाइव'),
      classes: 'bg-[#26966F]/10 text-[#1F7D5C] dark:text-[#3FC093] border-[#26966F]/30',
    };
  }
  if (src.status === 'snapshot') {
    if (src.evidenceLabel === 'Historical Reference') {
      return {
        label: tr('Historical Reference', 'ऐतिहासिक संदर्भ'),
        classes: 'bg-[#EFF6FF] dark:bg-[#1E3A5F]/65 text-[#1E40AF] dark:text-[#93C5FD] border-[#3B82F6]/28',
      };
    }
    if (src.evidenceLabel === 'Official-source directory') {
      return {
        label: tr('Official-source directory', 'आधिकारिक निर्देशिका'),
        classes: 'bg-[#087E8B]/10 text-[#087E8B] dark:text-[#2DD4BF] border-[#087E8B]/30',
      };
    }
    return {
      label: tr('Official Source', 'आधिकारिक स्रोत'),
      classes: 'bg-[#087E8B]/10 text-[#087E8B] dark:text-[#2DD4BF] border-[#087E8B]/30',
    };
  }
  if (src.status === 'stale' || src.isStale) {
    return {
      label: tr('Cached (Stale)', 'पुराना कैश (Stale)'),
      classes: 'bg-amber-500/12 text-amber-800 dark:text-amber-300 border-amber-500/35',
    };
  }
  if (isAwaitingCredentials(src)) {
    return {
      label: tr('Awaiting Credentials', 'प्रमाणीकरण शेष'),
      classes: 'bg-[#F28C38]/12 text-[#B45309] dark:text-[#FDBA74] border-[#F28C38]/30',
    };
  }
  if (isErrorOrUnavailable(src)) {
    return {
      label: tr('Error', 'त्रुटि'),
      classes: 'bg-[#D94B4B]/10 text-[#B91C1C] dark:text-[#FCA5A5] border-[#D94B4B]/30',
    };
  }
  return {
    label: tr('Not Connected', 'जुड़ा नहीं है'),
    classes:
      'bg-slate-100 dark:bg-[#173B57] text-slate-600 dark:text-slate-300 border-slate-300/80 dark:border-[#234B6E]',
  };
}

function getSourceNatureLabel(src: SourceHealthRecord, lang: SupportedLanguage): string {
  const tr = (en: string, hi: string) => (lang === 'hi' ? hi : en);
  if (isAwaitingStaff(src)) {
    return tr(
      'In-app SURAKSHA SQLite operational registry — populates when verified hospital staff log facility capacities',
      'SURAKSHA SQLite परिचालन रजिस्ट्री — सत्यापित अस्पताल स्टाफ द्वारा विवरण दर्ज करने पर सक्रिय होती है'
    );
  }
  if (src.status === 'live') {
    return src.id === 'health_registry'
      ? tr('In-app SURAKSHA SQLite facility registry', 'ऐप के भीतर SURAKSHA SQLite अस्पताल रजिस्ट्री')
      : tr('Connected live official feed', 'कनेक्टेड लाइव आधिकारिक फ़ीड');
  }
  if (src.status === 'snapshot') {
    return src.evidenceLabel === 'Historical Reference'
      ? tr('Curated Supabase Historical Reference Archive (Read-Only)', 'संग्रहीत ऐतिहासिक संदर्भ अभिलेख (केवल पठनीय)')
      : tr('Curated Supabase Official-Source Reference Dataset (Read-Only)', 'संग्रहीत आधिकारिक संदर्भ डेटासेट (केवल पठनीय)');
  }
  if (src.status === 'stale' || src.isStale) {
    return tr('Cached last-known-good snapshot fallback (upstream refresh timed out)', 'कैश्ड अंतिम ज्ञात स्नैपशॉट फ़ॉलबैक');
  }
  if (src.status === 'awaiting_credentials') {
    return tr('Official portal awaiting API key / server credentials', 'API कुंजी / सर्वर प्रमाणीकरण प्रतीक्षित आधिकारिक पोर्टल');
  }
  if (src.status === 'error' || src.status === 'unavailable') {
    return tr('Direct upstream portal currently unreachable or failing', 'बाहरी पोर्टल वर्तमान में अनुपलब्ध है');
  }
  return tr('External official portal (not configured for direct webhook)', 'बाहरी आधिकारिक पोर्टल (डायरेक्ट वेबहुक कॉन्फ़िगर नहीं)');
}

function getDatasetBadge(ds: SupabaseDatasetStatus, lang: SupportedLanguage): { label: string; classes: string; topBar: string } {
  const tr = (en: string, hi: string) => (lang === 'hi' ? hi : en);
  if (ds.connected && ds.isStale) {
    return {
      label: tr('Cached (Stale)', 'पुराना कैश'),
      classes: 'bg-amber-500/12 text-amber-800 dark:text-amber-300 border-amber-500/35',
      topBar: 'bg-amber-500/70',
    };
  }
  if (ds.connected) {
    return {
      label: tr('Connected', 'कनेक्टेड'),
      classes: 'bg-[#26966F]/10 text-[#1F7D5C] dark:text-[#3FC093] border-[#26966F]/30',
      topBar: 'bg-[#26966F]/75',
    };
  }
  if (ds.errorCategory === 'permission_denied') {
    return {
      label: tr('Access Restricted (RLS)', 'पहुँच प्रतिबंधित (RLS)'),
      classes: 'bg-[#EDF3F8] dark:bg-[#173B57] text-[#334155] dark:text-[#BAE6FD] border-slate-300/80 dark:border-[#38BDF8]/30',
      topBar: 'bg-slate-400/70',
    };
  }
  if (ds.errorCategory === 'timeout') {
    return {
      label: tr('Timeout', 'टाइमआउट'),
      classes: 'bg-[#F28C38]/12 text-[#B45309] dark:text-[#FDBA74] border-[#F28C38]/30',
      topBar: 'bg-[#F28C38]/75',
    };
  }
  return {
    label: tr('Error', 'त्रुटि'),
    classes: 'bg-[#D94B4B]/10 text-[#B91C1C] dark:text-[#FCA5A5] border-[#D94B4B]/30',
    topBar: 'bg-[#D94B4B]/75',
  };
}

export const DataProvenanceSection: React.FC<DataProvenanceSectionProps> = ({
  indiaSources,
  onRefreshSources,
  refreshingSources = false,
  authSession = null,
  onSessionChanged,
}) => {
  const prefersReduced = useReducedMotion();
  const { language, tr } = useLanguage();
  const [sectionTab, setSectionTab] = useState<PrimarySectionTab>('sources');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<SourceFilterTab>('all');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  // Modals: Details, Configure Integration, Add Hospital / Staff Entry
  const [detailSource, setDetailSource] = useState<SourceHealthRecord | null>(null);
  const [configureSource, setConfigureSource] = useState<SourceHealthRecord | null>(null);
  const [envAudit, setEnvAudit] = useState<{ configured: Record<string, boolean>; timestamp: string } | null>(null);
  const [loadingEnvAudit, setLoadingEnvAudit] = useState(false);

  // Supabase Connectivity Status state
  const [refStatus, setRefStatus] = useState<SupabaseReferenceStatusPayload | null>(null);
  const [refLoading, setRefLoading] = useState(false);
  const [refError, setRefError] = useState<string | null>(null);

  // Add Hospital / Staff Entry Modal state
  const [staffEntryModalOpen, setStaffEntryModalOpen] = useState(false);
  const [staffAuthMode, setStaffAuthMode] = useState<'signin' | 'register'>('signin');
  const [authEmailOrPhone, setAuthEmailOrPhone] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authFullName, setAuthFullName] = useState('');
  const [authOrgName, setAuthOrgName] = useState('');
  const [authState, setAuthState] = useState('Uttarakhand');
  const [authDistrict, setAuthDistrict] = useState('Chamoli');
  const [authBusy, setAuthBusy] = useState(false);
  const [authMsg, setAuthMsg] = useState<string | null>(null);
  const [authErr, setAuthErr] = useState<string | null>(null);

  const [hospName, setHospName] = useState('');
  const [hospType, setHospType] = useState('District Hospital (Government)');
  const [hospState, setHospState] = useState('Uttarakhand');
  const [hospDistrict, setHospDistrict] = useState('Chamoli');
  const [hospAddress, setHospAddress] = useState('');
  const [hospPhone, setHospPhone] = useState('');
  const [hospIcu, setHospIcu] = useState('');
  const [hospOxygen, setHospOxygen] = useState('');
  const [hospSaving, setHospSaving] = useState(false);
  const [hospFeedback, setHospFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const hasStaffWriteAccess = Boolean(
    authSession?.authenticatedUser &&
      ['hospital_staff', 'hospital_incharge', 'coordinator', 'admin'].includes(authSession.activeRole)
  );

  const toggleExpanded = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const loadConnectivityStatus = async (forceRefresh = false) => {
    setRefLoading(true);
    setRefError(null);
    try {
      const payload = await fetchReferenceStatus(forceRefresh);
      setRefStatus(payload);
    } catch (err) {
      setRefError(err instanceof Error ? err.message : tr('Unable to check Supabase connectivity.', 'Supabase स्थिति जाँच विफल।'));
    } finally {
      setRefLoading(false);
    }
  };

  useEffect(() => {
    if (sectionTab === 'connectivity' && !refStatus && !refLoading) {
      void loadConnectivityStatus(false);
    }
  }, [sectionTab]);

  const openConfigureModal = async (src: SourceHealthRecord) => {
    setConfigureSource(src);
    setLoadingEnvAudit(true);
    try {
      const audit = await fetchEnvAudit();
      setEnvAudit(audit);
    } catch {
      setEnvAudit(null);
    } finally {
      setLoadingEnvAudit(false);
    }
  };

  const handleStaffSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    setAuthErr(null);
    setAuthMsg(null);
    try {
      await loginStaffAccount(authEmailOrPhone.trim(), authPassword, 'hospital_staff');
      await onSessionChanged?.();
      setAuthMsg(tr('Signed in cleanly. You can now add an operational hospital entry below.', 'सफलतापूर्वक साइन इन हो गया। अब आप नीचे अस्पताल प्रविष्टि जोड़ सकते हैं।'));
    } catch (err) {
      setAuthErr(err instanceof Error ? err.message : tr('Sign-in failed.', 'साइन इन विफल रहा।'));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleStaffRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    setAuthErr(null);
    setAuthMsg(null);
    try {
      const res = await registerStaffAccount({
        fullName: authFullName.trim(),
        emailOrPhone: authEmailOrPhone.trim(),
        password: authPassword,
        requestedRole: 'hospital_staff',
        organization: authOrgName.trim(),
        stateName: authState,
        districtName: authDistrict.trim(),
      });
      await onSessionChanged?.();
      setAuthMsg(
        res.message ||
          tr('Hospital staff registration submitted. Sign in once approved by district admin.', 'अस्पताल स्टाफ पंजीकरण दर्ज हो गया।')
      );
      setStaffAuthMode('signin');
    } catch (err) {
      setAuthErr(err instanceof Error ? err.message : tr('Registration failed.', 'पंजीकरण विफल रहा।'));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSaveHospitalEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hospName.trim() || !hospDistrict.trim()) return;
    setHospSaving(true);
    setHospFeedback(null);
    try {
      await saveOperationalFacility({
        name: hospName.trim(),
        facilityType: hospType.trim(),
        stateName: hospState,
        districtName: hospDistrict.trim(),
        address: hospAddress.trim(),
        phone: hospPhone.trim(),
        icuBedsAvailable: hospIcu.trim() ? Number(hospIcu) : null,
        oxygenAvailableHours: hospOxygen.trim() ? Number(hospOxygen) : null,
        operationalStatus: 'operational',
        verificationStatus: 'Reported',
        sourceNote: 'Submitted from SURAKSHA Hospital Registry dialog',
      });
      setHospFeedback({
        kind: 'ok',
        text: tr(
          'Operational hospital saved to SURAKSHA SQLite registry. Refreshing live source counts...',
          'अस्पताल प्रविष्टि SURAKSHA SQLite रजिस्ट्री में सहेजी गई। स्रोत संख्या रीफ़्रेश हो रही है...'
        ),
      });
      setHospName('');
      setHospAddress('');
      setHospPhone('');
      setHospIcu('');
      setHospOxygen('');
      await onRefreshSources?.();
      await onSessionChanged?.();
    } catch (err) {
      setHospFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : tr('Could not save facility.', 'अस्पताल सहेजा नहीं जा सका।'),
      });
    } finally {
      setHospSaving(false);
    }
  };

  const sources = indiaSources?.sources ?? [];

  const counts = useMemo(() => {
    const total = sources.length;
    const live = sources.filter((s) => s.status === 'live' && !isAwaitingStaff(s)).length;
    const awaitingOrOffline = sources.filter(isAwaitingOrOffline).length;
    const historical = sources.filter(isHistoricalRecord).length;
    const errors = sources.filter(isErrorOrUnavailable).length;
    const official = sources.filter(isOfficialSourceRecord).length;
    return { total, live, awaitingOrOffline, historical, errors, official };
  }, [sources]);

  const filteredSources = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sources.filter((src) => {
      if (activeFilter === 'official' && !isOfficialSourceRecord(src)) return false;
      if (activeFilter === 'live' && !(src.status === 'live' && !isAwaitingStaff(src))) return false;
      if (activeFilter === 'awaiting_or_offline' && !isAwaitingOrOffline(src)) return false;
      if (activeFilter === 'historical' && !isHistoricalRecord(src)) return false;
      if (activeFilter === 'errors' && !isErrorOrUnavailable(src)) return false;

      if (!q) return true;
      const haystack = `${src.name} ${src.authority} ${src.coverageScope} ${src.note} ${src.attribution} ${src.errorDetail || ''}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [sources, activeFilter, searchQuery]);

  const filterTabs: Array<{ id: SourceFilterTab; label: string; count: number }> = [
    { id: 'all', label: tr('All Sources', 'सभी स्रोत'), count: counts.total },
    { id: 'official', label: tr('Official', 'आधिकारिक'), count: counts.official },
    { id: 'live', label: tr('Live Feeds', 'लाइव फ़ीड'), count: counts.live },
    { id: 'historical', label: tr('Historical', 'ऐतिहासिक'), count: counts.historical },
    { id: 'awaiting_or_offline', label: tr('Awaiting / Staff', 'प्रतीक्षित / स्टाफ'), count: counts.awaitingOrOffline },
    { id: 'errors', label: tr('Errors', 'त्रुटियाँ'), count: counts.errors },
  ];

  const localeTag = language === 'hi' ? 'hi-IN' : 'en-IN';

  return (
    <motion.section
      id="data-sources"
      initial={prefersReduced ? false : { opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.06 }}
      transition={{ duration: 0.44, ease: EASE_OUT_EXPO }}
      className="bg-gradient-to-b from-white via-[#F9FCFD] to-[#F3F8FB] dark:from-[#102A43] dark:to-[#0C2034] border-y border-slate-200 dark:border-[#1E3A56] py-10 lg:py-12"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
        {/* Heading + Primary Tabs + Manual Refresh */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="max-w-3xl space-y-1.5">
            <p className="text-[12.5px] font-semibold text-[#087E8B] dark:text-[#2DD4BF]">
              {tr('Data Sources & Connectivity', 'डेटा स्रोत एवं कनेक्टिविटी')}
            </p>
            <h2 className="suraksha-section-title font-display text-[#102A43] dark:text-white flex items-center gap-2.5">
              <Database className="w-5 h-5 text-[#087E8B] shrink-0" />
              <span>{tr('Indian Official Data Sources & Verification Status', 'भारतीय आधिकारिक डेटा स्रोत एवं सत्यापन स्थिति')}</span>
            </h2>
            <p className="text-[13.5px] leading-[1.55] text-slate-600 dark:text-slate-300">
              {tr(
                'Every official portal and archive registered in SURAKSHA displays its live connectivity, verification state, and record counts transparently.',
                'SURAKSHA में पंजीकृत प्रत्येक आधिकारिक पोर्टल और अभिलेख अपनी वास्तविक कनेक्शन स्थिति, सत्यापन स्तर और रिकॉर्ड संख्या पारदर्शी रूप से दर्शाता है।'
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start lg:self-end shrink-0">
            <div className="inline-flex rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] p-1">
              <button
                type="button"
                onClick={() => setSectionTab('sources')}
                className={`px-3 py-1.5 rounded-lg text-[12.5px] font-semibold transition-colors whitespace-nowrap ${
                  sectionTab === 'sources'
                    ? 'bg-[#087E8B] text-white shadow-xs'
                    : 'text-[#102A43] dark:text-slate-300 hover:text-[#087E8B]'
                }`}
              >
                {tr('Data Sources', 'डेटा स्रोत')}
              </button>
              <button
                type="button"
                onClick={() => setSectionTab('connectivity')}
                className={`px-3 py-1.5 rounded-lg text-[12.5px] font-semibold transition-colors whitespace-nowrap ${
                  sectionTab === 'connectivity'
                    ? 'bg-[#087E8B] text-white shadow-xs'
                    : 'text-[#102A43] dark:text-slate-300 hover:text-[#087E8B]'
                }`}
              >
                {tr('Connectivity Status', 'कनेक्टिविटी स्थिति')}
              </button>
            </div>

            {onRefreshSources && sectionTab === 'sources' && (
              <button
                type="button"
                disabled={refreshingSources}
                onClick={() => void onRefreshSources()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[12.5px] font-semibold border border-[#087E8B]/40 bg-white dark:bg-[#0D2134] text-[#087E8B] dark:text-[#2DD4BF] hover:bg-[#087E8B]/8 transition-colors whitespace-nowrap disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshingSources ? 'animate-spin' : ''}`} />
                <span>
                  {refreshingSources
                    ? tr('Refreshing...', 'रीफ़्रेश हो रहा है...')
                    : tr('Refresh Sources', 'स्रोत रीफ़्रेश करें')}
                </span>
              </button>
            )}
          </div>
        </div>

        {sectionTab === 'connectivity' ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#0D2134] px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
              <div className="space-y-0.5">
                <div className="text-[11.5px] font-bold uppercase tracking-wider text-[#087E8B] dark:text-[#2DD4BF]">
                  {tr('Supabase Curated Reference Health', 'Supabase संदर्भ डेटासेट स्वास्थ्य')}
                </div>
                <div className="text-base font-bold text-[#102A43] dark:text-white tabular-nums">
                  {refStatus
                    ? tr(
                        `${refStatus.connectedCount ?? refStatus.datasets.filter((d) => d.connected).length} of ${refStatus.totalCount ?? refStatus.datasets.length} datasets connected`,
                        `${refStatus.totalCount ?? refStatus.datasets.length} में से ${refStatus.connectedCount ?? refStatus.datasets.filter((d) => d.connected).length} डेटासेट कनेक्टेड`
                      )
                    : tr('Checking dataset connectivity...', 'डेटासेट कनेक्टिविटी जाँची जा रही है...')}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {refStatus
                    ? `${tr('Last checked:', 'अंतिम जाँच:')} ${formatTimestamp(refStatus.retrievedAt, language)}`
                    : tr('Bounded queue avoids concurrent query spikes and classifies RLS vs timeout responses.', 'नियंत्रित कतार से सुरक्षित जाँच।')}
                </p>
              </div>
              <button
                type="button"
                disabled={refLoading}
                onClick={() => void loadConnectivityStatus(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#087E8B] hover:bg-[#066974] disabled:opacity-60 text-white text-xs font-semibold transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refLoading ? 'animate-spin' : ''}`} />
                <span>{refLoading ? tr('Checking...', 'जाँच जारी...') : tr('Re-check All Datasets', 'सभी डेटासेट पुनः जाँचें')}</span>
              </button>
            </div>

            {refError && (
              <div className="p-3.5 rounded-xl border border-[#D94B4B]/40 bg-[#D94B4B]/10 text-xs font-semibold text-[#B91C1C] dark:text-[#FCA5A5]">
                {refError}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-stretch">
              {(refStatus?.datasets || []).map((ds) => {
                const badge = getDatasetBadge(ds, language);
                return (
                  <div
                    key={ds.table}
                    className="h-full rounded-xl border border-slate-200 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] overflow-hidden flex flex-col justify-between transition-all hover:shadow-sm"
                  >
                    <div className={`h-[2.5px] w-full ${badge.topBar}`} />
                    <div className="p-4 flex-1 flex flex-col justify-between gap-2.5">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold ${badge.classes}`}>
                            {badge.label}
                          </span>
                          {typeof ds.latencyMs === 'number' && (
                            <span className="text-[11px] font-mono text-slate-500 tabular-nums">{ds.latencyMs}ms</span>
                          )}
                        </div>
                        <h3 className="text-[14px] font-bold text-[#102A43] dark:text-white leading-snug">{ds.label}</h3>
                        <div className="text-[11.5px] font-mono text-[#087E8B] dark:text-[#2DD4BF] truncate">{ds.table}</div>
                        {ds.error && (
                          <p className="text-[11.5px] text-[#B45309] dark:text-[#FDBA74] leading-snug line-clamp-2">{ds.error}</p>
                        )}
                      </div>

                      <div className="pt-2.5 border-t border-slate-200/80 dark:border-[#1E3A56] flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                        <span>{tr('Rows', 'रिकॉर्ड')}</span>
                        <span className="text-sm font-bold text-[#102A43] dark:text-white">
                          {ds.rowCount !== null ? ds.rowCount.toLocaleString(localeTag) : tr('Restricted / N/A', 'प्रतिबंधित')}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <>
            {/* Compact Summary Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
              <div className="px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#0D2134] border border-slate-200/90 dark:border-[#234B6E] flex items-center justify-between gap-2">
                <span className="text-[12px] font-medium text-slate-500 dark:text-slate-400 leading-tight">
                  {tr('Registered Sources', 'पंजीकृत स्रोत')}
                </span>
                <span className="font-display text-[19px] font-bold text-[#102A43] dark:text-white tabular-nums">
                  {indiaSources ? counts.total : '—'}
                </span>
              </div>

              <div className="px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#0D2134] border border-[#26966F]/25 dark:border-[#26966F]/35 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-slate-600 dark:text-slate-300 leading-tight">
                  <span className="w-2 h-2 rounded-full bg-[#26966F] shrink-0" />
                  <span>{tr('Live Feeds', 'लाइव फ़ीड')}</span>
                </span>
                <span className="font-display text-[19px] font-bold text-[#1F7D5C] dark:text-[#3FC093] tabular-nums">
                  {indiaSources ? counts.live : '—'}
                </span>
              </div>

              <div className="px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#0D2134] border border-[#2B6CB0]/25 dark:border-[#3B82F6]/35 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-slate-600 dark:text-slate-300 leading-tight">
                  <span className="w-2 h-2 rounded-full bg-[#3B82F6] shrink-0" />
                  <span>{tr('Historical Archives', 'ऐतिहासिक अभिलेख')}</span>
                </span>
                <span className="font-display text-[19px] font-bold text-[#1D4ED8] dark:text-[#93C5FD] tabular-nums">
                  {indiaSources ? counts.historical : '—'}
                </span>
              </div>

              <div className="px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#0D2134] border border-[#F28C38]/30 dark:border-[#F28C38]/35 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-slate-600 dark:text-slate-300 leading-tight">
                  <span className="w-2 h-2 rounded-full bg-[#F28C38] shrink-0" />
                  <span>{tr('Awaiting / Staff', 'प्रतीक्षित / स्टाफ')}</span>
                </span>
                <span className="font-display text-[19px] font-bold text-[#B45309] dark:text-[#FDBA74] tabular-nums">
                  {indiaSources ? counts.awaitingOrOffline : '—'}
                </span>
              </div>

              <div className="col-span-2 sm:col-span-1 px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#0D2134] border border-[#D94B4B]/28 dark:border-[#D94B4B]/35 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-slate-600 dark:text-slate-300 leading-tight">
                  <span className="w-2 h-2 rounded-full bg-[#D94B4B] shrink-0" />
                  <span>{tr('Errors', 'त्रुटियाँ')}</span>
                </span>
                <span className="font-display text-[19px] font-bold text-[#B91C1C] dark:text-[#FCA5A5] tabular-nums">
                  {indiaSources ? counts.errors : '—'}
                </span>
              </div>
            </div>

            {/* Compact Filter Bar & Search Input */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {filterTabs.map((tab) => {
                  const active = activeFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveFilter(tab.id)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[12.5px] font-medium border transition-colors ${
                        active
                          ? 'bg-[#087E8B] text-white border-[#087E8B] shadow-2xs'
                          : 'bg-white dark:bg-[#0D2134] text-[#173B57] dark:text-slate-300 border-slate-200 dark:border-[#234B6E] hover:border-[#087E8B]/60'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={`tabular-nums text-[11px] px-1.5 py-0.2 rounded ${
                          active
                            ? 'bg-white/20 text-white'
                            : 'bg-[#F4F7FA] dark:bg-[#102A43] text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {tab.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="relative w-full lg:w-72 shrink-0">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={tr('Search agency, dataset, coverage...', 'एजेंसी, डेटासेट या क्षेत्र खोजें...')}
                  aria-label={tr('Search registered Indian data sources', 'पंजीकृत भारतीय डेटा स्रोत खोजें')}
                  className="w-full pl-8.5 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-[13px] text-[#102A43] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#087E8B]"
                />
              </div>
            </div>

            {/* Compact Equal-Height 3-Column Source Grid */}
            {!indiaSources ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <div
                    key={i}
                    className="h-48 rounded-xl border border-slate-200 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] animate-pulse"
                  />
                ))}
              </div>
            ) : filteredSources.length === 0 ? (
              <div className="rounded-xl border border-slate-200 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] p-7 text-center space-y-2">
                <p className="text-[15px] font-semibold text-[#102A43] dark:text-white">
                  {tr('No registered sources match your current filter', 'आपके फ़िल्टर से कोई पंजीकृत स्रोत मेल नहीं खाता')}
                </p>
                <p className="text-[13.5px] text-slate-500 dark:text-slate-400">
                  {tr(
                    'Clear your search or return to All Sources to inspect every registered feed.',
                    'सभी पंजीकृत स्रोतों को देखने के लिए खोज साफ़ करें या सभी स्रोत पर जाएँ।'
                  )}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setActiveFilter('all');
                    setSearchQuery('');
                  }}
                  className="mt-1 inline-flex items-center px-3.5 py-1.5 rounded-lg bg-[#087E8B] text-white text-[12.5px] font-medium hover:bg-[#066974]"
                >
                  {tr('Reset Filters', 'फ़िल्टर रीसेट करें')}
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-stretch">
                {filteredSources.map((src, idx) => {
                  const statusChip = getHonestStatusChip(src, language);
                  const visuals = getSourceCategoryVisuals(src);
                  const connected = isConnectedToApp(src);
                  const agency = getAgencyMeta(src, language);
                  const AgencyIcon = agency.agencyIcon;
                  const awaitingCreds = isAwaitingCredentials(src);
                  const awaitingStaff = isAwaitingStaff(src);
                  const errored = isErrorOrUnavailable(src);
                  const stale = src.status === 'stale' || Boolean(src.isStale);
                  const isExpanded = Boolean(expandedIds[src.id]);

                  return (
                    <motion.article
                      key={src.id}
                      initial={prefersReduced ? false : { opacity: 0, y: 10 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true, amount: 0.05 }}
                      transition={{
                        duration: 0.35,
                        delay: Math.min(idx * 0.025, 0.14),
                        ease: EASE_OUT_EXPO,
                      }}
                      className={`h-full rounded-xl border bg-white dark:bg-[#0D2134] overflow-hidden flex flex-col justify-between transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md hover:shadow-[#102A43]/[0.05] ${visuals.cardBorder}`}
                    >
                      {/* Subtle 2.5px category top accent */}
                      <div className={`h-[2.5px] w-full shrink-0 ${visuals.topBar}`} />

                      {/* Main Card Body */}
                      <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                        {/* Header: Icon + Name + Organisation + Status */}
                        <div className="space-y-2.5">
                          <div className="flex items-start justify-between gap-2.5">
                            <div className="flex items-start gap-2.5 min-w-0">
                              <span
                                className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${visuals.iconBox}`}
                              >
                                <AgencyIcon className="w-4 h-4" />
                              </span>
                              <div className="min-w-0">
                                <h3 className="text-[14.5px] font-display font-bold text-[#102A43] dark:text-white leading-snug line-clamp-2">
                                  {src.name}
                                </h3>
                                <p className="text-[12px] font-medium text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                  {agency.shortCode}
                                </p>
                              </div>
                            </div>

                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold whitespace-nowrap shrink-0 ${statusChip.classes}`}
                            >
                              {connected ? (
                                <Wifi className="w-3 h-3 shrink-0" />
                              ) : isHistoricalRecord(src) ? (
                                <History className="w-3 h-3 shrink-0" />
                              ) : errored ? (
                                <AlertTriangle className="w-3 h-3 shrink-0" />
                              ) : (
                                <WifiOff className="w-3 h-3 shrink-0" />
                              )}
                              <span>{statusChip.label}</span>
                            </span>
                          </div>

                          {/* Short 1-2 line scannable description */}
                          <p className="text-[12.5px] text-slate-600 dark:text-slate-300 leading-[1.45] line-clamp-2">
                            {src.note}
                          </p>
                        </div>

                        {/* Record Count & Expandable Technical Section */}
                        <div className="space-y-2">
                          <div className="px-3 py-2 rounded-lg bg-[#F6F9FC] dark:bg-[#102A43]/75 border border-slate-200/75 dark:border-[#1E3A56] flex items-baseline justify-between gap-3">
                            <div className="flex items-baseline gap-1.5 min-w-0">
                              <span className="font-display text-[20px] leading-none font-bold text-[#102A43] dark:text-white tabular-nums">
                                {src.recordCount.toLocaleString(localeTag)}
                              </span>
                              <span className="text-[11.5px] font-medium text-slate-500 dark:text-slate-400">
                                {tr('records', 'रिकॉर्ड')}
                              </span>
                            </div>

                            <span className="text-[11.5px] font-medium text-slate-500 dark:text-slate-400 tabular-nums truncate">
                              {formatRelativeAge(src.lastRetrievedAt, language)}
                            </span>
                          </div>

                          {/* Expandable Technical Details */}
                          <AnimatePresence initial={false}>
                            {isExpanded && (
                              <motion.div
                                initial={prefersReduced ? false : { opacity: 0, height: 0 }}
                                animate={{ opacity: 1, height: 'auto' }}
                                exit={prefersReduced ? undefined : { opacity: 0, height: 0 }}
                                transition={{ duration: 0.2 }}
                                className="overflow-hidden"
                              >
                                <div className="rounded-lg border border-slate-200/80 dark:border-[#1E3A56] bg-[#FAFBFD] dark:bg-[#0B1D30]/80 p-2.5 space-y-1.5 text-[11.5px] text-slate-600 dark:text-slate-300">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-slate-500 dark:text-slate-400">{tr('Category', 'श्रेणी')}</span>
                                    <span className="font-medium text-[#102A43] dark:text-slate-200 truncate">{agency.categoryLabel}</span>
                                  </div>
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-slate-500 dark:text-slate-400">{tr('Coverage', 'कवरेज')}</span>
                                    <span className="font-medium text-[#102A43] dark:text-slate-200 truncate">{src.coverageScope}</span>
                                  </div>
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-slate-500 dark:text-slate-400">{tr('Checked', 'जाँच')}</span>
                                    <span className="font-medium text-[#102A43] dark:text-slate-200 tabular-nums truncate">
                                      {formatTimestamp(src.lastRetrievedAt, language)}
                                    </span>
                                  </div>
                                  <div className="pt-1 border-t border-slate-200/70 dark:border-[#1E3A56] text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                                    {getSourceNatureLabel(src, language)}
                                  </div>
                                  {src.errorDetail && (
                                    <div className="text-[11px] font-medium text-[#B91C1C] dark:text-[#FCA5A5] leading-snug">
                                      {src.errorDetail}
                                    </div>
                                  )}
                                </div>
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </div>
                      </div>

                      {/* Compact Card Footer */}
                      <div className="px-4 py-2.5 border-t border-slate-200/75 dark:border-[#1E3A56] bg-[#FAFBFD] dark:bg-[#0B1D30]/75 flex items-center justify-between gap-2 text-[12px]">
                        <div className="flex items-center gap-2 min-w-0">
                          {awaitingCreds ? (
                            <button
                              type="button"
                              onClick={() => void openConfigureModal(src)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#F28C38]/14 hover:bg-[#F28C38]/22 text-[#B45309] dark:text-[#FDBA74] font-semibold transition-colors whitespace-nowrap"
                            >
                              <Settings2 className="w-3.5 h-3.5" />
                              <span>{tr('Configure', 'कॉन्फ़िगर करें')}</span>
                            </button>
                          ) : awaitingStaff ? (
                            <button
                              type="button"
                              onClick={() => {
                                setHospFeedback(null);
                                setAuthErr(null);
                                setAuthMsg(null);
                                setStaffEntryModalOpen(true);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#087E8B] hover:bg-[#066974] text-white font-semibold transition-colors whitespace-nowrap"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>{tr('Add Hospital / Staff Entry', 'अस्पताल प्रविष्टि जोड़ें')}</span>
                            </button>
                          ) : (errored || stale) && onRefreshSources ? (
                            <button
                              type="button"
                              disabled={refreshingSources}
                              onClick={() => void onRefreshSources()}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#D94B4B]/40 text-[#B91C1C] dark:text-[#FCA5A5] hover:bg-[#D94B4B]/10 font-semibold transition-colors whitespace-nowrap disabled:opacity-60"
                            >
                              <RefreshCw className={`w-3 h-3 ${refreshingSources ? 'animate-spin' : ''}`} />
                              <span>{tr('Retry', 'पुनः प्रयास')}</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => toggleExpanded(src.id)}
                              aria-expanded={isExpanded}
                              className="inline-flex items-center gap-1 text-[11.5px] font-medium text-slate-500 dark:text-slate-400 hover:text-[#087E8B] dark:hover:text-[#2DD4BF] transition-colors whitespace-nowrap"
                            >
                              <ChevronDown
                                className={`w-3.5 h-3.5 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`}
                              />
                              <span>{isExpanded ? tr('Hide Specs', 'छिपाएँ') : tr('Technical Info', 'तकनीकी विवरण')}</span>
                            </button>
                          )}
                        </div>

                        <div className="flex items-center gap-2.5 shrink-0">
                          {(awaitingCreds || awaitingStaff || ((errored || stale) && Boolean(onRefreshSources))) && (
                            <button
                              type="button"
                              onClick={() => toggleExpanded(src.id)}
                              aria-expanded={isExpanded}
                              aria-label={isExpanded ? tr('Hide technical details', 'तकनीकी विवरण छिपाएँ') : tr('Show technical details', 'तकनीकी विवरण देखें')}
                              className="inline-flex items-center gap-0.5 text-[11.5px] font-medium text-slate-500 dark:text-slate-400 hover:text-[#087E8B] transition-colors whitespace-nowrap"
                            >
                              <ChevronDown
                                className={`w-3.5 h-3.5 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`}
                              />
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setDetailSource(src)}
                            className="inline-flex items-center gap-1 font-semibold text-[#173B57] dark:text-slate-200 hover:text-[#087E8B] dark:hover:text-[#2DD4BF] transition-colors whitespace-nowrap"
                          >
                            <Eye className="w-3.5 h-3.5 opacity-75" />
                            <span>{tr('View Details', 'विवरण देखें')}</span>
                          </button>
                        </div>
                      </div>
                    </motion.article>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      {/* Centred Modal: Source Full Details Breakdown */}
      <CenteredModal
        open={Boolean(detailSource)}
        onClose={() => setDetailSource(null)}
        maxWidthClass="max-w-xl"
        icon={<Database className="w-5 h-5" />}
        title={detailSource?.name || ''}
        subtitle={detailSource ? getAgencyMeta(detailSource, language).shortCode : undefined}
      >
        {detailSource && (
          <div className="space-y-4 text-[13.5px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-semibold ${
                  getHonestStatusChip(detailSource, language).classes
                }`}
              >
                <span>{getHonestStatusChip(detailSource, language).label}</span>
              </span>
              <span className="text-xs font-semibold text-slate-500 tabular-nums">
                {detailSource.recordCount.toLocaleString(localeTag)} {tr('records', 'रिकॉर्ड')}
              </span>
            </div>

            <p className="text-[#102A43] dark:text-slate-200 leading-relaxed">{detailSource.note}</p>

            {detailSource.errorDetail && (
              <div className="p-3 rounded-xl border border-[#F28C38]/40 bg-[#F28C38]/10 text-xs font-medium text-[#9A3412] dark:text-[#FDBA74] flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  {detailSource.errorCategory && (
                    <span className="font-bold uppercase mr-1.5">[{detailSource.errorCategory}]</span>
                  )}
                  <span>{detailSource.errorDetail}</span>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-slate-200 dark:border-[#234B6E]">
              <div>
                <div className="text-xs text-slate-500">{tr('Publishing Authority', 'प्रकाशक प्राधिकरण')}</div>
                <div className="font-semibold text-[#102A43] dark:text-white mt-0.5">{detailSource.authority}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">{tr('Geographic Coverage', 'भौगोलिक कवरेज')}</div>
                <div className="font-semibold text-[#102A43] dark:text-white mt-0.5">{detailSource.coverageScope}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">{tr('Last Checked', 'अंतिम जाँच')}</div>
                <div className="font-semibold text-[#102A43] dark:text-white tabular-nums mt-0.5">
                  {formatTimestamp(detailSource.lastRetrievedAt, language)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">{tr('Last Data Update', 'अंतिम डेटा अपडेट')}</div>
                <div className="font-semibold text-[#102A43] dark:text-white tabular-nums mt-0.5">
                  {detailSource.lastSuccessAt || detailSource.observationTimestamp
                    ? formatTimestamp(detailSource.lastSuccessAt || detailSource.observationTimestamp || '', language)
                    : tr('Historical / Static Reference', 'ऐतिहासिक / स्थिर संदर्भ')}
                </div>
              </div>
              <div className="sm:col-span-2">
                <div className="text-xs text-slate-500">{tr('Dataset Nature', 'डेटासेट प्रकृति')}</div>
                <div className="font-medium text-[#102A43] dark:text-white mt-0.5">
                  {getSourceNatureLabel(detailSource, language)}
                </div>
              </div>
            </div>

            {detailSource.activeAgencyBreakdown && Object.keys(detailSource.activeAgencyBreakdown).length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-slate-500">{tr('Active Alert Agencies', 'सक्रिय चेतावनी एजेंसियाँ')}</div>
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(detailSource.activeAgencyBreakdown).map(([ag, cnt]) => (
                    <span
                      key={ag}
                      className="px-2.5 py-1 rounded-lg bg-[#087E8B]/10 text-[#087E8B] dark:text-[#12A6A0] text-xs font-semibold"
                    >
                      {ag}: {cnt}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-[#234B6E]">
              {detailSource.baseUrl.startsWith('http') ? (
                <a
                  href={detailSource.baseUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#087E8B] dark:text-[#12A6A0] hover:underline"
                >
                  <span>{tr('Open Official Source Portal', 'आधिकारिक स्रोत पोर्टल खोलें')}</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              ) : (
                <span className="text-xs font-mono text-slate-500">{detailSource.baseUrl}</span>
              )}

              <button
                type="button"
                onClick={() => setDetailSource(null)}
                className="px-4 py-2 rounded-xl bg-[#102A43] text-white text-xs font-semibold"
              >
                {tr('Close', 'बंद करें')}
              </button>
            </div>
          </div>
        )}
      </CenteredModal>

      {/* Centred Modal: Configure Server Integration (IMD / CWC / ISRO / SDMA) */}
      <CenteredModal
        open={Boolean(configureSource)}
        onClose={() => setConfigureSource(null)}
        maxWidthClass="max-w-lg"
        icon={<KeyRound className="w-5 h-5 text-[#F28C38]" />}
        title={tr('External Feed Integration Status', 'बाह्य फ़ीड एकीकरण स्थिति')}
        subtitle={configureSource?.name}
      >
        <div className="space-y-4 text-sm">
          <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
            {tr(
              'Direct agency API credentials are managed strictly in server environment variables for security. When direct keys are unset, SURAKSHA automatically ingests official warnings relayed via NDMA SACHET CAP.',
              'सुरक्षा कारणों से आधिकारिक एजेंसी API कुंजियाँ केवल सर्वर एनवायरनमेंट वेरिएबल्स में सहेजी जाती हैं। सीधी कुंजी न होने पर SURAKSHA स्वतः NDMA SACHET CAP के माध्यम से आधिकारिक चेतावनियाँ प्राप्त करता है।'
            )}
          </p>

          <div className="rounded-xl border border-slate-200 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] p-3.5 space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-[#087E8B] dark:text-[#12A6A0]">
              {tr('Server Environment Variable Audit', 'सर्वर एनवायरनमेंट वेरिएबल जाँच')}
            </div>
            {loadingEnvAudit ? (
              <div className="text-xs text-slate-500 py-2">{tr('Checking server environment...', 'सर्वर स्थिति जाँची जा रही है...')}</div>
            ) : (
              <div className="space-y-1.5 text-xs">
                {[
                  'IMD_API_KEY',
                  'IMD_WARNINGS_API_URL',
                  'CWC_FLOOD_API_URL',
                  'ISRO_BHUVAN_API_URL',
                  'SDMA_ALERT_FEED_URL',
                ].map((envKey) => {
                  const isSet = Boolean(envAudit?.configured?.[envKey]);
                  return (
                    <div
                      key={envKey}
                      className="flex items-center justify-between gap-2 py-1 border-b last:border-b-0 border-slate-200/70 dark:border-[#1E3A56]"
                    >
                      <span className="font-mono font-semibold text-[#102A43] dark:text-slate-200">{envKey}</span>
                      <span
                        className={`px-2 py-0.5 rounded font-semibold ${
                          isSet
                            ? 'bg-[#26966F]/12 text-[#1F7D5C] dark:text-[#3FC093]'
                            : 'bg-[#F28C38]/12 text-[#C26518] dark:text-[#FDBA74]'
                        }`}
                      >
                        {isSet ? tr('Configured', 'कॉन्फ़िगर') : tr('Not set on server', 'सर्वर पर सेट नहीं')}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-1">
            {onRefreshSources && (
              <button
                type="button"
                onClick={async () => {
                  await onRefreshSources();
                  setConfigureSource(null);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#087E8B] hover:bg-[#066974] text-white text-xs font-semibold"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{tr('Re-check Feeds', 'फ़ीड पुनः जाँचें')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setConfigureSource(null)}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-[#234B6E] text-xs font-semibold"
            >
              {tr('Close', 'बंद करें')}
            </button>
          </div>
        </div>
      </CenteredModal>

      {/* Centred Modal: Add Hospital / Staff Entry */}
      <CenteredModal
        open={staffEntryModalOpen}
        onClose={() => setStaffEntryModalOpen(false)}
        busy={authBusy || hospSaving}
        maxWidthClass="max-w-xl"
        icon={<Hospital className="w-5 h-5" />}
        title={tr('Operational Hospital Registry Entry', 'परिचालन अस्पताल रजिस्ट्री प्रविष्टि')}
        subtitle={
          hasStaffWriteAccess
            ? tr(
                'Add an operational hospital capacity record to SURAKSHA SQLite storage.',
                'SURAKSHA SQLite रजिस्ट्री में एक सक्रिय अस्पताल क्षमता रिकॉर्ड जोड़ें।'
              )
            : tr(
                'Hospital staff sign-in is required to create verified operational hospital entries.',
                'सत्यापित अस्पताल प्रविष्टि जोड़ने के लिए अस्पताल स्टाफ साइन-इन आवश्यक है।'
              )
        }
      >
        {hasStaffWriteAccess ? (
          <form onSubmit={handleSaveHospitalEntry} className="space-y-3.5">
            {hospFeedback && (
              <div
                className={`p-3 rounded-xl text-xs font-semibold flex items-center gap-2 ${
                  hospFeedback.kind === 'ok'
                    ? 'bg-[#26966F]/12 text-[#1F7D5C] dark:text-[#6EE7B7] border border-[#26966F]/30'
                    : 'bg-[#D94B4B]/12 text-[#B91C1C] dark:text-[#FCA5A5] border border-[#D94B4B]/30'
                }`}
              >
                {hospFeedback.kind === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
                <span>{hospFeedback.text}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {tr('Hospital Name *', 'अस्पताल का नाम *')}
                </label>
                <input
                  type="text"
                  required
                  value={hospName}
                  onChange={(e) => setHospName(e.target.value)}
                  placeholder={tr('e.g. District Hospital Chamoli', 'उदा. जिला अस्पताल चमोली')}
                  className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {tr('Facility Type', 'सुविधा का प्रकार')}
                </label>
                <input
                  type="text"
                  value={hospType}
                  onChange={(e) => setHospType(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {tr('State / UT', 'राज्य / केंद्र शासित प्रदेश')}
                </label>
                <select
                  value={hospState}
                  onChange={(e) => setHospState(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
                >
                  {ALL_INDIAN_STATES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {tr('District *', 'जिला *')}
                </label>
                <input
                  type="text"
                  required
                  value={hospDistrict}
                  onChange={(e) => setHospDistrict(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {tr('Street Address', 'पता')}
                </label>
                <input
                  type="text"
                  value={hospAddress}
                  onChange={(e) => setHospAddress(e.target.value)}
                  placeholder={tr('Hospital road, town', 'अस्पताल रोड, शहर')}
                  className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {tr('Emergency Phone', 'आपातकालीन फ़ोन')}
                </label>
                <input
                  type="text"
                  value={hospPhone}
                  onChange={(e) => setHospPhone(e.target.value)}
                  placeholder="+91-..."
                  className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {tr('ICU Beds', 'ICU बेड')}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={hospIcu}
                    onChange={(e) => setHospIcu(e.target.value)}
                    placeholder={tr('Optional', 'वैकल्पिक')}
                    className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {tr('O₂ (hrs)', 'ऑक्सीजन (घं)')}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={hospOxygen}
                    onChange={(e) => setHospOxygen(e.target.value)}
                    placeholder={tr('Optional', 'वैकल्पिक')}
                    className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm tabular-nums"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-[#234B6E]">
              <button
                type="button"
                onClick={() => setStaffEntryModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-[#234B6E] text-xs font-semibold"
              >
                {tr('Close', 'बंद करें')}
              </button>
              <button
                type="submit"
                disabled={hospSaving}
                className="px-5 py-2 rounded-xl bg-[#087E8B] hover:bg-[#066974] text-white text-xs font-semibold"
              >
                {hospSaving ? tr('Saving...', 'सहेजा जा रहा है...') : tr('Save Operational Hospital', 'अस्पताल सहेजें')}
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] p-3 text-xs text-slate-600 dark:text-slate-300 flex items-start gap-2">
              <Lock className="w-4 h-4 text-[#087E8B] shrink-0 mt-0.5" />
              <span>
                {tr(
                  'Only verified Hospital Staff or District Coordinators can write to the Operational Hospital Registry (RBAC enforced). Sign in or register below to contribute an entry.',
                  'केवल सत्यापित अस्पताल स्टाफ या जिला समन्वयक ही परिचालन अस्पताल रजिस्ट्री में प्रविष्टि दर्ज कर सकते हैं।'
                )}
              </span>
            </div>

            <div className="inline-flex rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => {
                  setStaffAuthMode('signin');
                  setAuthErr(null);
                }}
                className={`px-3.5 py-1.5 rounded-lg ${
                  staffAuthMode === 'signin' ? 'bg-[#087E8B] text-white' : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {tr('Staff Sign In', 'स्टाफ साइन इन')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setStaffAuthMode('register');
                  setAuthErr(null);
                }}
                className={`px-3.5 py-1.5 rounded-lg ${
                  staffAuthMode === 'register' ? 'bg-[#087E8B] text-white' : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {tr('Register Staff Account', 'स्टाफ खाता पंजीकृत करें')}
              </button>
            </div>

            {authErr && (
              <div className="p-2.5 rounded-xl bg-[#D94B4B]/10 border border-[#D94B4B]/30 text-xs font-semibold text-[#B91C1C]">
                {authErr}
              </div>
            )}
            {authMsg && (
              <div className="p-2.5 rounded-xl bg-[#26966F]/10 border border-[#26966F]/30 text-xs font-semibold text-[#1F7D5C]">
                {authMsg}
              </div>
            )}

            {staffAuthMode === 'signin' ? (
              <form onSubmit={handleStaffSignIn} className="space-y-3">
                <input
                  type="text"
                  required
                  value={authEmailOrPhone}
                  onChange={(e) => setAuthEmailOrPhone(e.target.value)}
                  placeholder={tr('Staff Email or Phone', 'स्टाफ ईमेल या फ़ोन')}
                  className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
                />
                <input
                  type="password"
                  required
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  placeholder={tr('Password', 'पासवर्ड')}
                  className="w-full h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
                />
                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full py-2.5 rounded-xl bg-[#087E8B] hover:bg-[#066974] text-white text-sm font-semibold"
                >
                  {authBusy ? tr('Signing In...', 'साइन इन हो रहा है...') : tr('Sign In to Add Entry', 'प्रविष्टि जोड़ने के लिए साइन इन करें')}
                </button>
              </form>
            ) : (
              <form onSubmit={handleStaffRegister} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    required
                    value={authFullName}
                    onChange={(e) => setAuthFullName(e.target.value)}
                    placeholder={tr('Full Name *', 'पूरा नाम *')}
                    className="h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
                  />
                  <input
                    type="text"
                    required
                    value={authOrgName}
                    onChange={(e) => setAuthOrgName(e.target.value)}
                    placeholder={tr('Hospital / Organisation *', 'अस्पताल / संस्थान *')}
                    className="h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
                  />
                  <input
                    type="text"
                    required
                    value={authEmailOrPhone}
                    onChange={(e) => setAuthEmailOrPhone(e.target.value)}
                    placeholder={tr('Work Email or Phone *', 'कार्य ईमेल या फ़ोन *')}
                    className="h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
                  />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    placeholder={tr('Password (min 6 chars) *', 'पासवर्ड (कम से कम 6 अक्षर) *')}
                    className="h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
                  />
                  <select
                    value={authState}
                    onChange={(e) => setAuthState(e.target.value)}
                    className="h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
                  >
                    {ALL_INDIAN_STATES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    required
                    value={authDistrict}
                    onChange={(e) => setAuthDistrict(e.target.value)}
                    placeholder={tr('District *', 'जिला *')}
                    className="h-10 px-3 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full py-2.5 rounded-xl bg-[#087E8B] hover:bg-[#066974] text-white text-sm font-semibold"
                >
                  {authBusy ? tr('Submitting...', 'दर्ज हो रहा है...') : tr('Register Hospital Staff Account', 'अस्पताल स्टाफ खाता पंजीकृत करें')}
                </button>
              </form>
            )}
          </div>
        )}
      </CenteredModal>
    </motion.section>
  );
};
