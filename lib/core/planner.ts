import type { Item, State } from './types';
import { addDays, money, today, weekStart } from './date';
export interface PlannedSlot {
  item: Item;
  date: string;
  time: string;
  fixed: boolean;
  duration: number;
  conflict?: boolean;
}
const minutes = (time: string) =>
  Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const clock = (value: number) =>
  `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
const duration = (item: Item) =>
  ['bill', 'subscription', 'debt'].includes(item.kind)
    ? 15
    : item.kind === 'event'
      ? 60
      : 45;
export function suggestedPlan(
  state: State,
  base = today(),
  weekly = false,
  now?: Date,
) {
  const end = weekly ? addDays(weekStart(base), 6) : base;
  const relevant = state.items.filter(
    (i) =>
      ['task', 'event', 'bill', 'subscription', 'debt'].includes(i.kind) &&
      !i.done &&
      i.date &&
      i.date <= end,
  );
  const fixed: PlannedSlot[] = relevant
    .filter((i) => i.time && i.date! >= base)
    .map((item) => ({
      item,
      date: item.date!,
      time: item.time!,
      fixed: true,
      duration: duration(item),
    }));
  for (const slot of fixed)
    slot.conflict = fixed.some(
      (other) =>
        other.item.id !== slot.item.id &&
        other.date === slot.date &&
        minutes(slot.time) < minutes(other.time) + other.duration &&
        minutes(slot.time) + slot.duration > minutes(other.time),
    );
  const flexible = relevant
    .filter((i) => !fixed.some((f) => f.item.id === i.id))
    .sort(
      (a, b) =>
        Number(b.date! < base) - Number(a.date! < base) ||
        Number(b.priority === 'high') - Number(a.priority === 'high') ||
        (a.date || '').localeCompare(b.date || ''),
    );
  const slots = [...fixed];
  const overflow: Item[] = [];
  const maxFlexible = weekly ? 3 : 6;
  for (const item of flexible) {
    let placed = false;
    for (
      let day = item.date! > base ? item.date! : base;
      day <= end;
      day = addDays(day, 1)
    ) {
      if (slots.filter((s) => s.date === day && !s.fixed).length >= maxFlexible)
        continue;
      let begin = 9 * 60;
      if (now && day === today(now)) {
        const parts = new Intl.DateTimeFormat('en-GB', {
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23',
          timeZone: 'Europe/Istanbul',
        }).format(now);
        begin = Math.max(begin, Math.ceil(minutes(parts) / 15) * 15);
      }
      for (let time = begin; time + duration(item) <= 21 * 60; time += 15) {
        if (
          slots.some(
            (s) =>
              s.date === day &&
              time < minutes(s.time) + s.duration + 15 &&
              time + duration(item) + 15 > minutes(s.time),
          )
        )
          continue;
        slots.push({
          item,
          date: day,
          time: clock(time),
          fixed: false,
          duration: duration(item),
        });
        placed = true;
        break;
      }
      if (placed) break;
    }
    if (!placed) overflow.push(item);
  }
  return {
    slots: slots.sort(
      (a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time),
    ),
    overflow,
  };
}
export function planSummary(state: State, base = today(), weekly = false) {
  const plan = suggestedPlan(
    state,
    base,
    weekly,
    base === today() ? new Date() : undefined,
  );
  if (!plan.slots.length && !plan.overflow.length)
    return 'Bu dönem için açık görevin veya ödemen yok.';
  return (
    'Sabit randevularını koruyup aralarda 15 dakika boşluk bırakan önerim:\n' +
    plan.slots
      .map(
        (s) =>
          `${weekly ? s.date + ' · ' : ''}${s.time} — ${s.item.title}${s.item.amount ? ' · ' + money(s.item.amount) : ''}${s.fixed ? ' (sabit)' : ' (öneri)'}${s.conflict ? ' · Saat çakışması var' : ''}`,
      )
      .join('\n') +
    (plan.overflow.length
      ? '\n\nDaha sakin bir güne bırakılabilecekler: ' +
        plan.overflow.map((i) => i.title).join(', ') +
        '.'
      : '') +
    '\nÖnerilen saatler kayıtlarını değiştirmez; istediğin görevi sesle başka bir saate taşıyabilirsin.'
  );
}
