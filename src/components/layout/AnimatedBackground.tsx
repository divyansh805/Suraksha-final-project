import React from 'react';
import { useReducedMotion } from 'motion/react';

export const AnimatedBackground: React.FC = () => {
  const prefersReduced = useReducedMotion();

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
    >
      {/* Master Design Reference pale sky-blue misty gradient canvas */}
      <div className="absolute inset-0 bg-gradient-to-br from-[#E2EFF9] via-[#F2F7FC] to-[#E6F2F6] dark:from-[#0B1929] dark:via-[#0D2034] dark:to-[#0A1726] transition-colors duration-300" />

      {/* Subtle top atmospheric mountain ridge band echoing Master Design Reference */}
      <svg
        viewBox="0 0 1440 240"
        preserveAspectRatio="none"
        className="absolute top-0 left-0 w-full h-56 opacity-[0.07] dark:opacity-[0.09] text-[#087E8B]"
        fill="currentColor"
      >
        <path d="M0,190 L140,120 L270,155 L440,68 L610,140 L790,52 L960,130 L1140,74 L1300,135 L1440,86 L1440,0 L0,0 Z" />
      </svg>

      {/* Subtle top-right teal wash */}
      <div
        className={`absolute -top-36 -right-24 w-[520px] h-[520px] rounded-full opacity-[0.09] dark:opacity-[0.14] blur-3xl ${
          prefersReduced ? '' : 'suraksha-bg-drift-a'
        }`}
        style={{
          background:
            'radial-gradient(circle at 40% 40%, #12A6A0 0%, #087E8B 45%, transparent 75%)',
        }}
      />

      {/* Subtle bottom-left navy/teal wash */}
      <div
        className={`absolute -bottom-44 left-12 w-[560px] h-[560px] rounded-full opacity-[0.06] dark:opacity-[0.11] blur-3xl ${
          prefersReduced ? '' : 'suraksha-bg-drift-b'
        }`}
        style={{
          background:
            'radial-gradient(circle at 60% 60%, #102A43 0%, #087E8B 50%, transparent 78%)',
        }}
      />

      {/* Ultra-minimal coordinate dot texture (non-intrusive) */}
      <div
        className="absolute inset-0 opacity-[0.2] dark:opacity-[0.1]"
        style={{
          backgroundImage:
            'radial-gradient(circle, rgba(16, 42, 67, 0.14) 1px, transparent 1px)',
          backgroundSize: '28px 28px',
        }}
      />
    </div>
  );
};
