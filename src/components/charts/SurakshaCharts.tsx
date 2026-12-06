import React from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3 } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';

export const SURAKSHA_CHART_COLORS = {
  navy: '#102A43',
  teal: '#087E8B',
  brightTeal: '#12A6A0',
  green: '#26966F',
  amber: '#F28C38',
  red: '#D94B4B',
  slate: '#64748B',
  steel: '#3B6E8C',
};

export interface ChartDatum {
  name: string;
  value: number;
  secondary?: number;
  color?: string;
}

export const ChartCard: React.FC<{
  title: string;
  subtitle?: string;
  rightMeta?: string;
  children: React.ReactNode;
  className?: string;
}> = ({ title, subtitle, rightMeta, children, className = '' }) => (
  <section
    className={`rounded-2xl border border-slate-200 dark:border-[#234B6E] bg-white dark:bg-[#102A43] p-5 shadow-xs flex flex-col ${className}`}
  >
    <div className="flex flex-wrap items-start justify-between gap-2 pb-3 mb-3 border-b border-slate-100 dark:border-[#1E3A56]">
      <div className="min-w-0">
        <h3 className="suraksha-card-title font-display text-[#102A43] dark:text-white truncate">{title}</h3>
        {subtitle && (
          <p className="text-[12.5px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">{subtitle}</p>
        )}
      </div>
      {rightMeta && (
        <span className="text-[12px] font-semibold text-[#087E8B] dark:text-[#12A6A0] tabular-nums shrink-0">
          {rightMeta}
        </span>
      )}
    </div>
    <div className="flex-1 min-h-[220px] w-full">{children}</div>
  </section>
);

export const ChartEmptyState: React.FC<{
  message: string;
  detail?: string;
}> = ({ message, detail }) => (
  <div className="h-[220px] w-full rounded-xl border border-dashed border-slate-200 dark:border-[#234B6E] bg-[#F4F7FA]/60 dark:bg-[#0D2134]/60 flex flex-col items-center justify-center text-center px-5">
    <div className="w-9 h-9 rounded-xl bg-white dark:bg-[#102A43] border border-slate-200 dark:border-[#234B6E] flex items-center justify-center text-[#087E8B] mb-2">
      <BarChart3 className="w-4 h-4" />
    </div>
    <div className="text-[13.5px] font-semibold text-[#102A43] dark:text-white">{message}</div>
    {detail && <p className="text-[12px] text-slate-500 dark:text-slate-400 mt-1 max-w-xs">{detail}</p>}
  </div>
);

interface CustomTooltipPayloadItem {
  name?: string;
  value?: number | string;
  color?: string;
}

const SurakshaTooltip: React.FC<{
  active?: boolean;
  payload?: CustomTooltipPayloadItem[];
  label?: string;
  unitSuffix?: string;
}> = ({ active, payload, label, unitSuffix = '' }) => {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-xl border border-slate-200 dark:border-[#234B6E] bg-white dark:bg-[#0D2134] px-3 py-2 shadow-lg text-[12.5px]">
      {label && <div className="font-semibold text-[#102A43] dark:text-white mb-1">{label}</div>}
      <div className="space-y-0.5">
        {payload.map((entry, idx) => (
          <div key={idx} className="flex items-center justify-between gap-4 text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: entry.color || SURAKSHA_CHART_COLORS.teal }}
              />
              <span>{entry.name || 'Count'}</span>
            </span>
            <strong className="font-mono tabular-nums text-[#102A43] dark:text-white">
              {entry.value}
              {unitSuffix}
            </strong>
          </div>
        ))}
      </div>
    </div>
  );
};

export const SurakshaBarChart: React.FC<{
  data: ChartDatum[];
  primaryLabel?: string;
  secondaryLabel?: string;
  horizontal?: boolean;
  defaultColor?: string;
  secondaryColor?: string;
  unitSuffix?: string;
  emptyMessage?: string;
  emptyDetail?: string;
}> = ({
  data,
  primaryLabel,
  secondaryLabel,
  horizontal = false,
  defaultColor = SURAKSHA_CHART_COLORS.teal,
  secondaryColor = SURAKSHA_CHART_COLORS.navy,
  unitSuffix = '',
  emptyMessage,
  emptyDetail,
}) => {
  const { language } = useLanguage();
  const isHi = language === 'hi';
  const resolvedPrimary = primaryLabel ?? (isHi ? 'संख्या' : 'Count');
  const resolvedEmptyMsg = emptyMessage ?? (isHi ? 'अभी कोई डेटा उपलब्ध नहीं है' : 'No data available yet');
  const resolvedEmptyDetail =
    emptyDetail ??
    (isHi
      ? 'सक्रिय भारतीय आपदा क्षेत्र से रिकॉर्ड स्वतः यहाँ दिखाई देंगे।'
      : 'Records from the active Indian incident scope will appear here automatically.');
  const hasNonZero = data.some((d) => d.value > 0 || (d.secondary ?? 0) > 0);
  if (data.length === 0 || !hasNonZero) {
    return <ChartEmptyState message={resolvedEmptyMsg} detail={resolvedEmptyDetail} />;
  }

  if (horizontal) {
    return (
      <div className="w-full h-[230px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ top: 6, right: 18, left: 6, bottom: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.22)" horizontal={false} />
            <XAxis
              type="number"
              allowDecimals={false}
              tick={{ fill: '#64748B', fontSize: 11.5 }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              type="category"
              dataKey="name"
              width={118}
              tick={{ fill: '#475569', fontSize: 11.5 }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip content={<SurakshaTooltip unitSuffix={unitSuffix} />} cursor={{ fill: 'rgba(8, 126, 139, 0.06)' }} />
            <Bar dataKey="value" name={resolvedPrimary} radius={[0, 6, 6, 0]} maxBarSize={24}>
              {data.map((entry, idx) => (
                <Cell key={idx} fill={entry.color || defaultColor} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  return (
    <div className="w-full h-[230px]">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.22)" vertical={false} />
          <XAxis
            dataKey="name"
            tick={{ fill: '#64748B', fontSize: 12 }}
            axisLine={false}
            tickLine={false}
            interval={0}
            tickFormatter={(v: string) => (v.length > 14 ? `${v.slice(0, 12)}…` : v)}
          />
          <YAxis
            allowDecimals={false}
            tick={{ fill: '#64748B', fontSize: 12 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip content={<SurakshaTooltip unitSuffix={unitSuffix} />} cursor={{ fill: 'rgba(8, 126, 139, 0.06)' }} />
          {secondaryLabel && <Legend wrapperStyle={{ fontSize: 12 }} />}
          <Bar dataKey="value" name={resolvedPrimary} radius={[6, 6, 0, 0]} maxBarSize={34}>
            {data.map((entry, idx) => (
              <Cell key={idx} fill={entry.color || defaultColor} />
            ))}
          </Bar>
          {secondaryLabel && (
            <Bar dataKey="secondary" name={secondaryLabel} fill={secondaryColor} radius={[6, 6, 0, 0]} maxBarSize={34} />
          )}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};

export const SurakshaDonutChart: React.FC<{
  data: ChartDatum[];
  centerLabel?: string;
  emptyMessage?: string;
  emptyDetail?: string;
}> = ({
  data,
  centerLabel,
  emptyMessage,
  emptyDetail,
}) => {
  const { language } = useLanguage();
  const isHi = language === 'hi';
  const resolvedCenter = centerLabel ?? (isHi ? 'कुल' : 'Total');
  const resolvedEmptyMsg = emptyMessage ?? (isHi ? 'विवरण के लिए कोई रिकॉर्ड नहीं' : 'No records to break down');
  const resolvedEmptyDetail =
    emptyDetail ??
    (isHi
      ? 'रिकॉर्ड दर्ज होने पर स्थिति विवरण स्वतः अपडेट होता है।'
      : 'Status distribution updates live as operational records are logged.');
  const nonZero = data.filter((d) => d.value > 0);
  const total = nonZero.reduce((sum, d) => sum + d.value, 0);

  if (total === 0) {
    return <ChartEmptyState message={resolvedEmptyMsg} detail={resolvedEmptyDetail} />;
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center min-h-[230px]">
      <div className="sm:col-span-6 h-[210px] relative">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={nonZero}
              dataKey="value"
              nameKey="name"
              cx="50%"
              cy="50%"
              innerRadius={52}
              outerRadius={78}
              paddingAngle={2}
              stroke="none"
            >
              {nonZero.map((entry, idx) => (
                <Cell key={idx} fill={entry.color || SURAKSHA_CHART_COLORS.teal} />
              ))}
            </Pie>
            <Tooltip content={<SurakshaTooltip />} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-display text-[22px] font-bold tabular-nums text-[#102A43] dark:text-white leading-none">
            {total}
          </span>
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-1">{resolvedCenter}</span>
        </div>
      </div>

      <div className="sm:col-span-6 space-y-2 pr-1">
        {data.map((d) => {
          const pct = total > 0 ? Math.round((d.value / total) * 100) : 0;
          return (
            <div key={d.name} className="flex items-center justify-between gap-2 text-[12.5px]">
              <span className="inline-flex items-center gap-2 min-w-0 text-slate-700 dark:text-slate-200">
                <span
                  className="w-2.5 h-2.5 rounded-sm shrink-0"
                  style={{ backgroundColor: d.color || SURAKSHA_CHART_COLORS.teal }}
                />
                <span className="truncate">{d.name}</span>
              </span>
              <span className="font-mono font-semibold tabular-nums text-[#102A43] dark:text-white shrink-0">
                {d.value} <span className="text-slate-400 font-normal">({pct}%)</span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const SurakshaAreaChart: React.FC<{
  data: ChartDatum[];
  primaryLabel?: string;
  secondaryLabel?: string;
  primaryColor?: string;
  secondaryColor?: string;
  emptyMessage?: string;
  emptyDetail?: string;
}> = ({
  data,
  primaryLabel,
  secondaryLabel,
  primaryColor = SURAKSHA_CHART_COLORS.teal,
  secondaryColor = SURAKSHA_CHART_COLORS.green,
  emptyMessage,
  emptyDetail,
}) => {
  const { language } = useLanguage();
  const isHi = language === 'hi';
  const resolvedPrimary = primaryLabel ?? (isHi ? 'दर्ज' : 'Submitted');
  const resolvedEmptyMsg = emptyMessage ?? (isHi ? 'अभी कोई दिनांकित गतिविधि दर्ज नहीं' : 'No dated activity recorded yet');
  const resolvedEmptyDetail =
    emptyDetail ??
    (isHi
      ? 'समय के साथ गतिविधि डेटाबेस रिकॉर्ड से स्वतः भरती है।'
      : 'Activity over time populates from timestamped database records.');
  const hasNonZero = data.some((d) => d.value > 0 || (d.secondary ?? 0) > 0);
  if (data.length === 0 || !hasNonZero) {
    return <ChartEmptyState message={resolvedEmptyMsg} detail={resolvedEmptyDetail} />;
  }

  return (
    <div className="w-full h-[230px]">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 14, left: -12, bottom: 4 }}>
          <defs>
            <linearGradient id="surakshaTealFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={primaryColor} stopOpacity={0.28} />
              <stop offset="95%" stopColor={primaryColor} stopOpacity={0.02} />
            </linearGradient>
            <linearGradient id="surakshaGreenFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={secondaryColor} stopOpacity={0.22} />
              <stop offset="95%" stopColor={secondaryColor} stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.22)" vertical={false} />
          <XAxis
            dataKey="name"
            tick={{ fill: '#64748B', fontSize: 12 }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            allowDecimals={false}
            tick={{ fill: '#64748B', fontSize: 12 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip content={<SurakshaTooltip />} />
          {secondaryLabel && <Legend wrapperStyle={{ fontSize: 12 }} />}
          <Area
            type="monotone"
            dataKey="value"
            name={resolvedPrimary}
            stroke={primaryColor}
            strokeWidth={2.2}
            fill="url(#surakshaTealFill)"
            activeDot={{ r: 4 }}
          />
          {secondaryLabel && (
            <Area
              type="monotone"
              dataKey="secondary"
              name={secondaryLabel}
              stroke={secondaryColor}
              strokeWidth={2}
              fill="url(#surakshaGreenFill)"
              activeDot={{ r: 4 }}
            />
          )}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
};
