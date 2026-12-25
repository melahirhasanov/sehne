const escape = (text: string) => text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const stamp = (date: Date) => date.toISOString().replace(/[-:]|\.\d{3}/g, '');

/** RFC 5545: sətir 75 baytdan uzun olmur, hərfin ortasından bölünmür. */
function foldLine(line: string): string {
  const lines: string[] = [];
  let current = '';
  for (const letter of line) {
    if (Buffer.byteLength(current + letter) > 74) {
      lines.push(current);
      current = ' ';
    }
    current += letter;
  }
  return [...lines, current].join('\r\n');
}

export function toIcs(event: { id: string; title: string; summary: string; location: string; url: string; startsAt: Date; endsAt: Date; updatedAt: Date; version: number; cancelled: boolean }): string {
  return `${[
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Sehne//Tedbirler//AZ',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${event.id}@sehne`,
    `DTSTAMP:${stamp(event.updatedAt)}`,
    `SEQUENCE:${event.version}`,
    `DTSTART:${stamp(event.startsAt)}`,
    `DTEND:${stamp(event.endsAt)}`,
    `SUMMARY:${escape(event.title)}`,
    `DESCRIPTION:${escape(`${event.summary}\n${event.url}`)}`,
    ...(event.location ? [`LOCATION:${escape(event.location)}`] : []),
    `URL:${event.url}`,
    `STATUS:${event.cancelled ? 'CANCELLED' : 'CONFIRMED'}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].map(foldLine).join('\r\n')}\r\n`;
}
