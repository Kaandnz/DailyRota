import type { Item, Kind, State } from './types';
import { addDays, addMonths, money, monthStart, nextDate, today } from './date';
import { finance } from './selectors';

export const paymentKinds: Kind[] = ['bill', 'subscription', 'debt'];
export const isPayment = (item: Item) => paymentKinds.includes(item.kind);
export const isPlan = (item: Item) =>
  item.kind === 'task' || item.kind === 'event';
/** Cepten çıkacak ödeme mi? Alacaklar bu sayıma girmez. */
export const isOutgoing = (item: Item) =>
  isPayment(item) && !(item.kind === 'debt' && item.status === 'receivable');

export interface Occurrence {
  item: Item;
  date: string;
  /** Kayıttaki tarih değil, tekrar kuralından hesaplanan gelecek tarih. */
  projected: boolean;
}

/** Tekrarlayan kaydın [from, to] aralığına düşen tarihleri. */
export function occurrences(
  item: Item,
  from: string,
  to: string,
): Occurrence[] {
  if (item.done || !item.date) return [];
  const list: Occurrence[] = [];
  const repeat =
    item.kind === 'subscription' && (!item.repeat || item.repeat === 'none')
      ? 'monthly'
      : item.repeat;
  const anchor = item.anchorDay ?? Number(item.date.slice(-2));
  let left =
    item.installmentCount !== undefined
      ? Math.max(1, item.installmentCount - (item.paidCount || 0))
      : Infinity;
  let date = item.date;
  for (let n = 0; date <= to && left > 0 && n < 1500; n++) {
    if (date >= from) list.push({ item, date, projected: n > 0 });
    if (!repeat || repeat === 'none') break;
    date = nextDate(date, repeat, anchor);
    left--;
  }
  return list;
}

const calendarKinds: Kind[] = [
  'task',
  'event',
  'bill',
  'subscription',
  'debt',
  'goal',
  'vehicle',
];
/** Takvim için gün → kayıtlar; garanti bitişleri de dahildir. */
export function calendarMap(
  state: State,
  from: string,
  to: string,
): Map<string, Occurrence[]> {
  const map = new Map<string, Occurrence[]>();
  const add = (entry: Occurrence) => {
    const list = map.get(entry.date);
    if (list) list.push(entry);
    else map.set(entry.date, [entry]);
  };
  for (const item of state.items) {
    if (calendarKinds.includes(item.kind))
      for (const entry of occurrences(item, from, to)) add(entry);
    if (item.endDate && item.endDate >= from && item.endDate <= to)
      add({ item, date: item.endDate, projected: false });
  }
  for (const list of map.values())
    list.sort(
      (a, b) =>
        (a.item.time || '99').localeCompare(b.item.time || '99') ||
        Number(b.item.priority === 'high') - Number(a.item.priority === 'high'),
    );
  return map;
}

export const completedDay = (item: Item) =>
  item.completedAt ? today(new Date(item.completedAt)) : undefined;

export interface DayRoute {
  day: string;
  overdue: Item[];
  timed: Occurrence[];
  untimed: Occurrence[];
  done: Item[];
}
/** Bir günün rotası: gecikenler (yalnız bugün), saatliler, saatsizler, bitenler. */
export function dayRoute(state: State, day: string, now = today()): DayRoute {
  const entries = (calendarMap(state, day, day).get(day) || []).filter(
    (e) => isPlan(e.item) || isPayment(e.item),
  );
  return {
    day,
    overdue:
      day === now
        ? state.items
            .filter(
              (i) =>
                (isPlan(i) || isPayment(i)) &&
                !i.done &&
                i.date &&
                i.date < now,
            )
            .sort((a, b) => (a.date || '').localeCompare(b.date || ''))
        : [],
    timed: entries.filter((e) => e.item.time),
    untimed: entries.filter((e) => !e.item.time),
    done: state.items
      .filter((i) => isPlan(i) && i.done && completedDay(i) === day)
      .sort((a, b) => (a.completedAt || '').localeCompare(b.completedAt || '')),
  };
}

export interface Allowance {
  /** Bugün için kalan; eksiye düşebilir. */
  left: number;
  perDay: number;
  /** Ay sonuna dek ödenecek fatura, abonelik ve borçlar. */
  reserved: number;
  daysLeft: number;
}
/** Aylık bütçeden bekleyen ödemeler düşülünce güne kalan harcama payı. */
export function dailyAllowance(
  state: State,
  base = today(),
): Allowance | undefined {
  const budget = state.settings.monthlyBudget;
  if (!budget) return undefined;
  const f = finance(state, base);
  const end = addDays(addMonths(monthStart(base), 1), -1);
  const daysLeft = Number(end.slice(-2)) - Number(base.slice(-2)) + 1;
  const reserved = state.items
    .filter(isOutgoing)
    .flatMap((i) => occurrences(i, '0000-01-01', end))
    .reduce((sum, e) => sum + (e.item.amount || 0), 0);
  const perDay = Math.floor(
    (budget - (f.expense - f.daily) - reserved) / daysLeft,
  );
  return { left: perDay - f.daily, perDay, reserved, daysLeft };
}

export interface MonthTotals {
  month: string;
  expense: number;
  income: number;
}
export function monthTotals(
  state: State,
  month: string,
  count = 6,
): MonthTotals[] {
  const totals = Array.from({ length: count }, (_, n) => ({
    month: addMonths(month, n - count + 1).slice(0, 7),
    expense: 0,
    income: 0,
  }));
  const index = new Map(totals.map((t) => [t.month, t]));
  for (const item of state.items) {
    const total = index.get((item.date || '').slice(0, 7));
    if (!total) continue;
    if (item.kind === 'expense') total.expense += item.amount || 0;
    if (item.kind === 'income') total.income += item.amount || 0;
  }
  return totals;
}

/** Ayın 1'inden `base` gününe kadar biriken gider; dizi günlere karşılık gelir. */
export function cumulativeSpending(state: State, base: string): number[] {
  const month = base.slice(0, 7);
  const days = Array.from({ length: Number(base.slice(-2)) }, () => 0);
  for (const item of state.items)
    if (
      item.kind === 'expense' &&
      item.date?.startsWith(month) &&
      item.date <= base
    )
      days[Number(item.date.slice(-2)) - 1] += item.amount || 0;
  let sum = 0;
  return days.map((amount) => (sum += amount));
}

/** Geçen ayın aynı gününe göre en çok değişen kategorileri sözle anlatır. */
export function spendingNotes(state: State, base = today()): string[] {
  const now = finance(state, base);
  const before = finance(state, addMonths(base, -1));
  const notes: string[] = [];
  const budget = state.settings.monthlyBudget;
  const day = Number(base.slice(-2));
  const end = Number(addDays(addMonths(monthStart(base), 1), -1).slice(-2));
  if (budget && now.expense > budget)
    notes.push(`Aylık bütçeni ${money(now.expense - budget)} aştın.`);
  else if (budget && day >= 5 && day < end && now.expense) {
    const projected = Math.round((now.expense / day) * end);
    if (projected > budget)
      notes.push(
        `Bu hızla ay sonunda gider ${money(projected)} olur, bütçeni ${money(projected - budget)} aşar.`,
      );
  }
  const changes = Object.entries(now.byCategory)
    .map(([name, amount]) => ({
      name,
      amount,
      old: before.byCategory[name] || 0,
    }))
    .filter((c) => c.old >= 10000 && Math.abs(c.amount - c.old) >= 10000)
    .map((c) => ({ ...c, percent: Math.round((c.amount / c.old - 1) * 100) }))
    .filter((c) => Math.abs(c.percent) >= 15)
    .sort((a, b) => Math.abs(b.amount - b.old) - Math.abs(a.amount - a.old));
  for (const c of changes.slice(0, 2))
    notes.push(
      `${c.name} geçen ayın aynı gününe göre %${Math.abs(c.percent)} ${c.percent > 0 ? 'arttı' : 'azaldı'}.`,
    );
  for (const limit of state.items.filter((i) => i.kind === 'budget')) {
    const name = limit.category || limit.title;
    const used = now.byCategory[name] || 0;
    if (limit.amount && used >= limit.amount * 0.9)
      notes.push(
        used > limit.amount
          ? `${name} bütçesi ${money(used - limit.amount)} aşıldı.`
          : `${name} bütçesinin %${Math.floor((used / limit.amount) * 100)} kadarı kullanıldı.`,
      );
  }
  return notes.slice(0, 4);
}

export function habitStreak(item: Item, base = today()): number {
  const days = new Set(item.completedDates);
  let day = days.has(base) ? base : addDays(base, -1);
  let streak = 0;
  while (days.has(day)) {
    streak++;
    day = addDays(day, -1);
  }
  return streak;
}

/** Hedefe tarihine kadar ulaşmak için ayda gereken miktar. */
export function goalPace(
  item: Item,
  base = today(),
): { left: number; months: number; perMonth: number } | undefined {
  const left = (item.target || 0) - (item.current || 0);
  if (left <= 0 || !item.date || item.date <= base) return undefined;
  const days =
    (Date.parse(item.date + 'T12:00:00Z') - Date.parse(base + 'T12:00:00Z')) /
    86400000;
  const months = Math.max(1, Math.round(days / 30.4));
  return { left, months, perMonth: Math.ceil(left / months) };
}

/** Ana ekrandaki tek cümlelik özet; yalnızca söylenecek bir şey varsa dolar. */
export function daySentence(state: State, base = today()): string {
  const route = dayRoute(state, base, base);
  const plans = [...route.timed, ...route.untimed].filter((e) =>
    isPlan(e.item),
  );
  const parts: string[] = [];
  const next = route.timed.find((e) => isPlan(e.item));
  if (plans.length)
    parts.push(
      next
        ? `Bugün ${plans.length} iş var, ilki ${next.item.time} ${next.item.title}.`
        : `Bugün ${plans.length} iş var.`,
    );
  else if (route.done.length)
    parts.push(`Bugünün işleri bitti, ${route.done.length} iş tamamlandı.`);
  if (route.overdue.length)
    parts.push(`${route.overdue.length} kayıt önceki günlerden bekliyor.`);
  const payments = state.items
    .filter(
      (i) =>
        isOutgoing(i) &&
        !i.done &&
        i.date &&
        i.date >= base &&
        i.date <= addDays(base, 7),
    )
    .sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const [payment] = payments;
  const same = payments.filter((i) => i.date === payment?.date);
  if (same.length > 1)
    parts.push(
      `${same.length} ödeme ${dueLabel(payment.date!, base)}, toplam ${money(same.reduce((s, i) => s + (i.amount || 0), 0))}.`,
    );
  else if (payment)
    parts.push(
      `${payment.title} ödemesi ${dueLabel(payment.date!, base)}, ${money(payment.amount)}.`,
    );
  const shopping = state.items.filter(
    (i) => i.kind === 'shopping' && !i.done,
  ).length;
  if (shopping) parts.push(`Alışverişte ${shopping} ürün var.`);
  return parts.slice(0, 3).join(' ');
}

export const weekdayName = (day: string, style: 'long' | 'short' = 'long') =>
  new Intl.DateTimeFormat('tr-TR', { weekday: style, timeZone: 'UTC' }).format(
    new Date(day + 'T12:00:00Z'),
  );
export const longDate = (day: string) =>
  new Intl.DateTimeFormat('tr-TR', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(day + 'T12:00:00Z'));
export const monthName = (month: string) =>
  new Intl.DateTimeFormat('tr-TR', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(month.slice(0, 7) + '-15T12:00:00Z'));
/** "Bugün", "Dün", "Yarın", "Cuma", "14 Mart" veya "14 Mart 2025". */
export function relativeDay(day?: string, base = today()): string {
  if (!day) return 'Tarihsiz';
  if (day === base) return 'Bugün';
  if (day === addDays(base, 1)) return 'Yarın';
  if (day === addDays(base, -1)) return 'Dün';
  if (day > base && day <= addDays(base, 6)) return weekdayName(day);
  return day.slice(0, 4) === base.slice(0, 4)
    ? longDate(day)
    : `${longDate(day)} ${day.slice(0, 4)}`;
}
/** Güne kalan süre: "3 gün kaldı", "2 gün gecikti". */
export function dueLabel(day: string, base = today()): string {
  const days = Math.round(
    (Date.parse(day + 'T12:00:00Z') - Date.parse(base + 'T12:00:00Z')) /
      86400000,
  );
  if (days === 0) return 'bugün';
  if (days === 1) return 'yarın';
  return days > 0 ? `${days} gün sonra` : `${-days} gün gecikti`;
}
