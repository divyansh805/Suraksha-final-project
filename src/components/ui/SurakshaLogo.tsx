import React from 'react';

interface SurakshaLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showText?: boolean;
  showSubtitle?: boolean;
  inverted?: boolean;
}

export const SurakshaLogo: React.FC<SurakshaLogoProps> = ({
  size = 'md',
  showText = true,
  showSubtitle = false,
  inverted = false,
}) => {
  const heightClass = size === 'sm' ? 'h-9' : size === 'lg' ? 'h-12' : 'h-10';

  return (
    <div className="inline-flex items-center gap-2.5 shrink-0">
      <img
        src="/assets/aistudio/logo_for_suraksha_69dc6062.png"
        alt="SURAKSHA emblem"
        className={`${heightClass} w-auto object-contain block shrink-0 select-none ${
          inverted
            ? 'drop-shadow-[0_1px_10px_rgba(255,255,255,0.18)]'
            : 'dark:drop-shadow-[0_1px_10px_rgba(255,255,255,0.16)]'
        }`}
      />
      {showText && (
        <div className="flex flex-col justify-center leading-none">
          <span
            className={`font-display font-bold tracking-[-0.02em] whitespace-nowrap ${
              size === 'sm' ? 'text-[17px]' : size === 'lg' ? 'text-[22px]' : 'text-[19px]'
            } ${inverted ? 'text-white' : 'text-[#102A43] dark:text-white'}`}
          >
            SURAKSHA
          </span>
          {showSubtitle && (
            <span
              className={`text-[11px] font-medium tracking-wide whitespace-nowrap mt-0.5 ${
                inverted ? 'text-white/80' : 'text-[#526D82] dark:text-slate-300'
              }`}
            >
              Care Beyond Crisis
            </span>
          )}
        </div>
      )}
    </div>
  );
};
