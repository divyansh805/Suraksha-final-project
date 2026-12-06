import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Activity,
  Clock,
  ExternalLink,
  FlaskConical,
  GitBranch,
  HeartHandshake,
  Navigation,
  PhoneCall,
  ShieldCheck,
} from 'lucide-react';
import { SurakshaLogo } from '../ui/SurakshaLogo';
import { HeroDistrictIllustration } from './HeroDistrictIllustration';
import { HeroTypewriter } from './HeroTypewriter';
import { PlatformShowcase } from './PlatformShowcase';
import { OperationalSequenceSection } from './OperationalSequenceSection';
import { GuidedDemoSection } from './GuidedDemoSection';
import { DataProvenanceSection } from './DataProvenanceSection';
import { SolutionCard } from '../ui/SolutionCard';
import { HeroTrustCard } from '../ui/HeroTrustCard';
import { OpenPlatformButton } from '../ui/OpenPlatformButton';
import type {
  AuthSessionState,
  IndiaSourcesPayload,
  NavSectionId,
  SupportedLanguage,
  UserRole,
} from '../../types/suraksha';

interface LandingPageProps {
  indiaSources: IndiaSourcesPayload | null;
  language: SupportedLanguage;
  authSession?: AuthSessionState | null;
  onSessionChanged?: () => Promise<void>;
  onToggleLanguage: (lang: SupportedLanguage) => void;
  onOpenProfileChooser: () => void;
  onEnterPlatform: (preferredRole?: UserRole, targetSection?: NavSectionId) => void;
  onStartGuidedDemo: () => Promise<void> | void;
  onOpenHospitalLogin: () => void;
  onOpenHelplines: () => void;
  onRefreshSources?: () => Promise<void>;
  refreshingSources?: boolean;
  demoBusy?: boolean;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

const GOV_RESOURCES: Array<{ labelEn: string; labelHi: string; url: string }> = [
  { labelEn: 'NDMA', labelHi: 'NDMA (राष्ट्रीय आपदा प्रबंधन प्राधिकरण)', url: 'https://ndma.gov.in/' },
  { labelEn: 'NDRF', labelHi: 'NDRF (राष्ट्रीय आपदा मोचन बल)', url: 'https://ndrf.gov.in/' },
  { labelEn: 'IMD', labelHi: 'IMD (भारत मौसम विज्ञान विभाग)', url: 'https://mausam.imd.gov.in/' },
  { labelEn: 'Central Water Commission', labelHi: 'केंद्रीय जल आयोग (CWC)', url: 'https://cwc.gov.in/' },
  {
    labelEn: 'Ministry of Health and Family Welfare',
    labelHi: 'स्वास्थ्य एवं परिवार कल्याण मंत्रालय (MoHFW)',
    url: 'https://mohfw.gov.in/',
  },
  { labelEn: 'Open Government Data', labelHi: 'ओपन गवर्नमेंट डेटा (data.gov.in)', url: 'https://www.data.gov.in/' },
];

export const LandingPage: React.FC<LandingPageProps> = ({
  indiaSources,
  language,
  authSession = null,
  onSessionChanged,
  onToggleLanguage,
  onOpenProfileChooser,
  onEnterPlatform,
  onStartGuidedDemo,
  onOpenHospitalLogin,
  onOpenHelplines,
  onRefreshSources,
  refreshingSources = false,
  demoBusy = false,
}) => {
  const prefersReduced = useReducedMotion();
  const tr = (en: string, hi: string) => (language === 'hi' ? hi : en);

  const sachetCount = indiaSources?.sachetAlerts.length ?? null;
  const totalSources = indiaSources?.sources.length ?? 6;
  const connectedSourcesCount = indiaSources
    ? indiaSources.sources.filter(
        (s) =>
          (s.status === 'live' && !(s.id === 'health_registry' && s.recordCount === 0)) ||
          s.status === 'snapshot'
      ).length
    : null;

  const scrollToSection = (sectionId: string) => {
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth' });
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F7FA] text-[#102A43] dark:bg-[#0B1929] dark:text-[#E7F0F4]">
      {/* Clean Compact Top Navigation Bar */}
      <header className="sticky top-0 z-40 bg-white/95 dark:bg-[#0B1929]/95 backdrop-blur-md border-b border-slate-200 dark:border-[#1E3A56]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <a
            href="#top"
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087E8B] rounded-lg"
          >
            <SurakshaLogo size="md" />
          </a>

          <nav className="hidden md:flex items-center gap-6 text-[13.5px] font-medium text-[#173B57] dark:text-slate-300">
            <a href="#modules" className="hover:text-[#087E8B] dark:hover:text-[#12A6A0] transition-colors whitespace-nowrap">
              {tr('Modules', 'मॉड्यूल')}
            </a>
            <a href="#workflow" className="hover:text-[#087E8B] dark:hover:text-[#12A6A0] transition-colors whitespace-nowrap">
              {tr('How It Works', 'कार्य प्रणाली')}
            </a>
            <a href="#showcase" className="hover:text-[#087E8B] dark:hover:text-[#12A6A0] transition-colors whitespace-nowrap">
              {tr('Workspaces', 'कार्यक्षेत्र')}
            </a>
            <a href="#data-sources" className="hover:text-[#087E8B] dark:hover:text-[#12A6A0] transition-colors whitespace-nowrap">
              {tr('Indian Data Sources', 'भारतीय डेटा स्रोत')}
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-[#234B6E] overflow-hidden text-[12px] font-medium">
              <button
                type="button"
                onClick={() => onToggleLanguage('en')}
                className={`px-2.5 py-1.5 transition-colors ${
                  language === 'en'
                    ? 'bg-[#102A43] text-white'
                    : 'bg-white dark:bg-[#0D2134] text-slate-600 dark:text-slate-300'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => onToggleLanguage('hi')}
                className={`px-2.5 py-1.5 transition-colors ${
                  language === 'hi'
                    ? 'bg-[#102A43] text-white'
                    : 'bg-white dark:bg-[#0D2134] text-slate-600 dark:text-slate-300'
                }`}
              >
                हिन्दी
              </button>
            </div>

            <button
              type="button"
              onClick={onOpenHelplines}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-medium border border-[#D94B4B]/40 text-[#B91C1C] dark:text-[#FCA5A5] hover:bg-[#D94B4B]/10 transition-colors whitespace-nowrap shrink-0"
            >
              <PhoneCall className="w-3.5 h-3.5" />
              <span>112 / 108</span>
            </button>

            <OpenPlatformButton
              size="sm"
              label={tr('Open Platform', 'प्लेटफ़ॉर्म खोलें')}
              onClick={onOpenProfileChooser}
            />
          </div>
        </div>
      </header>

      <main id="top">
        {/* Soft Teal-to-Light-Blue Gradient Hero Section */}
        <section className="relative overflow-hidden bg-gradient-to-br from-[#E8F6F6] via-[#F2F9FC] to-[#E6F1FA] dark:from-[#0E2438] dark:via-[#0B1C2E] dark:to-[#0F2740]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-10 lg:pt-10 lg:pb-12">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
              <div className="lg:col-span-6 space-y-4">
                <p className="text-[13px] font-semibold text-[#087E8B] dark:text-[#12A6A0]">
                  {tr('Suraksha · Care Beyond Crisis · India', 'सुरक्षा (SURAKSHA) · संकट से आगे देखभाल · भारत')}
                </p>

                <HeroTypewriter />

                <motion.p
                  initial={prefersReduced ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.44, delay: 0.08, ease: EASE_OUT_EXPO }}
                  className="text-[14.5px] sm:text-[15px] leading-[1.6] text-slate-600 dark:text-slate-300 max-w-xl"
                >
                  {tr(
                    'SURAKSHA safeguards healthcare continuity and coordinates emergency response during disasters—connecting citizens, hospitals, and district teams across India.',
                    'SURAKSHA आपदाओं के दौरान स्वास्थ्य सेवा निरंतरता की सुरक्षा करता है और पूरे भारत में नागरिकों, अस्पतालों व जिला टीमों के बीच आपातकालीन समन्वय स्थापित करता है।'
                  )}
                </motion.p>

                <motion.div
                  initial={prefersReduced ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.44, delay: 0.14, ease: EASE_OUT_EXPO }}
                  className="flex flex-wrap items-center gap-3 pt-1"
                >
                  <OpenPlatformButton
                    size="md"
                    label={tr('Open Platform', 'प्लेटफ़ॉर्म खोलें')}
                    onClick={onOpenProfileChooser}
                  />

                  <button
                    type="button"
                    disabled={demoBusy}
                    onClick={() => void onStartGuidedDemo()}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-[13.5px] font-medium bg-white/95 dark:bg-[#102A43] text-[#102A43] dark:text-white border border-slate-200 dark:border-[#234B6E] hover:border-[#087E8B] shadow-xs transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
                  >
                    <FlaskConical className="w-4 h-4 text-[#087E8B]" />
                    <span>
                      {demoBusy
                        ? tr('Loading Demo...', 'डेमो लोड हो रहा है...')
                        : tr('TRY DEMO', 'TRY DEMO (डेमो देखें)')}
                    </span>
                  </button>
                </motion.div>

                <p className="text-[13px] text-slate-500 dark:text-slate-400 leading-[1.5]">
                  {language === 'hi' ? (
                    <>
                      बचाव सहायता व परिवार चेक-इन के लिए{' '}
                      <strong className="font-semibold text-[#102A43] dark:text-slate-200">नागरिक</strong> चुनें, या
                      CareClock निरंतरता उपकरणों के लिए{' '}
                      <strong className="font-semibold text-[#102A43] dark:text-slate-200">अस्पताल कर्मी</strong> चुनें।
                    </>
                  ) : (
                    <>
                      Choose <strong className="font-semibold text-[#102A43] dark:text-slate-200">Citizen</strong> for
                      rescue assistance &amp; family check-ins, or{' '}
                      <strong className="font-semibold text-[#102A43] dark:text-slate-200">Hospital Worker</strong> for
                      CareClock continuity tools.
                    </>
                  )}
                </p>
              </div>

              <div className="lg:col-span-6">
                <HeroDistrictIllustration />
              </div>
            </div>

            {/* Hero Trust & Sources Row */}
            <div className="mt-9 pt-7 border-t border-[#087E8B]/15 dark:border-[#1E3A56] grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
              <HeroTrustCard
                title={tr('Verified Data Sources', 'सत्यापित डेटा स्रोत')}
                subtitle={
                  connectedSourcesCount !== null && sachetCount !== null
                    ? language === 'hi'
                      ? `${connectedSourcesCount} / ${totalSources} भारतीय पोर्टल सक्रिय · ${sachetCount} SACHET चेतावनियाँ`
                      : `${connectedSourcesCount} / ${totalSources} India portals & archives active · ${sachetCount} SACHET alerts`
                    : tr('Inspecting India official adapters', 'आधिकारिक भारतीय स्रोत जाँच रहे हैं')
                }
                description={tr(
                  'Live NDMA SACHET feeds and curated official archives are shown with honest real-time connection status and verification boundaries.',
                  'लाइव NDMA SACHET फ़ीड और आधिकारिक अभिलेख स्पष्ट वास्तविक समय कनेक्शन स्थिति और सत्यापन सीमाओं के साथ दिखाए जाते हैं।'
                )}
                icon={<ShieldCheck className="w-5 h-5" />}
                linkLabel={tr('Learn More', 'और जानें')}
                onLearnMore={() => scrollToSection('data-sources')}
              />

              <HeroTrustCard
                title={tr('Healthcare Continuity', 'स्वास्थ्य सेवा निरंतरता')}
                subtitle={tr('Oxygen, Power & Treatment Deadlines', 'ऑक्सीजन, बिजली व उपचार समय-सीमा')}
                description={tr(
                  'Tracks hospital utility reserves and clinician-logged dialysis, ICU, and maternal windows across disrupted corridors.',
                  'बाधित मार्गों के बीच अस्पताल उपयोगिता भंडार और डायलिसिस, ICU व मातृ देखभाल की समय-सीमाओं पर नज़र रखता है।'
                )}
                icon={<Activity className="w-5 h-5" />}
                linkLabel={tr('Learn More', 'और जानें')}
                onLearnMore={() => scrollToSection('modules')}
              />

              <HeroTrustCard
                title={tr('Disaster Response', 'आपदा प्रतिक्रिया')}
                subtitle={tr('Pan-India Coordination · 112 / 108', 'अखिल भारतीय समन्वय · 112 / 108')}
                description={tr(
                  '30-second citizen intake with private Reference + Claim Code tracking and human-verified family reunification.',
                  'निजी संदर्भ + क्लेम कोड ट्रैकिंग और मानवीय सत्यापन-आधारित परिवार पुनर्मिलन के साथ 30-सेकंड का नागरिक सहायता अनुरोध।'
                )}
                icon={<Navigation className="w-5 h-5" />}
                linkLabel={tr('Learn More', 'और जानें')}
                onLearnMore={() => scrollToSection('workflow')}
              />
            </div>
          </div>
        </section>

        {/* Four Flagship Modules */}
        <section
          id="modules"
          className="py-12 lg:py-14 bg-gradient-to-b from-white via-[#F9FCFD] to-[#F3F8FA] dark:from-[#0E2236] dark:to-[#0B1929] border-y border-slate-200 dark:border-[#1E3A56]"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-7">
            <motion.div
              initial={prefersReduced ? false : { opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.45, ease: EASE_OUT_EXPO }}
              className="max-w-2xl space-y-2"
            >
              <p className="text-[13px] font-semibold text-[#087E8B] dark:text-[#12A6A0]">
                {tr('Four Integrated Modules', 'चार एकीकृत मॉड्यूल')}
              </p>
              <h2 className="suraksha-section-title font-display text-[#102A43] dark:text-white">
                {tr('Healthcare-First Coordination Architecture', 'स्वास्थ्य-प्रथम आपदा समन्वय संरचना')}
              </h2>
              <p className="text-[14.5px] leading-[1.55] text-slate-600 dark:text-slate-300">
                {tr(
                  'Each module addresses a critical link between disaster onset and patient safety—with human verification at every decision.',
                  'प्रत्येक मॉड्यूल आपदा की शुरुआत और रोगी सुरक्षा के बीच एक महत्वपूर्ण कड़ी को जोड़ता है—हर निर्णय पर मानवीय सत्यापन के साथ।'
                )}
              </p>
            </motion.div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              <SolutionCard
                delay={0}
                subtitle={tr('Dependency Intelligence', 'निर्भरता विश्लेषण')}
                title="CareGraph"
                description={tr(
                  'Maps which hospitals, oxygen manifolds, power backups, and access roads face cascading disruption across an Indian emergency corridor.',
                  'यह दर्शाता है कि किसी आपातकालीन कॉरिडोर में किन अस्पतालों, ऑक्सीजन आपूर्ति, बिजली बैकअप और सड़कों पर बाधा का असर पड़ रहा है।'
                )}
                icon={<GitBranch className="w-6 h-6" />}
                actionLabel={tr('Explore CareGraph', 'CareGraph खोलें')}
                onAction={() => onEnterPlatform('citizen', 'caregraph')}
              />

              <SolutionCard
                delay={0.07}
                subtitle={tr('Hospital Worker Access', 'अस्पताल स्टाफ पोर्टल')}
                title="CareClock"
                description={tr(
                  'Tracks clinician-defined dialysis, oxygen, insulin cold-chain, and maternal treatment windows—flagging risks before care is interrupted.',
                  'चिकित्सकों द्वारा दर्ज डायलिसिस, ऑक्सीजन, इंसुलिन कोल्ड-चेन और मातृ देखभाल समय-सीमाओं की निगरानी करता है।'
                )}
                icon={<Clock className="w-6 h-6" />}
                actionLabel={tr('Hospital Sign-In', 'अस्पताल लॉगिन')}
                onAction={onOpenHospitalLogin}
              />

              <SolutionCard
                delay={0.14}
                subtitle={tr('Rescue & Dispatch', 'बचाव एवं डिस्पैच')}
                title="RescueTrack"
                description={tr(
                  '30-second mobile citizen intake with private Reference + Claim Code tracking, verified hospital routing, and 112 / 108 dispatch coordination.',
                  'निजी संदर्भ + क्लेम कोड ट्रैकिंग, सत्यापित अस्पताल मार्ग और 112 / 108 डिस्पैच समन्वय के साथ 30-सेकंड का मोबाइल अनुरोध।'
                )}
                icon={<Navigation className="w-6 h-6" />}
                actionLabel={tr('Request / Track Help', 'सहायता अनुरोध / ट्रैक करें')}
                onAction={() => onEnterPlatform('citizen', 'rescuetrack')}
              />

              <SolutionCard
                delay={0.21}
                subtitle={tr('Verified Reunification', 'सत्यापित परिवार मिलन')}
                title="FamilyLink"
                description={tr(
                  'Privacy-masked safety check-ins and missing-person inquiries paired with mandatory human coordinator review before disclosure.',
                  'गोपनीयता-सुरक्षित चेक-इन और लापता व्यक्ति खोज, जिसमें विवरण साझा करने से पहले समन्वयक सत्यापन अनिवार्य है।'
                )}
                icon={<HeartHandshake className="w-6 h-6" />}
                actionLabel={tr('Open FamilyLink', 'FamilyLink खोलें')}
                onAction={() => onEnterPlatform('citizen', 'familylink')}
              />
            </div>
          </div>
        </section>

        {/* How the Platform Works */}
        <OperationalSequenceSection />

        {/* Guided Demo Showcase */}
        <GuidedDemoSection onStartGuidedDemo={onStartGuidedDemo} demoBusy={demoBusy} />

        {/* Workspaces Preview */}
        <PlatformShowcase
          indiaSources={indiaSources}
          onEnterPlatform={onEnterPlatform}
          onOpenHospitalLogin={onOpenHospitalLogin}
        />

        {/* Indian Data Sources & Verification Boundaries */}
        <DataProvenanceSection
          indiaSources={indiaSources}
          onRefreshSources={onRefreshSources}
          refreshingSources={refreshingSources}
          authSession={authSession}
          onSessionChanged={onSessionChanged}
        />
      </main>

      {/* Clean Dark Navy Footer */}
      <footer className="bg-[#0B1929] text-slate-200 border-t border-[#1E3A56]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-8">
            {/* Brand Column */}
            <div className="lg:col-span-4 space-y-3.5">
              <SurakshaLogo size="md" inverted />
              <p className="text-[13.5px] leading-[1.6] text-slate-300 max-w-sm">
                {tr(
                  'Healthcare-first disaster coordination connecting citizens, hospitals, and emergency coordinators across India through CareGraph, CareClock, RescueTrack, and FamilyLink.',
                  'CareGraph, CareClock, RescueTrack और FamilyLink के माध्यम से पूरे भारत में नागरिकों, अस्पतालों और आपात समन्वयकों को जोड़ने वाला स्वास्थ्य-प्रथम आपदा मंच।'
                )}
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <OpenPlatformButton
                  size="sm"
                  label={tr('Open Platform', 'प्लेटफ़ॉर्म खोलें')}
                  onClick={onOpenProfileChooser}
                />
                <button
                  type="button"
                  disabled={demoBusy}
                  onClick={() => void onStartGuidedDemo()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[13px] font-medium border border-[#234B6E] text-slate-200 hover:border-[#12A6A0] hover:text-white transition-colors whitespace-nowrap disabled:opacity-60"
                >
                  <span>
                    {demoBusy ? tr('Loading...', 'लोड हो रहा है...') : tr('TRY DEMO', 'TRY DEMO')}
                  </span>
                </button>
              </div>
            </div>

            {/* Platform Navigation */}
            <div className="lg:col-span-2 space-y-2.5">
              <h3 className="font-display text-[13.5px] font-semibold text-white">
                {tr('Platform', 'प्लेटफ़ॉर्म')}
              </h3>
              <ul className="space-y-2 text-[13.5px] text-slate-300">
                <li>
                  <a href="#modules" className="hover:text-[#12A6A0] transition-colors">
                    {tr('Modules', 'मॉड्यूल')}
                  </a>
                </li>
                <li>
                  <a href="#workflow" className="hover:text-[#12A6A0] transition-colors">
                    {tr('How the Platform Works', 'कार्य प्रणाली')}
                  </a>
                </li>
                <li>
                  <a href="#showcase" className="hover:text-[#12A6A0] transition-colors">
                    {tr('Workspaces', 'कार्यक्षेत्र')}
                  </a>
                </li>
                <li>
                  <a href="#data-sources" className="hover:text-[#12A6A0] transition-colors">
                    {tr('Indian Data Sources', 'भारतीय डेटा स्रोत')}
                  </a>
                </li>
              </ul>
            </div>

            {/* Official Government Resources */}
            <div className="lg:col-span-3 space-y-2.5">
              <h3 className="font-display text-[13.5px] font-semibold text-white">
                {tr('Official Government Resources', 'आधिकारिक सरकारी संसाधन')}
              </h3>
              <ul className="space-y-2 text-[13.5px] text-slate-300">
                {GOV_RESOURCES.map((item) => (
                  <li key={item.url}>
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 hover:text-[#12A6A0] transition-colors"
                    >
                      <span>{language === 'hi' ? item.labelHi : item.labelEn}</span>
                      <ExternalLink className="w-3 h-3 text-[#12A6A0] shrink-0" />
                    </a>
                  </li>
                ))}
              </ul>
            </div>

            {/* Emergency Helplines */}
            <div className="lg:col-span-3 space-y-2.5">
              <h3 className="font-display text-[13.5px] font-semibold text-white">
                {tr('Emergency Helplines (India)', 'आपातकालीन हेल्पलाइन (भारत)')}
              </h3>
              <div className="space-y-2 text-[13.5px]">
                <a
                  href="tel:112"
                  className="flex items-center justify-between p-2.5 rounded-xl bg-[#102A43] border border-[#234B6E] hover:border-[#12A6A0] transition-colors"
                >
                  <div>
                    <div className="font-semibold text-white">{tr('National Emergency', 'राष्ट्रीय आपातकाल')}</div>
                    <div className="text-[12px] text-slate-400">
                      {tr('Police, Fire & Disaster Response', 'पुलिस, अग्निशमन एवं आपदा प्रतिक्रिया')}
                    </div>
                  </div>
                  <span className="font-mono text-[15px] font-bold text-[#FCA5A5] tabular-nums">
                    112
                  </span>
                </a>
                <a
                  href="tel:108"
                  className="flex items-center justify-between p-2.5 rounded-xl bg-[#102A43] border border-[#234B6E] hover:border-[#12A6A0] transition-colors"
                >
                  <div>
                    <div className="font-semibold text-white">{tr('Medical Ambulance', 'चिकित्सा एम्बुलेंस')}</div>
                    <div className="text-[12px] text-slate-400">
                      {tr('Emergency Medical Services', 'आपातकालीन चिकित्सा सेवाएँ')}
                    </div>
                  </div>
                  <span className="font-mono text-[15px] font-bold text-[#12A6A0] tabular-nums">
                    108
                  </span>
                </a>
                <button
                  type="button"
                  onClick={onOpenHelplines}
                  className="text-[13px] font-semibold text-[#12A6A0] hover:underline inline-flex items-center gap-1.5 pt-0.5"
                >
                  <PhoneCall className="w-3.5 h-3.5" />
                  <span>{tr('View all national & state helplines', 'सभी राष्ट्रीय व राज्य हेल्पलाइन देखें')}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Bottom Copyright & Privacy Bar */}
          <div className="mt-8 pt-5 border-t border-[#1E3A56] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-[12.5px] text-slate-400">
            <p>
              {tr(
                '© 2026 SURAKSHA — Care Beyond Crisis (India). All rights reserved.',
                '© 2026 SURAKSHA — संकट से आगे देखभाल (भारत)। सर्वाधिकार सुरक्षित।'
              )}
            </p>
            <p className="max-w-2xl">
              {tr(
                'Responsible data use: patient continuity tools are restricted to authenticated hospital staff, and family reunification disclosures require verified coordinator review.',
                'उत्तरदायी डेटा उपयोग: रोगी निरंतरता उपकरण केवल प्रमाणित अस्पताल स्टाफ तक सीमित हैं, और परिवार पुनर्मिलन विवरण साझा करने से पहले सत्यापित समन्वयक समीक्षा अनिवार्य है।'
              )}
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
};
