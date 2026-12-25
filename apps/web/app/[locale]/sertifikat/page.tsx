import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { CertificateLookup } from '@/components/site/certificate-lookup';
import { SiteShell } from '@/components/site/site-shell';
import { pageMeta } from '@/lib/seo';

export async function generateMetadata(): Promise<Metadata> {
  const [t, locale] = await Promise.all([getTranslations('certificate'), getLocale()]);
  return pageMeta({ href: '/sertifikat', locale, title: t('verify'), description: t('verifyText') });
}

export default async function Page() {
  const t = await getTranslations('certificate');
  return <SiteShell><h1 className="text-5xl sm:text-7xl">{t('verify')}</h1><p className="mt-5 max-w-[52ch] text-xl">{t('verifyText')}</p><CertificateLookup /></SiteShell>;
}
