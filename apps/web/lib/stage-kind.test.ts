import { expect, it } from 'vitest';
import { wrapWords } from '@/components/stage/draw';
import { propKind, stageKind } from './stage-kind';

it('səhnə tədbirin tipinə uyğundur, yeni tip də boş qalmır', () => {
  expect(['imza-gunu', 'konsert', 'seminar', 'gorus', 'adminin-yeni-tipi'].map(stageKind)).toEqual(['signing', 'concert', 'lecture', 'talk', 'talk']);
  expect(['imza-gunu', 'konsert', 'adminin-yeni-tipi'].map(propKind)).toEqual(['book', 'lights', 'mic']);
});

it('uzun ad afişanın eninə sığır, artığı nöqtələrlə kəsilir', () => {
  const width = (text: string) => text.length;
  expect(wrapWords('Bir axşam, iki kreslo', 10, 4, width)).toEqual(['Bir axşam,', 'iki kreslo']);
  expect(wrapWords('bir iki üç dörd beş', 7, 2, width)).toEqual(['bir iki', 'üç d...']);
  expect(wrapWords('fövqəladəuzunsöz', 6, 3, width).every((line) => line.length <= 6)).toBe(true);
  expect(wrapWords('  ', 6, 3, width)).toEqual([]);
});
