import type {
  AvailabilityStatus,
  CareClockCategory,
  CareClockPriority,
  CareClockStatus,
  EvidenceStatus,
  FamilyLinkStatus,
  FreshnessState,
  RegionalLanguageStub,
  RequestStatus,
  RescueCategory,
  RescueUnitStatus,
  RoadDisruptionVerificationStatus,
  RoadObstructionType,
  SupportedLanguage,
  UrgencyLevel,
  UserRole,
} from '../types/suraksha';

export const REGIONAL_LANGUAGE_REGISTRY: RegionalLanguageStub[] = [
  { code: 'en', name: 'English', nativeName: 'English', supported: true, note: 'Primary reviewed UI & clinical labels' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', supported: true, note: 'Full bilingual UI, helplines & clinical continuity portals' },
  { code: 'or', name: 'Odia', nativeName: 'ଓଡ଼ିଆ', supported: false, note: 'Extensible i18n pack — requires state clinical review before activation' },
  { code: 'bn', name: 'Bengali', nativeName: 'বাংলা', supported: false, note: 'Extensible i18n pack — requires state clinical review before activation' },
  { code: 'ta', name: 'Tamil', nativeName: 'தமிழ்', supported: false, note: 'Extensible i18n pack — requires state clinical review before activation' },
  { code: 'te', name: 'Telugu', nativeName: 'తెలుగు', supported: false, note: 'Extensible i18n pack — requires state clinical review before activation' },
  { code: 'mr', name: 'Marathi', nativeName: 'मराठी', supported: false, note: 'Extensible i18n pack — requires state clinical review before activation' },
  { code: 'as', name: 'Assamese', nativeName: 'অসমীয়া', supported: false, note: 'Extensible i18n pack — requires state clinical review before activation' },
];

type TranslationDict = {
  appName: string;
  tagline: string;
  openWorkspace: string;
  backToLanding: string;
  incidentPromptTitle: string;
  incidentPromptPlaceholder: string;
  analyseLocation: string;
  useMyLocation: string;
  disasterTypeLabel: string;
  radiusLabel: string;
  helplinesButton: string;
  helplineWarning: string;
  trainingBanner: string;
  exitTraining: string;
  enterTraining: string;
  offlineWaiting: string;
  installApp: string;
  top10Title: string;
  careGraphTitle: string;
  careClockTitle: string;
  rescueTrackTitle: string;
  familyLinkTitle: string;
  quickRescueTitle: string;
  quickRescueSub: string;
  submitRescueBtn: string;
  shiftHandoverPdf: string;
  unverifiedWarning: string;
  staffSignIn: string;
  commandCenterTitle: string;
  countryPhaseLabel: string;
  simulateRoadblock: string;
  resetSimulation: string;
  reportRoadblock: string;
  routeComparison: string;
  iAmSafe: string;
  findMyFamily: string;
  networkOnline: string;
  networkWeak: string;
  networkOffline: string;
  networkSyncPending: string;
  networkSynced: string;
  navCareGraph: string;
  navCareGraphDesc: string;
  navRescueTrack: string;
  navRescueTrackDesc: string;
  navFamilyLink: string;
  navFamilyLinkDesc: string;
  navReportSummary: string;
  navReportSummaryDesc: string;
  notificationsLabel: string;
  darkModeLabel: string;
  lightModeLabel: string;
  signOutLabel: string;
  collapseSidebar: string;
  expandSidebar: string;
  liveTrackingUnavailable: string;
  unknownOrNotReported: string;
  printSummary: string;
  downloadPdf: string;
  refreshData: string;
};

export const TRANSLATIONS: Record<SupportedLanguage, TranslationDict> = {
  en: {
    appName: 'SURAKSHA — Care Beyond Crisis',
    tagline: 'Healthcare Continuity & Disaster Coordination across India',
    openWorkspace: 'Open Command Workspace',
    backToLanding: 'Overview Page',
    incidentPromptTitle: 'Where has the disaster occurred?',
    incidentPromptPlaceholder: 'Search city, district, state, village, PIN code or landmark anywhere in India...',
    analyseLocation: 'Analyse This Location',
    useMyLocation: 'Use My GPS',
    disasterTypeLabel: 'Disaster Type',
    radiusLabel: 'Assessment Radius',
    helplinesButton: 'India Helplines (112 / 108)',
    helplineWarning:
      'LIFE-THREATENING EMERGENCY? Call 112 (ERSS) or 108 (Ambulance) immediately. SURAKSHA supports coordination and does not replace official emergency services.',
    trainingBanner: 'SIMULATED DEMO DATA · Chamoli, Uttarakhand, India · Isolated training mode — live records untouched.',
    exitTraining: 'Exit Demo',
    enterTraining: 'Training Mode',
    offlineWaiting: 'Saved on this device — waiting for internet',
    installApp: 'Install App',
    top10Title: 'Top 10 — Action Required',
    careGraphTitle: 'CareGraph — Healthcare Network & Facility Readiness',
    careClockTitle: 'CareClock — Prevent Treatment Interruptions',
    rescueTrackTitle: 'RescueTrack — Rescue Coordination & Resource Dispatch',
    familyLinkTitle: 'FamilyLink — Verified Family Reunification',
    quickRescueTitle: 'Need Emergency Medical or Evacuation Help?',
    quickRescueSub: 'Submit a 30-second location-linked request. Works offline on this device if network drops.',
    submitRescueBtn: 'Submit Urgent Help Request',
    shiftHandoverPdf: 'Generate Shift Handover PDF',
    unverifiedWarning: 'Google Maps shows facility existence only; operational capacity requires hospital/coordinator verification.',
    staffSignIn: 'Staff Sign-In / Role',
    commandCenterTitle: 'Unified Disaster Response Command Center',
    countryPhaseLabel: 'India Emergency Response Network',
    simulateRoadblock: 'Simulate Roadblock',
    resetSimulation: 'Reset Simulation',
    reportRoadblock: 'Report Road Disruption',
    routeComparison: 'Route Comparison',
    iAmSafe: 'I Am Safe',
    findMyFamily: 'Find My Family',
    networkOnline: 'Online',
    networkWeak: 'Weak Connection',
    networkOffline: 'Offline Mode',
    networkSyncPending: 'Sync Pending',
    networkSynced: 'Synced',
    navCareGraph: 'CareGraph',
    navCareGraphDesc: 'Hospital directory, facility readiness & dependency intelligence across India',
    navRescueTrack: 'RescueTrack',
    navRescueTrackDesc: 'Rescue coordination, verified emergency units, routing & dispatch tracking',
    navFamilyLink: 'FamilyLink',
    navFamilyLinkDesc: 'Privacy-masked family reunification, safety check-ins & human verification',
    navReportSummary: 'Report Summary',
    navReportSummaryDesc: 'Plain-language incident brief, road conditions & operational overview',
    notificationsLabel: 'Notifications',
    darkModeLabel: 'Switch to Dark Mode',
    lightModeLabel: 'Switch to Light Mode',
    signOutLabel: 'Sign Out',
    collapseSidebar: 'Collapse sidebar',
    expandSidebar: 'Expand sidebar',
    liveTrackingUnavailable: 'Live tracking unavailable',
    unknownOrNotReported: 'Not reported',
    printSummary: 'Print Summary',
    downloadPdf: 'Download Handover PDF',
    refreshData: 'Refresh Data',
  },
  hi: {
    appName: 'SURAKSHA (सुरक्षा) — संकट से आगे देखभाल',
    tagline: 'पूरे भारत में स्वास्थ्य सेवा निरंतरता और आपदा समन्वय',
    openWorkspace: 'कमांड कार्यक्षेत्र खोलें',
    backToLanding: 'मुख्य पृष्ठ',
    incidentPromptTitle: 'आपदा कहाँ हुई है?',
    incidentPromptPlaceholder: 'भारत में किसी भी शहर, जिले, राज्य, गाँव, पिन कोड या स्थान को खोजें...',
    analyseLocation: 'इस स्थान का विश्लेषण करें',
    useMyLocation: 'मेरा GPS उपयोग करें',
    disasterTypeLabel: 'आपदा का प्रकार',
    radiusLabel: 'प्रभाव क्षेत्र दायरा',
    helplinesButton: 'भारत हेल्पलाइन (112 / 108)',
    helplineWarning:
      'गंभीर आपात स्थिति? तुरंत 112 (ERSS) या 108 (एम्बुलेंस) पर कॉल करें। SURAKSHA समन्वय सहायता के लिए है, आधिकारिक आपात सेवाओं का विकल्प नहीं है।',
    trainingBanner: 'सिम्युलेटेड डेमो डेटा · चमोली, उत्तराखंड, भारत · अलग प्रशिक्षण मोड — वास्तविक रिकॉर्ड सुरक्षित हैं।',
    exitTraining: 'डेमो बंद करें',
    enterTraining: 'प्रशिक्षण मोड',
    offlineWaiting: 'इस डिवाइस पर सहेजा गया — इंटरनेट की प्रतीक्षा में',
    installApp: 'ऐप इंस्टॉल करें',
    top10Title: 'शीर्ष 10 — तत्काल कार्रवाई आवश्यक',
    careGraphTitle: 'CareGraph — स्वास्थ्य नेटवर्क एवं अस्पताल तैयारी',
    careClockTitle: 'CareClock — उपचार में रुकावट रोकें',
    rescueTrackTitle: 'RescueTrack — बचाव समन्वय एवं संसाधन डिस्पैच',
    familyLinkTitle: 'FamilyLink — सत्यापित परिवार पुनर्मिलन',
    quickRescueTitle: 'क्या आपको तुरंत चिकित्सा या बचाव सहायता चाहिए?',
    quickRescueSub: '30 सेकंड में स्थान-आधारित सहायता अनुरोध भेजें। नेटवर्क न होने पर भी यह डिवाइस में सुरक्षित रहेगा।',
    submitRescueBtn: 'तत्काल सहायता अनुरोध भेजें',
    shiftHandoverPdf: 'शिफ्ट हैंडओवर PDF डाउनलोड करें',
    unverifiedWarning: 'Google Maps केवल स्थान दिखाता है; बेड, ऑक्सीजन व क्षमता के लिए अस्पताल या समन्वयक सत्यापन आवश्यक है।',
    staffSignIn: 'स्टाफ लॉगिन / भूमिका',
    commandCenterTitle: 'एकीकृत आपदा प्रतिक्रिया कमांड सेंटर',
    countryPhaseLabel: 'भारत आपातकालीन प्रतिक्रिया नेटवर्क',
    simulateRoadblock: 'सड़क अवरोध अभ्यास',
    resetSimulation: 'अभ्यास रीसेट करें',
    reportRoadblock: 'सड़क बाधा रिपोर्ट करें',
    routeComparison: 'मार्ग तुलना',
    iAmSafe: 'मैं सुरक्षित हूँ',
    findMyFamily: 'मेरा परिवार खोजें',
    networkOnline: 'ऑनलाइन',
    networkWeak: 'धीमा नेटवर्क',
    networkOffline: 'ऑफ़लाइन मोड',
    networkSyncPending: 'सिंक शेष',
    networkSynced: 'सिंक हो गया',
    navCareGraph: 'CareGraph',
    navCareGraphDesc: 'पूरे भारत में अस्पताल निर्देशिका, क्षमता तैयारी और निर्भरता विश्लेषण',
    navRescueTrack: 'RescueTrack',
    navRescueTrackDesc: 'बचाव समन्वय, सत्यापित आपातकालीन इकाइयाँ और मार्ग ट्रैकिंग',
    navFamilyLink: 'FamilyLink',
    navFamilyLinkDesc: 'गोपनीयता-सुरक्षित परिवार पुनर्मिलन, सुरक्षित चेक-इन और मानवीय सत्यापन',
    navReportSummary: 'Report Summary',
    navReportSummaryDesc: 'सरल भाषा में घटना सारांश, सड़क स्थिति और परिचालन विवरण',
    notificationsLabel: 'सूचनाएँ',
    darkModeLabel: 'डार्क मोड चालू करें',
    lightModeLabel: 'लाइट मोड चालू करें',
    signOutLabel: 'लॉग आउट',
    collapseSidebar: 'साइडबार छोटा करें',
    expandSidebar: 'साइडबार खोलें',
    liveTrackingUnavailable: 'लाइव ट्रैकिंग उपलब्ध नहीं है',
    unknownOrNotReported: 'दर्ज नहीं है',
    printSummary: 'सारांश प्रिंट करें',
    downloadPdf: 'हैंडओवर PDF डाउनलोड करें',
    refreshData: 'डेटा रीफ़्रेश करें',
  },
};

export function t(lang: SupportedLanguage, key: keyof TranslationDict): string {
  return TRANSLATIONS[lang]?.[key] ?? TRANSLATIONS.en[key];
}

export function translateCareCategory(lang: SupportedLanguage, category: CareClockCategory | string): string {
  if (lang !== 'hi') return category;
  const map: Record<string, string> = {
    Dialysis: 'डायलिसिस',
    'Oxygen dependency': 'ऑक्सीजन निर्भरता',
    'Insulin / Cold-chain': 'इंसुलिन / कोल्ड-चेन',
    'Maternal & prenatal care': 'मातृ एवं प्रसवपूर्व देखभाल',
    'Post-op / Critical follow-up': 'ऑपरेशन के बाद / गंभीर फ़ॉलो-अप',
  };
  return map[category] || category;
}

export function translateCarePriority(lang: SupportedLanguage, priority: CareClockPriority | string): string {
  if (lang !== 'hi') {
    if (priority === 'critical') return 'Critical';
    if (priority === 'urgent') return 'Urgent';
    if (priority === 'standard') return 'Stable / Standard';
    return priority;
  }
  const map: Record<string, string> = {
    critical: 'अति गंभीर (Critical)',
    urgent: 'तत्काल (Urgent)',
    standard: 'स्थिर / सामान्य (Standard)',
  };
  return map[priority] || priority;
}

export function translateCareStatus(lang: SupportedLanguage, status: CareClockStatus | string): string {
  if (lang !== 'hi') {
    const enMap: Record<string, string> = {
      due_now: 'Overdue / Due Now',
      due_soon: 'Due Soon',
      scheduled: 'Scheduled',
      under_clinical_review: 'Under Clinical Review',
      completed: 'Completed',
      interrupted: 'Interrupted',
    };
    return enMap[status] || status.replace(/_/g, ' ');
  }
  const hiMap: Record<string, string> = {
    due_now: 'समय सीमा पूर्ण / तत्काल देय',
    due_soon: 'शीघ्र देय',
    scheduled: 'निर्धारित',
    under_clinical_review: 'चिकित्सीय समीक्षाधीन',
    completed: 'पूर्ण',
    interrupted: 'बाधित (Interrupted)',
  };
  return hiMap[status] || status.replace(/_/g, ' ');
}

export function translateUrgency(lang: SupportedLanguage, urgency: UrgencyLevel | string): string {
  if (lang !== 'hi') {
    return urgency === 'critical' ? 'Critical' : urgency === 'high' ? 'High' : urgency === 'moderate' ? 'Moderate' : urgency;
  }
  const hiMap: Record<string, string> = {
    critical: 'अति गंभीर',
    high: 'उच्च',
    moderate: 'मध्यम',
  };
  return hiMap[urgency] || urgency;
}

export function translateRescueCategory(lang: SupportedLanguage, category: RescueCategory | string): string {
  if (lang !== 'hi') return category;
  const hiMap: Record<string, string> = {
    'Medical emergency': 'चिकित्सीय आपात स्थिति',
    'Trapped / evacuation': 'फँसे हुए लोग / निकासी',
    'Oxygen / dialysis urgent': 'तत्काल ऑक्सीजन / डायलिसिस',
    'Medicine / maternal care': 'दवा / मातृ देखभाल',
    'Food / water / shelter': 'भोजन / पानी / आश्रय',
  };
  return hiMap[category] || category;
}

export function translateRescueStatus(lang: SupportedLanguage, status: RequestStatus | string): string {
  if (lang !== 'hi') {
    const enMap: Record<string, string> = {
      submitted: 'Submitted',
      verified: 'Verified',
      rejected: 'Rejected',
      unit_assigned: 'Unit Assigned',
      dispatched: 'Dispatched',
      en_route: 'En Route',
      on_scene: 'On Scene',
      completed: 'Completed',
    };
    return enMap[status] || status.replace(/_/g, ' ');
  }
  const hiMap: Record<string, string> = {
    submitted: 'दर्ज किया गया',
    verified: 'सत्यापित',
    rejected: 'अस्वीकृत',
    unit_assigned: 'इकाई नियुक्त',
    dispatched: 'रवाना (Dispatched)',
    en_route: 'रास्ते में (En Route)',
    on_scene: 'घटनास्थल पर',
    completed: 'पूर्ण',
  };
  return hiMap[status] || status.replace(/_/g, ' ');
}

export function translateRescueUnitStatus(lang: SupportedLanguage, status: RescueUnitStatus | string): string {
  if (lang !== 'hi') {
    const enMap: Record<string, string> = {
      available: 'Available',
      assigned: 'Assigned',
      dispatched: 'Dispatched',
      en_route: 'En Route',
      on_scene: 'On Scene',
      completed: 'Completed',
      unavailable: 'Unavailable',
    };
    return enMap[status] || status.replace(/_/g, ' ');
  }
  const hiMap: Record<string, string> = {
    available: 'उपलब्ध',
    assigned: 'नियुक्त',
    dispatched: 'रवाना',
    en_route: 'रास्ते में',
    on_scene: 'घटनास्थल पर',
    completed: 'पूर्ण',
    unavailable: 'अनुपलब्ध',
  };
  return hiMap[status] || status.replace(/_/g, ' ');
}

export function translateRoadVerification(
  lang: SupportedLanguage,
  status: RoadDisruptionVerificationStatus | string
): string {
  if (lang !== 'hi') return status;
  const hiMap: Record<string, string> = {
    'Confirmed blocked': 'पुष्ट अवरुद्ध',
    'Reported blocked': 'अवरुद्ध सूचित',
    'Reported — awaiting verification': 'सूचित — सत्यापन शेष',
    'Partially disrupted': 'आंशिक रूप से बाधित',
    'Under verification': 'सत्यापनाधीन',
    Reopened: 'पुनः खुला (साफ़)',
    Unknown: 'अज्ञात',
  };
  return hiMap[status] || status;
}

export function translateRoadObstruction(lang: SupportedLanguage, obs: RoadObstructionType | string): string {
  if (lang !== 'hi') return obs;
  const hiMap: Record<string, string> = {
    'Flooding / waterlogging': 'बाढ़ / जलभराव',
    'Bridge / culvert washout': 'पुल / पुलिया क्षतिग्रस्त',
    'Landslide / debris': 'भूस्खलन / मलबा',
    'Structural collapse': 'ढांचा ढहना',
    'Traffic / fallen powerline': 'यातायात / बिजली की तार गिरी',
    Other: 'अन्य',
  };
  return hiMap[obs] || obs;
}

export function translateAvailability(lang: SupportedLanguage, status: AvailabilityStatus | string | null): string {
  if (!status) return lang === 'hi' ? 'अभी दर्ज नहीं' : 'Not currently recorded';
  if (lang !== 'hi') {
    const enMap: Record<string, string> = {
      available: 'Available',
      limited: 'Limited',
      unavailable: 'Unavailable',
      unknown: 'Not recorded',
    };
    return enMap[status] || status;
  }
  const hiMap: Record<string, string> = {
    available: 'उपलब्ध',
    limited: 'सीमित',
    unavailable: 'अनुपलब्ध',
    unknown: 'दर्ज नहीं',
  };
  return hiMap[status] || status;
}

export function translateOperationalStatus(lang: SupportedLanguage, status: string | null | undefined): string {
  if (!status || status === 'not_recorded') return lang === 'hi' ? 'लाइव स्थिति दर्ज नहीं' : 'Not currently recorded';
  if (lang !== 'hi') {
    const enMap: Record<string, string> = {
      operational: 'Operational',
      constrained: 'Constrained',
      offline: 'Offline',
      unknown: 'Not recorded',
    };
    return enMap[status] || status;
  }
  const hiMap: Record<string, string> = {
    operational: 'सक्रिय (Operational)',
    constrained: 'सीमित क्षमता (Constrained)',
    offline: 'ऑफ़लाइन / बंद',
    unknown: 'दर्ज नहीं',
  };
  return hiMap[status] || status;
}

export function translateFamilyStatus(lang: SupportedLanguage, status: FamilyLinkStatus | string): string {
  if (lang !== 'hi') {
    const enMap: Record<string, string> = {
      submitted: 'Submitted',
      under_review: 'Under Review',
      candidate_matched: 'Candidate Matched',
      human_verification_pending: 'Verification Pending',
      verified_match: 'Verified Match',
      family_notified: 'Family Notified',
      reunified: 'Reunified',
      closed: 'Closed',
    };
    return enMap[status] || status.replace(/_/g, ' ');
  }
  const hiMap: Record<string, string> = {
    submitted: 'दर्ज किया गया',
    under_review: 'समीक्षाधीन',
    candidate_matched: 'संभावित मिलान',
    human_verification_pending: 'मानवीय सत्यापन शेष',
    verified_match: 'सत्यापित मिलान',
    family_notified: 'परिवार को सूचित',
    reunified: 'पुनर्मिलन पूर्ण',
    closed: 'बंद',
  };
  return hiMap[status] || status.replace(/_/g, ' ');
}

export function translateDisasterType(lang: SupportedLanguage, dtype: string): string {
  if (lang !== 'hi') return dtype;
  const hiMap: Record<string, string> = {
    Flood: 'बाढ़',
    Landslide: 'भूस्खलन',
    Earthquake: 'भूकंप',
    Cyclone: 'चक्रवात',
    'Road Accident': 'सड़क दुर्घटना',
    Fire: 'आग',
    'Medical Emergency': 'चिकित्सीय आपात स्थिति',
    Heatwave: 'लू / हीटवेव',
    Drought: 'सूखा',
    'Industrial Emergency': 'औद्योगिक आपातकाल',
    Other: 'अन्य',
  };
  return hiMap[dtype] || dtype;
}

export function translateRole(lang: SupportedLanguage, role: UserRole | string): string {
  if (lang !== 'hi') {
    const enMap: Record<string, string> = {
      citizen: 'Citizen',
      hospital_staff: 'Hospital Staff',
      hospital_incharge: 'Hospital In-Charge',
      rescue_admin: 'Rescue Admin',
      coordinator: 'District Coordinator',
      responder: 'Field Responder',
      admin: 'System Administrator',
    };
    return enMap[role] || role;
  }
  const hiMap: Record<string, string> = {
    citizen: 'नागरिक',
    hospital_staff: 'अस्पताल स्टाफ',
    hospital_incharge: 'अस्पताल प्रभारी',
    rescue_admin: 'रेस्क्यू एडमिन',
    coordinator: 'जिला समन्वयक',
    responder: 'फील्ड रिस्पॉन्डर',
    admin: 'सिस्टम एडमिनिस्ट्रेटर',
  };
  return hiMap[role] || role;
}

export function translateEvidenceStatus(lang: SupportedLanguage, status: EvidenceStatus | string): string {
  if (lang !== 'hi') {
    if (status === 'Reported') return 'Latest Reported';
    if (status === 'Unverified') return 'Pending Check';
    return status;
  }
  const hiMap: Record<string, string> = {
    Verified: 'सत्यापित',
    'Staff verified': 'स्टाफ सत्यापित',
    'Official source': 'आधिकारिक स्रोत',
    'Source Verified': 'स्रोत सत्यापित',
    'Official-source directory': 'आधिकारिक निर्देशिका',
    'Live feed': 'लाइव फ़ीड',
    Reported: 'ताज़ा रिपोर्ट',
    Estimated: 'अनुमानित',
    Unverified: 'जाँच शेष',
    Unknown: 'अज्ञात',
    'Not reported': 'दर्ज नहीं',
    Stale: 'पुराना डेटा',
    'Not connected': 'कनेक्ट नहीं',
    'Awaiting credentials': 'प्रमाणीकरण शेष',
    'Awaiting Staff Entries': 'स्टाफ प्रविष्टि प्रतीक्षित',
    Error: 'त्रुटि',
    'Historical Reference': 'ऐतिहासिक संदर्भ',
    Simulation: 'अभ्यास डेटा',
  };
  return hiMap[status] || status;
}

export function translateFreshness(lang: SupportedLanguage, state: FreshnessState): string {
  if (lang !== 'hi') {
    const enMap: Record<FreshnessState, string> = {
      live: 'Live feed',
      snapshot: 'Historical Reference',
      stale: 'Stale (>72h)',
      awaiting_credentials: 'Awaiting Credentials',
      awaiting_staff: 'Awaiting Staff Entries',
      error: 'Error',
      unavailable: 'Error / Unavailable',
      not_connected: 'Not Connected',
    };
    return enMap[state] || state;
  }
  const hiMap: Record<FreshnessState, string> = {
    live: 'लाइव फ़ीड',
    snapshot: 'ऐतिहासिक संदर्भ',
    stale: 'पुराना डेटा (>72 घंटे)',
    awaiting_credentials: 'प्रमाणीकरण प्रतीक्षित',
    awaiting_staff: 'स्टाफ प्रविष्टि प्रतीक्षित',
    error: 'त्रुटि',
    unavailable: 'अनुपलब्ध',
    not_connected: 'जुड़ा नहीं है',
  };
  return hiMap[state] || state;
}

export function formatLocalizedNumber(value: number | null | undefined, lang: SupportedLanguage): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return lang === 'hi' ? 'दर्ज नहीं' : 'Not recorded';
  }
  return value.toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-IN');
}

export function formatLocalizedHoursCountdown(hoursRemaining: number, lang: SupportedLanguage): string {
  if (hoursRemaining < 0) {
    const absH = Math.abs(hoursRemaining).toFixed(1);
    return lang === 'hi' ? `समय सीमा ${absH} घंटे पार` : `Overdue ${absH}h`;
  }
  if (hoursRemaining === 0) {
    return lang === 'hi' ? 'अभी देय' : 'Due now';
  }
  return lang === 'hi' ? `${hoursRemaining.toFixed(1)} घंटे शेष` : `${hoursRemaining.toFixed(1)}h remaining`;
}
