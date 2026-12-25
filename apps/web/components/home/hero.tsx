'use client';

import type { EventCard, HomeData } from '@sehne/shared';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { useMemo, useRef } from 'react';
import { Link, useRouter } from '@/i18n/navigation';
import { stageKind } from '@/lib/stage-kind';
import { useDates } from '@/lib/use-dates';
import { useSiteMode } from '../site/site-theme';
import { themeStyle } from '@/lib/theme';
import { ArrowDown } from 'lucide-react';
import { SiteHeader } from '../site/site-header';
import { HALL, OPEN_STAGE } from '../stage/posters';
import { useScrollProgress } from '../stage/progress';
import { Poster, Stage } from '../stage/stage';
import { Button } from '../ui/button';
import { Picture } from '../ui/picture';

const HallScene = dynamic(() => import('../stage/hall-scene'), { ssr: false });

export function Hero({ next, hero: own }: { next: EventCard | null; /** Adminin yazdığı mətn. Boş olan sahədə saytın öz mətni qalır */ hero: HomeData['hero'] }) {
  const t = useTranslations('home');
  const dates = useDates();
  const mode = useSiteMode();
  const router = useRouter();
  const hero = useRef<HTMLDivElement>(null);
  const progress = useScrollProgress(hero);
  const kind = stageKind(next?.type.slug ?? '');
  const day = next && dates.day(next.startsAt);
  const poster = useMemo(() => (next && day ? { title: next.title, day, type: next.type.name, cover: next.cover && `/api/v1/media/${next.cover.id}/${next.cover.widths.find((width) => width >= 960) ?? next.cover.widths.at(-1)!}` } : undefined), [next, day]);
  return (
    <div ref={hero} className="hall-hero relative">
      <div className="hall-pin">
        <Stage first className="absolute inset-0" fallback={own.image ? <Picture image={own.image} alt="" eager sizes="100vw" className="absolute inset-0 size-full object-cover brightness-[0.45]" /> : <Poster {...HALL} eager />} still={own.image ? null : <Poster {...OPEN_STAGE[kind]} className="hall-still" />}>
          {/* Afişaya klik siçan üçün əlavə yoldur. Eyni keçid aşağıda adi linkdir. */}
          {(controls) => own.image ? null : <HallScene daylight={mode === 'light'} {...controls} progress={progress} kind={kind} poster={poster} onOpen={() => next && router.push(`/tedbirler/${next.slug}`)} />}
        </Stage>
        <SiteHeader className="hall-top absolute inset-x-0 top-0 z-20" />
        <div style={themeStyle('dark')} className="hall-open text-ink relative z-10 flex h-full min-h-[70svh] flex-col items-center px-5 justify-center pt-36 pb-12 md:py-16 max-sm:text-balance text-center">
          <h1 className="text-5xl sm:text-8xl">{own.title || t('title')}</h1>
          <p className="mt-5 max-w-[38ch] text-lg font-medium sm:text-xl">{own.text || t('text')}</p>
          <Button asChild className="mt-7 rounded-full"><a href="#content">{own.button || t('cta')}<ArrowDown aria-hidden className="size-4" /></a></Button>
        </div>
        {next && (
          <div className="hall-next z-10 bg-bg/95 px-5 py-6 sm:px-10 motion-safe:absolute motion-safe:inset-x-0 motion-safe:bottom-0">
            <p>{t('next')}: {day}, {dates.time(next.startsAt)}</p>
            <h2 className="mt-1 text-4xl sm:text-6xl"><Link href={`/tedbirler/${next.slug}`} className="hover:underline">{next.title}</Link></h2>
            <p className="mt-2 text-lg">{next.summary}</p>
          </div>
        )}
      </div>
    </div>
  );
}
