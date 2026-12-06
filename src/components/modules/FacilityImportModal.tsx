import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Upload } from 'lucide-react';
import { commitFacilityImport, previewFacilityImport } from '../../services/surakshaApi';
import type { FacilityImportPreviewResult, IncidentContext } from '../../types/suraksha';
import { useLanguage } from '../../i18n/LanguageContext';
import { CenteredModal } from '../ui/CenteredModal';

interface FacilityImportModalProps {
  open: boolean;
  activeIncident: IncidentContext | null;
  onClose: () => void;
  onImported: () => Promise<void>;
}

const SAMPLE_CSV = `name,type,state,district,address,phone,lat,lng,icu_beds_available,dialysis_stations,oxygen_hours,backup_power_hours,emergency_capable
District Referral Hospital,District Hospital,Odisha,Puri,Hospital Chowk Puri,06752-222000,19.8105,85.8295,6,4,18,24,yes
Coastal CHC Block B,CHC,Odisha,Puri,Marine Drive Sector,06752-224110,19.7982,85.8431,0,0,12,16,yes
`;

export const FacilityImportModal: React.FC<FacilityImportModalProps> = ({
  open,
  activeIncident,
  onClose,
  onImported,
}) => {
  const { language, tr } = useLanguage();
  const [preview, setPreview] = useState<FacilityImportPreviewResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [markOperational, setMarkOperational] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setLoading(true);
    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let binary = '';
      for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      const base64 = btoa(binary);
      const res = await previewFacilityImport(file.name, base64);
      setPreview(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : tr('Unable to parse spreadsheet.', 'स्प्रेडशीट पार्स नहीं हो सकी।'));
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadTemplate = () => {
    const blob = new Blob([SAMPLE_CSV], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'suraksha-hospital-import-template.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleCommit = async () => {
    if (!preview) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const readyRows = preview.rows.filter((r) => r.validationStatus === 'ready');
      const res = await commitFacilityImport({
        incidentId: activeIncident?.id ?? null,
        rows: readyRows,
        markOperational,
      });
      setSuccessMsg(
        language === 'hi'
          ? `स्टाफ क्षमता पुष्टि के लिए ${res.importedCount} अस्पताल रिकॉर्ड आयात किए गए। गंभीर रोगी रेफरल से पहले अस्पताल प्रभारी या जिला समन्वयक का सत्यापन आवश्यक है।`
          : `Imported ${res.importedCount} hospital record(s) awaiting staff capacity confirmation. A Hospital In-charge or District Coordinator must verify capacity before critical patient routing.`
      );
      setPreview(null);
      await onImported();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : tr('Import failed.', 'आयात विफल रहा।'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <CenteredModal
      open={open}
      onClose={onClose}
      busy={loading}
      maxWidthClass="max-w-4xl"
      icon={<FileSpreadsheet className="w-5 h-5" />}
      title={tr('Bulk Hospital & Facility CSV / Excel Import', 'थोक अस्पताल एवं सुविधा CSV / Excel आयात')}
      subtitle={tr(
        'Validates India coordinates, duplicates, and numeric bounds before saving rows as Pending Staff Check.',
        'पंक्तियों को "स्टाफ जाँच शेष" के रूप में सहेजने से पहले भारत निर्देशांक, डुप्लिकेट और संख्यात्मक सीमाओं की जाँच करता है।'
      )}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-[#F4F8FC] dark:bg-[#0D2134] border border-dashed border-[#C7DAE6] dark:border-[#234B6E]">
          <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl suraksha-gradient-pill hover:opacity-95 text-white text-xs font-semibold cursor-pointer">
            <Upload className="w-4 h-4" />
            <span>{loading ? tr('Processing...', 'प्रोसेस हो रहा है...') : tr('Select .CSV or .XLSX File', '.CSV या .XLSX फ़ाइल चुनें')}</span>
            <input
              type="file"
              accept=".csv,.xlsx,.xls"
              onChange={(e) => void handleFileChange(e)}
              className="sr-only"
            />
          </label>
          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#DCE6EE] dark:border-[#234B6E] bg-white dark:bg-[#102A43] text-xs font-semibold text-[#102A43] dark:text-slate-200 hover:border-[#087E8B] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{tr('Download CSV Template', 'CSV टेम्पलेट डाउनलोड करें')}</span>
          </button>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl suraksha-kpi-rose text-xs font-medium text-[#D94B4B] flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div className="p-3 rounded-xl suraksha-kpi-mint text-xs font-medium text-[#1E7A5A] dark:text-[#6EE7B7] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {preview && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="p-3 rounded-xl suraksha-kpi-mint">
                <div className="text-xs font-semibold text-[#1E7A5A] dark:text-[#6EE7B7]">{tr('Ready to Import', 'आयात के लिए तैयार')}</div>
                <div className="text-lg font-bold text-[#102A43] dark:text-white tabular-nums">{preview.readyCount}</div>
              </div>
              <div className="p-3 rounded-xl suraksha-kpi-amber">
                <div className="text-xs font-semibold text-[#B45309] dark:text-[#FDBA74]">{tr('Needs Correction', 'सुधार आवश्यक')}</div>
                <div className="text-lg font-bold text-[#102A43] dark:text-white tabular-nums">{preview.needsCorrectionCount}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-500/10 border border-slate-400/30">
                <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">{tr('Duplicates Skipped', 'डुप्लिकेट छोड़े गए')}</div>
                <div className="text-lg font-bold text-[#102A43] dark:text-white tabular-nums">{preview.duplicateCount}</div>
              </div>
              <div className="p-3 rounded-xl suraksha-kpi-rose">
                <div className="text-xs font-semibold text-[#D94B4B]">{tr('Failed Rows', 'विफल पंक्तियाँ')}</div>
                <div className="text-lg font-bold text-[#102A43] dark:text-white tabular-nums">{preview.failedCount}</div>
              </div>
            </div>

            <div className="overflow-x-auto border border-[#DCE6EE] dark:border-[#234B6E] rounded-xl max-h-64">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F4F8FC] dark:bg-[#0D2134] text-slate-600 dark:text-slate-300 border-b border-[#DCE6EE] dark:border-[#234B6E]">
                  <tr>
                    <th className="px-3 py-2">#</th>
                    <th className="px-3 py-2">{tr('Facility', 'सुविधा / अस्पताल')}</th>
                    <th className="px-3 py-2">{tr('District / State', 'जिला / राज्य')}</th>
                    <th className="px-3 py-2">{tr('Coords', 'निर्देशांक')}</th>
                    <th className="px-3 py-2">{tr('Status', 'स्थिति')}</th>
                    <th className="px-3 py-2">{tr('Validation Notes', 'सत्यापन टिप्पणी')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE6EE]/70 dark:divide-[#234B6E]">
                  {preview.rows.map((r) => (
                    <tr key={r.rowNumber}>
                      <td className="px-3 py-2 tabular-nums">{r.rowNumber}</td>
                      <td className="px-3 py-2 font-semibold text-[#102A43] dark:text-white">{r.name || '—'}</td>
                      <td className="px-3 py-2">{[r.districtName, r.stateName].filter(Boolean).join(', ') || '—'}</td>
                      <td className="px-3 py-2 tabular-nums">
                        {r.lat !== null && r.lng !== null ? `${r.lat.toFixed(3)}, ${r.lng.toFixed(3)}` : tr('Missing', 'अनुपलब्ध')}
                      </td>
                      <td className="px-3 py-2 font-bold uppercase text-xs">
                        <span
                          className={
                            r.validationStatus === 'ready'
                              ? 'text-[#26966F]'
                              : r.validationStatus === 'failed'
                                ? 'text-[#D94B4B]'
                                : 'text-[#F28C38]'
                          }
                        >
                          {r.validationStatus === 'ready'
                            ? tr('Ready', 'तैयार')
                            : r.validationStatus === 'failed'
                              ? tr('Failed', 'विफल')
                              : r.validationStatus === 'duplicate'
                                ? tr('Duplicate', 'डुप्लिकेट')
                                : tr('Needs Correction', 'सुधार आवश्यक')}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-slate-600 dark:text-slate-300">
                        {r.issues.length > 0 ? r.issues.join('; ') : tr('Valid India bounds & metrics', 'मान्य भारत निर्देशांक एवं आँकड़े')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={markOperational}
                  onChange={(e) => setMarkOperational(e.target.checked)}
                  className="rounded border-slate-300 text-[#087E8B]"
                />
                <span>
                  {tr(
                    'Mark initial status as "operational" (still requires staff capacity sign-off before critical routing)',
                    'प्रारंभिक स्थिति "सक्रिय" के रूप में चिह्नित करें (गंभीर रेफरल से पहले स्टाफ क्षमता सत्यापन आवश्यक रहेगा)'
                  )}
                </span>
              </label>

              <button
                type="button"
                disabled={loading || preview.readyCount === 0}
                onClick={() => void handleCommit()}
                className="px-5 py-2.5 rounded-xl bg-[#087E8B] hover:bg-[#066974] disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                {language === 'hi'
                  ? `स्टाफ जाँच हेतु ${preview.readyCount} मान्य पंक्तियाँ आयात करें`
                  : `Import ${preview.readyCount} Valid Row(s) for Staff Check`}
              </button>
            </div>
          </div>
        )}
      </div>
    </CenteredModal>
  );
};
