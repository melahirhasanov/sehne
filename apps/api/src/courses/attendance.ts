import type { AttendanceStatus, PresenceNote, PresenceRules } from '@sehne/shared';

/** Avtomatik davamiyyət (PROMPT.md, D9). Bazaya toxunmur, vaxtlar millisaniyədir. */
const MINUTE = 60_000;
export type Span = { from: number; to: number };

/** İki cihazdan girəndə üst-üstə düşən vaxt bir dəfə sayılır. */
export function mergeSpans(spans: readonly Span[]): Span[] {
  const merged: Span[] = [];
  for (const span of spans.filter((item) => item.to > item.from).toSorted((a, b) => a.from - b.from)) {
    const last = merged.at(-1);
    if (last && span.from <= last.to) last.to = Math.max(last.to, span.to);
    else merged.push({ ...span });
  }
  return merged;
}
/** Dərsin pəncərəsinə düşən vaxt. */
export const timeInside = (spans: readonly Span[], window: Span): number =>
  mergeSpans(spans.map((span) => ({ from: Math.max(span.from, window.from), to: Math.min(span.to, window.to) }))).reduce((sum, span) => sum + span.to - span.from, 0);

/** Yoxlama ardıcıllığı vacibdir: qayıb, gecikdi, erkən çıxdı, iştirak etdi. arrivedAt null: heç qoşulmayıb. */
export function judge(input: { arrivedAt: number | null; percent: number; startedAt: number }, rules: PresenceRules): AttendanceStatus {
  if (input.arrivedAt === null || input.percent < rules.absentBelow) return 'ABSENT';
  if (input.arrivedAt > input.startedAt + rules.lateAfter * MINUTE) return 'LATE';
  return input.percent < rules.leftBelow ? 'LEFT_EARLY' : 'PRESENT';
}
/** Əyani dərsdə çıxış vaxtı bilinmir, yalnız gəliş vaxtına baxılır. */
export const judgeScan = (scannedAt: number, startsAt: number, rules: PresenceRules): AttendanceStatus => (scannedAt > startsAt + rules.lateAfter * MINUTE ? 'LATE' : 'PRESENT');

export type LessonFacts = { startsAt: Date; endsAt: Date; roomOpenedAt: Date | null; roomClosedAt: Date | null; qrAt: Date | null };
export type GuestFacts = { askedAt: Date | null; scannedAt: Date | null; reasonOk: boolean | null } | undefined;
export type PresenceFacts = { joinedAt: Date; leftAt: Date | null }[];

/** Müəllimə təklif. Dərs bitməyibsə təklif yoxdur, yalnız kimin nə qədər olduğu görünür. */
export function suggest(lesson: LessonFacts, guest: GuestFacts, presence: PresenceFacts, rules: PresenceRules, now: number): { suggestion: AttendanceStatus | null; presence: PresenceNote } {
  const excused = (status: AttendanceStatus | null) => (guest?.reasonOk && (status === null || status === 'ABSENT') ? 'EXCUSED' : status);
  const scanned = guest?.scannedAt?.getTime();
  if (scanned) return { suggestion: judgeScan(scanned, lesson.startsAt.getTime(), rules), presence: { at: guest!.scannedAt!.toISOString(), minutes: 0, percent: null, via: 'qr' } };

  const none: PresenceNote = { at: null, minutes: 0, percent: null, via: null };
  const over = lesson.endsAt.getTime() <= now || lesson.roomClosedAt !== null;
  if (!lesson.roomOpenedAt) return { suggestion: excused(lesson.qrAt && lesson.endsAt.getTime() <= now ? 'ABSENT' : null), presence: none };
  // Müəllim otağı gec açıbsa və ya tez bağlayıbsa, şagird buna görə cəzalanmır.
  const window = { from: Math.max(lesson.startsAt.getTime(), lesson.roomOpenedAt.getTime()), to: Math.min(lesson.endsAt.getTime(), lesson.roomClosedAt?.getTime() ?? now, now) };
  if (window.to <= window.from) return { suggestion: excused(null), presence: none };
  const spans = presence.map((item) => ({ from: item.joinedAt.getTime(), to: item.leftAt?.getTime() ?? now }));
  if (!spans.length) return { suggestion: excused(over ? 'ABSENT' : null), presence: { ...none, via: 'room', percent: 0 } };
  const inside = timeInside(spans, window);
  const percent = (inside / (window.to - window.from)) * 100;
  // Gözləmə otağında keçən vaxt gecikmə deyil.
  const arrivedAt = Math.min(...spans.map((span) => span.from), guest?.askedAt?.getTime() ?? Infinity);
  return { suggestion: excused(over ? judge({ arrivedAt, percent, startedAt: window.from }, rules) : null), presence: { at: new Date(arrivedAt).toISOString(), minutes: Math.round(inside / MINUTE), percent: Math.round(percent), via: 'room' } };
}
