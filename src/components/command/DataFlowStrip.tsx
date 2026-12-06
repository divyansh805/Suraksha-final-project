import React from 'react';
import { ArrowRight, CheckCircle2, Circle } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';

export type WorkflowStageTarget =
  | 'command_alerts'
  | 'caregraph'
  | 'careclock'
  | 'rescuetrack'
  | 'familylink'
  | 'reports';

export interface DataFlowStageItem {
  id: string;
  label: string;
  status: 'completed' | 'active' | 'pending';
  target: WorkflowStageTarget;
}

interface DataFlowStripProps {
  stages: DataFlowStageItem[];
  onSelectStage: (target: WorkflowStageTarget) => void;
}

export const DataFlowStrip: React.FC<DataFlowStripProps> = ({ stages, onSelectStage }) => {
  const { language } = useLanguage();

  return (
    <div className="rounded-xl border border-slate-200 dark:border-[#234B6E] bg-white dark:bg-[#102A43] px-3.5 py-2.5 overflow-x-auto">
      <div className="flex items-center gap-1.5 min-w-max">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mr-1.5 shrink-0">
          {language === 'hi' ? 'समन्वय प्रवाह:' : 'Coordination Flow:'}
        </span>
        {stages.map((st, idx) => {
          const clickable = st.status === 'completed' || st.status === 'active';
          return (
            <React.Fragment key={st.id}>
              <button
                type="button"
                disabled={!clickable}
                onClick={() => clickable && onSelectStage(st.target)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  st.status === 'completed'
                    ? 'bg-[#26966F]/12 text-[#26966F] border border-[#26966F]/30 hover:bg-[#26966F]/20'
                    : st.status === 'active'
                      ? 'bg-[#087E8B] text-white shadow-xs hover:bg-[#066974]'
                      : 'bg-[#F4F7FA] dark:bg-[#0D2134] text-slate-400 border border-slate-200 dark:border-[#234B6E] cursor-default'
                }`}
              >
                {st.status === 'completed' ? (
                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                ) : (
                  <Circle className={`w-2.5 h-2.5 shrink-0 ${st.status === 'active' ? 'fill-white' : ''}`} />
                )}
                <span>{st.label}</span>
              </button>
              {idx < stages.length - 1 && (
                <ArrowRight className="w-3 h-3 text-slate-300 dark:text-slate-600 shrink-0" />
              )}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
};
