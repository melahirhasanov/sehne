import type { UserStatus } from '@sehne/shared';
import { Ban, Check, Mail } from 'lucide-react';
import { useTranslations } from 'next-intl';

const LOOK = { active: { icon: Check, color: 'text-good' }, invited: { icon: Mail, color: 'text-warn' }, blocked: { icon: Ban, color: 'text-bad' } } as const;
export function Status({ value }: { value: UserStatus }) {
  const t = useTranslations('admin.status');
  const { icon: Icon, color } = LOOK[value];
  return <span className={`inline-flex items-center gap-1.5 font-medium ${color}`}><Icon aria-hidden className="size-4" />{t(value)}</span>;
}
