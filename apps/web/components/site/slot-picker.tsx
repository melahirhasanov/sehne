import type { SlotOffer } from '@sehne/shared';
import { CircleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId } from 'react';
import { useDates } from '@/lib/use-dates';
import { Notice } from '../ui/notice';

/** need: neçə nəfər üçün yer lazımdır. Sığmayan vaxt seçilmir, səbəbi yanında yazılır. */
export function SlotPicker({ options, need, value, error, onChange }: { options: SlotOffer[]; need: number; value: string | null; error?: string; onChange: (id: string) => void }) {
  const t = useTranslations('signing');
  const dates = useDates();
  const id = useId();
  if (!options.length) return <Notice>{t('none')}</Notice>;
  const days = new Set(options.map((slot) => dates.day(slot.startsAt)));
  return (
    <fieldset role="radiogroup" tabIndex={-1} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined}>
      <legend className="sr-only">{t('pick')}</legend>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {options.map((slot) => {
          const fits = slot.left >= need;
          return (
            <label key={slot.id} className={`grid min-h-16 content-center border px-4 py-2 has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-ink ${fits ? 'border-line hover:bg-surface has-checked:border-accent has-checked:bg-accent has-checked:text-on-accent' : 'cursor-not-allowed! border-dashed border-line text-muted'}`}>
              <input type="radio" name={id} className="sr-only" checked={fits && value === slot.id} disabled={!fits} onChange={() => onChange(slot.id)} />
              <span className="nums text-lg font-semibold">{days.size > 1 && <span className="block text-base">{dates.day(slot.startsAt)}</span>}{dates.hours(slot)}</span>
              <span>{slot.left === 0 ? t('full') : t(fits ? 'places' : 'few', { count: slot.left })}</span>
            </label>
          );
        })}
      </div>
      {error && <p id={`${id}-error`} className="mt-2 flex items-center gap-1.5 text-bad"><CircleAlert aria-hidden className="size-4 shrink-0" />{error}</p>}
    </fieldset>
  );
}
