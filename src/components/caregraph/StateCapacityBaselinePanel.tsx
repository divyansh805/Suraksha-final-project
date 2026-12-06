import React, { useEffect, useState } from 'react';
import { AlertCircle, Building, ChevronDown, ChevronUp, Info } from 'lucide-react';
import { fetchStateCapacityBaseline } from '../../services/surakshaApi';
import { useLanguage } from '../../i18n/LanguageContext';
import type { StateCapacityBaselineResult } from '../../types/suraksha';

interface StateCapacityBaselinePanelProps {
  activeState: string | null;
}

export const StateCapacityBaselinePanel: React.FC<StateCapacityBaselinePanelProps> = ({
  activeState,
}) => {
  const { language, tr } = useLanguage();
  const locale = language === 'hi' ? 'hi-IN' : 'en-IN';
  const [expanded, setExpanded] = useState(false);
  const [scopeAllStates, setScopeAllStates] = useState(false);
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<StateCapacityBaselineResult | null>(null);

  const effectiveState = scopeAllStates ? null : activeState;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchStateCapacityBaseline(effectiveState)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setData({
            connected: false,
            error: err instanceof Error ? err.message : 'Unable to fetch state capacity baseline.',
            referenceLabel: 'Historical state-level approved capacity — March 2022',
            disclaimer:
              'State baseline totals are never assigned to individual hospitals and do not reflect live bed availability.',
            records: [],
            retrievedAt: new Date().toISOString(),
          });
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [effectiveState]);

  const rows = data?.records ?? [];
  const totalIcu = rows.reduce((sum, r) => sum + (r.icuHduBeds ?? 0), 0);
  const totalOxygen = rows.reduce((sum, r) => sum + (r.oxygenBeds ?? 0), 0);
  const totalPaed = rows.reduce((sum, r) => sum + (r.paediatricIcuHduBeds ?? 0), 0);
  const totalVent = rows.reduce((sum, r) => sum + (r.ventilators ?? 0), 0);

  return (
    <section
      aria-label="State Healthcare Capacity Baseline"
      className="rounded-2xl bg-white dark:bg-[#102A43] border border-[#DCE6EE] dark:border-[#234B6E] shadow-xs overflow-hidden"
    >
      <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 bg-[#F4F7FA]/80 dark:bg-[#0D2134]">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <Building className="w-4 h-4 text-[#087E8B] shrink-0" />
            <h3 className="text-[13.5px] font-bold text-[#102A43] dark:text-white">
              {tr('State Healthcare Capacity Baseline', 'राज्य स्वास्थ्य क्षमता आधाररेखा')}
            </h3>
            <span className="text-xs font-semibold text-amber-800 dark:text-amber-300 bg-amber-100/80 dark:bg-amber-900/35 px-2 py-0.5 rounded-md">
              {tr('Historical state-level approved capacity — March 2022', 'ऐतिहासिक राज्य-स्तरीय स्वीकृत क्षमता — मार्च 2022')}
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            {effectiveState
              ? tr(
                  `Filtered for ${effectiveState} · State aggregates only (never assigned to individual hospitals).`,
                  `${effectiveState} के लिए फ़िल्टर · केवल राज्य-स्तरीय कुल आंकड़े (किसी एक अस्पताल को आवंटित नहीं)।`
                )
              : tr(
                  'All States/UTs · State aggregates only (never assigned to individual hospitals).',
                  'सभी राज्य/केंद्र शासित प्रदेश · केवल राज्य-स्तरीय कुल आंकड़े (किसी एक अस्पताल को आवंटित नहीं)।'
                )}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {activeState && (
            <button
              type="button"
              onClick={() => setScopeAllStates((v) => !v)}
              className="px-2.5 py-1 rounded-lg border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-xs font-semibold text-[#087E8B] dark:text-[#12A6A0] hover:border-[#087E8B]"
            >
              {scopeAllStates ? `${tr('Filter:', 'फ़िल्टर:')} ${activeState}` : tr('Show All States', 'सभी राज्य दिखाएँ')}
            </button>
          )}
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-xs font-semibold text-[#102A43] dark:text-white hover:border-[#087E8B]"
          >
            <span>{expanded ? tr('Hide Baseline', 'आधाररेखा छिपाएँ') : tr('View Baseline', 'आधाररेखा देखें')}</span>
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="p-4 space-y-3 border-t border-[#DCE6EE] dark:border-[#234B6E]">
          {loading ? (
            <div className="text-xs text-slate-500 dark:text-slate-400 py-2">
              {tr('Loading March 2022 state baseline records...', 'मार्च 2022 राज्य आधाररेखा रिकॉर्ड लोड हो रहे हैं...')}
            </div>
          ) : data?.permissionDenied ? (
            <div className="rounded-xl border border-amber-300/60 dark:border-amber-700/60 bg-amber-50/70 dark:bg-amber-950/30 p-3 text-xs text-amber-950 dark:text-amber-200 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-300" />
              <div className="space-y-1">
                <div className="font-semibold">
                  {tr('State baseline table access restricted by Supabase policy (HTTP 401)', 'Supabase नीति द्वारा राज्य आधाररेखा तालिका पहुंच प्रतिबंधित (HTTP 401)')}
                </div>
                <p className="text-xs opacity-90">
                  {data.hint ||
                    tr(
                      'The state_health_capacity_baseline view requires read access on imported_dataset_rows. SURAKSHA will never display invented capacity figures.',
                      'state_health_capacity_baseline दृश्य को imported_dataset_rows पर पढ़ने की अनुमति आवश्यक है। SURAKSHA कभी भी काल्पनिक क्षमता आँकड़े नहीं दिखाता।'
                    )}
                </p>
              </div>
            </div>
          ) : !data?.connected ? (
            <div className="rounded-xl border border-[#D94B4B]/30 bg-[#D94B4B]/8 p-3 text-xs text-[#B91C1C] dark:text-[#FCA5A5]">
              {data?.error || tr('State capacity baseline unavailable right now.', 'राज्य क्षमता आधाररेखा अभी उपलब्ध नहीं है।')}
            </div>
          ) : rows.length === 0 ? (
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {tr(
                `No March 2022 approved baseline records returned for ${effectiveState || 'selected scope'}.`,
                `${effectiveState || 'चयनित क्षेत्र'} के लिए मार्च 2022 का कोई स्वीकृत आधाररेखा रिकॉर्ड नहीं मिला।`
              )}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] px-3 py-2">
                  <div className="text-xs text-slate-500 dark:text-slate-400">{tr('ICU / HDU Beds', 'आईसीयू / एचडीयू बेड')}</div>
                  <div className="text-base font-bold text-[#102A43] dark:text-white tabular-nums mt-0.5">
                    {totalIcu.toLocaleString(locale)}
                  </div>
                </div>
                <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] px-3 py-2">
                  <div className="text-xs text-slate-500 dark:text-slate-400">{tr('Oxygen Beds', 'ऑक्सीजन बेड')}</div>
                  <div className="text-base font-bold text-[#102A43] dark:text-white tabular-nums mt-0.5">
                    {totalOxygen.toLocaleString(locale)}
                  </div>
                </div>
                <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] px-3 py-2">
                  <div className="text-xs text-slate-500 dark:text-slate-400">{tr('Paediatric ICU / HDU', 'बाल चिकित्सा आईसीयू / एचडीयू')}</div>
                  <div className="text-base font-bold text-[#102A43] dark:text-white tabular-nums mt-0.5">
                    {totalPaed.toLocaleString(locale)}
                  </div>
                </div>
                <div className="rounded-xl bg-[#F4F7FA] dark:bg-[#0D2134] border border-[#DCE6EE] dark:border-[#234B6E] px-3 py-2">
                  <div className="text-xs text-slate-500 dark:text-slate-400">{tr('Ventilators', 'वेंटिलेटर')}</div>
                  <div className="text-base font-bold text-[#102A43] dark:text-white tabular-nums mt-0.5">
                    {totalVent.toLocaleString(locale)}
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto border border-[#DCE6EE] dark:border-[#234B6E] rounded-xl">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-[#F4F7FA] dark:bg-[#0D2134] border-b border-[#DCE6EE] dark:border-[#234B6E] text-slate-600 dark:text-slate-300">
                    <tr>
                      <th className="py-2 px-3 font-semibold">{tr('State / UT', 'राज्य / केंद्र शासित प्रदेश')}</th>
                      <th className="py-2 px-3 font-semibold text-right">{tr('ICU / HDU', 'आईसीयू / एचडीयू')}</th>
                      <th className="py-2 px-3 font-semibold text-right">{tr('Oxygen Beds', 'ऑक्सीजन बेड')}</th>
                      <th className="py-2 px-3 font-semibold text-right">{tr('Paed. ICU/HDU', 'बाल आईसीयू/एचडीयू')}</th>
                      <th className="py-2 px-3 font-semibold text-right">{tr('Ventilators', 'वेंटिलेटर')}</th>
                      <th className="py-2 px-3 font-semibold">{tr('Reference Date', 'संदर्भ तिथि')}</th>
                      <th className="py-2 px-3 font-semibold">{tr('Source Scope', 'स्रोत दायरा')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCE6EE] dark:divide-[#234B6E]">
                    {rows.map((row) => (
                      <tr key={`${row.stateUt}-${row.referenceDate}`} className="hover:bg-[#F4F7FA]/60 dark:hover:bg-[#0D2134]/60">
                        <td className="py-2 px-3 font-semibold text-[#102A43] dark:text-white">
                          {row.stateUt}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          {row.icuHduBeds !== null ? row.icuHduBeds.toLocaleString(locale) : tr('Not reported', 'दर्ज नहीं')}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          {row.oxygenBeds !== null ? row.oxygenBeds.toLocaleString(locale) : tr('Not reported', 'दर्ज नहीं')}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          {row.paediatricIcuHduBeds !== null
                            ? row.paediatricIcuHduBeds.toLocaleString(locale)
                            : tr('Not reported', 'दर्ज नहीं')}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          {row.ventilators !== null ? row.ventilators.toLocaleString(locale) : tr('Not reported', 'दर्ज नहीं')}
                        </td>
                        <td className="py-2 px-3 text-slate-600 dark:text-slate-300">{row.referenceDate}</td>
                        <td className="py-2 px-3 text-slate-600 dark:text-slate-300">{row.sourceScope}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          <div className="flex items-start gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Info className="w-3.5 h-3.5 text-[#087E8B] shrink-0 mt-0.5" />
            <span>
              {tr(
                data?.disclaimer ||
                  'Historical state-level approved capacity — March 2022. State totals are never assigned to individual hospitals.',
                'ऐतिहासिक राज्य-स्तरीय स्वीकृत क्षमता — मार्च 2022। राज्य के कुल आंकड़े कभी भी व्यक्तिगत अस्पतालों को आवंटित नहीं किए जाते।'
              )}
            </span>
          </div>
        </div>
      )}
    </section>
  );
};
