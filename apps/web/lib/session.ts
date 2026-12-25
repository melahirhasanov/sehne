import type { Area, Me } from '@sehne/shared';
import { useQuery } from '@tanstack/react-query';
import { api, ApiFailure } from './api';

export const HOME: Record<Area, string> = { admin: '/admin', teacher: '/muellim', student: '/sagird', parent: '/valideyn' };
export const ME = ['me'] as const;

/** null: giriş edilməyib. */
export const useMe = () =>
  useQuery({
    queryKey: ME,
    queryFn: () =>
      api<Me>('/auth/me').catch((error: unknown) => {
        if (error instanceof ApiFailure && error.status === 401) return null;
        throw error;
      }),
  });

/** Girişdən sonra hara. next yalnız istifadəçinin öz bölməsidirsə qəbul olunur. */
export function destination(areas: readonly Area[], next?: string): string {
  const homes = areas.map((area) => HOME[area]);
  const own = next && ['/hesab', '/otaq', '/bildirisler', '/odenisler', ...homes].some((home) => next === home || next.startsWith(`${home}/`) || next.startsWith(`${home}?`));
  return own ? next : (homes[0] ?? '/hesab');
}

export async function logout() {
  await api('/auth/logout', { method: 'POST' });
  // Tam yüklənmə bilərəkdəndir: yaddaşda əvvəlki istifadəçinin məlumatı qalmır.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.assign('/daxil-ol');
}
