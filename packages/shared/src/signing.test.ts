import { describe, expect, it } from 'vitest';
import { eventRequestSchema, secondsPerPerson, signingInputSchema, splitSlots, videoEmbed, waitMinutes } from './index.js';

describe('imza vaxtı', () => {
  it('aralığı bölür, sığmayan qalığı götürmür', () => {
    const slots = splitSlots('2026-12-30T15:00:00Z', '2026-12-30T16:10:00Z', 30, 20);
    expect(slots.map((slot) => slot.startsAt)).toEqual(['2026-12-30T15:00:00.000Z', '2026-12-30T15:30:00.000Z']);
    expect(splitSlots('2026-12-30T15:00:00Z', '2026-12-30T16:00:00Z', 0, 20)).toEqual([]);
    expect(signingInputSchema.safeParse({ arrivedOnly: true, slots }).success).toBe(true);
    expect(signingInputSchema.safeParse({ arrivedOnly: true, slots: [slots[0], slots[0]] }).success).toBe(false);
  });
  it('gözləmə medianla hesablanır: bir uzun söhbət vaxtı şişirtmir', () => {
    const slot = { minutes: 30, capacity: 30 };
    expect(secondsPerPerson([], slot)).toBe(60);
    expect(secondsPerPerson([40, 50, 800], slot)).toBe(50);
    expect(waitMinutes(15, 80)).toBe(20);
    expect(waitMinutes(1, 10)).toBe(1);
  });
});

it('video yalnız YouTube və Vimeo-dan açılır', () => {
  for (const url of ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=5', 'https://youtu.be/dQw4w9WgXcQ?si=a', 'https://youtube.com/live/dQw4w9WgXcQ']) expect(videoEmbed(url)).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
  expect(videoEmbed('https://vimeo.com/123456789')).toBe('https://player.vimeo.com/video/123456789?dnt=1');
  for (const url of ['https://youtube.com.pis.az/watch?v=dQw4w9WgXcQ', 'javascript:alert(1)', 'https://youtu.be/"onload=x', 'http://youtu.be/dQw4w9WgXcQ', 'https://vimeo.com/abc']) expect(videoEmbed(url)).toBeNull();
});

it('müraciət formasında səhvlər hər sahə üçün ayrıca çıxır', () => {
  const result = eventRequestSchema.safeParse({ typeId: '', day: null, guests: 0, budget: 'x', wantedGuest: '', services: [], message: '', name: '', email: '', phone: '', lang: 'az' });
  expect(new Set(result.error!.issues.map((issue) => issue.path[0]))).toEqual(new Set(['typeId', 'guests', 'budget', 'name', 'email', 'phone']));
});
