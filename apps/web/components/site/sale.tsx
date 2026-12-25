import { formatAzn, type SaleSummary } from '@sehne/shared';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { Button } from '../ui/button';

const FEW = 10;

export function SaleLine({ sale }: { sale: SaleSummary }) {
  const t = useTranslations('tickets');
  if (sale.state === 'on') return sale.from ? t('from', { price: formatAzn(sale.from) }) : t('free');
  return t(({ soon: 'soon', ended: 'ended', sold_out: 'soldOut', invite: 'invite' } as const)[sale.state]);
}

export function TicketBox({ slug, sale }: { slug: string; sale: SaleSummary }) {
  const t = useTranslations('tickets');
  const open = sale.state !== 'ended';
  return (
    <div className="grid gap-3">
      <p className="text-2xl font-semibold"><SaleLine sale={sale} /></p>
      {sale.state === 'on' && <p className={sale.left <= FEW ? 'font-semibold text-accent' : undefined}>{t(sale.left <= FEW ? 'few' : 'places', { count: sale.left })}</p>}
      {open && <Button asChild className="w-full"><Link href={`/tedbirler/${slug}/qeydiyyat`}>{t(({ on: sale.from ? 'buy' : 'apply', sold_out: 'join', ended: 'seePlaces', soon: 'seePlaces', invite: 'seePlaces' } as const)[sale.state])}</Link></Button>}
    </div>
  );
}
