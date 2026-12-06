import React from 'react';
import { ArrowLeft, ArrowRight, FlaskConical, RotateCcw, X } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';

export interface GuidedDemoStepDefinition {
  step: number;
  moduleTag: string;
  title: string;
  explanation: string;
}

export const GUIDED_DEMO_STEPS: GuidedDemoStepDefinition[] = [
  {
    step: 1,
    moduleTag: 'Monsoon Disaster Incident',
    title: 'Chamoli District · Badrinath Highway (NH-7) Disruption',
    explanation:
      'A simulated monsoon disaster has disrupted road access and power infrastructure in Chamoli. The Coordinator reviews the affected area.',
  },
  {
    step: 2,
    moduleTag: 'CareGraph',
    title: 'Connected Utility & Healthcare Dependency Risk',
    explanation:
      'CareGraph identifies which connected healthcare services may be affected. The Coordinator reviews the risk.',
  },
  {
    step: 3,
    moduleTag: 'CareClock',
    title: 'Critical Treatment Deadline — Ramesh (SIM-PT-01)',
    explanation:
      'CareClock identifies a treatment deadline at risk. The Coordinator sees this case in Needs Attention.',
  },
  {
    step: 4,
    moduleTag: 'RescueTrack',
    title: 'Prefilled Transport Plan & Coordinator Dispatch Gate',
    explanation:
      'RescueTrack prepares a transport request from the CareClock alert. A Coordinator must approve dispatch.',
  },
  {
    step: 5,
    moduleTag: 'FamilyLink',
    title: 'Privacy-Protected Reunification & Human Verification',
    explanation:
      'FamilyLink suggests a possible match while protecting identity information. An authorised human verifies it.',
  },
];

const GUIDED_DEMO_STEPS_HI: GuidedDemoStepDefinition[] = [
  {
    step: 1,
    moduleTag: 'मानसून आपदा घटना',
    title: 'चमोली जिला · बद्रीनाथ राजमार्ग (NH-7) अवरोध',
    explanation:
      'एक सिम्युलेटेड मानसून आपदा ने चमोली में सड़क मार्ग और बिजली ढांचे को बाधित किया है। समन्वयक प्रभावित क्षेत्र की समीक्षा करते हैं।',
  },
  {
    step: 2,
    moduleTag: 'CareGraph',
    title: 'संबद्ध उपयोगिता एवं स्वास्थ्य निर्भरता जोखिम',
    explanation:
      'CareGraph पहचानता है कि कौन-सी संबद्ध स्वास्थ्य सेवाएँ प्रभावित हो सकती हैं। समन्वयक जोखिम की समीक्षा करते हैं।',
  },
  {
    step: 3,
    moduleTag: 'CareClock',
    title: 'गंभीर उपचार समयसीमा — रमेश (SIM-PT-01)',
    explanation:
      'CareClock जोखिम में पड़ी उपचार समयसीमा को चिह्नित करता है। समन्वयक इस मामले को तत्काल ध्यान सूची में देखते हैं।',
  },
  {
    step: 4,
    moduleTag: 'RescueTrack',
    title: 'पूर्व-भरा परिवहन योजना एवं समन्वयक डिस्पैच स्वीकृति',
    explanation:
      'RescueTrack CareClock अलर्ट से परिवहन अनुरोध तैयार करता है। समन्वयक को डिस्पैच की स्वीकृति देनी होती है।',
  },
  {
    step: 5,
    moduleTag: 'FamilyLink',
    title: 'गोपनीयता-सुरक्षित पुनर्मिलन एवं मानवीय सत्यापन',
    explanation:
      'FamilyLink पहचान सुरक्षित रखते हुए संभावित मिलान सुझाता है। अधिकृत अधिकारी इसका सत्यापन करते हैं।',
  },
];

interface GuidedDemoStepperProps {
  active: boolean;
  currentStep: number;
  onStepChange: (step: number) => void;
  onSkip: () => void;
  onExitDemo: () => void;
}

export const GuidedDemoStepper: React.FC<GuidedDemoStepperProps> = ({
  active,
  currentStep,
  onStepChange,
  onSkip,
  onExitDemo,
}) => {
  const { language } = useLanguage();
  if (!active) return null;

  const stepsList = language === 'hi' ? GUIDED_DEMO_STEPS_HI : GUIDED_DEMO_STEPS;
  const def = stepsList.find((s) => s.step === currentStep) || stepsList[0];

  return (
    <section
      aria-label={language === 'hi' ? 'निर्देशित डेमो वॉकथ्रू' : 'Guided Demo Walkthrough'}
      className="rounded-xl border-2 border-[#087E8B] bg-white dark:bg-[#102A43] p-4 shadow-md space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#F28C38] text-[#102A43] text-xs font-extrabold uppercase tracking-wide shrink-0">
            <FlaskConical className="w-3.5 h-3.5" />
            <span>{language === 'hi' ? 'सिम्युलेटेड डेमो डेटा' : 'SIMULATED DEMO DATA'}</span>
          </span>
          <span className="text-xs font-bold text-[#087E8B] dark:text-[#12A6A0] shrink-0">
            {language === 'hi' ? 'चमोली, उत्तराखंड, भारत' : 'Chamoli, Uttarakhand, India'}
          </span>
          <span className="text-xs font-mono font-extrabold text-[#102A43] dark:text-white tabular-nums shrink-0">
            {language === 'hi'
              ? `चरण ${def.step} / ${stepsList.length}`
              : `Step ${def.step} of ${stepsList.length}`}
          </span>
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-300">
            · {def.moduleTag}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={def.step <= 1}
            onClick={() => onStepChange(Math.max(1, def.step - 1))}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-[#234B6E] text-xs font-semibold disabled:opacity-40 hover:border-[#087E8B] whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{language === 'hi' ? 'पीछे' : 'Back'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (def.step < stepsList.length) {
                onStepChange(def.step + 1);
              } else {
                onSkip();
              }
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#087E8B] hover:bg-[#066974] text-white text-xs font-bold whitespace-nowrap shrink-0"
          >
            <span>
              {def.step < stepsList.length
                ? language === 'hi'
                  ? 'अगला'
                  : 'Next'
                : language === 'hi'
                  ? 'गाइड पूर्ण करें'
                  : 'Finish Guide'}
            </span>
            {def.step < stepsList.length && <ArrowRight className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={onSkip}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-[#234B6E] text-xs font-semibold text-slate-600 dark:text-slate-300 hover:border-[#087E8B] whitespace-nowrap shrink-0"
          >
            <X className="w-3.5 h-3.5" />
            <span>{language === 'hi' ? 'छोड़ें' : 'Skip'}</span>
          </button>
          <button
            type="button"
            onClick={onExitDemo}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#D94B4B] hover:bg-[#c03b3b] text-white text-xs font-bold whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{language === 'hi' ? 'डेमो बंद करें' : 'Exit Demo'}</span>
          </button>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 border-t border-slate-200 dark:border-[#234B6E]">
        <div className="space-y-0.5">
          <div className="text-sm font-bold text-[#102A43] dark:text-white">{def.title}</div>
          <p className="text-xs text-slate-600 dark:text-slate-300">{def.explanation}</p>
        </div>

        {/* Interactive step progress track */}
        <div className="flex items-center gap-1.5 shrink-0" role="tablist" aria-label="Guided demo steps">
          {stepsList.map((st) => {
            const isCurrent = st.step === def.step;
            const isDone = st.step < def.step;
            return (
              <button
                key={st.step}
                type="button"
                onClick={() => onStepChange(st.step)}
                title={`${language === 'hi' ? 'चरण' : 'Step'} ${st.step}: ${st.moduleTag}`}
                className={`h-7 min-w-7 px-2 rounded-lg text-xs font-mono font-bold tabular-nums transition-colors ${
                  isCurrent
                    ? 'bg-[#087E8B] text-white'
                    : isDone
                      ? 'bg-[#26966F]/15 text-[#26966F] border border-[#26966F]/30'
                      : 'bg-[#F4F7FA] dark:bg-[#0D2134] text-slate-500 border border-slate-200 dark:border-[#234B6E]'
                }`}
              >
                {st.step}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
};
