import React, { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  ExternalLink,
  GitBranch,
  HeartHandshake,
  Lock,
  MapPin,
  Navigation,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type { IndiaSourcesPayload, NavSectionId, UserRole } from '../../types/suraksha';
import { EvidenceBadge, formatTimestamp } from '../ui/EvidenceBadge';
import { WorkspaceUiverseCard } from '../ui/WorkspaceUiverseCard';
import { getEnglishAlertSummary } from '../../utils/alertText';
import { useLanguage } from '../../i18n/LanguageContext';

interface PlatformShowcaseProps {
  indiaSources: IndiaSourcesPayload | null;
  onEnterPlatform: (preferredRole?: UserRole, targetSection?: NavSectionId) => void;
  onOpenHospitalLogin: () => void;
}

type ShowcaseModuleId = 'caregraph' | 'careclock' | 'rescuetrack' | 'familylink';

interface ShowcaseMeta {
  id: ShowcaseModuleId;
  code: string;
  titleEn: string;
  titleHi: string;
  shortDescEn: string;
  shortDescHi: string;
  taglineEn: string;
  taglineHi: string;
  accessLabelEn: string;
  accessLabelHi: string;
  focusLabelEn: string;
  focusLabelHi: string;
  focusValueEn: string;
  focusValueHi: string;
  requiresHospitalWorker: boolean;
  actionLabelEn: string;
  actionLabelHi: string;
  icon: React.ComponentType<{ className?: string }>;
}

const SHOWCASE_MODULES: ShowcaseMeta[] = [
  {
    id: 'caregraph',
    code: 'CAREGRAPH',
    titleEn: 'Dependency Intelligence',
    titleHi: 'निर्भरता विश्लेषण',
    shortDescEn:
      'Maps affected Indian districts, oxygen manifolds, power reserves, and verified hospital capacities.',
    shortDescHi:
      'प्रभावित भारतीय जिलों, ऑक्सीजन आपूर्ति, बिजली भंडार और सत्यापित अस्पताल क्षमता का मानचित्रण करता है।',
    taglineEn:
      'Locate affected Indian districts, review NDMA SACHET alerts, and compare verified hospital oxygen and power capacities against directory listings.',
    taglineHi:
      'प्रभावित भारतीय जिलों को खोजें, NDMA SACHET चेतावनियाँ देखें और सत्यापित अस्पताल ऑक्सीजन व बिजली क्षमता की तुलना करें।',
    accessLabelEn: 'All Users · Citizen & Hospital',
    accessLabelHi: 'सभी उपयोगकर्ता · नागरिक एवं अस्पताल',
    focusLabelEn: 'Focus',
    focusLabelHi: 'मुख्य केंद्र',
    focusValueEn: 'Oxygen & Power',
    focusValueHi: 'ऑक्सीजन एवं बिजली',
    requiresHospitalWorker: false,
    actionLabelEn: 'Open CareGraph',
    actionLabelHi: 'CareGraph खोलें',
    icon: GitBranch,
  },
  {
    id: 'careclock',
    code: 'CARECLOCK',
    titleEn: 'Clinical Continuity',
    titleHi: 'चिकित्सीय देखभाल निरंतरता',
    shortDescEn:
      'Monitors clinician-logged dialysis, oxygen, insulin cold-chain, and maternal treatment windows.',
    shortDescHi:
      'चिकित्सकों द्वारा दर्ज डायलिसिस, ऑक्सीजन, इंसुलिन कोल्ड-चेन और मातृ देखभाल समय-सीमाओं की निगरानी करता है।',
    taglineEn:
      'Tracks clinician-defined dialysis, oxygen, insulin cold-chain, and maternal due windows so hospital staff can plan safe transfers before deadlines expire.',
    taglineHi:
      'डायलिसिस, ऑक्सीजन, इंसुलिन कोल्ड-चेन और मातृ देखभाल समय-सीमाओं पर नज़र रखता है ताकि समय रहते सुरक्षित रेफरल हो सके।',
    accessLabelEn: 'Hospital Worker Sign-In',
    accessLabelHi: 'अस्पताल स्टाफ लॉगिन',
    focusLabelEn: 'Access',
    focusLabelHi: 'पहुँच स्तर',
    focusValueEn: 'Hospital Staff Only',
    focusValueHi: 'केवल अस्पताल स्टाफ',
    requiresHospitalWorker: true,
    actionLabelEn: 'Hospital Sign-In',
    actionLabelHi: 'अस्पताल लॉगिन',
    icon: Clock,
  },
  {
    id: 'rescuetrack',
    code: 'RESCUETRACK',
    titleEn: 'Rescue & Dispatch',
    titleHi: 'बचाव एवं डिस्पैच',
    shortDescEn:
      '30-second mobile assistance intake with private Reference + Claim Code tracking and 112/108 routing.',
    shortDescHi:
      'निजी संदर्भ + क्लेम कोड ट्रैकिंग और 112/108 समन्वय के साथ 30-सेकंड मोबाइल सहायता अनुरोध।',
    taglineEn:
      'Quick 30-second citizen assistance intake with private Reference + Claim Code tracking, verified hospital routing, and 112 / 108 emergency coordination.',
    taglineHi:
      'निजी संदर्भ + क्लेम कोड ट्रैकिंग, सत्यापित अस्पताल मार्ग और 112 / 108 समन्वय के साथ त्वरित सहायता अनुरोध।',
    accessLabelEn: 'All Users · Citizen & Dispatch',
    accessLabelHi: 'सभी उपयोगकर्ता · नागरिक एवं डिस्पैच',
    focusLabelEn: 'Tracking',
    focusLabelHi: 'ट्रैकिंग',
    focusValueEn: 'Ref + Claim Code',
    focusValueHi: 'संदर्भ + क्लेम कोड',
    requiresHospitalWorker: false,
    actionLabelEn: 'Open RescueTrack',
    actionLabelHi: 'RescueTrack खोलें',
    icon: Navigation,
  },
  {
    id: 'familylink',
    code: 'FAMILYLINK',
    titleEn: 'Family Reunification',
    titleHi: 'परिवार पुनर्मिलन',
    shortDescEn:
      'Privacy-masked safety check-ins and inquiries gated by human coordinator verification.',
    shortDescHi:
      'मानवीय समन्वयक सत्यापन से सुरक्षित गोपनीयता-आधारित सुरक्षा चेक-इन और खोज।',
    taglineEn:
      'Privacy-masked safety check-ins and missing-person inquiries paired with mandatory human coordinator verification before shelter details are shared.',
    taglineHi:
      'सुरक्षित चेक-इन और लापता व्यक्ति खोज, जिसमें आश्रय विवरण साझा करने से पहले समन्वयक सत्यापन अनिवार्य है।',
    accessLabelEn: 'All Users · Staff Verified',
    accessLabelHi: 'सभी उपयोगकर्ता · स्टाफ सत्यापित',
    focusLabelEn: 'Safeguard',
    focusLabelHi: 'सुरक्षा कवच',
    focusValueEn: 'Human Review Gate',
    focusValueHi: 'मानवीय सत्यापन द्वार',
    requiresHospitalWorker: false,
    actionLabelEn: 'Open FamilyLink',
    actionLabelHi: 'FamilyLink खोलें',
    icon: HeartHandshake,
  },
];

export const PlatformShowcase: React.FC<PlatformShowcaseProps> = ({
  indiaSources,
  onEnterPlatform,
  onOpenHospitalLogin,
}) => {
  const prefersReduced = useReducedMotion();
  const { language, tr } = useLanguage();
  const [activeId, setActiveId] = useState<ShowcaseModuleId>('caregraph');
  const [showOriginalIds, setShowOriginalIds] = useState<Record<string, boolean>>({});
  const activeModule = SHOWCASE_MODULES.find((m) => m.id === activeId) || SHOWCASE_MODULES[0];

  const liveSachetAlerts = (indiaSources?.sachetAlerts || []).slice(0, 3);

  const launchModule = (mod: ShowcaseMeta) => {
    if (mod.requiresHospitalWorker) {
      onOpenHospitalLogin();
    } else {
      onEnterPlatform('citizen', mod.id);
    }
  };

  return (
    <motion.section
      id="showcase"
      initial={prefersReduced ? false : { opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.08 }}
      transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
      className="bg-gradient-to-b from-[#F4F7FA] via-[#EDF6F8] to-[#F4F7FA] dark:from-[#0B1929] dark:via-[#0E2236] dark:to-[#0B1929] py-12 lg:py-14"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-7">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="max-w-2xl space-y-2">
            <p className="text-[13px] font-semibold text-[#087E8B] dark:text-[#12A6A0]">
              {tr('Role-Based Workspaces', 'भूमिका-आधारित कार्यक्षेत्र')}
            </p>
            <h2 className="suraksha-section-title font-display text-[#102A43] dark:text-white">
              {tr('Workspaces Built for Citizens & Hospital Teams', 'नागरिकों एवं अस्पताल टीमों के लिए कार्यक्षेत्र')}
            </h2>
            <p className="text-[14.5px] leading-[1.55] text-slate-600 dark:text-slate-300">
              {tr(
                'Select a workspace card below to preview its operational summary, role permissions, and live Indian advisories.',
                'नीचे दिए गए किसी भी कार्यक्षेत्र कार्ड को चुनकर उसका सारांश, भूमिका अनुमतियाँ और लाइव भारतीय चेतावनियाँ देखें।'
              )}
            </p>
          </div>

          <button
            type="button"
            onClick={() => onEnterPlatform('citizen', 'overview')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-[13.5px] font-semibold bg-[#087E8B] text-white hover:bg-[#066974] transition-colors whitespace-nowrap self-start lg:self-end shrink-0"
          >
            <span>{tr('Open Unified Command Center', 'एकीकृत कमांड सेंटर खोलें')}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 items-stretch">
          {SHOWCASE_MODULES.map((mod) => {
            const Icon = mod.icon;
            return (
              <WorkspaceUiverseCard
                key={mod.id}
                title={language === 'hi' ? mod.titleHi : mod.titleEn}
                moduleName={mod.code}
                accessLabel={language === 'hi' ? mod.accessLabelHi : mod.accessLabelEn}
                description={language === 'hi' ? mod.shortDescHi : mod.shortDescEn}
                focusLabel={language === 'hi' ? mod.focusLabelHi : mod.focusLabelEn}
                focusValue={language === 'hi' ? mod.focusValueHi : mod.focusValueEn}
                icon={<Icon className="w-5 h-5" />}
                actionLabel={language === 'hi' ? mod.actionLabelHi : mod.actionLabelEn}
                active={mod.id === activeId}
                onSelect={() => setActiveId(mod.id)}
                onLaunch={() => launchModule(mod)}
              />
            );
          })}
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-[#234B6E] bg-white/95 dark:bg-[#102A43] p-5 sm:p-6 shadow-xs">
          <AnimatePresence mode="wait">
            <motion.div
              key={`${language}-${activeId}`}
              initial={prefersReduced ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReduced ? undefined : { opacity: 0, y: -5 }}
              transition={{ duration: 0.18 }}
              className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
            >
              <div className="lg:col-span-5 space-y-3.5">
                <div className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#087E8B] dark:text-[#12A6A0]">
                  {activeModule.requiresHospitalWorker ? (
                    <Lock className="w-3.5 h-3.5" />
                  ) : (
                    <Users className="w-3.5 h-3.5" />
                  )}
                  <span>{language === 'hi' ? activeModule.accessLabelHi : activeModule.accessLabelEn}</span>
                </div>

                <h3 className="suraksha-card-title font-display text-[#102A43] dark:text-white">
                  {activeModule.code} — {language === 'hi' ? activeModule.titleHi : activeModule.titleEn}
                </h3>

                <p className="text-[14px] text-slate-600 dark:text-slate-300 leading-[1.6]">
                  {language === 'hi' ? activeModule.taglineHi : activeModule.taglineEn}
                </p>

                <button
                  type="button"
                  onClick={() => launchModule(activeModule)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-[13.5px] font-semibold bg-[#087E8B] text-white hover:bg-[#066974] transition-colors whitespace-nowrap"
                >
                  <span>{language === 'hi' ? activeModule.actionLabelHi : activeModule.actionLabelEn}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>

              <div className="lg:col-span-7 bg-[#F4F7FA] dark:bg-[#0B1929] rounded-xl border border-slate-200 dark:border-[#234B6E] p-4 sm:p-5 space-y-3.5">
                {activeId === 'caregraph' && (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-[#234B6E]">
                      <span className="text-[13.5px] font-semibold text-[#102A43] dark:text-white">
                        {tr('Active NDMA SACHET Advisories', 'सक्रिय NDMA SACHET चेतावनियाँ')}
                      </span>
                      <EvidenceBadge
                        status={
                          indiaSources?.staleSnapshotNotice
                            ? 'Stale'
                            : liveSachetAlerts.length > 0
                              ? 'Official source'
                              : 'Reported'
                        }
                      />
                    </div>
                    {liveSachetAlerts.length > 0 ? (
                      <div className="space-y-2.5">
                        {liveSachetAlerts.map((al) => {
                          const normalized = getEnglishAlertSummary(al, language);
                          const showOrig = Boolean(showOriginalIds[al.identifier]);
                          return (
                            <div
                              key={al.identifier}
                              className="p-3.5 rounded-lg bg-white dark:bg-[#102A43] space-y-1.5 text-[13px] border border-slate-200 dark:border-[#234B6E]"
                            >
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <p className="font-semibold text-[#102A43] dark:text-white flex items-center gap-1.5">
                                  <AlertTriangle className="w-3.5 h-3.5 text-[#F28C38] shrink-0" />
                                  <span>
                                    {normalized.disasterType} ({al.severity}) — {normalized.areaDescription}
                                  </span>
                                </p>
                                <EvidenceBadge status={al.evidenceStatus} />
                              </div>

                              <p className="text-slate-600 dark:text-slate-300 leading-[1.5]">
                                {normalized.summary}
                              </p>

                              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-slate-500 dark:text-slate-400">
                                <span>
                                  {tr('Agency:', 'एजेंसी:')}{' '}
                                  <strong className="text-[#102A43] dark:text-slate-200">{normalized.alertSource}</strong>
                                  {al.effectiveEndTime
                                    ? ` · ${tr('Valid till', 'प्रभावी समय:')} ${al.effectiveEndTime}`
                                    : ''}
                                </span>
                                {al.sourceUrl && (
                                  <a
                                    href={al.sourceUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 font-semibold text-[#087E8B] dark:text-[#12A6A0] hover:underline"
                                  >
                                    <span>{tr('Official CAP', 'आधिकारिक CAP')}</span>
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                )}
                              </div>

                              {normalized.hasRegionalOriginal && normalized.originalText && (
                                <div className="pt-1">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setShowOriginalIds((prev) => ({
                                        ...prev,
                                        [al.identifier]: !prev[al.identifier],
                                      }))
                                    }
                                    className="text-xs font-semibold text-[#087E8B] dark:text-[#12A6A0] hover:underline"
                                  >
                                    {showOrig
                                      ? tr('Hide original regional bulletin', 'मूल क्षेत्रीय बुलेटिन छिपाएँ')
                                      : tr('View original regional bulletin', 'मूल क्षेत्रीय बुलेटिन देखें')}
                                  </button>
                                  {showOrig && (
                                    <p className="mt-1.5 p-2 rounded bg-[#F4F7FA] dark:bg-[#0D2134] text-xs text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-[#234B6E]">
                                      {normalized.originalText}
                                    </p>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="text-[13.5px] leading-[1.55] text-slate-600 dark:text-slate-300">
                        {tr(
                          'Search any Indian state, district, town, or PIN code to inspect nearby medical facilities and track oxygen, generator, and road access dependencies.',
                          'आसपास के चिकित्सा केंद्र देखने और ऑक्सीजन, जनरेटर तथा सड़क मार्ग की निर्भरता जांचने के लिए भारत का कोई भी राज्य, जिला, शहर या पिन कोड खोजें।'
                        )}
                      </p>
                    )}
                  </>
                )}

                {activeId === 'careclock' && (
                  <div className="space-y-3 text-[13.5px] text-slate-600 dark:text-slate-300">
                    <p className="font-semibold text-[15px] text-[#102A43] dark:text-white">
                      {tr('Hospital Worker Clinical Continuity Desk', 'अस्पताल स्टाफ चिकित्सीय निरंतरता डेस्क')}
                    </p>
                    <ul className="space-y-2">
                      <li className="flex items-start gap-2.5">
                        <CheckCircle2 className="w-4 h-4 text-[#26966F] shrink-0 mt-0.5" />
                        <span>
                          {tr(
                            'Monitors dialysis, oxygen dependency, cold-chain insulin, and maternal care schedules.',
                            'डायलिसिस, ऑक्सीजन निर्भरता, कोल्ड-चेन इंसुलिन और मातृ देखभाल समय-सारिणी की निगरानी करता है।'
                          )}
                        </span>
                      </li>
                      <li className="flex items-start gap-2.5">
                        <CheckCircle2 className="w-4 h-4 text-[#F28C38] shrink-0 mt-0.5" />
                        <span>
                          {tr(
                            'Raises rule-based alerts early when hospital reserves or road corridors tighten.',
                            'अस्पताल भंडार या सड़क मार्गों में बाधा आने पर समय रहते नियम-आधारित चेतावनी देता है।'
                          )}
                        </span>
                      </li>
                      <li className="flex items-start gap-2.5">
                        <ShieldCheck className="w-4 h-4 text-[#087E8B] shrink-0 mt-0.5" />
                        <span>
                          {tr(
                            'Protected behind Hospital Worker authentication and kept private from citizen views.',
                            'अस्पताल स्टाफ प्रमाणीकरण से सुरक्षित और सार्वजनिक/नागरिक दृश्य से पूर्णतः गोपनीय।'
                          )}
                        </span>
                      </li>
                    </ul>
                  </div>
                )}

                {activeId === 'rescuetrack' && (
                  <div className="space-y-3 text-[13.5px] leading-[1.55] text-slate-600 dark:text-slate-300">
                    <p className="font-semibold text-[15px] text-[#102A43] dark:text-white">
                      {tr('Mobile-First Emergency Intake & Dispatch', 'मोबाइल-प्रथम आपात अनुरोध एवं डिस्पैच')}
                    </p>
                    <ul className="space-y-2">
                      <li className="flex items-start gap-2.5">
                        <MapPin className="w-4 h-4 text-[#087E8B] shrink-0 mt-0.5" />
                        <span>
                          {tr(
                            'Captures location, medical urgency, and optional GPS coordinates on low-bandwidth networks.',
                            'कमज़ोर नेटवर्क पर भी स्थान, चिकित्सीय गंभीरता और वैकल्पिक GPS निर्देशांक दर्ज करता है।'
                          )}
                        </span>
                      </li>
                      <li className="flex items-start gap-2.5">
                        <CheckCircle2 className="w-4 h-4 text-[#26966F] shrink-0 mt-0.5" />
                        <span>
                          {tr(
                            'Generates a private Reference + Claim Code so citizens can check status updates securely.',
                            'एक निजी संदर्भ + क्लेम कोड बनाता है जिससे नागरिक सुरक्षित रूप से स्थिति ट्रैक कर सकते हैं।'
                          )}
                        </span>
                      </li>
                      <li className="flex items-start gap-2.5">
                        <ShieldCheck className="w-4 h-4 text-[#F28C38] shrink-0 mt-0.5" />
                        <span>
                          {tr(
                            'Keeps India helplines 112 / 108 / 1078 visible alongside verified hospital routing.',
                            'सत्यापित अस्पताल मार्गों के साथ भारतीय हेल्पलाइन 112 / 108 / 1078 हमेशा उपलब्ध रखता है।'
                          )}
                        </span>
                      </li>
                    </ul>
                  </div>
                )}

                {activeId === 'familylink' && (
                  <div className="space-y-3 text-[13.5px] text-slate-600 dark:text-slate-300">
                    <p className="font-semibold text-[15px] text-[#102A43] dark:text-white">
                      {tr('Human-Verified Family Reunification Protocol', 'मानवीय-सत्यापित परिवार पुनर्मिलन प्रोटोकॉल')}
                    </p>
                    <ul className="space-y-2">
                      <li className="flex items-start gap-2.5">
                        <CheckCircle2 className="w-4 h-4 text-[#26966F] shrink-0 mt-0.5" />
                        <span>
                          {tr(
                            'Uses masked initials, age bands, last known Indian locality, and explicit notification consent.',
                            'मास्क्ड नाम, आयु वर्ग, अंतिम ज्ञात स्थान और स्पष्ट सूचना सहमति का उपयोग करता है।'
                          )}
                        </span>
                      </li>
                      <li className="flex items-start gap-2.5">
                        <ShieldCheck className="w-4 h-4 text-[#087E8B] shrink-0 mt-0.5" />
                        <span>
                          {tr(
                            'Surfaces candidate matches strictly for human staff review—never auto-confirming identities.',
                            'संभावित मिलान केवल स्टाफ समीक्षा के लिए दिखाता है—कभी स्वतः पहचान की पुष्टि नहीं करता।'
                          )}
                        </span>
                      </li>
                      <li className="flex items-start gap-2.5">
                        <CheckCircle2 className="w-4 h-4 text-[#26966F] shrink-0 mt-0.5" />
                        <span>
                          {tr(
                            'Requires coordinator verification before sharing any hospital or shelter location.',
                            'किसी भी अस्पताल या आश्रय का स्थान साझा करने से पहले समन्वयक सत्यापन अनिवार्य है।'
                          )}
                        </span>
                      </li>
                    </ul>
                  </div>
                )}

                {indiaSources && (
                  <div className="pt-2.5 border-t border-slate-200 dark:border-[#234B6E] text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {tr('NDMA SACHET snapshot checked:', 'NDMA SACHET स्नैपशॉट जाँच समय:')}{' '}
                    {formatTimestamp(indiaSources.retrievedAt, language)}
                  </div>
                )}
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </motion.section>
  );
};
