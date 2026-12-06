import type {
  FacilityImportPreviewResult,
  FacilityImportRowPreview,
  OperationalFacility,
} from '../src/types/suraksha';

function parseBooleanCell(v: unknown): boolean | null {
  if (v === null || v === undefined || v === '') return null;
  const s = String(v).trim().toLowerCase();
  if (['yes', 'true', '1', 'y'].includes(s)) return true;
  if (['no', 'false', '0', 'n'].includes(s)) return false;
  return null;
}

function parseNumberCell(v: unknown): number | null {
  if (v === null || v === undefined || String(v).trim() === '') return null;
  const n = Number(String(v).replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? n : null;
}

export function validateAndPreviewFacilityRows(
  rawRows: Record<string, unknown>[],
  fileName: string,
  existingFacilities: OperationalFacility[]
): FacilityImportPreviewResult {
  const seenKeys = new Set(
    existingFacilities.map((f) => `${f.name.toLowerCase().trim()}|${f.districtName.toLowerCase().trim()}`)
  );
  const rows: FacilityImportRowPreview[] = rawRows.slice(0, 250).map((raw, idx) => {
    const norm: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(raw)) {
      norm[k.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_')] = val;
    }

    const name = String(norm.name ?? norm.hospital_name ?? norm.facility_name ?? '').trim();
    const facilityType = String(norm.type ?? norm.facility_type ?? norm.category ?? 'Hospital').trim();
    const stateName = String(norm.state ?? norm.state_name ?? '').trim();
    const districtName = String(norm.district ?? norm.district_name ?? '').trim();
    const address = String(norm.address ?? norm.location ?? '').trim();
    const phone = String(norm.phone ?? norm.contact ?? norm.helpline ?? '').trim();
    const lat = parseNumberCell(norm.lat ?? norm.latitude);
    const lng = parseNumberCell(norm.lng ?? norm.lon ?? norm.longitude);
    const icuBedsAvailable = parseNumberCell(norm.icu_beds ?? norm.icu_beds_available ?? norm.icu);
    const dialysisStations = parseNumberCell(norm.dialysis_stations ?? norm.dialysis_machines ?? norm.dialysis);
    const oxygenAvailableHours = parseNumberCell(norm.oxygen_hours ?? norm.oxygen_available_hours);
    const backupPowerHours = parseNumberCell(norm.backup_power_hours ?? norm.generator_hours);
    const emergencyCapable = parseBooleanCell(norm.emergency_capable ?? norm.emergency);

    const issues: string[] = [];
    if (!name) issues.push('Missing facility name');
    if (!stateName) issues.push('Missing state name');
    if (!districtName) issues.push('Missing district name');
    if (lat === null || lng === null) {
      issues.push('Missing coordinates (lat/lng)');
    } else if (lat < 6 || lat > 38.5 || lng < 68 || lng > 98.5) {
      issues.push('Coordinates fall outside India bounding box (6–38.5°N, 68–98.5°E)');
    }
    if (icuBedsAvailable !== null && icuBedsAvailable < 0) issues.push('ICU beds cannot be negative');
    if (dialysisStations !== null && dialysisStations < 0) issues.push('Dialysis stations cannot be negative');
    if (oxygenAvailableHours !== null && oxygenAvailableHours < 0) issues.push('Oxygen hours cannot be negative');
    if (phone && phone.replace(/\D/g, '').length < 6) issues.push('Phone number looks incomplete');

    const dedupKey = `${name.toLowerCase()}|${districtName.toLowerCase()}`;
    let validationStatus: FacilityImportRowPreview['validationStatus'] = 'ready';
    if (!name || lat === null || lng === null || (lat !== null && (lat < 6 || lat > 38.5 || lng! < 68 || lng! > 98.5))) {
      validationStatus = issues.some((i) => i.includes('Missing facility name') || i.includes('outside India'))
        ? 'failed'
        : 'needs_correction';
    } else if (seenKeys.has(dedupKey)) {
      validationStatus = 'duplicate';
      issues.push('Matches existing facility name + district in directory');
    } else if (issues.length > 0) {
      validationStatus = 'needs_correction';
    }
    if (name && districtName) seenKeys.add(dedupKey);

    return {
      rowNumber: idx + 1,
      name,
      facilityType,
      stateName,
      districtName,
      address,
      phone,
      lat,
      lng,
      icuBedsAvailable,
      dialysisStations,
      oxygenAvailableHours,
      backupPowerHours,
      emergencyCapable,
      validationStatus,
      issues,
    };
  });

  return {
    fileName,
    totalRows: rows.length,
    readyCount: rows.filter((r) => r.validationStatus === 'ready').length,
    needsCorrectionCount: rows.filter((r) => r.validationStatus === 'needs_correction').length,
    duplicateCount: rows.filter((r) => r.validationStatus === 'duplicate').length,
    failedCount: rows.filter((r) => r.validationStatus === 'failed').length,
    rows,
  };
}
