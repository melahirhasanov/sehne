import type { Difficulty, ProctorKind, QuestionType, QuizMode } from '@sehne/shared';
import { useTranslations } from 'next-intl';

export function useQuiz() {
  const q = useTranslations('quiz');
  return { q, type: (value: QuestionType) => q(`types.${value}`), level: (value: Difficulty) => q(`levels.${value}`), mode: (value: QuizMode) => q(`modes.${value}`), signal: (value: ProctorKind) => q(`signals.${value}`) };
}

type Work = { id: string; quiz: QuizMode | null };
/** Quiz öz səhifəsində açılır, qalan işlər tapşırıq səhifəsində. */
export const workHref = (area: 'muellim' | 'sagird', work: Work) => `/${area}/${work.quiz ? 'quiz' : 'tapsiriq'}/${work.id}`;
