import React, { useEffect, useRef, useState } from 'react';
import {
  motion,
  useInView,
  useReducedMotion,
  useScroll,
  useSpring,
} from 'motion/react';

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

interface TextEffectProps {
  text: string;
  as?: 'h1' | 'h2' | 'h3' | 'p' | 'span';
  per?: 'word' | 'char';
  delay?: number;
  className?: string;
}

export const TextEffect: React.FC<TextEffectProps> = ({
  text,
  as = 'h1',
  per = 'word',
  delay = 0,
  className = '',
}) => {
  const prefersReduced = useReducedMotion();
  const units = per === 'char' ? Array.from(text) : text.split(' ');
  const Tag = motion[as];

  if (prefersReduced) {
    const StaticTag = as;
    return <StaticTag className={className}>{text}</StaticTag>;
  }

  return (
    <Tag
      className={className}
      initial="hidden"
      animate="visible"
      variants={{
        hidden: {},
        visible: {
          transition: {
            staggerChildren: per === 'char' ? 0.018 : 0.055,
            delayChildren: delay,
          },
        },
      }}
    >
      {units.map((unit, idx) => (
        <motion.span
          key={`${unit}-${idx}`}
          className="inline-block"
          variants={{
            hidden: { opacity: 0, y: 12, filter: 'blur(4px)' },
            visible: {
              opacity: 1,
              y: 0,
              filter: 'blur(0px)',
              transition: { duration: 0.45, ease: EASE_OUT_EXPO },
            },
          }}
        >
          {unit}
          {per === 'word' && idx < units.length - 1 ? '\u00A0' : ''}
        </motion.span>
      ))}
    </Tag>
  );
};

export const ScrollProgressBar: React.FC = () => {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 180,
    damping: 30,
    restDelta: 0.001,
  });

  return (
    <motion.div
      aria-hidden="true"
      className="fixed top-0 left-0 right-0 h-[3px] origin-left z-50 bg-gradient-to-r from-[#087E8B] via-[#12A6A0] to-[#F28C38] pointer-events-none"
      style={{ scaleX }}
    />
  );
};

interface RevealSectionProps {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  id?: string;
}

export const RevealSection: React.FC<RevealSectionProps> = ({
  children,
  className = '',
  delay = 0,
  id,
}) => {
  const prefersReduced = useReducedMotion();

  if (prefersReduced) {
    return (
      <section id={id} className={className}>
        {children}
      </section>
    );
  }

  return (
    <motion.section
      id={id}
      className={className}
      initial={{ opacity: 0, y: 22 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.14 }}
      transition={{ duration: 0.52, delay, ease: EASE_OUT_EXPO }}
    >
      {children}
    </motion.section>
  );
};

interface CountUpMetricProps {
  value: number;
  suffix?: string;
  prefix?: string;
  decimals?: number;
  durationMs?: number;
  className?: string;
}

export const CountUpMetric: React.FC<CountUpMetricProps> = ({
  value,
  suffix = '',
  prefix = '',
  decimals = 0,
  durationMs = 1100,
  className = '',
}) => {
  const ref = useRef<HTMLSpanElement | null>(null);
  const inView = useInView(ref, { once: true, amount: 0.4 });
  const prefersReduced = useReducedMotion();
  const [displayValue, setDisplayValue] = useState<number>(prefersReduced ? value : 0);

  useEffect(() => {
    if (prefersReduced) {
      setDisplayValue(value);
      return;
    }
    if (!inView) return;

    let rafId = 0;
    const startTime = performance.now();

    const step = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / durationMs, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayValue(value * eased);
      if (progress < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        setDisplayValue(value);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [inView, value, durationMs, prefersReduced]);

  return (
    <span ref={ref} className={`tabular-nums ${className}`}>
      {prefix}
      {displayValue.toFixed(decimals)}
      {suffix}
    </span>
  );
};

interface FlipCapabilityCardProps {
  front: React.ReactNode;
  back: React.ReactNode;
  className?: string;
}

export const FlipCapabilityCard: React.FC<FlipCapabilityCardProps> = ({
  front,
  back,
  className = '',
}) => {
  const [flipped, setFlipped] = useState(false);
  const prefersReduced = useReducedMotion();

  return (
    <div
      className={`relative [perspective:1200px] ${className}`}
      style={{ minHeight: '272px' }}
    >
      <motion.div
        className="relative w-full h-full [transform-style:preserve-3d] cursor-pointer"
        animate={{ rotateY: flipped ? 180 : 0 }}
        transition={{ duration: prefersReduced ? 0.05 : 0.48, ease: EASE_OUT_EXPO }}
        onClick={() => setFlipped((prev) => !prev)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setFlipped((prev) => !prev);
          }
        }}
        role="button"
        tabIndex={0}
        aria-pressed={flipped}
        aria-label={flipped ? 'Show module summary' : 'Flip card to inspect operational inputs and outputs'}
      >
        <div
          className={`w-full h-full [backface-visibility:hidden] ${
            flipped ? 'pointer-events-none' : ''
          }`}
        >
          {front}
        </div>
        <div
          className={`absolute inset-0 w-full h-full [backface-visibility:hidden] [transform:rotateY(180deg)] ${
            flipped ? '' : 'pointer-events-none'
          }`}
        >
          {back}
        </div>
      </motion.div>
    </div>
  );
};

export interface DockItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  active?: boolean;
  onClick: () => void;
}

export const FloatingDock: React.FC<{ items: DockItem[]; className?: string }> = ({
  items,
  className = '',
}) => {
  const prefersReduced = useReducedMotion();

  return (
    <nav
      aria-label="Quick module dock"
      className={`inline-flex items-center gap-1.5 px-2.5 py-2 rounded-2xl bg-white/90 dark:bg-[#102A43]/95 backdrop-blur-md border border-slate-200/90 dark:border-[#234B6E] shadow-lg ${className}`}
    >
      {items.map((item) => (
        <motion.button
          key={item.id}
          type="button"
          onClick={item.onClick}
          whileHover={prefersReduced ? undefined : { y: -3, scale: 1.04 }}
          whileTap={prefersReduced ? undefined : { scale: 0.96 }}
          transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
          className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087E8B] ${
            item.active
              ? 'bg-[#102A43] text-white dark:bg-[#12A6A0] dark:text-[#0B1929]'
              : 'text-[#173B57] hover:bg-[#E7F0F4] dark:text-slate-200 dark:hover:bg-[#173B57]'
          }`}
        >
          {item.icon}
          <span>{item.label}</span>
        </motion.button>
      ))}
    </nav>
  );
};
