import React, { useMemo, useState } from 'react';
import {
  Cloud,
  CloudRain,
  Droplets,
  MapPin,
  RefreshCw,
  Sun,
  Wind,
} from 'lucide-react';
import type { IncidentContext, WeatherForecastPayload } from '../../../types/suraksha';
import { formatRelativeAge } from '../../ui/EvidenceBadge';
import { useLanguage } from '../../../i18n/LanguageContext';

type ForecastHorizonDays = 1 | 3 | 5 | 7 | 10;

interface CitizenWeatherCardProps {
  incident: IncidentContext;
  weather: WeatherForecastPayload | null;
  weatherLoading: boolean;
  weatherError: string | null;
  onRetryWeather: () => void;
}

const WeatherHeroGraphic: React.FC<{ isRain: boolean }> = ({ isRain }) => (
  <div
    aria-hidden="true"
    className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#E7F0F4] to-[#F4F7FA] dark:from-[#0D2134] dark:to-[#173B57] border border-[#DCE6EE] dark:border-[#234B6E] flex items-center justify-center shrink-0 relative"
  >
    <div className="relative w-11 h-11 flex items-center justify-center">
      <Sun className="w-7 h-7 text-[#F28C38] absolute -top-0.5 -right-0.5" />
      {isRain ? (
        <CloudRain className="w-8 h-8 text-[#087E8B] dark:text-[#12A6A0] relative z-10 translate-y-1 -translate-x-0.5" />
      ) : (
        <Cloud className="w-8 h-8 text-white fill-white drop-shadow-xs stroke-[#087E8B] stroke-[1.75] relative z-10 translate-y-1.5 -translate-x-1" />
      )}
    </div>
  </div>
);

export const CitizenWeatherCard: React.FC<CitizenWeatherCardProps> = ({
  incident,
  weather,
  weatherLoading,
  weatherError,
  onRetryWeather,
}) => {
  const { language, isHi, tr } = useLanguage();
  const [forecastDays, setForecastDays] = useState<ForecastHorizonDays>(5);

  const supports10Days = (weather?.daily.length ?? 0) >= 8;

  const visibleDaily = useMemo(() => {
    if (!weather?.daily) return [];
    const cap = Math.min(forecastDays, weather.daily.length);
    return weather.daily.slice(0, cap);
  }, [weather?.daily, forecastDays]);

  const isRainNow = (weather?.current?.precipitationMm ?? 0) > 0.2;

  return (
    <section
      aria-label={tr('Local Weather Outlook', 'स्थानीय मौसम पूर्वानुमान')}
      className="h-full suraksha-card bg-gradient-to-br from-[#F7FBFF] via-white to-[#E3F2FD]/85 dark:from-[#102A43] dark:via-[#102A43] dark:to-[#0D2134] p-4 sm:p-5 flex flex-col justify-between gap-4"
    >
      {/* Top Row: Graphic + Title + Location + Forecast Selector */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <WeatherHeroGraphic isRain={isRainNow} />
          <div className="min-w-0">
            <h2 className="text-base font-bold text-[#102A43] dark:text-white leading-tight">
              {tr('Weather Outlook', 'मौसम पूर्वानुमान')}
            </h2>
            <div className="flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 mt-0.5 truncate">
              <MapPin className="w-3 h-3 text-[#0B8793] shrink-0" />
              <span className="truncate">
                {incident.districtName}, {incident.stateName}
              </span>
            </div>
            {weather?.retrievedAt && (
              <div className="text-xs text-slate-400 dark:text-slate-400 tabular-nums mt-0.5">
                {tr('Updated', 'अपडेट')} {formatRelativeAge(weather.retrievedAt, language)}
              </div>
            )}
          </div>
        </div>

        <select
          id="citizen-weather-horizon"
          aria-label={tr('Weather forecast duration', 'मौसम पूर्वानुमान अवधि')}
          value={forecastDays}
          onChange={(e) => setForecastDays(Number(e.target.value) as ForecastHorizonDays)}
          className="h-8 px-2.5 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-xs font-semibold text-[#102A43] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0B8793] shrink-0 cursor-pointer"
        >
          <option value={1}>{tr('Today', 'आज')}</option>
          <option value={3}>{tr('Next 3 Days', 'अगले 3 दिन')}</option>
          <option value={5}>{tr('Next 5 Days', 'अगले 5 दिन')}</option>
          <option value={7}>{tr('Next 7 Days', 'अगले 7 दिन')}</option>
          {supports10Days && <option value={10}>{tr('Next 10 Days', 'अगले 10 दिन')}</option>}
        </select>
      </div>

      {/* Main Temperature + Humidity / Wind */}
      {weatherLoading && !weather ? (
        <div className="space-y-3">
          <div className="h-14 rounded-xl bg-[#E7F0F4]/60 dark:bg-[#0D2134] animate-pulse" />
          <div className="grid grid-cols-5 gap-2">
            {[1, 2, 3, 4, 5].map((n) => (
              <div key={n} className="h-14 rounded-xl bg-[#E7F0F4]/60 dark:bg-[#0D2134] animate-pulse" />
            ))}
          </div>
        </div>
      ) : weatherError || !weather?.current ? (
        <div className="rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F4F7FA] dark:bg-[#0D2134] p-3.5 flex items-center justify-between gap-3">
          <p className="text-xs text-slate-600 dark:text-slate-300">
            {weatherError || tr('Local weather forecast is temporarily unavailable.', 'स्थानीय मौसम पूर्वानुमान अस्थायी रूप से अनुपलब्ध है।')}
          </p>
          <button
            type="button"
            onClick={onRetryWeather}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg suraksha-gradient-pill text-xs font-semibold shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{tr('Retry', 'पुनः प्रयास करें')}</span>
          </button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-3xl sm:text-[34px] font-bold text-[#102A43] dark:text-white tabular-nums leading-none">
                {weather.current.temperatureC !== null
                  ? `${Math.round(weather.current.temperatureC)}°C`
                  : '—'}
              </div>
              <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 mt-1">
                {weather.current.weatherSummary}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 flex-1 min-w-[200px] max-w-[260px]">
              <div className="rounded-xl bg-[#E7F0F4]/70 dark:bg-[#0D2134] border border-[#DCE6EE]/80 dark:border-[#234B6E] px-3 py-2">
                <div className="flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <Droplets className="w-3.5 h-3.5 text-[#087E8B]" />
                  <span>{tr('Humidity', 'नमी')}</span>
                </div>
                <div className="text-sm font-bold text-[#102A43] dark:text-white tabular-nums mt-0.5">
                  {weather.current.relativeHumidityPct ?? '—'}%
                </div>
              </div>

              <div className="rounded-xl bg-[#E7F0F4]/70 dark:bg-[#0D2134] border border-[#DCE6EE]/80 dark:border-[#234B6E] px-3 py-2">
                <div className="flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <Wind className="w-3.5 h-3.5 text-[#087E8B]" />
                  <span>{tr('Wind', 'हवा')}</span>
                </div>
                <div className="text-sm font-bold text-[#102A43] dark:text-white tabular-nums mt-0.5">
                  {weather.current.windSpeedKmh ?? '—'}{' '}
                  <span className="text-xs font-medium text-slate-500">{tr('km/h', 'किमी/घंटा')}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Horizontal Daily Forecast Strip */}
          {visibleDaily.length > 0 && (
            <div className="pt-3 border-t border-[#DCE6EE]/80 dark:border-[#234B6E] overflow-x-auto">
              <div
                className={`gap-2 ${
                  visibleDaily.length <= 5 ? 'grid' : 'flex min-w-max'
                }`}
                style={
                  visibleDaily.length <= 5
                    ? { gridTemplateColumns: `repeat(${visibleDaily.length}, minmax(0, 1fr))` }
                    : undefined
                }
              >
                {visibleDaily.map((d) => {
                  const rainy =
                    (d.precipitationProbabilityMaxPct ?? 0) >= 40 ||
                    /rain|drizzle|shower|storm/i.test(d.weatherSummary);
                  return (
                    <div
                      key={d.date}
                      className={`${
                        visibleDaily.length > 5 ? 'w-[84px] shrink-0' : ''
                      } rounded-xl bg-white/80 dark:bg-[#0D2134] border border-[#DCE6EE]/70 dark:border-[#234B6E] px-2 py-2 text-center space-y-1`}
                    >
                      <div className="text-xs font-semibold text-[#102A43] dark:text-slate-200 tabular-nums">
                        {new Date(`${d.date}T00:00:00`).toLocaleDateString(isHi ? 'hi-IN' : 'en-IN', {
                          weekday: 'short',
                        })}
                      </div>
                      <div className="flex justify-center">
                        {rainy ? (
                          <CloudRain className="w-4 h-4 text-[#087E8B] dark:text-[#12A6A0]" />
                        ) : (
                          <Sun className="w-4 h-4 text-[#F28C38]" />
                        )}
                      </div>
                      <div className="text-xs font-bold text-[#102A43] dark:text-white tabular-nums whitespace-nowrap">
                        {d.tempMinC !== null ? `${Math.round(d.tempMinC)}°` : '—'}/
                        {d.tempMaxC !== null ? `${Math.round(d.tempMaxC)}°` : '—'}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
};
