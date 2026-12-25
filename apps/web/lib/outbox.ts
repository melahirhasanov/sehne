import type { AnswerValue } from '@sehne/shared';
import { ApiFailure } from './api';

export type SaveState = 'saved' | 'saving' | 'offline';
type Answers = Record<string, AnswerValue>;
type Options = {
  key: string;
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
  send: (answers: { questionId: string; value: AnswerValue }[]) => Promise<unknown>;
  onState: (state: SaveState) => void;
  delay?: number;
  retry?: number;
};

const temporary = (error: unknown) => error instanceof ApiFailure && (error.status === 0 || error.status === 429 || error.status >= 500);

/** Cavab əvvəl cihazda saxlanır, sonra göndərilir. İnternet kəsilsə və ya səhifə bağlansa, itmir. */
export function createOutbox({ key, storage, send, onState, delay = 500, retry = 3000 }: Options) {
  const pending = new Map<string, AnswerValue>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running: Promise<boolean> | null = null;
  let onReject: (error: unknown) => void = () => undefined;
  try {
    for (const [id, value] of Object.entries(JSON.parse(storage?.getItem(key) ?? '{}') as Answers)) pending.set(id, value);
  } catch {
    // Pozulmuş yazı: serverdəki cavablar qalır.
  }
  const persist = () => {
    try {
      if (pending.size) storage?.setItem(key, JSON.stringify(Object.fromEntries(pending)));
      else storage?.removeItem(key);
    } catch {
      // Yaddaş bağlıdırsa, cavab səhifə açıq qaldıqca qalır.
    }
  };
  const later = (after: number) => {
    clearTimeout(timer);
    timer = setTimeout(() => void flush(), after);
  };
  async function push(): Promise<boolean> {
    while (pending.size) {
      const batch = [...pending];
      onState('saving');
      try {
        await send(batch.map(([questionId, value]) => ({ questionId, value })));
      } catch (error) {
        if (temporary(error)) {
          onState('offline');
          later(retry);
          return false;
        }
        for (const [id, value] of batch) if (pending.get(id) === value) pending.delete(id);
        persist();
        onReject(error);
        return false;
      }
      // Göndərilərkən dəyişən cavab növbədə qalır.
      for (const [id, value] of batch) if (pending.get(id) === value) pending.delete(id);
      persist();
    }
    onState('saved');
    return true;
  }
  /** true: serverdə saxlanmamış cavab qalmayıb. */
  const flush = (): Promise<boolean> => {
    clearTimeout(timer);
    running ??= push().finally(() => { running = null; });
    return running;
  };
  return {
    /** Server cavabı qəbul etmədi: təkrar göndərməyin mənası yoxdur. */
    rejected(listener: (error: unknown) => void) { onReject = listener; },
    unsent: (): Answers => Object.fromEntries(pending),
    put(id: string, value: AnswerValue) {
      pending.set(id, value);
      persist();
      onState('saving');
      later(delay);
    },
    flush,
    pause: () => clearTimeout(timer),
    clear() {
      clearTimeout(timer);
      pending.clear();
      persist();
    },
  };
}
