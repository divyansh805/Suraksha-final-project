import React, { useMemo, useRef, useState, useEffect } from 'react';
import {
  AlertTriangle,
  Bell,
  ChevronRight,
  ClipboardList,
  FlaskConical,
  HeartHandshake,
  Home,
  Languages,
  LogOut,
  Menu,
  Moon,
  PhoneCall,
  RefreshCw,
  Siren,
  Sun,
  UserCheck,
  X,
} from 'lucide-react';
import {
  t,
  translateDisasterType,
  translateRole,
} from '../../i18n/translations';
import type {
  AuthSessionState,
  CareClockAlert,
  IncidentContext,
  IndiaSourcesPayload,
  InternalSidebarSection,
  SupportedLanguage,
  Top10PriorityItem,
  TrainingScenario,
} from '../../types/suraksha';

interface InternalHeaderProps {
  activeSection: InternalSidebarSection;
  onSelectSection: (sec: InternalSidebarSection) => void;
  onBackToLanding: () => void;
  onOpenMobileMenu: () => void;
  language: SupportedLanguage;
  onToggleLanguage: (lang: SupportedLanguage) => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  authSession: AuthSessionState;
  onOpenAuthModal: () => void;
  onLogout: () => Promise<void>;
  onOpenHelplines: () => void;
  activeIncident: IncidentContext | null;
  trainingMode: boolean;
  trainingScenarios: TrainingScenario[];
  onStartTrainingScenario: (scenarioId: string) => Promise<void>;
  onStartGuidedDemo: () => Promise<void> | void;
  onExitTrainingMode?: () => Promise<void>;
  onRefreshAll: () => Promise<void>;
  top10: Top10PriorityItem[];
  careClockAlerts: CareClockAlert[];
  indiaSources: IndiaSourcesPayload | null;
}

export const InternalHeader: React.FC<InternalHeaderProps> = ({
  activeSection,
  onSelectSection,
  onBackToLanding,
  onOpenMobileMenu,
  language,
  onToggleLanguage,
  darkMode,
  onToggleDarkMode,
  authSession,
  onOpenAuthModal,
  onLogout,
  onOpenHelplines,
  activeIncident,
  trainingMode,
  trainingScenarios,
  onStartTrainingScenario,
  onStartGuidedDemo,
  onExitTrainingMode,
  onRefreshAll,
  top10,
  careClockAlerts,
  indiaSources,
}) => {
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [drillMenuOpen, setDrillMenuOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const notifRef = useRef<HTMLDivElement | null>(null);
  const profileRef = useRef<HTMLDivElement | null>(null);
  const drillRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (notifRef.current && !notifRef.current.contains(target)) setNotifOpen(false);
      if (profileRef.current && !profileRef.current.contains(target)) setProfileOpen(false);
      if (drillRef.current && !drillRef.current.contains(target)) setDrillMenuOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const isStaff = authSession.activeRole !== 'citizen';

  const sectionMeta = useMemo(() => {
    if (activeSection === 'caregraph') {
      return {
        title: t(language, 'navCareGraph'),
        desc: isStaff
          ? t(language, 'navCareGraphDesc')
          : language === 'hi'
            ? 'आपके क्षेत्र के नजदीकी अस्पताल, सड़क स्थिति और सुरक्षित मार्ग'
            : 'Nearby hospitals, verified road conditions & safe routes around you',
      };
    }
    if (activeSection === 'rescuetrack') {
      return {
        title: t(language, 'navRescueTrack'),
        desc: isStaff
          ? t(language, 'navRescueTrackDesc')
          : language === 'hi'
            ? 'तत्काल बचाव सहायता भेजें और अपने अनुरोध की लाइव स्थिति ट्रैक करें'
            : 'Send an emergency help request and track live rescue response',
      };
    }
    if (activeSection === 'familylink') {
      return {
        title: t(language, 'navFamilyLink'),
        desc: t(language, 'navFamilyLinkDesc'),
      };
    }
    return {
      title: t(language, 'navReportSummary'),
      desc: isStaff
        ? t(language, 'navReportSummaryDesc')
        : language === 'hi'
          ? 'सक्रिय आपात क्षेत्र का संक्षिप्त स्थिति विवरण, सड़क मार्ग और मौसम पूर्वानुमान'
          : 'Plain-language emergency situation brief, road impact & hazard outlook',
    };
  }, [activeSection, language, isStaff]);

  const notifications = useMemo(() => {
    const items: Array<{
      id: string;
      title: string;
      detail: string;
      severity: 'critical' | 'warning' | 'info';
      target: InternalSidebarSection;
    }> = [];

    careClockAlerts
      .filter((a) => a.severity === 'critical' || a.isOverdue)
      .slice(0, 3)
      .forEach((a) => {
        const overdueText = language === 'hi' ? 'समयावधि पार' : 'Overdue';
        const remText = language === 'hi' ? `${a.hoursRemaining} घंटे शेष` : `${a.hoursRemaining}h remaining`;
        items.push({
          id: `cc-${a.id}`,
          title: `${a.careCategory} · ${a.maskedPatientRef}`,
          detail: `${a.facilityName} — ${a.isOverdue ? overdueText : remText}`,
          severity: 'critical',
          target: 'caregraph',
        });
      });

    top10
      .filter((item) => item.actionState === 'open')
      .slice(0, 4)
      .forEach((item) => {
        const target: InternalSidebarSection =
          item.entityType === 'rescue_request'
            ? 'rescuetrack'
            : item.entityType === 'familylink_case'
              ? 'familylink'
              : 'caregraph';
        items.push({
          id: `t10-${item.id}`,
          title: item.title,
          detail: `${item.locationLabel} · ${item.sourceLabel}`,
          severity: item.urgency === 'critical' ? 'critical' : 'warning',
          target,
        });
      });

    (indiaSources?.matchedIncidentAlerts || []).slice(0, 2).forEach((s) => {
      items.push({
        id: `sac-${s.identifier}`,
        title: `NDMA SACHET: ${translateDisasterType(language, s.disasterType)}`,
        detail: s.areaDescription,
        severity: s.severityColor === 'red' ? 'critical' : 'warning',
        target: 'caregraph',
      });
    });

    return items;
  }, [careClockAlerts, top10, indiaSources, language]);

  const displayName =
    authSession.authenticatedUser?.fullName || (language === 'hi' ? 'नागरिक प्रोफ़ाइल' : 'Citizen Profile');
  const roleLabel = translateRole(language, authSession.activeRole);

  return (
    <header className="sticky top-0 z-20 bg-white/82 dark:bg-[#0D2134]/88 backdrop-blur-md border-b border-[#DCE6EE]/90 dark:border-[#1E3F5E] suraksha-no-print">
      <div className="px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        {/* Left: Mobile Trigger + Section Icon + Breadcrumb + Title */}
        <div className="flex items-center gap-3.5 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label={language === 'hi' ? 'नेविगेशन मेनू खोलें' : 'Open navigation menu'}
            className="lg:hidden p-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-[#102A43] dark:text-white shrink-0"
          >
            <Menu className="w-4 h-4" />
          </button>

          {activeSection === 'caregraph' && (
            <div
              aria-hidden="true"
              className="hidden sm:flex w-11 h-11 rounded-xl bg-gradient-to-br from-[#EDF8FA] to-[#D6EAEF] dark:from-[#173B57] dark:to-[#102A43] border border-[#CBE9EE] dark:border-[#234B6E] items-end justify-center gap-1 p-2 shrink-0"
            >
              <span className="w-1.5 h-3.5 rounded-sm bg-[#12A6A0]" />
              <span className="w-1.5 h-6 rounded-sm bg-[#087E8B]" />
              <span className="w-1.5 h-4.5 rounded-sm bg-[#102A43] dark:bg-[#E7F0F4]" />
            </div>
          )}

          {activeSection === 'rescuetrack' && (
            <div
              aria-hidden="true"
              className="hidden sm:flex w-11 h-11 rounded-xl bg-[#FDF2F2] dark:bg-[#3A161A] border border-[#F6D5D5] dark:border-[#6B272E] items-center justify-center shrink-0"
            >
              <Siren className="w-5 h-5 text-[#D94B4B]" />
            </div>
          )}

          {activeSection === 'familylink' && (
            <div
              aria-hidden="true"
              className="hidden sm:flex w-11 h-11 rounded-xl bg-[#EEF9F3] dark:bg-[#11382A] border border-[#CBEAD8] dark:border-[#26966F]/40 items-center justify-center shrink-0"
            >
              <HeartHandshake className="w-5 h-5 text-[#26966F]" />
            </div>
          )}

          {activeSection === 'reports' && (
            <div
              aria-hidden="true"
              className="hidden sm:flex w-11 h-11 rounded-xl bg-[#EDF8FA] dark:bg-[#102A43] border border-[#CBE9EE] dark:border-[#234B6E] items-center justify-center shrink-0"
            >
              <ClipboardList className="w-5 h-5 text-[#087E8B] dark:text-[#12A6A0]" />
            </div>
          )}

          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
              <span className="px-2 py-0.5 rounded-md bg-white/90 dark:bg-[#173B57] border border-[#DCE6EE] dark:border-[#234B6E] text-[#102A43] dark:text-slate-200 font-semibold">
                SURAKSHA
              </span>
              <ChevronRight className="w-3 h-3 shrink-0 text-slate-400" />
              <span className="px-2 py-0.5 rounded-md bg-[#EDF8FA] dark:bg-[#087E8B]/25 border border-[#CBE9EE] dark:border-[#087E8B]/40 text-[#087E8B] dark:text-[#5EEAD4] font-semibold">
                {sectionMeta.title}
              </span>
              {activeIncident && (
                <>
                  <ChevronRight className="w-3 h-3 shrink-0 text-slate-400 hidden md:inline" />
                  <span className="truncate hidden md:inline text-slate-600 dark:text-slate-300 font-medium">
                    {activeIncident.districtName}, {activeIncident.stateName}
                  </span>
                </>
              )}
            </div>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 mt-1">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#102A43] dark:text-white leading-tight">
                {sectionMeta.title}
              </h1>
              <p className="text-[13px] text-slate-500 dark:text-slate-400 hidden md:block truncate max-w-xl">
                {sectionMeta.desc}
              </p>
            </div>
          </div>
        </div>

        {/* Right: Actions (Back to Home, Drill, EN/HI, Solid Red 112 / 108, Refresh, Notifications, Dark Mode, Profile) */}
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={onBackToLanding}
            title={language === 'hi' ? 'होम पेज पर वापस जाएँ' : 'Back to Home'}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#087E8B]/30 dark:border-[#12A6A0]/40 bg-[#EDF8FA] dark:bg-[#102A43] hover:bg-[#DDF2F6] dark:hover:bg-[#173B57] text-xs font-bold text-[#087E8B] dark:text-[#5EEAD4] shadow-2xs transition-colors whitespace-nowrap cursor-pointer"
          >
            <Home className="w-3.5 h-3.5 shrink-0" />
            <span>{language === 'hi' ? 'होम पर वापस' : 'Back to Home'}</span>
          </button>

          {!trainingMode && (
            <div className="relative" ref={drillRef}>
              <button
                type="button"
                onClick={() => setDrillMenuOpen((v) => !v)}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap border-[#DCE6EE] dark:border-[#234B6E] bg-white/95 dark:bg-[#102A43] text-[#102A43] dark:text-slate-200 hover:border-[#087E8B] shadow-2xs cursor-pointer"
              >
                <FlaskConical className="w-3.5 h-3.5 text-[#F28C38]" />
                <span>{t(language, 'enterTraining')}</span>
              </button>

              {drillMenuOpen && (
                <div className="absolute right-0 mt-2 w-72 rounded-2xl bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E] shadow-xl p-3 space-y-2 z-50">
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {language === 'hi' ? 'अलग प्रशिक्षण अभ्यास' : 'Isolated Training Drills'}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setDrillMenuOpen(false);
                      void onStartGuidedDemo();
                    }}
                    className="w-full text-left p-2.5 rounded-xl bg-[#EDF8FA] hover:bg-[#CBE9EE]/60 dark:bg-[#087E8B]/15 border border-[#CBE9EE] dark:border-[#087E8B]/30 text-xs font-semibold text-[#087E8B] dark:text-[#5EEAD4]"
                  >
                    {language === 'hi' ? 'चमोली बाढ़ एवं भूस्खलन अभ्यास (उत्तराखंड)' : 'Chamoli Flood & Landslide Drill (Uttarakhand)'}
                  </button>
                  {trainingScenarios
                    .filter((sc) => sc.id !== 'sim-flood-chamoli')
                    .map((sc) => (
                      <button
                        key={sc.id}
                        type="button"
                        onClick={() => {
                          setDrillMenuOpen(false);
                          void onStartTrainingScenario(sc.id);
                        }}
                        className="w-full text-left p-2 rounded-xl hover:bg-[#F4F8FC] dark:hover:bg-[#173B57] text-xs"
                      >
                        <div className="font-semibold text-[#102A43] dark:text-white">{sc.title}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {sc.districtName}, {sc.stateName} · {translateDisasterType(language, sc.disasterType)}
                        </div>
                      </button>
                    ))}
                </div>
              )}
            </div>
          )}

          {/* EN / HI Toggle Pill */}
          <button
            type="button"
            onClick={() => onToggleLanguage(language === 'en' ? 'hi' : 'en')}
            aria-label={language === 'hi' ? 'भाषा बदलें' : 'Toggle language'}
            title={language === 'hi' ? 'अंग्रेज़ी / हिन्दी बदलें' : 'Switch English / Hindi'}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[#DCE6EE] dark:border-[#234B6E] bg-white/95 dark:bg-[#102A43] text-xs font-bold text-[#102A43] dark:text-slate-200 hover:border-[#087E8B] shadow-2xs transition-colors cursor-pointer"
          >
            <Languages className="w-3.5 h-3.5 text-[#087E8B] dark:text-[#12A6A0]" />
            <span>{language === 'hi' ? 'हिन्दी' : 'EN'}</span>
          </button>

          {/* Prominent Solid Red 112 / 108 Pill matching Master Reference */}
          <button
            type="button"
            onClick={onOpenHelplines}
            title={t(language, 'helplinesButton')}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#E04444] hover:bg-[#C93333] text-white text-xs font-bold whitespace-nowrap shadow-sm shadow-[#E04444]/30 transition-colors cursor-pointer"
          >
            <PhoneCall className="w-3.5 h-3.5" />
            <span className="tabular-nums">112 / 108</span>
          </button>

          {/* Refresh */}
          <button
            type="button"
            onClick={async () => {
              setRefreshing(true);
              try {
                await onRefreshAll();
              } finally {
                setRefreshing(false);
              }
            }}
            aria-label={t(language, 'refreshData')}
            title={t(language, 'refreshData')}
            className="p-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white/95 dark:bg-[#102A43] text-slate-600 dark:text-slate-200 hover:border-[#087E8B] transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-[#087E8B]' : ''}`} />
          </button>

          {/* Notifications Bell */}
          <div className="relative" ref={notifRef}>
            <button
              type="button"
              onClick={() => setNotifOpen((v) => !v)}
              aria-label={t(language, 'notificationsLabel')}
              title={t(language, 'notificationsLabel')}
              className="relative p-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white/95 dark:bg-[#102A43] text-slate-600 dark:text-slate-200 hover:border-[#087E8B] transition-colors cursor-pointer"
            >
              <Bell className="w-3.5 h-3.5" />
              {notifications.length > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#D94B4B] text-white text-xs font-bold flex items-center justify-center tabular-nums">
                  {notifications.length}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 mt-2 w-80 max-w-[90vw] rounded-2xl bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E] shadow-xl overflow-hidden z-50">
                <div className="px-4 py-2.5 border-b border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F8FC] dark:bg-[#0D2134] flex items-center justify-between">
                  <span className="text-xs font-bold text-[#102A43] dark:text-white">
                    {t(language, 'notificationsLabel')} ({notifications.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setNotifOpen(false)}
                    className="text-slate-400 hover:text-slate-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-[#DCE6EE] dark:divide-[#234B6E]">
                  {notifications.length === 0 ? (
                    <div className="p-4 text-xs text-slate-500 dark:text-slate-400 text-center">
                      {language === 'hi' ? 'वर्तमान क्षेत्र में कोई तत्काल अलर्ट शेष नहीं है।' : 'No urgent alerts queued for the current scope.'}
                    </div>
                  ) : (
                    notifications.map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => {
                          onSelectSection(n.target);
                          setNotifOpen(false);
                        }}
                        className="w-full text-left px-4 py-2.5 hover:bg-[#F4F8FC] dark:hover:bg-[#173B57]/60 transition-colors flex items-start gap-2.5"
                      >
                        <AlertTriangle
                          className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                            n.severity === 'critical' ? 'text-[#D94B4B]' : 'text-[#F28C38]'
                          }`}
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#102A43] dark:text-white truncate">
                            {n.title}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {n.detail}
                          </div>
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Dark Mode Toggle */}
          <button
            type="button"
            onClick={onToggleDarkMode}
            aria-label={darkMode ? t(language, 'lightModeLabel') : t(language, 'darkModeLabel')}
            title={darkMode ? t(language, 'lightModeLabel') : t(language, 'darkModeLabel')}
            className="p-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white/95 dark:bg-[#102A43] text-slate-600 dark:text-slate-200 hover:border-[#087E8B] transition-colors cursor-pointer"
          >
            {darkMode ? <Sun className="w-3.5 h-3.5 text-[#F28C38]" /> : <Moon className="w-3.5 h-3.5" />}
          </button>

          {/* Profile / Role Trigger */}
          <div className="relative" ref={profileRef}>
            <button
              type="button"
              onClick={() => setProfileOpen((v) => !v)}
              className="inline-flex items-center gap-2 pl-2 pr-2.5 py-1.5 rounded-full border border-[#DCE6EE] dark:border-[#234B6E] bg-white/95 dark:bg-[#102A43] hover:border-[#087E8B] transition-colors shadow-2xs cursor-pointer"
            >
              <span className="w-6 h-6 rounded-full bg-[#EDF8FA] dark:bg-[#173B57] text-[#087E8B] dark:text-[#12A6A0] flex items-center justify-center">
                <UserCheck className="w-3.5 h-3.5" />
              </span>
              <span className="hidden sm:block text-left leading-tight">
                <span className="block text-xs font-semibold text-[#102A43] dark:text-white max-w-[120px] truncate">
                  {displayName}
                </span>
                <span className="block text-[11px] text-[#087E8B] dark:text-[#5EEAD4] font-medium">
                  {roleLabel}
                </span>
              </span>
            </button>

            {profileOpen && (
              <div className="absolute right-0 mt-2 w-60 rounded-2xl bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E] shadow-xl p-3 space-y-2 z-50">
                <div className="pb-2 border-b border-[#DCE6EE] dark:border-[#234B6E]">
                  <div className="text-xs font-bold text-[#102A43] dark:text-white truncate">
                    {displayName}
                  </div>
                  <div className="text-xs text-[#087E8B] dark:text-[#12A6A0] font-medium">
                    {language === 'hi' ? `सक्रिय भूमिका: ${roleLabel}` : `Active role: ${roleLabel}`}
                  </div>
                </div>
                {trainingMode ? (
                  <div className="space-y-2">
                    <div className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {language === 'hi'
                        ? 'प्रशिक्षण डेमो चयनित भूमिका तक सीमित है। भूमिका बदलने के लिए डेमो समाप्त करें।'
                        : 'Demo session is locked to this role. Exit demo to select a different role.'}
                    </div>
                    {onExitTrainingMode && (
                      <button
                        type="button"
                        onClick={() => {
                          setProfileOpen(false);
                          void onExitTrainingMode();
                        }}
                        className="w-full inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-[#102A43] hover:bg-[#173B57] text-white text-xs font-semibold transition-colors"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>{language === 'hi' ? 'डेमो समाप्त करें' : 'Exit Demo'}</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        onOpenAuthModal();
                      }}
                      className="w-full text-left px-3 py-2 rounded-xl bg-[#F4F8FC] dark:bg-[#0D2134] hover:bg-[#EDF8FA] dark:hover:bg-[#173B57] text-xs font-semibold text-[#102A43] dark:text-white transition-colors"
                    >
                      {isStaff
                        ? language === 'hi'
                          ? 'खाता / प्रोफ़ाइल बदलें'
                          : 'Switch Account / Profile'
                        : language === 'hi'
                          ? 'स्टाफ लॉगिन / भूमिका बदलें'
                          : 'Staff Sign-In / Switch Role'}
                    </button>
                    {isStaff && (
                      <button
                        type="button"
                        onClick={() => {
                          setProfileOpen(false);
                          void onLogout();
                        }}
                        className="w-full inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-[#D94B4B] hover:bg-[#D94B4B]/10 transition-colors"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>{t(language, 'signOutLabel')}</span>
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
