import type { State } from './types';
import { today } from './date';
const escape = (s: string) =>
  s
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
export function exportCalendar(state: State) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Rota//DailyTracker//TR',
    'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:Rota',
    'X-WR-TIMEZONE:Europe/Istanbul',
  ];
  for (const i of state.items.filter(
    (i) =>
      ['task', 'event', 'bill', 'subscription', 'goal', 'vehicle'].includes(
        i.kind,
      ) &&
      !i.done &&
      i.date,
  )) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${i.id}@rota`,
      `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').split('.')[0]}Z`,
      `SUMMARY:${escape(i.title)}`,
    );
    const day = i.date!.replace(/-/g, '');
    if (i.time) {
      const date = new Date(`${i.date}T${i.time}:00+03:00`);
      lines.push(
        `DTSTART:${date.toISOString().replace(/[-:]/g, '').split('.')[0]}Z`,
        `DTEND:${new Date(date.getTime() + 3600000).toISOString().replace(/[-:]/g, '').split('.')[0]}Z`,
      );
    } else lines.push(`DTSTART;VALUE=DATE:${day}`);
    if (i.notes) lines.push(`DESCRIPTION:${escape(i.notes)}`);
    if (i.repeat && i.repeat !== 'none') {
      let rule = `RRULE:FREQ=${{ daily: 'DAILY', weekly: 'WEEKLY', monthly: 'MONTHLY', yearly: 'YEARLY' }[i.repeat]}`;
      if (i.installmentCount)
        rule += `;COUNT=${Math.max(1, i.installmentCount - (i.paidCount || 0))}`;
      lines.push(rule);
    }
    if (i.reminder !== undefined)
      lines.push(
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        `DESCRIPTION:${escape(i.title)}`,
        `TRIGGER:-PT${i.reminder}M`,
        'END:VALARM',
      );
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}
export function download(
  content: string,
  name: string,
  type = 'application/json',
) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function downloadCalendar(state: State) {
  download(
    exportCalendar(state),
    `rota-takvim-${today()}.ics`,
    'text/calendar;charset=utf-8',
  );
}
