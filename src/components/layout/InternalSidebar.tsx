import React from 'react';
import {
  Ambulance,
  Building2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  HeartHandshake,
  LayoutDashboard,
  LogIn,
  ShieldCheck,
  X,
} from 'lucide-react';
import { t, translateRole } from '../../i18n/translations';
import type {
  AuthSessionState,
  InternalSidebarSection,
  SupportedLanguage,
} from '../../types/suraksha';
import { OfflineQueueIndicator } from '../app/PWAControls';
import { SurakshaLogo } from '../ui/SurakshaLogo';

interface InternalSidebarProps {
  activeSection: InternalSidebarSection;
  onSelectSection: (section: InternalSidebarSection) => void;
  onBackToLanding: () => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  language: SupportedLanguage;
  authSession: AuthSessionState;
  trainingMode?: boolean;
  onExitTrainingMode?: () => Promise<void>;
  onOpenAuthModal: () => void;
  onRefreshAll: () => Promise<void>;
}

function getInitials(name?: string | null): string {
  if (!name) return 'CZ';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase();
}

export const InternalSidebar: React.FC<InternalSidebarProps> = ({
  activeSection,
  onSelectSection,
  onBackToLanding,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  language,
  authSession,
  trainingMode = false,
  onExitTrainingMode,
  onOpenAuthModal,
  onRefreshAll,
}) => {
  const userName = authSession.authenticatedUser?.fullName || (language === 'hi' ? 'नागरिक पोर्टल' : 'Citizen Access');
  const userRoleLabel = translateRole(language, authSession.activeRole);
  const isStaff = authSession.activeRole !== 'citizen';

  const navItems: Array<{
    id: InternalSidebarSection;
    label: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: 'caregraph',
      label: t(language, 'navCareGraph'),
      subtitle: language === 'hi' ? 'अस्पताल और मार्ग' : 'Hospitals & Roads',
      icon: Building2,
    },
    {
      id: 'rescuetrack',
      label: t(language, 'navRescueTrack'),
      subtitle: language === 'hi' ? 'बचाव सहायता एवं ट्रैक' : 'Emergency & Track',
      icon: Ambulance,
    },
    {
      id: 'familylink',
      label: t(language, 'navFamilyLink'),
      subtitle: language === 'hi' ? 'परिवार पुनर्मिलन' : 'Reunification',
      icon: HeartHandshake,
    },
    {
      id: 'reports',
      label: t(language, 'navReportSummary'),
      subtitle: isStaff
        ? (language === 'hi' ? 'शिफ्ट हैंडओवर' : 'Handover & Readiness')
        : (language === 'hi' ? 'स्थिति सारांश' : 'Situation Brief'),
      icon: ClipboardList,
    },
  ];

  const renderSidebarContent = (isMobileDrawer: boolean) => {
    const isCompact = !isMobileDrawer && collapsed;

    return (
      <div className="flex flex-col h-full bg-white/88 dark:bg-[#0D2134]/94 backdrop-blur-md border-r border-[#DCE6EE] dark:border-[#1E3F5E] select-none shadow-[2px_0_18px_-6px_rgba(16,42,67,0.06)]">
        {/* Brand Row */}
        <div
          className={`h-[72px] px-4 border-b border-[#DCE6EE]/80 dark:border-[#1E3F5E] flex items-center ${
            isCompact ? 'justify-center' : 'justify-between'
          } gap-2 shrink-0`}
        >
          {!isCompact ? (
            <button
              type="button"
              onClick={onBackToLanding}
              title={t(language, 'backToLanding')}
              className="flex items-center gap-2.5 text-left group min-w-0 cursor-pointer"
            >
              <SurakshaLogo size="sm" showText showSubtitle />
            </button>
          ) : (
            <button
              type="button"
              onClick={onToggleCollapse}
              title={language === 'hi' ? 'SURAKSHA — साइडबार खोलें' : 'SURAKSHA — Expand sidebar'}
              className="p-1 rounded-lg hover:bg-[#EDF5FB] dark:hover:bg-[#173B57] transition-colors cursor-pointer"
            >
              <SurakshaLogo size="sm" showText={false} />
            </button>
          )}

          {isMobileDrawer ? (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label={language === 'hi' ? 'नेविगेशन मेनू बंद करें' : 'Close navigation menu'}
              className="p-1.5 rounded-lg text-slate-500 hover:text-[#102A43] dark:text-slate-300 dark:hover:text-white hover:bg-[#EDF5FB] dark:hover:bg-[#173B57] transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          ) : (
            !isCompact && (
              <button
                type="button"
                onClick={onToggleCollapse}
                aria-label={t(language, 'collapseSidebar')}
                title={t(language, 'collapseSidebar')}
                className="p-1.5 rounded-lg text-slate-500 hover:text-[#102A43] dark:text-slate-300 dark:hover:text-white hover:bg-[#EDF5FB] dark:hover:bg-[#173B57] transition-colors shrink-0 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            )
          )}
        </div>

        {/* Navigation Links (Strictly 4 modules) */}
        <nav aria-label="SURAKSHA modules" className="flex-1 px-3 py-4 space-y-1.5 overflow-y-auto">
          {!isCompact && (
            <div className="px-2.5 pb-1 text-[11px] font-bold uppercase tracking-wider text-[#526D82] dark:text-slate-400">
              {language === 'hi' ? 'कार्यक्षेत्र' : 'Navigation'}
            </div>
          )}

          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <div key={item.id} className="relative group">
                <button
                  type="button"
                  onClick={() => {
                    onSelectSection(item.id);
                    if (isMobileDrawer) onCloseMobile();
                  }}
                  aria-current={isActive ? 'page' : undefined}
                  title={isCompact ? item.label : undefined}
                  className={`w-full flex items-center cursor-pointer ${
                    isCompact ? 'justify-center px-2 py-2.5' : 'px-3 py-2.5 gap-3'
                  } rounded-xl text-left transition-all duration-150 ${
                    isActive
                      ? 'suraksha-gradient-pill text-white'
                      : 'text-[#102A43]/85 dark:text-slate-200 hover:bg-[#EDF8FA] dark:hover:bg-[#173B57]/75 hover:text-[#087E8B] dark:hover:text-white'
                  }`}
                >
                  <span
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                      isActive
                        ? 'bg-white/20 text-white'
                        : 'bg-[#F2F7FC] dark:bg-[#173B57] text-[#526D82] dark:text-slate-300 group-hover:text-[#087E8B] dark:group-hover:text-[#12A6A0]'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </span>

                  {!isCompact && (
                    <div className="min-w-0 flex-1">
                      <div className="text-[13.5px] font-semibold leading-tight truncate">
                        {item.label}
                      </div>
                      <div
                        className={`text-xs truncate mt-0.5 ${
                          isActive
                            ? 'text-white/85'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {item.subtitle}
                      </div>
                    </div>
                  )}
                </button>

                {/* Styled tooltip when compact */}
                {isCompact && (
                  <div className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 fixed left-[82px] -mt-10 z-50 px-2.5 py-1.5 rounded-lg bg-[#102A43] text-white text-xs font-semibold shadow-lg whitespace-nowrap">
                    {item.label}
                  </div>
                )}
              </div>
            );
          })}

          {isCompact && (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label={t(language, 'expandSidebar')}
              title={t(language, 'expandSidebar')}
              className="w-full mt-2 flex items-center justify-center py-2 rounded-xl text-slate-500 hover:text-[#087E8B] hover:bg-[#EDF8FA] dark:hover:bg-[#173B57] transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          )}
        </nav>

        {/* Bottom India Motif + Status + Overview Link + User Profile */}
        <div className="p-3 border-t border-[#DCE6EE]/80 dark:border-[#1E3F5E] space-y-2.5 shrink-0">
          {!isCompact && (
            <div className="rounded-xl bg-gradient-to-br from-[#EDF8FA] to-[#E6F2F6] dark:from-[#102A43] dark:to-[#133552] border border-[#CBE9EE]/80 dark:border-[#234B6E] px-3 py-2.5 text-center space-y-1">
              <svg
                viewBox="0 0 80 88"
                aria-hidden="true"
                className="w-9 h-10 mx-auto text-[#087E8B]/30 dark:text-[#12A6A0]/35"
                fill="currentColor"
              >
                <path d="M36 4l9 4 4 8 8 4-2 8 10 6 8-2 3 6-7 8 4 5-10 4-4 8-8 2-4 14-6 10-4-10-4-11-9-9-10-4 2-7-7-6 5-7 7-3-3-8 6-6 3-9 6-5z" />
              </svg>
              <div className="text-xs font-semibold text-[#087E8B] dark:text-[#5EEAD4]">
                {language === 'hi' ? 'सुरक्षित भारत, सशक्त भारत' : 'Safer India, Stronger India'}
              </div>
            </div>
          )}

          {!isCompact && (
            <div className="flex items-center justify-between gap-2">
              <OfflineQueueIndicator language={language} onSynced={() => void onRefreshAll()} />
            </div>
          )}

          <button
            type="button"
            onClick={onBackToLanding}
            title={t(language, 'backToLanding')}
            className={`w-full flex items-center cursor-pointer ${
              isCompact ? 'justify-center p-2' : 'gap-2 px-3 py-2'
            } rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F8FC] dark:bg-[#102A43]/70 text-xs font-semibold text-[#102A43] dark:text-slate-200 hover:border-[#087E8B] transition-colors`}
          >
            <LayoutDashboard className="w-3.5 h-3.5 text-[#087E8B] dark:text-[#12A6A0] shrink-0" />
            {!isCompact && <span className="truncate">{t(language, 'backToLanding')}</span>}
          </button>

          {trainingMode ? (
            <div
              className={`w-full flex items-center ${
                isCompact ? 'justify-center p-1.5' : 'gap-2.5 p-2'
              } rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F8FC] dark:bg-[#102A43] text-left`}
            >
              <div className="w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 bg-[#EDF8FA] dark:bg-[#173B57] text-[#087E8B] dark:text-white">
                {getInitials(userName)}
              </div>
              {!isCompact && (
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-semibold text-[#102A43] dark:text-white truncate">
                    {userName}
                  </div>
                  <div className="flex items-center gap-1 text-xs text-[#087E8B] dark:text-[#12A6A0] font-medium truncate">
                    <ShieldCheck className="w-3 h-3 shrink-0" />
                    <span className="truncate">
                      {userRoleLabel} · {language === 'hi' ? 'लॉक' : 'Demo'}
                    </span>
                  </div>
                </div>
              )}
              {!isCompact && onExitTrainingMode && (
                <button
                  type="button"
                  onClick={() => void onExitTrainingMode()}
                  className="px-2 py-1 rounded-lg bg-[#102A43] hover:bg-[#173B57] text-white text-[11px] font-bold shrink-0 cursor-pointer"
                >
                  {language === 'hi' ? 'बाहर' : 'Exit'}
                </button>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuthModal}
              title={`${userName} · ${userRoleLabel}`}
              className={`w-full flex items-center cursor-pointer ${
                isCompact ? 'justify-center p-1.5' : 'gap-2.5 p-2'
              } rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] hover:border-[#087E8B] transition-colors text-left`}
            >
              <div
                className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 ${
                  isStaff
                    ? 'suraksha-gradient-pill text-white'
                    : 'bg-[#EDF8FA] dark:bg-[#173B57] text-[#087E8B] dark:text-white'
                }`}
              >
                {isStaff ? getInitials(userName) : <LogIn className="w-3.5 h-3.5" />}
              </div>
              {!isCompact && (
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-semibold text-[#102A43] dark:text-white truncate">
                    {userName}
                  </div>
                  <div className="flex items-center gap-1 text-xs text-[#087E8B] dark:text-[#12A6A0] font-medium truncate">
                    <ShieldCheck className="w-3 h-3 shrink-0" />
                    <span className="truncate">{userRoleLabel}</span>
                  </div>
                </div>
              )}
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop Permanent Sidebar */}
      <aside
        className={`hidden lg:block fixed inset-y-0 left-0 z-30 transition-[width] duration-200 ease-out suraksha-no-print ${
          collapsed ? 'w-[76px]' : 'w-[244px]'
        }`}
      >
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Slide-In Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden suraksha-no-print">
          <div
            className="fixed inset-0 bg-[#102A43]/55 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="fixed inset-y-0 left-0 w-[264px] max-w-[85vw] z-10 shadow-2xl">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}
    </>
  );
};
