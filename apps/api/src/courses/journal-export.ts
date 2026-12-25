import { fileURLToPath } from 'node:url';
import { type AttendanceStatus, GRADE_CATEGORIES, type GradeCategory, type Journal, SCALE_MAX, showScore, TIME_ZONE, type WorkCell } from '@sehne/shared';
import PDFDocument from 'pdfkit';
import writeExcelFile, { type SheetData } from 'write-excel-file/node';

const CATEGORY: Record<GradeCategory, string> = { QUIZ: 'Quiz', ASSIGNMENT: 'Tapşırıq', EXAM: 'İmtahan', ATTENDANCE: 'Davamiyyət' };
const STATUS: Record<AttendanceStatus, string> = { PRESENT: 'İştirak etdi', LATE: 'Gecikdi', LEFT_EARLY: 'Erkən çıxdı', ABSENT: 'Qayıb', EXCUSED: 'Üzrlü' };
const font = (name: string) => fileURLToPath(new URL(`../../assets/${name}.ttf`, import.meta.url));
const day = (iso: string) => new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(iso)).replaceAll('/', '.');

export const cellText = (cell: WorkCell): string | null => ({ open: null, skipped: null, pending: 'yoxlanmayıb', returned: 'qaytarılıb', excused: 'üzrlü', missing: null, graded: null })[cell.state];

export function journalXlsx({ group, rows, works, lessons }: Journal): Promise<Buffer> {
  const head = (value: string) => ({ value, type: String, fontWeight: 'bold' as const, wrap: true });
  const text = (value: string) => ({ value, type: String });
  const score = (percent: number | null) => (percent === null ? null : { value: Number(showScore(percent, group.scale).replace(',', '.')), type: Number });
  const grades: SheetData = [
    [head('Şagird'), head(`Ortalama (${SCALE_MAX[group.scale]})`), ...GRADE_CATEGORIES.map((key) => head(CATEGORY[key])), ...works.map((work) => head(`${work.title} (${day(work.dueAt)})`))],
    ...rows.map((row) => [
      text(row.student.name),
      score(row.average),
      ...GRADE_CATEGORIES.map((key) => score(row.categories[key])),
      ...works.map((work) => {
        const cell = row.works[work.id]!;
        const note = cellText(cell);
        return note ? text(note) : cell.state === 'missing' ? score(0) : score(cell.percent);
      }),
    ]),
  ];
  const attendance: SheetData = [[head('Şagird'), ...lessons.map((lesson) => head(day(lesson.startsAt)))], ...rows.map((row) => [text(row.student.name), ...lessons.map((lesson) => (row.attendance[lesson.id] ? text(STATUS[row.attendance[lesson.id]!]) : null))])];
  const columns = (count: number, first: number, rest: number) => [{ width: first }, ...Array.from({ length: count }, () => ({ width: rest }))];
  return writeExcelFile([
    { sheet: 'Qiymətlər', data: grades, columns: columns(5 + works.length, 28, 16), stickyRowsCount: 1, stickyColumnsCount: 1 },
    { sheet: 'Davamiyyət', data: attendance, columns: columns(lessons.length, 28, 13), stickyRowsCount: 1, stickyColumnsCount: 1 },
  ]).toBuffer();
}

/** Çap üçün yekun cədvəl: ortalama, kateqoriyalar və qayıb sayı. */
export function journalPdf({ group, rows, average }: Journal, now = new Date()): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40, info: { Title: `${group.course}, ${group.name}` } });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk)).on('end', () => resolve(Buffer.concat(chunks))).on('error', reject);
    doc.registerFont('title', font('ticket-title')).registerFont('text', font('ticket-text'));
    const show = (value: number | null) => (value === null ? '–' : showScore(value, group.scale));
    const columns = [{ title: 'Şagird', width: 175 }, { title: 'Ortalama', width: 60 }, ...GRADE_CATEGORIES.map((key) => ({ title: `${CATEGORY[key]} ${group.weights[key]}%`, width: 58 })), { title: 'Qayıb', width: 45 }];
    const line = (cells: string[], y: number, size = 10) => {
      let x = 40;
      doc.font('text').fontSize(size).fillColor('#1d0808');
      cells.forEach((cell, index) => {
        doc.text(cell, x, y, { width: columns[index]!.width - 6, height: size > 9 ? 14 : 24, ellipsis: true, align: index ? 'right' : 'left' });
        x += columns[index]!.width;
      });
    };
    const header = (top: number) => {
      line(columns.map((column) => column.title), top, 9);
      doc.moveTo(40, top + 27).lineTo(555, top + 27).strokeColor('#1d0808').lineWidth(1).stroke();
      return top + 34;
    };
    doc.font('title').fontSize(24).fillColor('#7d0f16').text(group.course, 40, 40, { width: 515 }).font('text').fontSize(12).fillColor('#1d0808').text(`${group.name}. Qrupun ortalaması: ${show(average)} / ${SCALE_MAX[group.scale]}. Tarix: ${day(now.toISOString())}`, { width: 515 });
    let y = header(doc.y + 18);
    for (const row of rows) {
      if (y > 780) {
        doc.addPage();
        y = header(40);
      }
      line([row.student.name, show(row.average), ...GRADE_CATEGORIES.map((key) => show(row.categories[key])), String(Object.values(row.attendance).filter((status) => status === 'ABSENT').length)], y);
      doc.moveTo(40, y + 17).lineTo(555, y + 17).strokeColor('#d8c2bd').lineWidth(0.5).stroke();
      y += 23;
    }
    doc.end();
  });
}
