import type { AnswerValue } from '@sehne/shared';
import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { createOutbox, type SaveState } from './outbox';

const storage = () => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

/** Cəhdin cavabları: hər dəyişiklik özü saxlanır. */
export function useAnswers(attemptId: string, initial: Record<string, AnswerValue>, onReject: (error: unknown) => void) {
  const [state, setState] = useState<SaveState>('saved');
  const [box] = useState(() => createOutbox({ key: `sehne-attempt-${attemptId}`, storage: storage(), send: (answers) => api(`/student/attempts/${attemptId}/answers`, { method: 'PUT', body: { answers } }), onState: setState }));
  useEffect(() => { box.rejected(onReject); });
  // Göndərilməmiş cavab serverdəkindən yenidir.
  const [answers, setAnswers] = useState(() => ({ ...initial, ...box.unsent() }));
  useEffect(() => {
    const online = () => void box.flush();
    online();
    window.addEventListener('online', online);
    return () => { window.removeEventListener('online', online); void box.flush(); };
  }, [box]);
  const answer = useCallback((id: string, value: AnswerValue) => { setAnswers((current) => ({ ...current, [id]: value })); box.put(id, value); }, [box]);
  return { answers, answer, state, box };
}
