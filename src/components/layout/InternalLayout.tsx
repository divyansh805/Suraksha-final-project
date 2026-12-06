import React, { useState } from 'react';
import { ArrowRight, HeartHandshake, MapPin, PhoneCall, Search, Send, Zap } from 'lucide-react';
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
import { GuidedDemoStepper, type GuidedDemoStep } from '../demo/GuidedDemoStepper';
import { AnimatedBackground } from './AnimatedBackground';
import { InternalHeader } from './InternalHeader';
import { InternalSidebar } from './InternalSidebar';
import { PageTransition } from './PageTransition';

export type CitizenQuickActionKind = 'get_help' | 'track_request' | 'find_family';

interface InternalLayoutProps {
  activeSection: InternalSidebarSection;
  onSelectSection: (section: InternalSidebarSection) => void;
  onBackToLanding: () => void;
  language: SupportedLanguage;
  onToggleLanguage: (lang: SupportedLanguage) => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  authSession: AuthSessionState;
  onOpenAuthModal: () => void;
  onLogout: () => Promise<void>;
  onOpenHelplines: () => void;
  onCitizenQuickAction?: (action: CitizenQuickActionKind) => void;
  activeIncident: IncidentContext | null;
  trainingMode: boolean;
  trainingScenarios: TrainingScenario[];
  onStartTrainingScenario: (scenarioId: string) => Promise<void>;
  onStartGuidedDemo: () => Promise<void> | void;
  onRestartGuidedDemo?: () => Promise<void> | void;
  onSelectDemoStep?: (step: GuidedDemoStep) => void;
  demoBusy?: boolean;
  onExitTrainingMode: () => Promise<void>;
  onRefreshAll: () => Promise<void>;
  top10: Top10PriorityItem[];
  careClockAlerts: CareClockAlert[];
  indiaSources: IndiaSourcesPayload | null;
  children: React.ReactNode;
}

export const InternalLayout: React.FC<InternalLayoutProps> = ({
  activeSection,
  onSelectSection,
  onBackToLanding,
  language,
  onToggleLanguage,
  darkMode,
  onToggleDarkMode,
  authSession,
  onOpenAuthModal,
  onLogout,
  onOpenHelplines,
  onCitizenQuickAction,
  activeIncident,
  trainingMode,
  trainingScenarios,
  onStartTrainingScenario,
  onStartGuidedDemo,
  onRestartGuidedDemo,
  onSelectDemoStep,
  demoBusy = false,
  onExitTrainingMode,
  onRefreshAll,
  top10,
  careClockAlerts,
  indiaSources,
  children,
}) => {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const isCitizen = authSession.activeRole === 'citizen';
  const tr = (en: string, hi: string) => (language === 'hi' ? hi : en);

  return (
    <div className="suraksha-internal relative min-h-screen text-[#102A43] dark:text-slate-100">
      <AnimatedBackground />

      <InternalSidebar
        activeSection={activeSection}
        onSelectSection={onSelectSection}
        onBackToLanding={onBackToLanding}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        language={language}
        authSession={authSession}
        trainingMode={trainingMode}
        onExitTrainingMode={onExitTrainingMode}
        onOpenAuthModal={onOpenAuthModal}
        onRefreshAll={onRefreshAll}
      />

      <div
        className={`relative z-10 min-h-screen flex flex-col transition-[padding-left] duration-200 ease-out ${
          sidebarCollapsed ? 'lg:pl-[76px]' : 'lg:pl-[244px]'
        }`}
      >
        <InternalHeader
          activeSection={activeSection}
          onSelectSection={onSelectSection}
          onBackToLanding={onBackToLanding}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          language={language}
          onToggleLanguage={onToggleLanguage}
          darkMode={darkMode}
          onToggleDarkMode={onToggleDarkMode}
          authSession={authSession}
          onOpenAuthModal={onOpenAuthModal}
          onLogout={onLogout}
          onOpenHelplines={onOpenHelplines}
          activeIncident={activeIncident}
          trainingMode={trainingMode}
          trainingScenarios={trainingScenarios}
          onStartTrainingScenario={onStartTrainingScenario}
          onStartGuidedDemo={onStartGuidedDemo}
          onExitTrainingMode={onExitTrainingMode}
          onRefreshAll={onRefreshAll}
          top10={top10}
          careClockAlerts={careClockAlerts}
          indiaSources={indiaSources}
        />

        {trainingMode && (
          <GuidedDemoStepper
            activeSection={activeSection}
            currentRole={authSession.activeRole}
            activeIncident={activeIncident}
            switchingRole={demoBusy}
            onSelectStep={onSelectDemoStep}
            onOpenTryDemoModal={onStartGuidedDemo}
            onRestartDemo={onRestartGuidedDemo}
            onExitDemo={onExitTrainingMode}
          />
        )}

        <main className="flex-1 p-4 sm:p-5 lg:p-6 max-w-[1680px] w-full mx-auto space-y-5">
          {isCitizen && onCitizenQuickAction && (
            <section
              aria-label={tr('Immediate Citizen Emergency Actions', 'तत्काल नागरिक आपातकालीन कार्यवाही')}
              className="suraksha-no-print suraksha-card px-4 py-3.5 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-7 h-7 rounded-lg bg-[#087E8B]/10 text-[#087E8B] dark:text-[#5EEAD4] flex items-center justify-center shrink-0">
                    <Zap className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#102A43] dark:text-white leading-tight">
                      {tr('Quick Actions', 'त्वरित सहायता विकल्प')}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-300 truncate">
                      {tr(
                        'Immediate help, live rescue tracking, and family reunification',
                        'तत्काल बचाव सहायता, लाइव ट्रैकिंग और परिवार खोज सुविधा'
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {activeIncident && (
                    <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F4F8FC] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] text-xs font-semibold text-[#102A43] dark:text-slate-200">
                      <MapPin className="w-3.5 h-3.5 text-[#26966F]" />
                      <span className="truncate max-w-[190px]">
                        {activeIncident.districtName}, {activeIncident.stateName}
                      </span>
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={onOpenHelplines}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-full bg-[#E04444] hover:bg-[#C93333] text-white text-xs font-bold tabular-nums shadow-xs transition-colors cursor-pointer"
                  >
                    <PhoneCall className="w-3.5 h-3.5 shrink-0" />
                    <span>112 / 108</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={() => onCitizenQuickAction('get_help')}
                  className="suraksha-kpi-rose suraksha-card-hover rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-[#D94B4B]/12 text-[#D94B4B] flex items-center justify-center shrink-0">
                      <Send className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#102A43] dark:text-white leading-snug">
                        {tr('Get Emergency Help', 'तत्काल बचाव सहायता')}
                      </div>
                      <div className="text-xs text-[#B91C1C] dark:text-[#FCA5A5] truncate">
                        {tr('Request rescue assistance', 'आपात बचाव अनुरोध भेजें')}
                      </div>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-[#D94B4B] shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => onCitizenQuickAction('track_request')}
                  className="suraksha-kpi-teal suraksha-card-hover rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-[#087E8B]/14 text-[#087E8B] dark:text-[#5EEAD4] flex items-center justify-center shrink-0">
                      <Search className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#102A43] dark:text-white leading-snug">
                        {tr('Track My Request', 'अनुरोध ट्रैक करें')}
                      </div>
                      <div className="text-xs text-[#087E8B] dark:text-[#5EEAD4] truncate">
                        {tr('Check live rescue status', 'लाइव बचाव स्थिति जानें')}
                      </div>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-[#087E8B] dark:text-[#5EEAD4] shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => onCitizenQuickAction('find_family')}
                  className="suraksha-kpi-mint suraksha-card-hover rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-[#26966F]/14 text-[#26966F] dark:text-[#6EE7B7] flex items-center justify-center shrink-0">
                      <HeartHandshake className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#102A43] dark:text-white leading-snug">
                        {tr('Find My Family', 'परिवार खोजें')}
                      </div>
                      <div className="text-xs text-[#1E7A5A] dark:text-[#6EE7B7] truncate">
                        {tr('Locate loved ones safely', 'प्रियजनों से सुरक्षित जुड़ें')}
                      </div>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-[#26966F] dark:text-[#6EE7B7] shrink-0" />
                </button>
              </div>
            </section>
          )}
          <PageTransition routeKey={activeSection}>{children}</PageTransition>
        </main>
      </div>
    </div>
  );
};
