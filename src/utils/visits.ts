import { API_BASE } from './showcase';

export interface VisitStats {
  visits: number;
  visitors: number;
}

/**
 * Count this page view and return the site totals.
 * No cookies, no stored IDs. The Worker skips bots and DNT/GPC requests.
 */
export async function trackVisit(): Promise<VisitStats | null> {
  if (typeof navigator === 'undefined') return null;
  const dnt = (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl;
  if (navigator.doNotTrack === '1' || dnt === true) return null;
  try {
    const res = await fetch(`${API_BASE}/hit`, { method: 'POST', keepalive: true });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<VisitStats>;
    return {
      visits: Number(data.visits) || 0,
      visitors: Number(data.visitors) || 0,
    };
  } catch {
    return null;
  }
}
