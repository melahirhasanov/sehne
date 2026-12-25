import { useTranslations } from 'next-intl';
import { SiteShell } from '@/components/site/site-shell';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';

export default function NotFound() {
  const t = useTranslations('notFound');
  return (
    <SiteShell>
      <h1 className="text-5xl sm:text-7xl">{t('title')}</h1>
      <p className="mt-5 max-w-[52ch] text-lg">{t('text')}</p>
      <Button asChild className="mt-8"><Link href="/tedbirler">{t('cta')}</Link></Button>
    </SiteShell>
  );
}
