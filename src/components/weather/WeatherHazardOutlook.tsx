import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSun,
  Compass,
  Droplets,
  ExternalLink,
  MapPin,
  Minimize2,
  Maximize2,
  RefreshCw,
  Snowflake,
  Sun,
  Sunrise,
  Sunset,
  Wind,
} from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import { fetchWeatherForecast } from '../../services/surakshaApi';
import type { IncidentContext, SupportedLanguage, WeatherForecastPayload } from '../../types/suraksha';

interface WeatherHazardOutlookProps {
  activeIncident: IncidentContext | null;
  compact?: boolean;
}

interface PresetWeatherPlace {
  id: string;
  label: string;
  district: string;
  lat: number;
  lng: number;
}

const INDIA_WEATHER_PRESETS: PresetWeatherPlace[] = [
  { id: 'delhi', label: 'New Delhi', district: 'New Delhi, Delhi', lat: 28.6139, lng: 77.209 },
  { id: 'chamoli', label: 'Chamoli / Joshimath', district: 'Chamoli, Uttarakhand', lat: 30.409, lng: 79.321 },
  { id: 'dehradun', label: 'Dehradun', district: 'Dehradun, Uttarakhand', lat: 30.3165, lng: 78.0322 },
  { id: 'puri', label: 'Puri', district: 'Puri, Odisha', lat: 19.8135, lng: 85.8312 },
  { id: 'bhubaneswar', label: 'Bhubaneswar', district: 'Khordha, Odisha', lat: 20.2961, lng: 85.8245 },
  { id: 'srinagar', label: 'Srinagar', district: 'Srinagar, Jammu & Kashmir', lat: 34.0837, lng: 74.7973 },
  { id: 'shimla', label: 'Shimla', district: 'Shimla, Himachal Pradesh', lat: 31.1048, lng: 77.1734 },
  { id: 'guwahati', label: 'Guwahati', district: 'Kamrup Metropolitan, Assam', lat: 26.1445, lng: 91.7362 },
  { id: 'mumbai', label: 'Mumbai', district: 'Mumbai City, Maharashtra', lat: 19.076, lng: 72.8777 },
  { id: 'chennai', label: 'Chennai', district: 'Chennai, Tamil Nadu', lat: 13.0827, lng: 80.2707 },
];

function renderWeatherIcon(code: number | null | undefined, className = 'w-6 h-6') {
  if (code === null || code === undefined) return <Sun className={`${className} text-amber-500`} />;
  if (code === 0 || code === 1) return <Sun className={`${className} text-amber-500`} />;
  if (code === 2) return <CloudSun className={`${className} text-amber-500`} />;
  if (code === 3) return <Cloud className={`${className} text-slate-400`} />;
  if (code === 45 || code === 48) return <CloudFog className={`${className} text-slate-400`} />;
  if (code >= 51 && code <= 57) return <CloudDrizzle className={`${className} text-sky-500`} />;
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) {
    return <CloudRain className={`${className} text-sky-600 dark:text-sky-400`} />;
  }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    return <Snowflake className={`${className} text-cyan-500`} />;
  }
  if (code >= 95) return <CloudLightning className={`${className} text-amber-600`} />;
  return <CloudSun className={`${className} text-amber-500`} />;
}

function formatDayShort(dateStr: string, index: number, lang: SupportedLanguage = 'en'): string {
  if (index === 0) return lang === 'hi' ? 'आज' : 'Today';
  const dt = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(dt.getTime())) return dateStr;
  return dt.toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
}

function formatTimeOnly(isoStr: string | null, lang: SupportedLanguage = 'en'): string {
  if (!isoStr) return '—';
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return isoStr.slice(11, 16) || '—';
  return dt.toLocaleTimeString(lang === 'hi' ? 'hi-IN' : 'en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
}

function formatHourShort(isoStr: string, lang: SupportedLanguage = 'en'): string {
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return isoStr.slice(11, 16) || '—';
  return dt.toLocaleTimeString(lang === 'hi' ? 'hi-IN' : 'en-IN', { hour: 'numeric', hour12: true });
}

function formatLocalDateTime(timezone = 'Asia/Kolkata', lang: SupportedLanguage = 'en'): string {
  const locale = lang === 'hi' ? 'hi-IN' : 'en-IN';
  try {
    return new Intl.DateTimeFormat(locale, {
      timeZone: timezone || 'Asia/Kolkata',
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(new Date());
  } catch {
    return new Date().toLocaleString(locale);
  }
}

export const WeatherHazardOutlook: React.FC<WeatherHazardOutlookProps> = ({
  activeIncident,
  compact = false,
}) => {
  const { language } = useLanguage();
  const isHi = language === 'hi';
  const [manualChoice, setManualChoice] = useState<{
    lat: number;
    lng: number;
    label: string;
    districtLine: string;
    presetId: string;
  } | null>(null);
  const [forecastDays, setForecastDays] = useState<5 | 10>(5);
  const [showHourly, setShowHourly] = useState(false);
  const [weather, setWeather] = useState<WeatherForecastPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [geoStatus, setGeoStatus] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [clockLabel, setClockLabel] = useState(() => formatLocalDateTime('Asia/Kolkata', language));

  const effectiveTarget = useMemo(() => {
    if (manualChoice) return manualChoice;
    if (activeIncident) {
      return {
        lat: activeIncident.lat,
        lng: activeIncident.lng,
        label: activeIncident.districtName || activeIncident.locationName,
        districtLine: `${activeIncident.districtName}, ${activeIncident.stateName}`,
        presetId: 'incident',
      };
    }
    const delhi = INDIA_WEATHER_PRESETS[0];
    return {
      lat: delhi.lat,
      lng: delhi.lng,
      label: delhi.label,
      districtLine: delhi.district,
      presetId: delhi.id,
    };
  }, [manualChoice, activeIncident]);

  useEffect(() => {
    setManualChoice(null);
    setGeoStatus(null);
  }, [activeIncident?.id]);

  useEffect(() => {
    const tz = weather?.timezone || 'Asia/Kolkata';
    setClockLabel(formatLocalDateTime(tz, language));
    const timer = window.setInterval(() => setClockLabel(formatLocalDateTime(tz, language)), 60_000);
    return () => window.clearInterval(timer);
  }, [weather?.timezone, language]);

  const loadWeather = async (target: { lat: number; lng: number; label: string }) => {
    setLoading(true);
    try {
      const payload = await fetchWeatherForecast({
        lat: target.lat,
        lng: target.lng,
        locationName: target.label,
      });
      setWeather(payload);
    } catch (err) {
      setWeather({
        connected: false,
        error:
          err instanceof Error
            ? err.message
            : isHi
              ? 'अभी मौसम पूर्वानुमान प्राप्त नहीं हो सका।'
              : 'Unable to retrieve weather forecast right now.',
        source: 'Open-Meteo',
        attribution: 'Weather data by Open-Meteo',
        attributionUrl: 'https://open-meteo.com/',
        disclaimer: isHi
          ? 'यह केवल मौसम पूर्वानुमान है — आधिकारिक सरकारी आपदा चेतावनी नहीं।'
          : 'Weather forecast only — not an official government disaster warning.',
        locationLabel: target.label,
        latitude: target.lat,
        longitude: target.lng,
        timezone: 'Asia/Kolkata',
        retrievedAt: new Date().toISOString(),
        current: null,
        daily: [],
        hourly: [],
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadWeather(effectiveTarget);
  }, [effectiveTarget.lat, effectiveTarget.lng, effectiveTarget.label]);

  const handleUseDeviceGps = () => {
    if (!navigator.geolocation) {
      setGeoStatus(isHi ? 'इस ब्राउज़र में लोकेशन उपलब्ध नहीं है।' : 'Location unavailable on this browser.');
      return;
    }
    setGeoStatus(isHi ? 'स्थान खोजा जा रहा है…' : 'Locating…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Math.round(pos.coords.latitude * 1000) / 1000;
        const lng = Math.round(pos.coords.longitude * 1000) / 1000;
        setGeoStatus(isHi ? 'डिवाइस लोकेशन सक्रिय' : 'Device location active');
        setManualChoice({
          lat,
          lng,
          label: isHi ? 'आपका स्थान' : 'Your Location',
          districtLine: `${lat.toFixed(2)}°N, ${lng.toFixed(2)}°E`,
          presetId: 'gps',
        });
      },
      (err) => {
        setGeoStatus(err.message || (isHi ? 'लोकेशन अनुमति अस्वीकार की गई।' : 'Location access declined.'));
      },
      { enableHighAccuracy: false, timeout: 6000 }
    );
  };

  const todayForecast = weather?.daily?.[0] || null;
  const visibleDaily = (weather?.daily || []).slice(0, forecastDays);
  const rainProbNow =
    todayForecast?.precipitationProbabilityMaxPct ??
    weather?.hourly?.[0]?.precipitationProbabilityPct ??
    null;

  return (
    <section
      aria-label={isHi ? 'स्थानीय मौसम पूर्वानुमान' : 'Local Weather Forecast'}
      className="rounded-2xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] shadow-xs overflow-hidden"
    >
      {/* A. Clean Consumer Weather Header */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-[#DCE6EE]/80 dark:border-[#234B6E] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] flex items-center justify-center shrink-0">
            {renderWeatherIcon(weather?.current?.weatherCode, 'w-5 h-5')}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="font-display text-sm sm:text-[15px] font-bold text-[#102A43] dark:text-white truncate">
                {effectiveTarget.label}
              </h3>
              {collapsed && weather?.current?.temperatureC !== null && weather?.current?.temperatureC !== undefined && (
                <span className="text-sm font-bold tabular-nums text-[#102A43] dark:text-white">
                  {Math.round(weather.current.temperatureC)}°C · {weather.current.weatherSummary}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1 truncate">
                <MapPin className="w-3 h-3 text-[#087E8B] shrink-0" />
                <span>{effectiveTarget.districtLine}</span>
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{clockLabel}</span>
              {geoStatus && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#087E8B] dark:text-[#12A6A0] font-medium">{geoStatus}</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <select
            aria-label="Select weather location"
            value={effectiveTarget.presetId}
            onChange={(e) => {
              const val = e.target.value;
              if (val === 'incident' && activeIncident) {
                setManualChoice(null);
                setGeoStatus(null);
                return;
              }
              const preset = INDIA_WEATHER_PRESETS.find((p) => p.id === val);
              if (preset) {
                setGeoStatus(null);
                setManualChoice({
                  lat: preset.lat,
                  lng: preset.lng,
                  label: preset.label,
                  districtLine: preset.district,
                  presetId: preset.id,
                });
              }
            }}
            className="h-8 px-2.5 rounded-lg border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F8FAFC] dark:bg-[#0D2134] text-xs font-medium text-[#102A43] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#087E8B]/30"
          >
            {activeIncident && (
              <option value="incident">
                {isHi ? `सक्रिय क्षेत्र: ${activeIncident.districtName}` : `Active Zone: ${activeIncident.districtName}`}
              </option>
            )}
            {INDIA_WEATHER_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleUseDeviceGps}
            title={isHi ? 'डिवाइस GPS लोकेशन उपयोग करें' : 'Use device GPS location'}
            className="h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-[#F4F7FA] dark:hover:bg-[#173B57] transition-colors"
          >
            <Compass className="w-3.5 h-3.5 text-[#087E8B]" />
            <span className="hidden sm:inline">{isHi ? 'मेरा स्थान' : 'My Location'}</span>
          </button>

          <button
            type="button"
            onClick={() => void loadWeather(effectiveTarget)}
            disabled={loading}
            aria-label={isHi ? 'मौसम रीफ़्रेश करें' : 'Refresh weather'}
            title={isHi ? 'मौसम रीफ़्रेश करें' : 'Refresh weather'}
            className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-slate-600 dark:text-slate-300 hover:bg-[#F4F7FA] dark:hover:bg-[#173B57] disabled:opacity-50 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>

          {compact && (
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={
                collapsed
                  ? isHi
                    ? 'मौसम कार्ड बड़ा करें'
                    : 'Expand weather card'
                  : isHi
                    ? 'मौसम कार्ड छोटा करें'
                    : 'Minimize weather card'
              }
              title={collapsed ? (isHi ? 'बड़ा करें' : 'Expand weather') : (isHi ? 'छोटा करें' : 'Minimize weather')}
              className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#0D2134] text-slate-600 dark:text-slate-300 hover:bg-[#F4F7FA] dark:hover:bg-[#173B57] transition-colors"
            >
              {collapsed ? <Maximize2 className="w-3.5 h-3.5" /> : <Minimize2 className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>
      </div>

      {!collapsed && (
        <div className="px-4 sm:px-5 py-4 space-y-4">
          {loading && !weather && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 animate-pulse">
              <div className="md:col-span-5 h-20 rounded-xl bg-slate-100 dark:bg-[#0D2134]" />
              <div className="md:col-span-7 h-20 rounded-xl bg-slate-100 dark:bg-[#0D2134]" />
            </div>
          )}

          {weather && !weather.connected && (
            <div className="p-3 rounded-xl bg-[#D94B4B]/8 border border-[#D94B4B]/25 text-xs text-[#B91C1C] dark:text-[#FCA5A5]">
              {weather.error || (isHi ? 'मौसम पूर्वानुमान अस्थायी रूप से अनुपलब्ध है।' : 'Weather forecast is temporarily unavailable.')}
            </div>
          )}

          {weather?.connected && weather.current && (
            <>
              {/* B. Main Current Weather */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div className="shrink-0">
                    {renderWeatherIcon(weather.current.weatherCode, 'w-12 h-12')}
                  </div>
                  <div>
                    <div className="flex items-baseline gap-2.5">
                      <span className="text-4xl font-bold tracking-tight text-[#102A43] dark:text-white tabular-nums">
                        {weather.current.temperatureC !== null
                          ? `${Math.round(weather.current.temperatureC)}°`
                          : '—'}
                      </span>
                      <span className="text-sm font-medium text-slate-500 dark:text-slate-400">
                        C
                      </span>
                      <span className="text-sm font-semibold text-[#102A43] dark:text-slate-100">
                        {weather.current.weatherSummary}
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                      <span>
                        {isHi ? 'महसूस तापमान' : 'Feels like'}{' '}
                        <strong className="text-slate-700 dark:text-slate-200 font-semibold">
                          {weather.current.apparentTemperatureC !== null
                            ? `${Math.round(weather.current.apparentTemperatureC)}°`
                            : '—'}
                        </strong>
                      </span>
                      {todayForecast && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            {isHi ? 'अधिकतम:' : 'H:'}{' '}
                            <strong className="text-slate-700 dark:text-slate-200 font-semibold">
                              {todayForecast.tempMaxC !== null ? `${Math.round(todayForecast.tempMaxC)}°` : '—'}
                            </strong>{' '}
                            {isHi ? 'न्यूनतम:' : 'L:'}{' '}
                            <strong className="text-slate-700 dark:text-slate-200 font-semibold">
                              {todayForecast.tempMinC !== null ? `${Math.round(todayForecast.tempMinC)}°` : '—'}
                            </strong>
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Secondary Current Metrics — clean hairline grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-5 pt-3 md:pt-0 border-t md:border-t-0 md:border-l border-[#DCE6EE]/80 dark:border-[#234B6E] md:pl-6">
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
                      <Droplets className="w-3 h-3 text-sky-500" />
                      <span>{isHi ? 'आर्द्रता' : 'Humidity'}</span>
                    </div>
                    <div className="text-sm font-semibold text-[#102A43] dark:text-white tabular-nums mt-0.5">
                      {weather.current.relativeHumidityPct !== null
                        ? `${weather.current.relativeHumidityPct}%`
                        : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
                      <Wind className="w-3 h-3 text-slate-400" />
                      <span>{isHi ? 'हवा' : 'Wind'}</span>
                    </div>
                    <div className="text-sm font-semibold text-[#102A43] dark:text-white tabular-nums mt-0.5">
                      {weather.current.windSpeedKmh !== null
                        ? `${Math.round(weather.current.windSpeedKmh)} ${isHi ? 'किमी/घंटा' : 'km/h'}`
                        : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
                      <CloudRain className="w-3 h-3 text-sky-600 dark:text-sky-400" />
                      <span>{isHi ? 'वर्षा संभावना' : 'Rain Chance'}</span>
                    </div>
                    <div className="text-sm font-semibold text-[#102A43] dark:text-white tabular-nums mt-0.5">
                      {rainProbNow !== null ? `${rainProbNow}%` : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
                      <Sunrise className="w-3 h-3 text-amber-500" />
                      <span>{isHi ? 'वर्षा मात्रा' : 'Precipitation'}</span>
                    </div>
                    <div className="text-sm font-semibold text-[#102A43] dark:text-white tabular-nums mt-0.5">
                      {weather.current.precipitationMm !== null
                        ? `${weather.current.precipitationMm.toFixed(1)} ${isHi ? 'मिमी' : 'mm'}`
                        : isHi
                          ? '0.0 मिमी'
                          : '0.0 mm'}
                    </div>
                  </div>
                </div>
              </div>

              {/* D. Expandable Hourly Outlook */}
              {weather.hourly.length > 0 && (
                <div className="pt-2 border-t border-[#DCE6EE]/70 dark:border-[#234B6E]/80">
                  <button
                    type="button"
                    onClick={() => setShowHourly((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#087E8B] dark:text-[#12A6A0] hover:underline"
                  >
                    {showHourly ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    <span>
                      {showHourly
                        ? isHi
                          ? 'अगले 24 घंटे का प्रति घंटा पूर्वानुमान छिपाएँ'
                          : 'Hide Next 24h Hourly Forecast'
                        : isHi
                          ? 'प्रति घंटा पूर्वानुमान (अगले 24 घंटे)'
                          : 'Hourly Forecast (Next 24h)'}
                    </span>
                  </button>

                  {showHourly && (
                    <div className="mt-2.5 flex gap-2 overflow-x-auto pb-1.5">
                      {weather.hourly.slice(0, 24).map((hr) => {
                        const rainProb = hr.precipitationProbabilityPct ?? 0;
                        return (
                          <div
                            key={hr.time}
                            className="min-w-[82px] px-2.5 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F8FAFC] dark:bg-[#0D2134] text-center shrink-0 space-y-1"
                          >
                            <div className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                              {formatHourShort(hr.time, language)}
                            </div>
                            <div className="text-sm font-bold text-[#102A43] dark:text-white tabular-nums">
                              {hr.temperatureC !== null ? `${Math.round(hr.temperatureC)}°` : '—'}
                            </div>
                            <div className="text-xs font-medium text-sky-600 dark:text-sky-400 tabular-nums">
                              {rainProb}%
                            </div>
                            <div className="h-1 rounded-full bg-slate-200 dark:bg-[#1E3A56] overflow-hidden">
                              <div
                                className="h-full bg-sky-500 rounded-full"
                                style={{ width: `${Math.min(100, Math.max(4, rainProb))}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* C. 5-Day / 10-Day Forecast Strip */}
              <div className="pt-2 border-t border-[#DCE6EE]/70 dark:border-[#234B6E]/80 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    {isHi ? `${forecastDays}-दिवसीय पूर्वानुमान` : `${forecastDays}-Day Outlook`}
                  </span>
                  <div className="inline-flex rounded-lg border border-[#DCE6EE] dark:border-[#234B6E] bg-[#F8FAFC] dark:bg-[#0D2134] p-0.5">
                    <button
                      type="button"
                      onClick={() => setForecastDays(5)}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                        forecastDays === 5
                          ? 'bg-white dark:bg-[#102A43] text-[#102A43] dark:text-white shadow-xs'
                          : 'text-slate-500 dark:text-slate-400 hover:text-[#102A43] dark:hover:text-white'
                      }`}
                    >
                      {isHi ? '5 दिन' : '5-Day'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setForecastDays(10)}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                        forecastDays === 10
                          ? 'bg-white dark:bg-[#102A43] text-[#102A43] dark:text-white shadow-xs'
                          : 'text-slate-500 dark:text-slate-400 hover:text-[#102A43] dark:hover:text-white'
                      }`}
                    >
                      {isHi ? '10 दिन' : '10-Day'}
                    </button>
                  </div>
                </div>

                <div className="flex gap-2.5 overflow-x-auto pb-1">
                  {visibleDaily.map((d, idx) => (
                    <div
                      key={d.date}
                      className={`min-w-[152px] flex-1 p-3 rounded-xl border transition-colors shrink-0 ${
                        idx === 0
                          ? 'border-[#087E8B]/40 bg-[#F8FAFC] dark:bg-[#0D2134]'
                          : 'border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#0D2134]/70'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#102A43] dark:text-white">
                          {formatDayShort(d.date, idx, language)}
                        </span>
                        {renderWeatherIcon(d.weatherCode, 'w-4 h-4 shrink-0')}
                      </div>
                      <div
                        className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate"
                        title={d.weatherSummary}
                      >
                        {d.weatherSummary}
                      </div>
                      <div className="mt-2 flex items-baseline justify-between gap-2 tabular-nums">
                        <span className="text-sm font-bold text-[#102A43] dark:text-white">
                          {d.tempMaxC !== null ? `${Math.round(d.tempMaxC)}°` : '—'}{' '}
                          <span className="text-xs font-normal text-slate-400">
                            / {d.tempMinC !== null ? `${Math.round(d.tempMinC)}°` : '—'}
                          </span>
                        </span>
                        <span className="text-xs font-medium text-sky-600 dark:text-sky-400">
                          {d.precipitationProbabilityMaxPct ?? 0}%
                        </span>
                      </div>
                      <div className="mt-1.5 pt-1.5 border-t border-[#DCE6EE]/60 dark:border-[#234B6E]/70 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        <span>
                          {d.precipitationSumMm !== null
                            ? `${d.precipitationSumMm.toFixed(1)} ${isHi ? 'मिमी' : 'mm'}`
                            : isHi
                              ? '0 मिमी'
                              : '0 mm'}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Sunrise className="w-3 h-3 text-amber-500" />
                          {formatTimeOnly(d.sunrise, language).replace(/\s?(am|pm)/i, '')}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Sunset className="w-3 h-3 text-orange-500" />
                          {formatTimeOnly(d.sunset, language).replace(/\s?(am|pm)/i, '')}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Discreet Footer Attribution & Mandatory Non-Warning Disclaimer */}
      <div className="px-4 sm:px-5 py-2 bg-[#F8FAFC] dark:bg-[#0D2134] border-t border-[#DCE6EE]/80 dark:border-[#234B6E] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
          <span>
            {isHi
              ? 'यह केवल मौसम पूर्वानुमान है — आधिकारिक सरकारी आपदा चेतावनी नहीं।'
              : 'Weather forecast only — not an official government disaster warning.'}
          </span>
        </span>
        <a
          href="https://open-meteo.com/"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400 hover:text-[#087E8B] dark:hover:text-[#12A6A0] transition-colors"
        >
          <span>{isHi ? 'Open-Meteo द्वारा मौसम डेटा' : 'Weather data by Open-Meteo'}</span>
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>
    </section>
  );
};
