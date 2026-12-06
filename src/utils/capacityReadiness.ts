import type { OperationalFacility } from '../types/suraksha';

export const SIX_HOURS_MS = 6 * 3_600_000;

export type CapacityFreshness = 'fresh' | 'stale' | 'not_reported';

/**
 * Returns true if the capacity timestamp is missing, invalid, or older than 6 hours.
 */
export function isCapacityStale6h(
  lastUpdatedAt?: string | null,
  nowMs: number = Date.now()
): boolean {
  if (!lastUpdatedAt || !lastUpdatedAt.trim()) return true;
  const parsed = Date.parse(lastUpdatedAt);
  if (Number.isNaN(parsed)) return true;
  return nowMs - parsed > SIX_HOURS_MS;
}

export function hasReportedCapacityValues(
  fac: Pick<
    OperationalFacility,
    | 'icuBedsTotal'
    | 'icuBedsAvailable'
    | 'ventilatorsAvailable'
    | 'dialysisStations'
    | 'oxygenAvailableHours'
    | 'backupPowerHours'
    | 'operationalStatus'
  >
): boolean {
  return (
    fac.icuBedsTotal != null ||
    fac.icuBedsAvailable != null ||
    fac.ventilatorsAvailable != null ||
    fac.dialysisStations != null ||
    fac.oxygenAvailableHours != null ||
    fac.backupPowerHours != null ||
    (Boolean(fac.operationalStatus) && fac.operationalStatus !== 'unknown')
  );
}

/**
 * Classifies a facility's live operational capacity report honestly:
 * - 'not_reported' when no operational capacity metrics have been entered
 * - 'stale' when reported > 6 hours ago (or invalid/missing timestamp)
 * - 'fresh' when reported within the last 6 hours
 */
export function getFacilityCapacityFreshness(
  fac: Pick<
    OperationalFacility,
    | 'updatedAt'
    | 'icuBedsTotal'
    | 'icuBedsAvailable'
    | 'ventilatorsAvailable'
    | 'dialysisStations'
    | 'oxygenAvailableHours'
    | 'backupPowerHours'
    | 'operationalStatus'
  >,
  nowMs: number = Date.now()
): CapacityFreshness {
  if (!hasReportedCapacityValues(fac)) return 'not_reported';
  return isCapacityStale6h(fac.updatedAt, nowMs) ? 'stale' : 'fresh';
}
