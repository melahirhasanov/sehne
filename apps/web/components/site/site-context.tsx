'use client';

import type { SiteData } from '@sehne/shared';
import { useTranslations } from 'next-intl';
import { createContext, type ReactNode, use } from 'react';
import { Link, usePathname } from '@/i18n/navigation';

const Site = createContext<SiteData | null>(null);
/** Adminin yazdığı menyu, elan və əlaqə məlumatı. */
export const useSite = () => use(Site)!;

/** Təmir vaxtı da işləməlidir: alınmış bilet, gedən görüş və verilmiş sənəd kimisə gözlədə bilməz. */
const ALWAYS = ['/bilet', '/sifaris', '/odenis', '/novbe', '/gorus', '/sertifikat'];

export function SiteProvider({ site, children }: { site: SiteData; children: ReactNode }) {
  const t = useTranslations('nav');
  const pathname = usePathname();
  const closed = site.maintenance && !ALWAYS.some((path) => pathname.startsWith(`${path}/`));
  if (!closed) return <Site value={site}>{children}</Site>;
  return <main className="grid min-h-svh content-center justify-items-start gap-5 px-5 py-10 sm:px-10"><p className="display text-2xl">{t('brand')}</p><h1 className="max-w-[14ch] text-5xl sm:text-7xl">{t('maintenance')}</h1><p className="max-w-[52ch] text-lg">{t('maintenanceText')}</p></main>;
}

/** Saytın daxilində keçid tam yüklənmə istəmir, kənar link yeni vərəqdə açılır. */
export function AnyLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  if (href.startsWith('/')) return <Link href={href} className={className}>{children}</Link>;
  return <a href={href} className={className} {...(!href.startsWith('#') && { target: '_blank', rel: 'noreferrer' })}>{children}</a>;
}
