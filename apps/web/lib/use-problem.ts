import { useTranslations } from 'next-intl';
import { ApiFailure } from './api';

const KNOWN = ['TOO_MANY_REQUESTS', 'NETWORK', 'NOT_FOUND', 'STAGE_CLOSED', 'QUESTIONS_CLOSED', 'POLL_CLOSED', 'MEETING_OVER', 'REMOVED', 'NOT_ADMITTED', 'ROOM_NOT_OPEN', 'CERTIFICATE_REVOKED'] as const;

/** API mətni azərbaycancadır, açıq səhifələr üç dildədir: xəta koduna görə tərcümə olunur. */
export function useProblem() {
  const t = useTranslations('problems');
  return (error: unknown) => t((error instanceof ApiFailure && KNOWN.find((code) => code === error.code)) || 'UNKNOWN');
}
