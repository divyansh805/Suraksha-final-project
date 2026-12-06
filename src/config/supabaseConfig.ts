export const DEFAULT_SUPABASE_PROJECT_ID = 'eqhwsebuvohemnzmqlrv';
export const DEFAULT_SUPABASE_URL = `https://${DEFAULT_SUPABASE_PROJECT_ID}.supabase.co`;

function stripWrappingQuotes(value: string): string {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

/**
 * Normalizes a Supabase URL or Project ID into a valid HTTPS origin URL.
 * Handles cases where an environment variable was set to a bare project ID
 * (e.g. "eqhwsebuvohemnzmqlrv") or a host without protocol.
 */
export function normalizeSupabaseUrl(rawUrl?: string | null): string {
  const cleaned = stripWrappingQuotes(rawUrl || '')
    .replace(/\/rest\/v1\/?$/i, '')
    .replace(/\/+$/, '');

  if (!cleaned) {
    return DEFAULT_SUPABASE_URL;
  }

  let candidate = cleaned;
  if (/^[a-z0-9-]+$/i.test(cleaned)) {
    candidate = `https://${cleaned}.supabase.co`;
  } else if (!/^https?:\/\//i.test(cleaned)) {
    candidate = `https://${cleaned}`;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return DEFAULT_SUPABASE_URL;
    }
    return parsed.origin;
  } catch {
    return DEFAULT_SUPABASE_URL;
  }
}

export function normalizeSupabaseKey(rawKey?: string | null): string {
  return stripWrappingQuotes(rawKey || '');
}
