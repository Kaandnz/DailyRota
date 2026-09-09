import type { State, Item } from './types';
import {
  today,
  addDays,
  monthStart,
  weekStart,
  money,
  dateLabel,
} from './date';
export function finance(state: State, base = today()) {
  const month = base.slice(0, 7);
  const tx = state.items.filter(
    (i) =>
      ['income', 'expense'].includes(i.kind) &&
      i.date?.startsWith(month) &&
      i.date <= base,
  );
  const expenses = tx.filter((i) => i.kind === 'expense');
  const expense = expenses.reduce((sum, i) => sum + (i.amount || 0), 0);
  const income = tx
    .filter((i) => i.kind === 'income')
    .reduce((sum, i) => sum + (i.amount || 0), 0);
  const byCategory: Record<string, number> = {};
  expenses.forEach((i) => {
    if (i.purchaseLines && i.purchaseLines.length > 0) {
      let linesTotal = 0;
      for (const line of i.purchaseLines) {
        const cat = line.category || 'Diğer';
        byCategory[cat] = (byCategory[cat] || 0) + (line.amount || 0);
        linesTotal += line.amount || 0;
      }
      const remainder = (i.amount || 0) - linesTotal;
      if (remainder > 0) {
        const remCat = 'Diğer';
        byCategory[remCat] = (byCategory[remCat] || 0) + remainder;
      }
    } else {
      const k = i.category || 'Diğer';
      byCategory[k] = (byCategory[k] || 0) + (i.amount || 0);
    }
  });
  return {
    expense,
    income,
    remaining: state.settings.monthlyBudget - expense,
    byCategory,
    expenses,
    daily: expenses
      .filter((i) => i.date === base)
      .reduce((s, i) => s + (i.amount || 0), 0),
    weekly: state.items
      .filter(
        (i) =>
          i.kind === 'expense' &&
          i.date &&
          i.date >= weekStart(base) &&
          i.date <= base,
      )
      .reduce((s, i) => s + (i.amount || 0), 0),
  };
}
export function upcoming(state: State, base = today(), days = 7) {
  return state.items
    .filter(
      (i) =>
        ['bill', 'subscription', 'debt'].includes(i.kind) &&
        !i.done &&
        i.date &&
        i.date <= addDays(base, days),
    )
    .sort((a, b) => (a.date || '').localeCompare(b.date || ''));
}
export function agenda(state: State, base = today()) {
  return state.items
    .filter(
      (i) =>
        ['task', 'event'].includes(i.kind) &&
        !i.done &&
        i.date &&
        i.date <= base,
    )
    .sort(
      (a, b) =>
        (a.time || '99:99').localeCompare(b.time || '99:99') ||
        Number(b.priority === 'high') - Number(a.priority === 'high'),
    );
}
export function calendarItems(state: State, day: string) {
  return state.items.filter(
    (i) =>
      [
        'task',
        'event',
        'bill',
        'subscription',
        'debt',
        'goal',
        'vehicle',
        'inventory',
      ].includes(i.kind) &&
      !i.done &&
      (i.date === day || i.endDate === day),
  );
}
export function briefing(state: State, base = today()): string {
  const tasks = agenda(state, base);
  const payments = upcoming(state, base);
  const shops = state.items.filter((i) => i.kind === 'shopping' && !i.done);
  const f = finance(state, base);
  return `${tasks.length ? `Bugün ve öncesinden ${tasks.length} açık planın var.` : 'Bugün için açık planın yok.'} ${tasks.find((i) => i.time) ? `${tasks.find((i) => i.time)!.time} · ${tasks.find((i) => i.time)!.title}.` : ''} ${shops.length ? `Alışveriş listende ${shops.length} ürün var.` : ''} ${payments.length ? `${dateLabel(payments[0].date)}: ${payments[0].title}, ${money(payments[0].amount)}.` : 'Önümüzdeki 7 gün için bekleyen ödemen yok.'} ${state.settings.monthlyBudget ? `Aylık bütçende ${money(f.remaining)} kaldı.` : 'Finans bölümünden ilk bütçeni belirleyebilirsin.'}`.trim();
}
export function shoppingTotal(items: Item[]): number {
  return items
    .filter((i) => i.kind === 'shopping' && !i.done)
    .reduce((s, i) => s + (i.quantity ?? 1) * (i.price || 0), 0);
}
export function monthlySubscriptions(items: Item[]): number {
  return items
    .filter((i) => i.kind === 'subscription' && !i.done)
    .reduce(
      (s, i) =>
        s + Math.round((i.amount || 0) / (i.repeat === 'yearly' ? 12 : 1)),
      0,
    );
}
export { monthStart };
