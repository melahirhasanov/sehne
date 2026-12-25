'use client';

import type { LivePollView } from '@sehne/shared';
import { Check } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/cn';

const shareOf = (poll: LivePollView, votes: number | null) => (votes === null || !poll.total ? 0 : Math.round((votes / poll.total) * 100));

/** Nəticə yalnız səs verəndən sonra görünür ki, başqasının seçimi təsir etməsin. */
export function PollBallot({ poll, onVote, busy }: { poll: LivePollView; onVote: (option: number) => void; busy: boolean }) {
  const t = useTranslations('live');
  return (
    <section className="border-t border-line py-6">
      <h3 className="text-3xl break-words">{poll.question}</h3>
      <p className="mt-2 text-muted">{t(poll.open ? 'pollOpen' : 'pollClosed')}</p>
      <ul className="mt-4 grid gap-2">
        {poll.options.map((option, index) => {
          const mine = poll.mine === index;
          const share = shareOf(poll, option.votes);
          const inside = (
            <>
              <span aria-hidden className="absolute inset-y-0 left-0 w-full origin-left bg-accent/25 transition-transform duration-500" style={{ transform: `scaleX(${share / 100})` }} />
              <span className="relative flex min-w-0 items-center gap-2 text-left break-words">{mine && <Check aria-hidden className="size-5 shrink-0" />}<span className="min-w-0">{option.text}{mine && <span className="sr-only"> ({t('yourVote')})</span>}</span></span>
              {option.votes !== null && <span className="nums relative shrink-0 font-semibold">{share}%</span>}
            </>
          );
          const look = cn('relative flex min-h-14 w-full items-center justify-between gap-4 overflow-hidden border px-4 py-3 text-lg', mine ? 'border-2 border-accent font-semibold' : 'border-line');
          return <li key={index}>{poll.open ? <button type="button" aria-pressed={mine} disabled={busy} className={cn(look, 'hover:bg-surface')} onClick={() => onVote(index)}>{inside}</button> : <div className={look}>{inside}</div>}</li>;
        })}
      </ul>
      {poll.options[0]?.votes !== null && <p className="mt-3 text-muted">{t('votes', { count: poll.total })}</p>}
    </section>
  );
}

/** Zalın ekranı üçün: uzaqdan oxunan zolaqlar. */
export function PollScreen({ poll }: { poll: LivePollView }) {
  const t = useTranslations('live');
  return (
    <div className="grid content-center gap-[2.5vh]">
      <h2 className="text-[clamp(2rem,7vmin,6rem)] break-words">{poll.question}</h2>
      <ul className="grid gap-[1.8vh]">
        {poll.options.map((option, index) => {
          const share = shareOf(poll, option.votes);
          return <li key={index} className="relative flex items-center justify-between gap-6 overflow-hidden border border-line px-[2vmin] py-[1.4vmin] text-[clamp(1.25rem,4vmin,3.5rem)] font-semibold"><span aria-hidden className="absolute inset-0 origin-left bg-accent/30 transition-transform duration-500" style={{ transform: `scaleX(${share / 100})` }} /><span className="relative min-w-0 break-words">{option.text}</span><span className="nums relative">{share}%</span></li>;
        })}
      </ul>
      <p className="text-[clamp(1rem,3vmin,2.5rem)] text-muted">{t('votes', { count: poll.total })}{!poll.open && `. ${t('pollClosed')}`}</p>
    </div>
  );
}
