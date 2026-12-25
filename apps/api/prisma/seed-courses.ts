import { type AttendanceStatus, DEFAULT_POLICY, fold } from '@sehne/shared';
import { workPercent } from '../src/courses/grading.js';
import { lessonSlots } from '../src/courses/schedule.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';

const DAY = 86_400_000;
const TOPICS = ['Tanışlıq və səviyyə', 'Present Perfect', 'Səyahət sözləri', 'Dinləmə: hava limanı', 'Past Simple və Present Perfect', 'Esse necə qurulur', 'Danışıq klubu'];

/** Nümunə hesablar üçün bir kurs: keçmiş dərslər, qiymətlər, yoxlanmamış və açıq tapşırıq. */
export async function seedCourses(prisma: PrismaService): Promise<boolean> {
  if (await prisma.course.count()) return false;
  const person = (email: string) => prisma.user.findUnique({ where: { email } });
  const [teacher, aysel, ali] = await Promise.all(['muellim@sehne.test', 'sagird@sehne.test', 'sagird2@sehne.test'].map(person));
  if (!teacher || !aysel || !ali) return false;
  const now = Date.now();
  const at = (days: number) => new Date(now + days * DAY);
  const day = (days: number) => at(days).toISOString().slice(0, 10);
  const today = at(4 / 24).getUTCDay() || 7;
  const rules = [today, ((today + 2) % 7) + 1].sort().map((weekday) => ({ weekday, start: '19:00', end: '20:30', place: 'Otaq 3', link: '' }));

  await prisma.$transaction(async (tx) => {
    const description = 'Orta səviyyə üçün danışıq, qrammatika və yazı.';
    const course = await tx.course.create({ data: { name: 'İngilis dili B1', description, searchText: fold(`İngilis dili B1 ${description}`) } });
    const group = await tx.courseGroup.create({ data: { courseId: course.id, name: 'B1 axşam qrupu', startsOn: new Date(day(-24)), endsOn: new Date(day(60)), policy: DEFAULT_POLICY, teachers: { create: { teacherId: teacher.id } }, rules: { create: rules }, enrollments: { create: [aysel, ali].map((student) => ({ studentId: student.id, joinedAt: at(-25) })) } } });
    const groupId = group.id;
    await tx.lesson.createMany({ data: lessonSlots(rules, day(-24), day(60)).map((slot) => ({ ...slot, groupId, slotAt: slot.startsAt })) });
    const past = await tx.lesson.findMany({ where: { groupId, endsAt: { lt: new Date() } }, orderBy: { startsAt: 'asc' } });
    for (const [index, lesson] of past.entries()) {
      const left = past.length - index;
      const second: AttendanceStatus = left <= 2 ? 'ABSENT' : index === 1 ? 'EXCUSED' : 'PRESENT';
      await tx.lesson.update({ where: { id: lesson.id }, data: { topic: TOPICS[index % TOPICS.length]!, edited: true, attendance: { create: [{ studentId: aysel.id, status: index === 2 ? 'LATE' : 'PRESENT' }, { studentId: ali.id, status: second }] } } });
    }

    const work = async (title: string, category: 'ASSIGNMENT' | 'QUIZ' | 'EXAM', due: number, maxPoints: number, extra: object, grades: [string, number][]) => {
      const row = await tx.assignment.create({ data: { groupId, title, text: '', category, online: false, dueAt: at(due), maxPoints, latePolicy: 'ACCEPT', latePenalty: 0, rubric: [], publishedAt: at(Math.min(due, 0) - 5), ...extra } });
      for (const [studentId, points] of grades) await tx.submission.create({ data: { assignmentId: row.id, studentId, points, percent: workPercent(points, row, null), gradedAt: at(due), ...(row.online && { submittedAt: at(due - 1), countedAt: at(due - 1), text: 'Last summer I visited Sheki with my family. We have never been there before.', feedback: 'Yaxşı quruluşdur. "We had never been" yazmalı idin.' }) } });
      return row;
    };
    await work('Söz quizi: səyahət', 'QUIZ', -16, 20, {}, [[aysel.id, 17], [ali.id, 12]]);
    await work('Esse: ən yadda qalan səyahətim', 'ASSIGNMENT', -10, 100, { online: true, text: '150-200 söz yaz. Ən azı 3 cümlədə Present Perfect işlət.' }, [[aysel.id, 88]]);
    await work('Aralıq imtahan', 'EXAM', -5, 50, {}, [[aysel.id, 45], [ali.id, 31]]);
    const letter = await work('Məktub: dostuna dəvət', 'ASSIGNMENT', 1, 100, { online: true, text: 'Dostunu şənbə günü şəhərə dəvət et. 80-100 söz.' }, []);
    await tx.submission.create({ data: { assignmentId: letter.id, studentId: aysel.id, text: 'Dear Lala,\n\nWould you like to come to the city on Saturday? There is a book signing at the Cultural Centre and I have two tickets.\n\nWrite me soon,\nAysel', submittedAt: at(-0.2), countedAt: at(-0.2) } });
    await work('Danışıq mövzusu: sevdiyim kitab', 'ASSIGNMENT', 5, 10, { online: true, text: '2 dəqiqəlik danışığını MP3 kimi yaz və göndər.', rubric: [{ title: 'Aydınlıq', description: 'Fikirlər ardıcıldır', points: 6 }, { title: 'Söz ehtiyatı', description: '', points: 4 }], latePolicy: 'PENALTY', latePenalty: 10 }, []);

    await tx.material.create({ data: { groupId, title: 'Present Perfect: qısa izah', text: 'have / has + feilin üçüncü forması.\n\nI have visited Sheki. She has never seen snow.', url: '', lessonId: past[1]?.id ?? null } });
    const post = await tx.announcement.create({ data: { groupId, authorId: teacher.id, text: 'Salam! Şənbəyə qədər məktubu göndərin. Sualınız varsa, bu elanın altında yazın.' } });
    await tx.postComment.create({ data: { postId: post.id, authorId: aysel.id, text: 'Məktub rəsmi olmalıdır, yoxsa dostcasına?' } });
    await tx.postComment.create({ data: { postId: post.id, authorId: teacher.id, text: 'Dostcasına yaz.' } });
  });
  return true;
}
