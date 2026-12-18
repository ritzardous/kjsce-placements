import { useEffect, useState } from 'react';
export const years = [2027, 2026, 2025] as const;
// The ongoing Class of 2027 season is visible alongside historical batches.
export const hiddenYears = new Set<number>();
export const visibleYears = years.filter(year => !hiddenYears.has(year));
export const statisticsPages = ['overview','companies','company','branches','candidates','timeline','insights','explore'];
export type Route = { page: string; parameter?: string; year: number };
export function parseRoute(hash = location.hash): Route {
  const segments = hash.split('?')[0].replace(/^#/, '').split('/');
  const explicitYear = years.some(year => String(year) === segments[0]);
  const year = explicitYear ? Number(segments.shift()) : 2026;
  const [page, encoded] = segments;
  let parameter: string | undefined;
  try { parameter = encoded ? decodeURIComponent(encoded) : undefined; } catch { parameter = undefined; }
  return { page: page || (explicitYear ? 'overview' : 'landing'), parameter, year };
}
export function preservesRouteScroll(previous: Route, next: Route, returnCompanyKey: string | null = null) {
  return (next.page === 'companies' && Boolean(returnCompanyKey))
    || (previous.page === 'branches' && next.page === 'branches' && previous.year === next.year);
}
export function useRoute() {
  const [route, setRoute] = useState(parseRoute);
  useEffect(() => {
    let previous = parseRoute();
    const handle = () => {
      const next = parseRoute();
      let returnKey: string | null = null;
      try { returnKey = sessionStorage.getItem('return-company-key'); } catch {}
      const preserve = preservesRouteScroll(previous, next, returnKey);
      previous = next;
      setRoute(next);
      if (next.page !== 'company') {
        try { sessionStorage.removeItem('return-company-key'); } catch {}
      }
      if (preserve) return;
      window.scrollTo(0, 0);
      requestAnimationFrame(() => document.getElementById('portal-main')?.focus({ preventScroll: true }));
    };
    window.addEventListener('hashchange', handle);
    return () => window.removeEventListener('hashchange', handle);
  }, []);
  return route;
}
