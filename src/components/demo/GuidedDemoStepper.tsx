import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronRight,
  FlaskConical,
  LogOut,
  Navigation,
  Presentation,
  RotateCcw,
  Users,
} from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import type { IncidentContext, InternalSidebarSection, UserRole } from '../../types/suraksha';

export type GuidedDemoCareGraphTab = 'directory' | 'dependencies' | 'careclock' | 'reference';

export interface GuidedDemoStep {
  stepNumber: number;
  titleEn: string;
  titleHi: string;
  cueEn: string;
  cueHi: string;
  section: InternalSidebarSection;
  careGraphTab?: GuidedDemoCareGraphTab;
  demoRole: 'citizen' | 'rescue_admin' | 'hospital_staff';
}

export const CHAMOLI_WALKTHROUGH_STEPS: GuidedDemoStep[] = [
  {
    stepNumber: 1,
    titleEn: '1. Citizen Safe Route',
    titleHi: '1. नागरिक सुरक्षित मार्ग',
    cueEn:
      'Review Chamoli flood alerts, blocked NH-7 highway segments, and the nearest open hospital on CareGraph.',
    cueHi:
      'CareGraph पर चमोली बाढ़ अलर्ट, बंद NH-7 मार्ग और निकटतम खुले अस्पताल की जाँच करें।',
    section: 'caregraph',
    careGraphTab: 'directory',
    demoRole: 'citizen',
  },
  {
    stepNumber: 2,
    titleEn: '2. Emergency SOS',
    titleHi: '2. आपातकालीन SOS',
    cueEn:
      'Open RescueTrack to submit an urgent rescue request or test offline Pending sync resilience.',
    cueHi:
      'तत्काल बचाव अनुरोध भेजने या ऑफ़लाइन Pending sync जांचने के लिए RescueTrack खोलें।',
    section: 'rescuetrack',
    demoRole: 'citizen',
  },
  {
    stepNumber: 3,
    titleEn: '3. Rescue Admin Dispatch',
    titleHi: '3. रेस्क्यू एडमिन डिस्पैच',
    cueEn:
      'Triage #1 critical request, verify nearby facility readiness, and dispatch an SDRF/NDRF rescue unit.',
    cueHi:
      '#1 गंभीर अनुरोध की समीक्षा करें, निकटतम अस्पताल स्थिति देखें और SDRF/NDRF टीम भेजें।',
    section: 'rescuetrack',
    demoRole: 'rescue_admin',
  },
  {
    stepNumber: 4,
    titleEn: '4. Hospital Staff My Shift',
    titleHi: '4. अस्पताल स्टाफ शिफ्ट',
    cueEn:
      'Keep beds, O2, and ventilators updated under 6 hours, resolve overdue CareClock alerts, and confirm transfers.',
    cueHi:
      '6 घंटे से कम में बेड, ऑक्सीजन व वेंटिलेटर अपडेट रखें, CareClock अलर्ट निपटाएँ और रेफ़रल स्वीकारें।',
    section: 'caregraph',
    careGraphTab: 'careclock',
    demoRole: 'hospital_staff',
  },
  {
    stepNumber: 5,
    titleEn: '5. FamilyLink Verification',
    titleHi: '5. FamilyLink सत्यापन',
    cueEn:
      'Register a missing family member with masked privacy controls and human-verified reunification stages.',
    cueHi:
      'मास्क्ड गोपनीयता सुरक्षा और मानवीय सत्यापन चरणों के साथ लापता परिजन का विवरण दर्ज करें।',
    section: 'familylink',
    demoRole: 'citizen',
  },
  {
    stepNumber: 6,
    titleEn: '6. Handover Situation Report',
    titleHi: '6. हैंडओवर स्थिति रिपोर्ट',
    cueEn:
      'Inspect District Data Readiness across Chamoli sources and export the printable Handover / Situation PDF.',
    cueHi:
      'चमोली के सभी स्रोतों की डेटा तत्परता देखें और प्रिंट योग्य हैंडओवर / स्थिति PDF निर्यात करें।',
    section: 'reports',
    demoRole: 'citizen',
  },
];

interface GuidedDemoStepperProps {
  activeStep?: number;
  activeSection?: InternalSidebarSection;
  currentRole?: UserRole;
  activeIncident?: IncidentContext | null;
  switchingRole?: boolean;
  onSelectStep?: (step: GuidedDemoStep) => void;
  onOpenTryDemoModal?: () => void;
  onRestartDemo?: () => Promise<void> | void;
  onExitDemo: () => Promise<void> | void;
}

export const GuidedDemoStepper: React.FC<GuidedDemoStepperProps> = ({
  activeStep,
  activeSection,
  currentRole = 'citizen',
  activeIncident,
  switchingRole = false,
  onSelectStep,
  onOpenTryDemoModal,
  onRestartDemo,
  onExitDemo,
}) => {
  const { tr } = useLanguage();
  const [presenterMode, setPresenterMode] = useState(false);
  const [restarting, setRestarting] = useState(false);

  const normalizedRole: 'citizen' | 'rescue_admin' | 'hospital_staff' =
    currentRole === 'rescue_admin'
      ? 'rescue_admin'
      : currentRole === 'hospital_staff'
        ? 'hospital_staff'
        : 'citizen';

  const derivedStepNumber = useMemo(() => {
    if (typeof activeStep === 'number' && activeStep >= 1 && activeStep <= 6) {
      return activeStep;
    }
    if (normalizedRole === 'rescue_admin') return 3;
    if (normalizedRole === 'hospital_staff') return 4;
    if (activeSection === 'rescuetrack') return 2;
    if (activeSection === 'familylink') return 5;
    if (activeSection === 'reports') return 6;
    return 1;
  }, [activeStep, normalizedRole, activeSection]);

  const currentStepObj =
    CHAMOLI_WALKTHROUGH_STEPS.find((s) => s.stepNumber === derivedStepNumber) ||
    CHAMOLI_WALKTHROUGH_STEPS[0];

  const handleRestart = async () => {
    if (!onRestartDemo || switchingRole || restarting) return;
    setRestarting(true);
    try {
      await onRestartDemo();
    } finally {
      setRestarting(false);
    }
  };

  const roleBadgeLabel =
    normalizedRole === 'rescue_admin'
      ? tr('Rescue Admin', 'रेस्क्यू एडमिन')
      : normalizedRole === 'hospital_staff'
        ? tr('Hospital Staff', 'अस्पताल स्टाफ')
        : tr('Citizen', 'नागरिक');

  return (
    <div
      role="region"
      aria-label={tr('Training Demo Mode Banner', 'प्रशिक्षण डेमो मोड बैनर')}
      className="bg-[#FEF6EB]/95 dark:bg-[#1E140B] border-b border-[#FCE4C4] dark:border-[#F28C38]/35 px-4 sm:px-6 py-2.5 suraksha-no-print"
    >
      <div className="max-w-[1680px] mx-auto space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-[#F28C38]/15 text-[#C26518] dark:text-[#FDBA74] shrink-0">
              <FlaskConical className="w-3.5 h-3.5" />
            </span>
            <span className="w-2 h-2 rounded-full bg-[#F28C38] shrink-0" aria-hidden="true" />
            <span className="text-xs font-extrabold uppercase tracking-wider text-[#9A3412] dark:text-[#FDBA74] truncate">
              {tr(
                'TRAINING DEMO — CHAMOLI FLOOD SCENARIO',
                'प्रशिक्षण डेमो — चमोली बाढ़ परिदृश्य'
              )}
            </span>

            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/85 dark:bg-[#102A43] border border-[#F28C38]/35 text-[11px] font-bold text-[#9A3412] dark:text-[#FDBA74] shrink-0">
              <Navigation className="w-3 h-3 text-[#F28C38]" />
              <span>{tr('Simulated GPS', 'सिम्युलेटेड GPS')}</span>
            </span>

            {activeIncident?.districtName && (
              <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/75 dark:bg-[#102A43]/80 border border-[#FCE4C4] dark:border-[#F28C38]/25 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                <span>
                  {activeIncident.districtName}, {activeIncident.stateName} · {roleBadgeLabel}
                </span>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={switchingRole || restarting}
              onClick={() => setPresenterMode((p) => !p)}
              aria-pressed={presenterMode}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border transition-colors cursor-pointer disabled:opacity-60 ${
                presenterMode
                  ? 'bg-[#087E8B] border-[#087E8B] text-white'
                  : 'bg-white dark:bg-[#102A43] border-[#F28C38]/40 text-[#9A3412] dark:text-[#FDBA74] hover:border-[#087E8B]'
              }`}
            >
              <Presentation className="w-3.5 h-3.5" />
              <span>{tr('Presenter Mode', 'प्रस्तुति मोड')}</span>
            </button>

            {onRestartDemo && (
              <button
                type="button"
                disabled={switchingRole || restarting}
                onClick={() => void handleRestart()}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white dark:bg-[#102A43] border border-[#F28C38]/40 hover:border-[#087E8B] text-[#102A43] dark:text-slate-100 text-xs font-bold transition-colors disabled:opacity-60 whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className={`w-3.5 h-3.5 ${restarting ? 'animate-spin text-[#087E8B]' : ''}`} />
                <span>
                  {restarting
                    ? tr('Resetting...', 'रीसेट हो रहा है...')
                    : tr('Reset Demo', 'डेमो रीसेट करें')}
                </span>
              </button>
            )}

            <button
              type="button"
              disabled={switchingRole || restarting}
              onClick={() => void onExitDemo()}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#102A43] hover:bg-[#173B57] dark:bg-[#F28C38] dark:hover:bg-[#e27c27] text-white dark:text-[#102A43] text-xs font-bold transition-colors disabled:opacity-60 whitespace-nowrap cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{tr('Exit Demo', 'डेमो समाप्त करें')}</span>
            </button>
          </div>
        </div>

        {presenterMode && (
          <div className="rounded-xl bg-white/95 dark:bg-[#0D2134] border border-[#FCE4C4] dark:border-[#234B6E] p-3 space-y-2.5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-[#102A43] dark:text-white flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-md bg-[#087E8B]/12 text-[#087E8B] dark:text-[#5EEAD4] font-extrabold uppercase tracking-wide">
                  {tr('6-Step Chamoli Script (~3 min)', '6-चरणीय चमोली स्क्रिप्ट (~3 मिनट)')}
                </span>
                <span className="text-slate-600 dark:text-slate-300 font-medium">
                  {tr(currentStepObj.cueEn, currentStepObj.cueHi)}
                </span>
              </div>

              {onOpenTryDemoModal && (
                <button
                  type="button"
                  disabled={switchingRole || restarting}
                  onClick={onOpenTryDemoModal}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F28C38] hover:bg-[#df7b26] text-[#102A43] text-xs font-extrabold transition-colors cursor-pointer shrink-0 disabled:opacity-60"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>{tr('Switch Demo Role', 'डेमो भूमिका बदलें')}</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5">
              {CHAMOLI_WALKTHROUGH_STEPS.map((step) => {
                const isActive = step.stepNumber === derivedStepNumber;
                const isSameRole = step.demoRole === normalizedRole;
                const canDirectJump = isSameRole && Boolean(onSelectStep);
                const roleLabel =
                  step.demoRole === 'rescue_admin'
                    ? tr('Rescue Admin', 'रेस्क्यू एडमिन')
                    : step.demoRole === 'hospital_staff'
                      ? tr('Hospital Staff', 'अस्पताल स्टाफ')
                      : tr('Citizen', 'नागरिक');

                return (
                  <button
                    key={step.stepNumber}
                    type="button"
                    disabled={switchingRole || restarting}
                    onClick={() => {
                      if (canDirectJump && onSelectStep) {
                        onSelectStep(step);
                      } else if (onOpenTryDemoModal) {
                        onOpenTryDemoModal();
                      }
                    }}
                    title={
                      canDirectJump
                        ? tr(step.cueEn, step.cueHi)
                        : tr(
                            `Opens Switch Demo Role to enter ${step.demoRole.replace('_', ' ')}`,
                            `${roleLabel} दृश्य में जाने हेतु डेमो भूमिका चयन खोलें`
                          )
                    }
                    className={`text-left px-2.5 py-2 rounded-lg border transition-all cursor-pointer ${
                      isActive
                        ? 'bg-[#087E8B] border-[#087E8B] text-white shadow-xs'
                        : isSameRole
                          ? 'bg-[#F4F8FC] dark:bg-[#102A43] border-[#DCE6EE] dark:border-[#234B6E] text-[#102A43] dark:text-slate-100 hover:border-[#087E8B]'
                          : 'bg-[#FAFBFD] dark:bg-[#091827] border-dashed border-[#DCE6EE] dark:border-[#234B6E] text-slate-600 dark:text-slate-300 hover:border-[#F28C38]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[11px] font-bold truncate">
                        {tr(step.titleEn, step.titleHi)}
                      </span>
                      {isActive && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                    </div>
                    <div
                      className={`text-[10px] font-semibold mt-0.5 truncate ${
                        isActive ? 'text-white/85' : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {roleLabel}
                      {!isSameRole ? ` · ${tr('via Role Modal', 'भूमिका मोडल से')}` : ''}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
