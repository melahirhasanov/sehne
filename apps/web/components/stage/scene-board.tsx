'use client';

import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { PROP_KINDS, type PropKind, STAGE_KINDS, type StageKind } from '@/lib/stage-kind';
import { HALL, OPEN_STAGE, PROPS } from './posters';
import { createProgress } from './progress';
import { Poster, Stage } from './stage';

const HallScene = dynamic(() => import('./hall-scene'), { ssr: false });
const PropScene = dynamic(() => import('./prop-scene'), { ssr: false });
const isProp = (kind: StageKind | PropKind): kind is PropKind => (PROP_KINDS as readonly string[]).includes(kind);

/** Bütün səhnələr bir yerdə. Statik şəkilləri də scripts/posters.mjs buradan çəkir. */
export function SceneBoard() {
  const t = useTranslations('design');
  const [kind, setKind] = useState<StageKind | PropKind>('talk');
  const [progress] = useState(() => createProgress());
  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap gap-5">
        <label className="grid gap-1.5 font-medium">{t('scene')}
          <select className="min-h-12 border border-line bg-surface px-3" value={kind} onChange={(event) => setKind(event.target.value as typeof kind)}>
            {[...STAGE_KINDS, ...PROP_KINDS].map((item) => <option key={item} value={item}>{t(`scenes.${item}`)}</option>)}
          </select>
        </label>
        <label className="grid min-w-60 flex-1 gap-1.5 font-medium">{t('open')}<input type="range" min={0} max={100} defaultValue={0} className="h-12 w-full" onChange={(event) => progress.set(Number(event.target.value) / 100)} /></label>
      </div>
      {isProp(kind) ? (
        <Stage key={kind} className="aspect-[16/10]" fallback={<Poster wide={PROPS[kind].start} />} still={<Poster wide={PROPS[kind].open} />}>{(controls) => <PropScene {...controls} kind={kind} progress={progress} />}</Stage>
      ) : (
        <Stage key={kind} className="aspect-[16/10]" fallback={<Poster {...HALL} />} still={<Poster {...OPEN_STAGE[kind]} />}>{(controls) => <HallScene {...controls} kind={kind} progress={progress} />}</Stage>
      )}
    </div>
  );
}
