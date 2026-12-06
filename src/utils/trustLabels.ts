import type { EvidenceStatus, OperationalFacility, SupportedLanguage } from '../types/suraksha';
import type { SurakshaStatusTone } from '../components/ui/EvidenceBadge';

export interface FacilityTrustPresentation {
  /** Short badge status tone rendered on cards, map headers, and tables */
  statusTone: SurakshaStatusTone;
  /** Human-readable provenance / verification label (never labels official reference data "Unverified") */
  trustLabel: string;
  /** Operational readiness clarification for ICU / O2 / dialysis / power */
  readinessLabel: string;
  /** Compact dropdown/timeline suffix */
  shortSummaryLabel: string;
  isOfficialDirectory: boolean;
  isStaffVerified: boolean;
}

export function isOfficialDirectoryFacility(fac: Pick<OperationalFacility, 'id'>): boolean {
  return fac.id.startsWith('supabase-');
}

export function getFacilityTrustPresentation(
  fac: Pick<
    OperationalFacility,
    'id' | 'verificationStatus' | 'operationalStatus' | 'oxygenStatus' | 'dialysisStatus'
  >,
  lang: SupportedLanguage = 'en'
): FacilityTrustPresentation {
  const isOfficialDir = isOfficialDirectoryFacility(fac);
  const isOfflineOrDisrupted =
    fac.operationalStatus === 'offline' || fac.oxygenStatus === 'unavailable';
  const isHi = lang === 'hi';

  if (fac.verificationStatus === 'Verified') {
    return {
      statusTone: isOfflineOrDisrupted ? 'Needs Attention' : 'Staff Verified',
      trustLabel: isHi ? 'स्टाफ सत्यापित' : 'Staff verified',
      readinessLabel:
        fac.operationalStatus === 'offline'
          ? isHi
            ? 'परिचालन तैयारी: ऑफ़लाइन'
            : 'Operational readiness: Offline'
          : fac.operationalStatus === 'constrained'
            ? isHi
              ? 'परिचालन तैयारी: सीमित क्षमता'
              : 'Operational readiness: Constrained'
            : isHi
              ? 'परिचालन तैयारी: स्टाफ सत्यापित'
              : 'Operational readiness: Staff verified',
      shortSummaryLabel: isHi ? 'स्टाफ सत्यापित' : 'Staff Verified',
      isOfficialDirectory: isOfficialDir,
      isStaffVerified: true,
    };
  }

  if (fac.verificationStatus === 'Reported') {
    return {
      statusTone: isOfflineOrDisrupted ? 'Needs Attention' : 'Latest Reported',
      trustLabel: isHi ? 'सूचित · स्टाफ जाँच शेष' : 'Reported · Pending staff check',
      readinessLabel: isHi
        ? 'परिचालन क्षमता: ताज़ा रिपोर्ट (स्टाफ अनुमोदन प्रतीक्षित)'
        : 'Operational capacity: Latest reported (awaiting staff sign-off)',
      shortSummaryLabel: isHi ? 'ताज़ा रिपोर्ट' : 'Latest Reported',
      isOfficialDirectory: isOfficialDir,
      isStaffVerified: false,
    };
  }

  if (isOfficialDir) {
    return {
      statusTone: 'Source Verified',
      trustLabel: isHi ? 'आधिकारिक निर्देशिका' : 'Official-source directory',
      readinessLabel: isHi
        ? 'परिचालन तैयारी: दर्ज नहीं (लाइव क्षमता के लिए स्टाफ अपडेट आवश्यक)'
        : 'Operational readiness: Not reported (live capacity requires staff update)',
      shortSummaryLabel: isHi ? 'आधिकारिक निर्देशिका' : 'Official-source directory',
      isOfficialDirectory: true,
      isStaffVerified: false,
    };
  }

  return {
    statusTone: isOfflineOrDisrupted ? 'Needs Attention' : 'Reported',
    trustLabel: isHi ? 'स्टाफ जाँच शेष' : 'Pending staff check',
    readinessLabel: isHi
      ? 'परिचालन क्षमता: दर्ज नहीं (स्टाफ सत्यापन प्रतीक्षित)'
      : 'Operational capacity: Not reported (awaiting staff verification)',
    shortSummaryLabel: isHi ? 'स्टाफ जाँच शेष' : 'Pending staff check',
    isOfficialDirectory: false,
    isStaffVerified: false,
  };
}

export const DATASET_PROVENANCE_LABELS: Record<
  string,
  { badge: EvidenceStatus; description: string }
> = {
  hospital_directory: {
    badge: 'Official-source directory',
    description: 'Source verified national hospital directory · Live readiness not reported',
  },
  cwc_telemetry_observations_import: {
    badge: 'Historical Reference',
    description: 'CWC source · Historical archive (not live flood alerts)',
  },
  historical_flood_events: {
    badge: 'Historical Reference',
    description: 'Historical event · Source documented',
  },
  district_boundaries: {
    badge: 'Official source',
    description: 'Official geographic reference',
  },
  daily_hospital_capacity: {
    badge: 'Historical Reference',
    description: 'Historical capacity snapshot',
  },
  nhm_ambulance_state_ut: {
    badge: 'Official source',
    description: 'Official NHM baseline · Not live GPS',
  },
  district_climate_risk: {
    badge: 'Historical Reference',
    description: 'Documented source · Multi-decadal climate risk reference',
  },
  district_flood_impact: {
    badge: 'Historical Reference',
    description: 'Historical event · Documented district flood impact',
  },
  district_flood_severity_index: {
    badge: 'Historical Reference',
    description: 'Documented source · Historical flood severity index (DFSI)',
  },
  district_flooded_area: {
    badge: 'Historical Reference',
    description: 'Documented satellite archive · Historical flooded area',
  },
  district_health_infrastructure: {
    badge: 'Official source',
    description: 'Official public health infrastructure baseline',
  },
};
