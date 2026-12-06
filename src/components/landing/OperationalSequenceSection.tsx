import React, { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  CloudRain,
  GitBranch,
  HeartHandshake,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

interface SequenceStep {
  id: string;
  step: string;
  categoryEn: string;
  categoryHi: string;
  titleEn: string;
  titleHi: string;
  unmitigatedTextEn: string;
  unmitigatedTextHi: string;
  unmitigatedImpactEn: string;
  unmitigatedImpactHi: string;
  unmitigatedSignalEn: string;
  unmitigatedSignalHi: string;
  coordinatedTextEn: string;
  coordinatedTextHi: string;
  coordinatedFocusEn: string;
  coordinatedFocusHi: string;
  coordinatedModule: string;
  coordinatedSignalEn: string;
  coordinatedSignalHi: string;
  icon: React.ComponentType<{ className?: string }>;
}

const SEQUENCE_STEPS: SequenceStep[] = [
  {
    id: 'corridor',
    step: '01',
    categoryEn: 'Physical Disruption',
    categoryHi: 'भौतिक बाधा',
    titleEn: 'Flood, Cyclone or Landslide Hits a Corridor',
    titleHi: 'कॉरिडोर पर बाढ़, चक्रवात या भूस्खलन का प्रभाव',
    unmitigatedTextEn:
      'Highways, bridges, and power feeders fail across vulnerable corridors, isolating district hospitals before downstream clinical risks become clear.',
    unmitigatedTextHi:
      'संवेदनशील मार्गों पर राजमार्ग, पुल और बिजली लाइनें बाधित हो जाती हैं, जिससे जिला अस्पताल अलग-थलग पड़ जाते हैं।',
    unmitigatedImpactEn: 'Transport routes & feeder lines cut off without shared corridor visibility.',
    unmitigatedImpactHi: 'साझा मार्ग जानकारी के बिना परिवहन और बिजली आपूर्ति कट जाती है।',
    unmitigatedSignalEn: 'Corridor isolation risk',
    unmitigatedSignalHi: 'मार्ग अलगाव जोखिम',
    coordinatedTextEn:
      'Location-first search connects NDMA SACHET advisories with verified hospital directories and reported road closures around the active zone.',
    coordinatedTextHi:
      'स्थान-आधारित खोज सक्रिय क्षेत्र के आसपास NDMA SACHET चेतावनियों को सत्यापित अस्पताल सूची और सड़क अवरोधों से जोड़ती है।',
    coordinatedFocusEn: 'Maps blocked corridors alongside verified nearby medical facilities.',
    coordinatedFocusHi: 'अवरुद्ध मार्गों के साथ निकटतम सत्यापित चिकित्सा केंद्रों को मानचित्र पर दिखाता है।',
    coordinatedModule: 'CareGraph · SACHET',
    coordinatedSignalEn: 'Corridor mapping',
    coordinatedSignalHi: 'कॉरिडोर मानचित्रण',
    icon: CloudRain,
  },
  {
    id: 'supply',
    step: '02',
    categoryEn: 'Supply Dependency',
    categoryHi: 'आपूर्ति निर्भरता',
    titleEn: 'Oxygen, Power & Cold-Chain Reserves Drop',
    titleHi: 'ऑक्सीजन, बिजली और कोल्ड-चेन भंडार में कमी',
    unmitigatedTextEn:
      'Hospital oxygen manifolds, generator fuel, and insulin cold-chain storage silently deplete behind damaged approach roads or grid outages.',
    unmitigatedTextHi:
      'टूटे संपर्क मार्गों और बिजली कटौती के बीच अस्पताल के ऑक्सीजन मैनिफोल्ड, जनरेटर ईंधन और इंसुलिन कोल्ड-चेन धीरे-धीरे घटने लगते हैं।',
    unmitigatedImpactEn: 'Essential utilities run low before receiving facilities are alerted.',
    unmitigatedImpactHi: 'आसपास के अस्पतालों को सूचना मिलने से पहले ही आवश्यक संसाधन कम हो जाते हैं।',
    unmitigatedSignalEn: 'Unseen reserve depletion',
    unmitigatedSignalHi: 'अदृश्य भंडार कमी',
    coordinatedTextEn:
      'CareGraph maps hospital utility statuses, backup power reserves, and verified capacities directly to downstream clinical services.',
    coordinatedTextHi:
      'CareGraph अस्पताल की उपयोगिता स्थिति, बैकअप बिजली भंडार और सत्यापित बेड क्षमता को सीधे क्लिनिकल सेवाओं से जोड़ता है।',
    coordinatedFocusEn: 'Tracks oxygen, generator, and cold-chain dependencies by facility.',
    coordinatedFocusHi: 'प्रत्येक अस्पताल में ऑक्सीजन, जनरेटर और कोल्ड-चेन निर्भरता की निगरानी करता है।',
    coordinatedModule: 'CareGraph',
    coordinatedSignalEn: 'Utility dependency chain',
    coordinatedSignalHi: 'संसाधन निर्भरता श्रृंखला',
    icon: Zap,
  },
  {
    id: 'clinical',
    step: '03',
    categoryEn: 'Clinical Window',
    categoryHi: 'चिकित्सीय समय-सीमा',
    titleEn: 'Dialysis, ICU & Maternal Care Windows Tighten',
    titleHi: 'डायलिसिस, ICU व मातृ देखभाल समय-सीमा का दबाव',
    unmitigatedTextEn:
      'Dialysis schedules, oxygen-dependent wards, and high-risk maternity admissions face treatment interruptions when referrals happen too late.',
    unmitigatedTextHi:
      'देर से रेफरल होने पर डायलिसिस सत्र, ऑक्सीजन-निर्भर वार्ड और उच्च जोखिम वाली प्रसव देखभाल में रुकावट आ सकती है।',
    unmitigatedImpactEn: 'Critical treatment deadlines collide with facility constraints.',
    unmitigatedImpactHi: 'महत्वपूर्ण उपचार समय-सीमाएँ अस्पताल सीमाओं से टकराती हैं।',
    unmitigatedSignalEn: 'Late referral escalation',
    unmitigatedSignalHi: 'विलंबित रेफरल जोखिम',
    coordinatedTextEn:
      'CareClock evaluates clinician-logged due deadlines against hospital reserves and open roads, surfacing rule-based alerts for Hospital Workers.',
    coordinatedTextHi:
      'CareClock चिकित्सकों द्वारा दर्ज उपचार समय-सीमाओं का अस्पताल भंडार और खुली सड़कों के साथ मिलान कर समय से पहले चेतावनी देता है।',
    coordinatedFocusEn: 'Flags tight continuity windows early for clinician-approved transfer.',
    coordinatedFocusHi: 'चिकित्सक-अनुमोदित स्थानांतरण के लिए समय रहते सतर्क करता है।',
    coordinatedModule: 'CareClock',
    coordinatedSignalEn: 'Clinician review alerts',
    coordinatedSignalHi: 'चिकित्सीय समीक्षा अलर्ट',
    icon: Clock,
  },
  {
    id: 'human',
    step: '04',
    categoryEn: 'Human Outcome',
    categoryHi: 'मानवीय सहायता परिणाम',
    titleEn: 'Citizen Requests & Separated Families',
    titleHi: 'नागरिक अनुरोध और बिछड़े परिवार',
    unmitigatedTextEn:
      'Citizens struggle on weak cellular links while separated relatives repeatedly call busy emergency desks seeking unverified updates.',
    unmitigatedTextHi:
      'कमज़ोर नेटवर्क पर नागरिक सहायता भेजने में संघर्ष करते हैं और बिछड़े परिजन व्यस्त हेल्पलाइन पर असत्यापित जानकारी ढूँढते रहते हैं।',
    unmitigatedImpactEn: 'Requests fragment and families lack trustworthy confirmation channels.',
    unmitigatedImpactHi: 'अनुरोध बिखर जाते हैं और परिवारों को भरोसेमंद पुष्टि माध्यम नहीं मिलता।',
    unmitigatedSignalEn: 'Fragmented intake',
    unmitigatedSignalHi: 'बिखरा हुआ अनुरोध प्रवाह',
    coordinatedTextEn:
      'RescueTrack structures 30-second citizen intake with private tracking codes while FamilyLink supports privacy-masked check-ins gated by human review.',
    coordinatedTextHi:
      'RescueTrack निजी ट्रैकिंग कोड के साथ 30-सेकंड सहायता अनुरोध सुनिश्चित करता है, जबकि FamilyLink मानवीय समीक्षा के साथ सुरक्षित मिलान प्रदान करता है।',
    coordinatedFocusEn: 'Coordinates dispatch approvals and human-verified family updates.',
    coordinatedFocusHi: 'डिस्पैच स्वीकृतियों और मानवीय-सत्यापित पारिवारिक सूचनाओं का समन्वय करता है।',
    coordinatedModule: 'RescueTrack · FamilyLink',
    coordinatedSignalEn: 'Verified intake & reunification',
    coordinatedSignalHi: 'सत्यापित अनुरोध व पुनर्मिलन',
    icon: HeartHandshake,
  },
];

export const OperationalSequenceSection: React.FC = () => {
  const prefersReduced = useReducedMotion();
  const { language, tr } = useLanguage();
  const [showCoordinated, setShowCoordinated] = useState(false);
  const [selectedStepId, setSelectedStepId] = useState<string>('corridor');

  return (
    <motion.section
      id="workflow"
      initial={prefersReduced ? false : { opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.1 }}
      transition={{ duration: 0.48, ease: EASE_OUT_EXPO }}
      className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-14 space-y-6"
    >
      {/* Header + Mode Switch */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div className="max-w-2xl space-y-2.5">
          <p className="text-[13px] font-semibold text-[#087E8B] dark:text-[#12A6A0]">
            {tr('Four-Stage Response Workflow', 'चार-चरणीय प्रतिक्रिया कार्यप्रवाह')}
          </p>
          <h2 className="suraksha-section-title font-display text-[#102A43] dark:text-white">
            {tr('How the Platform Works', 'यह प्लेटफ़ॉर्म कैसे काम करता है')}
          </h2>
          <p className="text-[14.5px] leading-[1.6] text-slate-600 dark:text-slate-300">
            {tr(
              'See how hazard disruption cascades across district corridors—and how SURAKSHA connects physical infrastructure, hospital reserves, clinical windows, and verified family check-ins.',
              'देखें कि आपदा बाधा जिले के मार्गों पर कैसे असर डालती है—और SURAKSHA कैसे भौतिक बुनियादी ढांचे, अस्पताल भंडार, उपचार समय-सीमा और परिवार चेक-इन को जोड़ता है।'
            )}
          </p>
        </div>

        <div
          role="tablist"
          aria-label={tr('Compare disruption and coordination modes', 'बाधा और समन्वय मोड की तुलना करें')}
          className="inline-flex rounded-xl p-1 bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E] shadow-xs self-start lg:self-end shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={!showCoordinated}
            onClick={() => setShowCoordinated(false)}
            className={`px-3.5 py-2 rounded-lg text-[13px] font-semibold transition-colors ${
              !showCoordinated
                ? 'bg-[#102A43] text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-[#102A43] dark:hover:text-white'
            }`}
          >
            {tr('Unmitigated Disruption', 'असमन्वित आपदा प्रभाव')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={showCoordinated}
            onClick={() => setShowCoordinated(true)}
            className={`px-3.5 py-2 rounded-lg text-[13px] font-semibold transition-colors ${
              showCoordinated
                ? 'bg-[#087E8B] text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-[#102A43] dark:hover:text-white'
            }`}
          >
            {tr('With SURAKSHA Coordination', 'SURAKSHA समन्वय के साथ')}
          </button>
        </div>
      </div>

      {/* Explanatory Mode Strip */}
      <div
        className={`rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-[13.5px] transition-colors ${
          showCoordinated
            ? 'bg-[#087E8B]/8 border-[#087E8B]/30 text-[#102A43] dark:text-slate-200'
            : 'bg-white dark:bg-[#102A43] border-slate-200 dark:border-[#234B6E] text-slate-600 dark:text-slate-300'
        }`}
      >
        <div className="flex items-center gap-2.5 font-medium">
          {showCoordinated ? (
            <>
              <ShieldCheck className="w-4 h-4 text-[#087E8B] shrink-0" />
              <span>
                {language === 'hi' ? (
                  <>
                    समन्वित कार्यप्रवाह:{' '}
                    <strong className="font-semibold text-[#102A43] dark:text-white">
                      CareGraph, CareClock, RescueTrack और FamilyLink
                    </strong>{' '}
                    चिकित्सीय समय-सीमा समाप्त होने से पहले अस्पताल निर्भरताओं को जोड़ते हैं।
                  </>
                ) : (
                  <>
                    Coordinated workflow:{' '}
                    <strong className="font-semibold text-[#102A43] dark:text-white">
                      CareGraph, CareClock, RescueTrack, and FamilyLink
                    </strong>{' '}
                    connect hospital dependencies before clinical deadlines fail.
                  </>
                )}
              </span>
            </>
          ) : (
            <>
              <AlertTriangle className="w-4 h-4 text-[#C26518] shrink-0" />
              <span>
                {tr(
                  'Disconnected baseline: hazard advisories, utility reserves, and patient continuity schedules remain siloed until failure occurs.',
                  'असमन्वित स्थिति: आपदा चेतावनियाँ, संसाधन भंडार और रोगी देखभाल समय-सारिणी आपस में जुड़े बिना अलग-थलग रहते हैं।'
                )}
              </span>
            </>
          )}
        </div>
        <span className="text-[12.5px] font-medium text-[#087E8B] dark:text-[#12A6A0] flex items-center gap-1.5">
          <GitBranch className="w-3.5 h-3.5" />
          <span>{tr('Four-stage dependency sequence', 'चार-चरणीय निर्भरता क्रम')}</span>
        </span>
      </div>

      {/* Four Equal-Height Cards + Connecting Lines */}
      <div className="relative">
        <div
          aria-hidden="true"
          className={`hidden lg:block absolute top-11 left-[12%] right-[12%] h-[2px] transition-colors ${
            showCoordinated
              ? 'bg-gradient-to-r from-[#087E8B]/35 via-[#087E8B]/60 to-[#26966F]/50'
              : 'bg-slate-200 dark:bg-[#234B6E]'
          }`}
        />

        <div className="relative pl-5 lg:pl-0 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 items-stretch">
          <div
            aria-hidden="true"
            className={`lg:hidden absolute top-6 bottom-6 left-2 w-[2px] transition-colors ${
              showCoordinated ? 'bg-[#087E8B]/45' : 'bg-slate-200 dark:bg-[#234B6E]'
            }`}
          />

          {SEQUENCE_STEPS.map((stage, idx) => {
            const Icon = stage.icon;
            const isSelected = selectedStepId === stage.id;
            return (
              <motion.article
                key={stage.id}
                initial={prefersReduced ? false : { opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.12 }}
                transition={{
                  duration: 0.44,
                  delay: idx * 0.08,
                  ease: EASE_OUT_EXPO,
                }}
                whileHover={prefersReduced ? undefined : { y: -3 }}
                onClick={() => setSelectedStepId(stage.id)}
                className={`relative h-full rounded-xl border bg-white dark:bg-[#102A43] p-5 flex flex-col justify-between space-y-4 transition-all cursor-pointer ${
                  isSelected
                    ? showCoordinated
                      ? 'border-[#087E8B] shadow-md ring-1 ring-[#087E8B]/20'
                      : 'border-[#102A43]/60 dark:border-[#12A6A0]/60 shadow-sm'
                    : showCoordinated
                      ? 'border-[#087E8B]/30 hover:border-[#087E8B] shadow-xs hover:shadow-md'
                      : 'border-slate-200 dark:border-[#234B6E] hover:border-slate-300 shadow-xs hover:shadow-sm'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`lg:hidden absolute -left-[18px] top-6 w-3 h-3 rounded-full border-2 border-[#F4F7FA] dark:border-[#0B1929] ${
                    showCoordinated ? 'bg-[#087E8B]' : 'bg-slate-400'
                  }`}
                />

                <div className="space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div
                        className={`relative z-10 w-10 h-10 rounded-xl flex items-center justify-center border transition-colors ${
                          showCoordinated
                            ? 'bg-[#087E8B]/12 border-[#087E8B]/30 text-[#087E8B] dark:text-[#12A6A0]'
                            : 'bg-[#F4F7FA] dark:bg-[#0D2134] border-slate-200 dark:border-[#234B6E] text-[#173B57] dark:text-slate-300'
                        }`}
                      >
                        <Icon className="w-4.5 h-4.5" />
                      </div>
                      <div>
                        <div className="font-mono text-[12px] font-semibold text-[#087E8B] dark:text-[#12A6A0] tabular-nums">
                          {tr(`Step ${stage.step}`, `चरण ${stage.step}`)}
                        </div>
                        <div className="text-[12.5px] font-medium text-slate-500 dark:text-slate-400">
                          {language === 'hi' ? stage.categoryHi : stage.categoryEn}
                        </div>
                      </div>
                    </div>

                    {idx < SEQUENCE_STEPS.length - 1 && (
                      <ArrowRight
                        aria-hidden="true"
                        className={`hidden lg:block w-4 h-4 shrink-0 ${
                          showCoordinated ? 'text-[#087E8B]' : 'text-slate-300 dark:text-slate-600'
                        }`}
                      />
                    )}
                  </div>

                  <h3 className="suraksha-card-title font-display text-[#102A43] dark:text-white">
                    {language === 'hi' ? stage.titleHi : stage.titleEn}
                  </h3>

                  <AnimatePresence mode="wait">
                    <motion.div
                      key={`${language}-${showCoordinated ? `${stage.id}-coord` : `${stage.id}-raw`}`}
                      initial={prefersReduced ? false : { opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={prefersReduced ? undefined : { opacity: 0, y: -4 }}
                      transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                      className="space-y-2.5"
                    >
                      <p className="text-[14px] leading-[1.6] text-slate-600 dark:text-slate-300">
                        {showCoordinated
                          ? language === 'hi'
                            ? stage.coordinatedTextHi
                            : stage.coordinatedTextEn
                          : language === 'hi'
                            ? stage.unmitigatedTextHi
                            : stage.unmitigatedTextEn}
                      </p>
                      <p
                        className={`text-[13px] leading-[1.5] px-3 py-2 rounded-lg border ${
                          showCoordinated
                            ? 'bg-[#F4F7FA] dark:bg-[#0D2134] border-[#087E8B]/20 text-[#102A43] dark:text-slate-200'
                            : 'bg-[#FFF8F3] dark:bg-[#0D2134] border-[#F28C38]/25 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {showCoordinated
                          ? language === 'hi'
                            ? stage.coordinatedFocusHi
                            : stage.coordinatedFocusEn
                          : language === 'hi'
                            ? stage.unmitigatedImpactHi
                            : stage.unmitigatedImpactEn}
                      </p>
                    </motion.div>
                  </AnimatePresence>
                </div>

                <div
                  className={`pt-3 border-t text-[12.5px] flex items-center justify-between gap-2 ${
                    showCoordinated
                      ? 'border-[#087E8B]/20 text-[#087E8B] dark:text-[#12A6A0]'
                      : 'border-slate-100 dark:border-[#1E3A56] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {showCoordinated ? (
                    <>
                      <span className="font-semibold inline-flex items-center gap-1.5 text-[#1F7D5C] dark:text-[#3FC093]">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>{stage.coordinatedModule}</span>
                      </span>
                      <span className="text-slate-500 dark:text-slate-400 truncate">
                        {language === 'hi' ? stage.coordinatedSignalHi : stage.coordinatedSignalEn}
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="font-semibold text-[#B45309] dark:text-[#FDBA74] inline-flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>{language === 'hi' ? stage.unmitigatedSignalHi : stage.unmitigatedSignalEn}</span>
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">
                        {tr('Disconnected', 'असमन्वित')}
                      </span>
                    </>
                  )}
                </div>
              </motion.article>
            );
          })}
        </div>
      </div>
    </motion.section>
  );
};
