import type { Item, State } from './types';
import { money, today } from './date';
import { dayRoute, isOutgoing, isPlan } from './insights';

export interface Reminder {
  key: string;
  title: string;
  body: string;
  /** Uygulamada açılacak yer. */
  url: string;
}
/** Hatırlatmanın çalacağı an; saati olmayan kayıt sabah 09:00 sayılır. */
export function reminderTime(item: Item): number | undefined {
  if (item.done || !item.date || item.reminder === undefined) return undefined;
  return (
    Date.parse(`${item.date}T${item.time || '09:00'}:00+03:00`) -
    item.reminder * 60000
  );
}
/** Vakti gelmiş ve bir saatten eski olmayan hatırlatmalar. */
export function dueReminders(
  state: State,
  now: number,
  delivered: ReadonlySet<string>,
  late = 3600000,
): Reminder[] {
  return state.items.flatMap((item) => {
    const at = reminderTime(item);
    if (at === undefined || now < at || now - at > late) return [];
    const key = `${item.id}|${item.date}|${item.time || ''}|${item.reminder}`;
    if (delivered.has(key)) return [];
    const day = item.date === today(new Date(now)) ? 'Bugün' : 'Yakında';
    return [
      {
        key,
        title: item.title,
        body: [
          item.time ? `${day} ${item.time}` : day,
          item.amount ? money(item.amount) : '',
        ]
          .filter(Boolean)
          .join(' · '),
        url: isPlan(item) ? '/#/home' : '/#/finance/payments',
      },
    ];
  });
}
/** Uygulama simgesindeki sayı: bugünün ve gecikenlerin açık kayıtları. */
export function badgeCount(state: State, base = today()): number {
  const route = dayRoute(state, base, base);
  return [...route.timed, ...route.untimed]
    .map((e) => e.item)
    .concat(route.overdue)
    .filter((i) => isPlan(i) || isOutgoing(i)).length;
}
