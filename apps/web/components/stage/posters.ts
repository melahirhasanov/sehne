import type { PropKind, StageKind } from '@/lib/stage-kind';
import hall from '@/assets/posters/hall.webp';
import hallNarrow from '@/assets/posters/hall-mobile.webp';
import talk from '@/assets/posters/stage-talk.webp';
import talkNarrow from '@/assets/posters/stage-talk-mobile.webp';
import signing from '@/assets/posters/stage-signing.webp';
import signingNarrow from '@/assets/posters/stage-signing-mobile.webp';
import lecture from '@/assets/posters/stage-lecture.webp';
import lectureNarrow from '@/assets/posters/stage-lecture-mobile.webp';
import concert from '@/assets/posters/stage-concert.webp';
import concertNarrow from '@/assets/posters/stage-concert-mobile.webp';
import book from '@/assets/posters/book.webp';
import bookOpen from '@/assets/posters/book-open.webp';
import mic from '@/assets/posters/mic.webp';
import micOpen from '@/assets/posters/mic-open.webp';
import lights from '@/assets/posters/lights.webp';
import lightsOpen from '@/assets/posters/lights-open.webp';

// Hamısı `pnpm --filter @sehne/web posters` ilə real səhnədən çəkilir.
export const HALL = { wide: hall, narrow: hallNarrow };
export const OPEN_STAGE: Record<StageKind, typeof HALL> = {
  talk: { wide: talk, narrow: talkNarrow },
  signing: { wide: signing, narrow: signingNarrow },
  lecture: { wide: lecture, narrow: lectureNarrow },
  concert: { wide: concert, narrow: concertNarrow },
};
export const PROPS: Record<PropKind, { start: typeof hall; open: typeof hall }> = {
  book: { start: book, open: bookOpen },
  mic: { start: mic, open: micOpen },
  lights: { start: lights, open: lightsOpen },
};
