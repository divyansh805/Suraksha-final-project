import React, { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { AlertTriangle, Ambulance, Construction, Users } from 'lucide-react';
import type { SituationReportPayload, SupportedLanguage } from '../../types/suraksha';
import { useLanguage } from '../../i18n/LanguageContext';
import { formatLocalizedNumber } from '../../i18n/translations';

function useAnimatedCount(target: number, durationMs = 550): number {
  const prefersReduced = useReducedMotion();
  const [display, setDisplay] = useState(target);

  useEffect(() => {
    if (prefersReduced) {
      setDisplay(target);
      return;
    }
    const startVal = 0;
    const startTime = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const progress = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(startVal + (target - startVal) * eased));
      if (progress < 1) {
        raf = requestAnimationFrame(step);
      }
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, durationMs, prefersReduced]);

  return display;
}

const AnimatedNumber: React.FC<{ value: number; language: SupportedLanguage }> = ({
  value,
  language,
}) => {
  const animated = useAnimatedCount(value);
  return <span className="tabular-nums">{animated.toLocaleString(language === 'hi' ? 'hi-IN' : 'en-IN')}</span>;
};

interface ReportKpiStripProps {
  kpis: SituationReportPayload['kpis'];
  floodRiskLabel: string;
}

export const ReportKpiStrip: React.FC<ReportKpiStripProps> = ({ kpis, floodRiskLabel }) => {
  const prefersReduced = useReducedMotion();
  const { language, tr } = useLanguage();

  const totalRoadDisruptions =
    kpis.roadDisruptions.confirmed + kpis.roadDisruptions.reportedUnverified;
  const activeRescueTotal =
    kpis.rescueProgress.submitted +
    kpis.rescueProgress.assigned +
    kpis.rescueProgress.enRoute +
    kpis.rescueProgress.arrived;
  const pendingFamilyCount = kpis.familyLink.received + kpis.familyLink.awaiting;

  const cards = [
    {
      id: 'roads',
      title: tr('Road Blockages', 'सड़क अवरोध'),
      value: totalRoadDisruptions,
      icon: Construction,
      iconClass: 'text-[#D94B4B] bg-white/85 dark:bg-[#3A161A]/80 shadow-2xs',
      kpiSurface: 'suraksha-kpi-rose',
      metrics: [
        { label: tr('Blocked', 'अवरुद्ध'), val: Math.max(0, kpis.roadDisruptions.confirmed - kpis.roadDisruptions.partial), dot: '#D94B4B' },
        { label: tr('Partial', 'आंशिक'), val: kpis.roadDisruptions.partial, dot: '#F28C38' },
        { label: tr('Unverified', 'असत्यापित'), val: kpis.roadDisruptions.reportedUnverified, dot: '#EAB308' },
        { label: tr('Cleared', 'खुला'), val: kpis.roadDisruptions.cleared, dot: '#64748B' },
      ],
    },
    {
      id: 'rescue',
      title: tr('Rescue Operations', 'बचाव अभियान'),
      value: kpis.rescueProgress.total,
      subTag:
        activeRescueTotal > 0
          ? `${formatLocalizedNumber(activeRescueTotal, language)} ${tr('active', 'सक्रिय')}`
          : tr('All settled', 'सभी पूर्ण'),
      icon: Ambulance,
      iconClass: 'text-[#087E8B] dark:text-[#12A6A0] bg-white/85 dark:bg-[#0D2134]/80 shadow-2xs',
      kpiSurface: 'suraksha-kpi-teal',
      metrics: [
        { label: tr('Assigned', 'असाइन'), val: kpis.rescueProgress.assigned, dot: '#3B6E8C' },
        { label: tr('En Route', 'रास्ते में'), val: kpis.rescueProgress.enRoute + kpis.rescueProgress.arrived, dot: '#087E8B' },
        { label: tr('Done', 'पूर्ण'), val: kpis.rescueProgress.completed, dot: '#26966F' },
      ],
    },
    {
      id: 'family',
      title: tr('FamilyLink', 'फैमिलीलिंक'),
      value: kpis.familyLink.total,
      icon: Users,
      iconClass: 'text-[#26966F] dark:text-[#3FC093] bg-white/85 dark:bg-[#11382A]/80 shadow-2xs',
      kpiSurface: 'suraksha-kpi-mint',
      metrics: [
        { label: tr('Safe', 'सुरक्षित'), val: kpis.familyLink.iAmSafe, dot: '#26966F' },
        { label: tr('Find', 'खोज'), val: kpis.familyLink.findFamily, dot: '#087E8B' },
        { label: tr('Pending', 'लंबित'), val: pendingFamilyCount, dot: '#F28C38' },
        { label: tr('Resolved', 'पूर्ण'), val: kpis.familyLink.resolved, dot: '#64748B' },
      ],
    },
    {
      id: 'hazard',
      title: tr('Hazard Situation', 'आपदा जोखिम स्थिति'),
      value: kpis.activeOfficialHazards.total,
      subTag: floodRiskLabel,
      icon: AlertTriangle,
      iconClass: 'text-[#F28C38] bg-white/85 dark:bg-[#422A12]/80 shadow-2xs',
      kpiSurface: 'suraksha-kpi-amber',
      metrics: [
        { label: tr('Flood/SACHET', 'बाढ़/सचेत'), val: kpis.activeOfficialHazards.sachetMatched, dot: '#F28C38' },
        { label: tr('IMD', 'IMD मौसम'), val: kpis.activeOfficialHazards.imdWarnings, dot: '#087E8B' },
        { label: tr('Quake', 'भूकंप'), val: kpis.activeOfficialHazards.recentEarthquakes, dot: '#D94B4B' },
      ],
    },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
      {cards.map((card, idx) => {
        const Icon = card.icon;
        return (
          <motion.div
            key={card.id}
            initial={prefersReduced ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: idx * 0.04 }}
            className={`rounded-2xl ${card.kpiSurface} suraksha-card-hover px-4 py-3.5`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                {card.title}
              </span>
              <span className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 ${card.iconClass}`}>
                <Icon className="w-3.5 h-3.5" />
              </span>
            </div>

            <div className="mt-1.5 flex items-baseline justify-between gap-2">
              <div className="text-2xl font-bold text-[#102A43] dark:text-white leading-none">
                <AnimatedNumber value={Math.max(0, card.value)} language={language} />
              </div>
              {card.subTag && (
                <span className="text-xs font-semibold text-[#087E8B] dark:text-[#12A6A0] truncate max-w-[140px]">
                  {card.subTag}
                </span>
              )}
            </div>

            <div className="mt-2.5 pt-2 border-t border-[#DCE6EE]/70 dark:border-[#1E3F5E] flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-slate-600 dark:text-slate-300 tabular-nums">
              {card.metrics.map((m) => (
                <span key={m.label} className="inline-flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: m.dot }} />
                  <span>
                    {m.label}:{' '}
                    <strong className="text-[#102A43] dark:text-white">
                      {formatLocalizedNumber(Math.max(0, m.val), language)}
                    </strong>
                  </span>
                </span>
              ))}
            </div>
          </motion.div>
        );
      })}
    </div>
  );
};

