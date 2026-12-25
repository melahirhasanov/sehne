'use client';

import type { ReviewAnswer } from '@sehne/shared';
import type { ReactNode } from 'react';
import { useCourse } from '@/lib/use-course';
import { useQuiz } from '@/lib/use-quiz';
import { LIST, LongText } from '../courses/parts';
import { Given, QuestionText, Solution } from './question';
import { Rich } from './rich';

/** Sual, verilən cavab və həlli. children: müəllimin bal sahələri. */
export function Review({ answers, children }: { answers: ReviewAnswer[]; children?: (answer: ReviewAnswer) => ReactNode }) {
  const { q } = useQuiz();
  const course = useCourse();
  return (
    <ol className={LIST}>
      {answers.map((answer, index) => {
        const { question, value, file, points, feedback, solution } = answer;
        return (
          <li key={question.id} className="grid grid-cols-[minmax(0,1fr)] gap-5 border-b border-line py-8">
            <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1"><h3 className="nums text-xl">{q('questionNumber', { number: index + 1 })}</h3><p className="nums font-semibold">{points === null ? <span className="text-warn">{q('toCheck', { max: course.points(question.points) })}</span> : course.t('points', { points: course.points(points), max: course.points(question.points) })}</p></div>
            <QuestionText question={question} />
            <dl className="grid gap-5 text-lg lg:grid-cols-2">
              <div className="min-w-0"><dt className="mb-1 text-base text-muted">{q(children ? 'given' : 'yourAnswer')}</dt><dd><Given question={question} value={value} file={file} /></dd></div>
              {solution && <div className="min-w-0"><dt className="mb-1 text-base text-muted">{q('rightAnswer')}</dt><dd><Solution answer={solution.answer} file={question.file} /></dd></div>}
            </dl>
            {solution?.explanation && <p className="max-w-[70ch]"><b>{q('explanation')}: </b><Rich>{solution.explanation}</Rich></p>}
            {children ? children(answer) : feedback && <div><p className="font-semibold">{course.t('feedback')}</p><LongText>{feedback}</LongText></div>}
          </li>
        );
      })}
    </ol>
  );
}
