import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowRight, CheckCircle2, Database, FlaskConical, ShieldCheck } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';

interface GuidedDemoSectionProps {
  onStartGuidedDemo: () => Promise<void> | void;
  demoBusy?: boolean;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

export const GuidedDemoSection: React.FC<GuidedDemoSectionProps> = ({
  onStartGuidedDemo,
  demoBusy = false,
}) => {
  const prefersReduced = useReducedMotion();
  const { tr } = useLanguage();

  const scrollToDataSources = () => {
    const target = document.getElementById('data-sources');
    if (target) {
      target.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth' });
    }
  };

  return (
    <motion.section
      aria-labelledby="guided-demo-heading"
      initial={prefersReduced ? false : { opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.12 }}
      transition={{ duration: 0.48, ease: EASE_OUT_EXPO }}
      className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 lg:py-10"
    >
      <div className="relative overflow-hidden rounded-3xl border border-[#087E8B]/20 dark:border-[#234B6E] bg-gradient-to-br from-[#E8F6F7] via-[#F2F9FC] to-[#E6F1FA] dark:from-[#102A43] dark:via-[#12334F] dark:to-[#0D2238] p-6 sm:p-8 lg:p-10 shadow-sm">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-20 w-80 h-80 rounded-full bg-[#12A6A0]/12 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-16 w-72 h-72 rounded-full bg-[#087E8B]/10 blur-3xl"
        />

        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-9 items-center">
          {/* Left Copy & Actions */}
          <div className="lg:col-span-6 space-y-4">
            <p className="text-[13px] font-semibold text-[#087E8B] dark:text-[#12A6A0]">
              {tr('Guided Training Scenario · Chamoli, Uttarakhand', 'निर्देशित प्रशिक्षण परिदृश्य · चमोली, उत्तराखंड')}
            </p>

            <h2
              id="guided-demo-heading"
              className="font-display text-[24px] sm:text-[28px] leading-[1.2] font-bold tracking-[-0.02em] text-[#102A43] dark:text-white"
            >
              {tr('See SURAKSHA in action.', 'SURAKSHA को कार्य करते देखें।')}
            </h2>

            <p className="text-[15px] leading-[1.65] text-slate-700 dark:text-slate-200 max-w-xl">
              {tr(
                'Walk through a guided monsoon landslide scenario along the Chamoli corridor—see how CareGraph maps utility dependencies, CareClock protects clinical treatment windows, and RescueTrack connects citizens with verified medical care.',
                'चमोली कॉरिडोर पर मानसून भूस्खलन के निर्देशित परिदृश्य का अनुभव करें—देखें कि CareGraph कैसे संसाधन निर्भरताओं को मानचित्रित करता है, CareClock उपचार समय-सीमाओं की रक्षा करता है, और RescueTrack नागरिकों को सत्यापित चिकित्सा देखभाल से जोड़ता है।'
              )}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 text-[13.5px] text-[#173B57] dark:text-slate-200">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#087E8B] dark:text-[#12A6A0] shrink-0" />
                <span>{tr('Interactive 4-module walkthrough', 'इंटरैक्टिव 4-मॉड्यूल वॉकथ्रू')}</span>
              </div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#26966F] shrink-0" />
                <span>{tr('Clearly labeled training data', 'स्पष्ट रूप से चिह्नित प्रशिक्षण डेटा')}</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                disabled={demoBusy}
                onClick={() => void onStartGuidedDemo()}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl text-[14px] font-semibold bg-[#087E8B] text-white hover:bg-[#066974] shadow-sm transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                <FlaskConical className="w-4 h-4" />
                <span>
                  {demoBusy
                    ? tr('Loading Guided Demo...', 'निर्देशित डेमो लोड हो रहा है...')
                    : tr('TRY DEMO', 'TRY DEMO')}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={scrollToDataSources}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl text-[14px] font-semibold bg-white/90 dark:bg-[#0B1929]/80 text-[#102A43] dark:text-white border border-slate-200 dark:border-[#234B6E] hover:border-[#087E8B] transition-colors whitespace-nowrap shrink-0"
              >
                <Database className="w-4 h-4 text-[#087E8B] dark:text-[#12A6A0]" />
                <span>{tr('Explore Data Sources', 'डेटा स्रोत देखें')}</span>
              </button>
            </div>
          </div>

          {/* Right Large Contextual Visual Diagram */}
          <div className="lg:col-span-6">
            <div className="rounded-2xl bg-[#102A43] border border-[#234B6E] p-4 sm:p-5 shadow-lg">
              <svg
                viewBox="0 0 640 370"
                className="w-full h-auto block"
                role="img"
                aria-label={tr(
                  'Visual walkthrough diagram showing Chamoli corridor disruption flowing into CareGraph, CareClock, RescueTrack, and FamilyLink',
                  'चमोली कॉरिडोर बाधा के CareGraph, CareClock, RescueTrack और FamilyLink में प्रवाह को दर्शाने वाला चित्र'
                )}
              >
                <defs>
                  <linearGradient id="demoTealGlow" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#12A6A0" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="#087E8B" stopOpacity="0.06" />
                  </linearGradient>
                  <linearGradient id="demoCardBg" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#173B57" />
                    <stop offset="100%" stopColor="#122F48" />
                  </linearGradient>
                </defs>

                <pattern id="demoDotGrid" width="22" height="22" patternUnits="userSpaceOnUse">
                  <circle cx="2" cy="2" r="1" fill="#E7F0F4" fillOpacity="0.07" />
                </pattern>
                <rect width="640" height="370" rx="12" fill="url(#demoDotGrid)" />

                <rect x="20" y="18" width="600" height="70" rx="12" fill="url(#demoTealGlow)" stroke="#12A6A0" strokeOpacity="0.4" strokeWidth="1.2" />
                <text x="38" y="42" fill="#12A6A0" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono, monospace">
                  {tr('SIMULATED CORRIDOR · CHAMOLI / NH-07 (TRAINING)', 'सिम्युलेटेड कॉरिडोर · चमोली / NH-07 (प्रशिक्षण)')}
                </text>
                <text x="38" y="66" fill="#FFFFFF" fontSize="14.5" fontWeight="700" fontFamily="Plus Jakarta Sans, sans-serif">
                  {tr(
                    'Landslide Blockade & Power Outage → Immediate Hospital Impact Assessment',
                    'भूस्खलन अवरोध व बिजली कटौती → तत्काल अस्पताल प्रभाव मूल्यांकन'
                  )}
                </text>

                <path d="M 105 88 L 105 128" stroke="#12A6A0" strokeWidth="1.8" strokeDasharray="4 4" />
                <path d="M 248 88 L 248 128" stroke="#F28C38" strokeWidth="1.8" strokeDasharray="4 4" />
                <path d="M 392 88 L 392 128" stroke="#26966F" strokeWidth="1.8" strokeDasharray="4 4" />
                <path d="M 535 88 L 535 128" stroke="#93C5FD" strokeWidth="1.8" strokeDasharray="4 4" />

                {/* Card 1: CareGraph */}
                <g transform="translate(20, 128)">
                  <rect width="142" height="145" rx="12" fill="url(#demoCardBg)" stroke="#12A6A0" strokeOpacity="0.5" strokeWidth="1.3" />
                  <circle cx="26" cy="28" r="11" fill="#12A6A0" fillOpacity="0.2" stroke="#12A6A0" strokeWidth="1.5" />
                  <circle cx="26" cy="28" r="3.5" fill="#12A6A0" />
                  <text x="45" y="32" fill="#FFFFFF" fontSize="13" fontWeight="700">CareGraph</text>
                  <text x="16" y="60" fill="#CBD5E1" fontSize="11">{tr('Maps blocked highway', 'अवरुद्ध राजमार्ग को')}</text>
                  <text x="16" y="76" fill="#CBD5E1" fontSize="11">{tr('against O2 & power', 'ऑक्सीजन व बिजली')}</text>
                  <text x="16" y="92" fill="#CBD5E1" fontSize="11">{tr('hospital reserves.', 'भंडार से जोड़ता है।')}</text>
                  <rect x="16" y="109" width="110" height="22" rx="6" fill="#0D2238" stroke="#12A6A0" strokeOpacity="0.4" />
                  <text x="71" y="123" textAnchor="middle" fill="#12A6A0" fontSize="10" fontWeight="600">
                    {tr('Step 1 · Dependencies', 'चरण 1 · निर्भरताएँ')}
                  </text>
                </g>

                {/* Card 2: CareClock */}
                <g transform="translate(173, 128)">
                  <rect width="142" height="145" rx="12" fill="url(#demoCardBg)" stroke="#F28C38" strokeOpacity="0.55" strokeWidth="1.3" />
                  <circle cx="26" cy="28" r="11" fill="#F28C38" fillOpacity="0.2" stroke="#F28C38" strokeWidth="1.5" />
                  <path d="M 26 22 L 26 28 L 30 30" stroke="#F28C38" strokeWidth="1.6" strokeLinecap="round" fill="none" />
                  <text x="45" y="32" fill="#FFFFFF" fontSize="13" fontWeight="700">CareClock</text>
                  <text x="16" y="60" fill="#CBD5E1" fontSize="11">{tr('Flags dialysis & ICU', 'डायलिसिस व ICU')}</text>
                  <text x="16" y="76" fill="#CBD5E1" fontSize="11">{tr('treatment deadlines', 'उपचार समय-सीमाओं की')}</text>
                  <text x="16" y="92" fill="#CBD5E1" fontSize="11">{tr('for clinician review.', 'चेतावनी देता है।')}</text>
                  <rect x="16" y="109" width="110" height="22" rx="6" fill="#0D2238" stroke="#F28C38" strokeOpacity="0.45" />
                  <text x="71" y="123" textAnchor="middle" fill="#FDBA74" fontSize="10" fontWeight="600">
                    {tr('Step 2 · Care Windows', 'चरण 2 · देखभाल समय')}
                  </text>
                </g>

                {/* Card 3: RescueTrack */}
                <g transform="translate(326, 128)">
                  <rect width="142" height="145" rx="12" fill="url(#demoCardBg)" stroke="#26966F" strokeOpacity="0.55" strokeWidth="1.3" />
                  <circle cx="26" cy="28" r="11" fill="#26966F" fillOpacity="0.2" stroke="#26966F" strokeWidth="1.5" />
                  <path d="M 22 31 L 26 22 L 30 31 L 26 29 Z" fill="#3FC093" />
                  <text x="45" y="32" fill="#FFFFFF" fontSize="13" fontWeight="700">RescueTrack</text>
                  <text x="16" y="60" fill="#CBD5E1" fontSize="11">{tr('30s citizen intake', '30 सेकंड में अनुरोध')}</text>
                  <text x="16" y="76" fill="#CBD5E1" fontSize="11">{tr('routes to verified', 'सत्यापित खुले अस्पताल')}</text>
                  <text x="16" y="92" fill="#CBD5E1" fontSize="11">{tr('open facilities.', 'की ओर भेजता है।')}</text>
                  <rect x="16" y="109" width="110" height="22" rx="6" fill="#0D2238" stroke="#26966F" strokeOpacity="0.45" />
                  <text x="71" y="123" textAnchor="middle" fill="#3FC093" fontSize="10" fontWeight="600">
                    {tr('Step 3 · Dispatch', 'चरण 3 · डिस्पैच')}
                  </text>
                </g>

                {/* Card 4: FamilyLink */}
                <g transform="translate(479, 128)">
                  <rect width="141" height="145" rx="12" fill="url(#demoCardBg)" stroke="#93C5FD" strokeOpacity="0.5" strokeWidth="1.3" />
                  <circle cx="26" cy="28" r="11" fill="#93C5FD" fillOpacity="0.18" stroke="#93C5FD" strokeWidth="1.5" />
                  <circle cx="23.5" cy="27" r="2" fill="#93C5FD" />
                  <circle cx="28.5" cy="27" r="2" fill="#FFFFFF" />
                  <text x="45" y="32" fill="#FFFFFF" fontSize="13" fontWeight="700">FamilyLink</text>
                  <text x="16" y="60" fill="#CBD5E1" fontSize="11">{tr('Privacy-masked safe', 'गोपनीयता-सुरक्षित')}</text>
                  <text x="16" y="76" fill="#CBD5E1" fontSize="11">{tr('check-ins gated by', 'चेक-इन समन्वयक')}</text>
                  <text x="16" y="92" fill="#CBD5E1" fontSize="11">{tr('coordinator review.', 'सत्यापन द्वारा सुरक्षित।')}</text>
                  <rect x="16" y="109" width="109" height="22" rx="6" fill="#0D2238" stroke="#93C5FD" strokeOpacity="0.4" />
                  <text x="70" y="123" textAnchor="middle" fill="#BAE6FD" fontSize="10" fontWeight="600">
                    {tr('Step 4 · Reunification', 'चरण 4 · पुनर्मिलन')}
                  </text>
                </g>

                <rect x="20" y="294" width="600" height="56" rx="10" fill="#0D2238" stroke="#234B6E" strokeWidth="1.2" />
                <circle cx="44" cy="322" r="9" fill="#26966F" fillOpacity="0.2" stroke="#3FC093" strokeWidth="1.4" />
                <path d="M 40 322 L 43 325 L 49 319" stroke="#3FC093" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" fill="none" />
                <text x="64" y="317" fill="#FFFFFF" fontSize="12.5" fontWeight="700">
                  {tr('Human Coordinator Gate at Every Decision', 'हर महत्वपूर्ण निर्णय पर मानवीय समन्वयक सत्यापन')}
                </text>
                <text x="64" y="335" fill="#94A3B8" fontSize="11">
                  {tr(
                    'Clinical transfers, hospital capacity updates, and family disclosures require verified staff approval.',
                    'चिकित्सीय स्थानांतरण, अस्पताल क्षमता अपडेट और पारिवारिक सूचनाओं के लिए सत्यापित स्टाफ स्वीकृति आवश्यक है।'
                  )}
                </text>
              </svg>
            </div>
          </div>
        </div>
      </div>
    </motion.section>
  );
};
