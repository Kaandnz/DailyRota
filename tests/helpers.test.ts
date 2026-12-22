import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyState, type Item, type State } from '../lib/core/types';
import {
  amountToInput,
  formatAmountInput,
  parseAmountInput,
  parseQuantity,
} from '../lib/core/amount';
import { createDraft, draftOperation } from '../lib/core/draft';
import {
  calendarMap,
  dailyAllowance,
  dayRoute,
  daySentence,
  goalPace,
  habitStreak,
  occurrences,
  relativeDay,
} from '../lib/core/insights';
import { searchItems } from '../lib/core/search';
import { exportCsv } from '../lib/core/csv';
import { badgeCount, dueReminders, reminderTime } from '../lib/core/reminders';
import { applyOperations } from '../lib/core/engine';

const base = '2026-12-22';
const make = (
  items: (Partial<Item> & Pick<Item, 'kind' | 'title'>)[],
): State => ({
  ...emptyState(),
  items: items.map((item, n) => ({
    id: `i${n}`,
    createdAt: '2026-12-20T10:00:00.000Z',
    ...item,
  })),
});

void test('tutar alanı yazarken binlik ayırır, kuruşu korur', () => {
  let shown = '';
  for (const key of '1234567,891')
    shown = formatAmountInput(shown + key, shown);
  assert.equal(shown, '1.234.567,89');
  assert.equal(parseAmountInput(shown), 123456789);
  assert.equal(parseAmountInput('1.250,5'), 125050);
  assert.equal(parseAmountInput(''), undefined);
  assert.equal(amountToInput(125050), '1.250,50');
  assert.equal(parseQuantity('2,5'), 2.5);
  assert.equal(parseQuantity('84.200'), 84200);
  assert.equal(parseQuantity('abc'), undefined);
});

void test('form yalnızca değişen alanları günceller', () => {
  const state = make([
    {
      kind: 'expense',
      title: 'Market',
      category: 'Market',
      amount: 35000,
      date: base,
    },
  ]);
  const item = state.items[0];
  const draft = createDraft('expense', item, true);
  assert.equal(draft.title, '', 'kategoriden gelen ad boş görünür');
  assert.equal(draftOperation(draft, item), null);
  assert.deepEqual(draftOperation({ ...draft, category: 'Yemek' }, item), {
    type: 'update',
    id: 'i0',
    changes: { title: 'Yemek', category: 'Yemek' },
  });
  assert.deepEqual(draftOperation({ ...draft, amount: '1.000' }, item), {
    type: 'update',
    id: 'i0',
    changes: { amount: 100000 },
  });
});
void test('form eksik ve çelişkili alanları açıkça söyler', () => {
  const draft = createDraft('expense');
  assert.throws(() => draftOperation(draft), /Tutarı yaz/);
  assert.throws(
    () =>
      draftOperation({
        ...draft,
        amount: '100',
        lines: [{ id: 'a', title: 'Süt', amount: '150' }],
      }),
    /aşıyor/,
  );
  assert.throws(
    () => draftOperation({ ...createDraft('transfer'), amount: '10' }),
    /hesabı seç/,
  );
  assert.throws(
    () =>
      draftOperation({
        ...createDraft('task'),
        title: 'Ara',
        date: '',
        time: '10:00',
      }),
    /gün seç/,
  );
  assert.throws(() => draftOperation(createDraft('debt')), /Kişinin adını/);
});
void test('her form geçerli bir kayıt üretir', () => {
  const state = make([
    { kind: 'account', title: 'A' },
    { kind: 'account', title: 'B' },
  ]);
  for (const [kind, fields] of [
    ['expense', { amount: '10' }],
    ['income', { amount: '10' }],
    ['transfer', { amount: '10', accountId: 'i0', toAccountId: 'i1' }],
    ['bill', { title: 'Su', amount: '10', installmentCount: '3' }],
    ['subscription', { title: 'Müzik', amount: '10' }],
    ['debt', { title: 'Ali', amount: '10' }],
    ['account', { title: 'C', balance: '5', negative: true }],
    ['budget', { amount: '10' }],
    ['task', { title: 'Ara' }],
    ['event', { title: 'Dişçi', time: '10:00' }],
    ['habit', { title: 'Koş', target: '3' }],
    ['goal', { title: 'Kitap', unit: 'kitap', target: '12' }],
    ['shopping', { title: 'Süt', quantity: '1,5', unit: 'litre' }],
    ['stock', { title: 'Kahve' }],
    ['inventory', { title: 'Dolap' }],
    ['vehicle', { title: 'Araba', mileage: '84.200' }],
    ['note', { notes: 'İlk satır\nİkinci' }],
  ] as const) {
    const operation = draftOperation({ ...createDraft(kind), ...fields });
    assert.ok(operation, kind);
    const next = applyOperations(state, [operation], 'manual', kind);
    assert.equal(next.items.at(-1)?.kind, kind);
  }
});

void test('tekrarlar takvime taksit sayısı kadar yansır', () => {
  const state = make([
    {
      kind: 'bill',
      title: 'Taksit',
      amount: 1000,
      date: '2026-12-31',
      repeat: 'monthly',
      installmentCount: 3,
      paidCount: 1,
    },
  ]);
  assert.deepEqual(
    occurrences(state.items[0], base, '2027-12-31').map((o) => o.date),
    ['2026-12-31', '2027-01-31'],
  );
  assert.equal(
    calendarMap(state, base, '2027-01-31').get('2027-01-31')?.[0].projected,
    true,
  );
});
void test('günlük pay bekleyen ödemeleri ayırır', () => {
  const state = make([
    { kind: 'expense', title: 'Dün', amount: 100000, date: '2026-12-21' },
    { kind: 'expense', title: 'Bugün', amount: 5000, date: base },
    { kind: 'bill', title: 'Su', amount: 100000, date: '2026-12-28' },
    {
      kind: 'debt',
      title: 'Ali',
      amount: 999999,
      status: 'receivable',
      date: base,
    },
  ]);
  assert.equal(dailyAllowance(state, base), undefined);
  state.settings.monthlyBudget = 1200000;
  // (12.000 − 1.000 dün − 1.000 fatura) / 10 gün = günde 1.000
  assert.deepEqual(dailyAllowance(state, base), {
    perDay: 100000,
    left: 95000,
    reserved: 100000,
    daysLeft: 10,
  });
});
void test('günün rotası, özeti ve rozeti aynı kayıtları sayar', () => {
  const state = make([
    { kind: 'task', title: 'Rapor', date: '2026-12-21' },
    { kind: 'event', title: 'Dişçi', date: base, time: '15:00' },
    { kind: 'task', title: 'Çöp', date: base },
    { kind: 'task', title: 'Yarınki', date: '2026-12-23' },
    { kind: 'bill', title: 'Su', amount: 1000, date: base },
    { kind: 'bill', title: 'Gaz', amount: 2000, date: base },
  ]);
  const route = dayRoute(state, base, base);
  assert.deepEqual(
    [route.overdue.length, route.timed.length, route.untimed.length],
    [1, 1, 3],
  );
  assert.equal(badgeCount(state, base), 5);
  const sentence = daySentence(state, base);
  assert.match(sentence, /Bugün 2 iş var, ilki 15:00 Dişçi/);
  assert.match(sentence, /2 ödeme bugün, toplam ₺30/);
});
void test('seri, hedef hızı ve gün adları', () => {
  const habit = make([
    {
      kind: 'habit',
      title: 'Koş',
      completedDates: ['2026-12-19', '2026-12-20', '2026-12-21'],
    },
  ]).items[0];
  assert.equal(habitStreak(habit, base), 3, 'bugün bitmeden seri bozulmaz');
  assert.equal(habitStreak(habit, '2026-12-23'), 0);
  const goal = make([
    {
      kind: 'goal',
      title: 'Tatil',
      target: 600000,
      current: 0,
      date: '2027-06-22',
      unit: 'TL',
    },
  ]).items[0];
  assert.equal(goalPace(goal, base)?.perMonth, 100000);
  assert.equal(relativeDay('2026-12-21', base), 'Dün');
  assert.equal(relativeDay('2027-03-15', base), '15 Mart 2027');
});

void test('arama bütün kelimeleri ve ürün satırlarını tarar', () => {
  const state = make([
    {
      kind: 'expense',
      title: 'Alışveriş',
      amount: 10000,
      date: base,
      purchaseLines: [{ title: 'Peynir', amount: 5000, category: 'Market' }],
    },
    { kind: 'note', title: 'Perde ölçüsü', notes: 'Salon 220x180' },
    { kind: 'task', title: 'Perde al', done: true },
  ]);
  assert.deepEqual(
    searchItems(state, 'peynir').map((i) => i.id),
    ['i0'],
  );
  assert.deepEqual(
    searchItems(state, 'PERDE').map((i) => i.id),
    ['i1', 'i2'],
  );
  assert.deepEqual(
    searchItems(state, 'salon perde').map((i) => i.id),
    ['i1'],
  );
  assert.deepEqual(searchItems(state, '  '), []);
});
void test('CSV formül çalıştırmaz ve Türkçe Excel biçimindedir', () => {
  const csv = exportCsv(
    make([
      { kind: 'account', title: 'Banka' },
      {
        kind: 'expense',
        title: '=HYPERLINK("x");kötü',
        amount: 123450,
        date: base,
        accountId: 'i0',
      },
    ]),
  );
  assert.ok(csv.startsWith('\uFEFFTarih;Tür'));
  assert.match(csv, /1234,50;Banka/);
  assert.match(csv, /"'=HYPERLINK\(""x""\);kötü"/);
});
void test('hatırlatma bir kez ve en fazla bir saat gecikmeyle çalar', () => {
  const state = make([
    {
      kind: 'event',
      title: 'Dişçi',
      date: base,
      time: '15:00',
      reminder: 60,
    },
    { kind: 'task', title: 'Hatırlatmasız', date: base, time: '15:00' },
  ]);
  const at = Date.parse('2026-12-22T14:00:00+03:00');
  assert.equal(reminderTime(state.items[0]), at);
  assert.deepEqual(dueReminders(state, at - 1000, new Set()), []);
  const [first] = dueReminders(state, at + 1000, new Set());
  assert.equal(first.title, 'Dişçi');
  assert.match(first.body, /Bugün 15:00/);
  assert.deepEqual(dueReminders(state, at + 1000, new Set([first.key])), []);
  assert.deepEqual(dueReminders(state, at + 3700000, new Set()), []);
});
