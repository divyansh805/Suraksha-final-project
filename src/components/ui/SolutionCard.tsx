/* From Uiverse.io by Admin12121 - https://uiverse.io/Admin12121/little-catfish-39
   MIT License, Copyright (c) Admin12121 (Admin12121)
*/

import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowRight } from 'lucide-react';
import './solutionCard.css';

interface SolutionCardProps {
  title: string;
  subtitle: string;
  description: string;
  icon: React.ReactNode;
  actionLabel?: string;
  onAction?: () => void;
  delay?: number;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

export const SolutionCard: React.FC<SolutionCardProps> = ({
  title,
  subtitle,
  description,
  icon,
  actionLabel = 'Explore',
  onAction,
  delay = 0,
}) => {
  const prefersReduced = useReducedMotion();

  return (
    <motion.div
      initial={prefersReduced ? false : { opacity: 0, y: 22 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.15 }}
      transition={{ duration: 0.48, delay, ease: EASE_OUT_EXPO }}
      className="h-full"
    >
      <article className="suraksha-solution-card h-full">
        <div className="suraksha-hover-color-bubble" aria-hidden="true" />
        <div className="suraksha-card-inner">
          <div className="space-y-4">
            <div className="suraksha-so-top-icon" aria-hidden="true">
              {icon}
            </div>
            <div className="space-y-1.5">
              <div className="suraksha-solu-kicker">{subtitle}</div>
              <h3 className="suraksha-solu-title font-display">{title}</h3>
            </div>
            <p className="suraksha-solu-description">{description}</p>
          </div>

          {onAction && (
            <button
              type="button"
              onClick={onAction}
              className="suraksha-read-more-btn"
            >
              <span>{actionLabel}</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
            </button>
          )}
        </div>
      </article>
    </motion.div>
  );
};
