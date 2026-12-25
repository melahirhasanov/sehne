import { Check, CircleAlert, Info } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

const LOOK = {
  good: { icon: Check, role: 'status', style: 'border-good text-good' },
  bad: { icon: CircleAlert, role: 'alert', style: 'border-bad text-bad' },
  info: { icon: Info, role: undefined, style: 'border-line' },
} as const;

export function Notice({ tone = 'info', children, className }: { tone?: keyof typeof LOOK; children: ReactNode; className?: string }) {
  const { icon: Icon, role, style } = LOOK[tone];
  return (
    <p role={role} className={cn('flex items-start gap-2 border px-4 py-3 font-medium', style, className)}>
      <Icon aria-hidden className="mt-0.5 size-5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}
