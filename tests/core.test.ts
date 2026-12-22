import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyState, type Item, type Operation } from '../lib/core/types';
import {
  applyOperations,
  undo,
  accountBalance,
  needsConfirmation,
} from '../lib/core/engine';
import { parseAmount, today, addMonths } from '../lib/core/date';
import { parseDate, parseTime } from '../lib/core/when';
import { parseCommand } from '../lib/assistant/parser';
import { validateImport } from '../lib/core/validation';
import {
  finance,
  briefing,
  monthlySubscriptions,
  shoppingTotal,
} from '../lib/core/selectors';
import { exportCalendar } from '../lib/core/calendar';
const now = new Date('2026-09-07T09:00:00Z');
const day = '2026-09-07';
function make(items: Partial<Item>[] = []) {
  const state = emptyState();
  state.items = items.map((i, n) => ({
    id: 'i' + n,
    kind: 'task',
    title: 'Görev',
    createdAt: now.toISOString(),
    date: day,
    ...i,
  }));
  return state;
}
function parse(text: string, state = make(), ctx = {}) {
  return parseCommand(text, state, ctx, day);
}
function createOf(text: string, state = make()) {
  const plan = parse(text, state);
  return plan.operations
    .filter((o) => o.type === 'create')
    .map((o) => (o as Extract<Operation, { type: 'create' }>).item);
}

void test('Turkish money formats preserve kuruş', () => {
  for (const [s, n] of [
    ['1.350 TL', 135000],
    ['420 lira', 42000],
    ['2.000 liralık', 200000],
    ['1.350,50 TL', 135050],
    ['99.90 TL', 9990],
    ['₺350', 35000],
  ] as const)
    assert.equal(parseAmount(s), n, s);
  assert.equal(parseAmount('yarın 15'), undefined);
});
void test('Istanbul day, month-end and temporal language', () => {
  assert.equal(today(new Date('2026-09-06T22:00Z')), day);
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(addMonths('2026-02-28', 1, 31), '2026-03-31');
  assert.equal(parseDate('yarın', day), '2026-09-08');
  assert.equal(parseDate('ayın 15’inde', day), '2026-09-15');
  assert.equal(parseDate('her pazar', day), '2026-09-13');
  assert.equal(parseTime('yarın saat 3’te'), '15:00');
  assert.equal(parseTime('her pazar saat 11’de'), '11:00');
  assert.equal(parseTime('akşam 7’ye'), '19:00');
});
void test('all supplied shopping paraphrases', () => {
  for (const s of [
    'Markete süt ekle.',
    'Süt almam lazım.',
    'Alışverişe süt yaz.',
  ]) {
    const items = createOf(s);
    assert.equal(items[0]?.kind, 'shopping', s);
    assert.equal(items[0]?.title, 'Süt', s);
  }
  const stock = createOf('Evde süt kalmadı.');
  assert.equal(stock.length, 2);
  assert.equal(stock[0].kind, 'stock');
  assert.equal(stock[0].title, 'Süt');
});
void test('shopping list can split unpunctuated and comma lists', () => {
  assert.deepEqual(
    createOf('Bugün marketten süt yumurta ve ekmek almam lazım.').map(
      (i) => i.title,
    ),
    ['Süt', 'Yumurta', 'Ekmek'],
  );
  assert.deepEqual(
    createOf('Alışverişe süt, yumurta ve ekmek ekle.').map((i) => i.title),
    ['Süt', 'Yumurta', 'Ekmek'],
  );
});
void test('duplicate shopping is not duplicated', () => {
  const s = make([{ kind: 'shopping', title: 'Süt', done: false }]);
  assert.equal(parse('Süt almam lazım.', s).operations.length, 0);
});
void test('stock-out atomically updates stock and shopping', () => {
  const state = make([
    { kind: 'stock', title: 'Deterjan', quantity: 2, status: 'available' },
  ]);
  const p = parse('Deterjan bitti.', state);
  assert.equal(p.operations.length, 2);
  const next = applyOperations(
    state,
    p.operations,
    'assistant',
    'Deterjan bitti',
    now,
  );
  assert.equal(next.items.find((i) => i.kind === 'stock')?.quantity, 0);
  assert.equal(next.items.filter((i) => i.kind === 'shopping').length, 1);
  assert.deepEqual(undo(next).items, state.items);
});
void test('income and expenses identify category and amount', () => {
  assert.equal(
    createOf('Bugün dışarıda 420 lira yemek yedim.')[0].category,
    'Yemek',
  );
  assert.equal(createOf('450 TL market harcadım.')[0].amount, 45000);
  assert.equal(createOf('55.000 TL maaşım yattı.')[0].kind, 'income');
});
void test('bill amount and due date', () => {
  const i = createOf(
    'Elektrik faturası 1.350 TL geldi, ayın 15’inde ödeyeceğim.',
  )[0];
  assert.equal(i.kind, 'bill');
  assert.equal(i.amount, 135000);
  assert.equal(i.date, '2026-09-15');
  assert.equal(i.title, 'Elektrik faturası');
});
void test('appointment and recurring reminder', () => {
  const event = createOf('Yarın saat 3’te dişçi randevum var.')[0];
  assert.equal(event.kind, 'event');
  assert.equal(event.date, '2026-09-08');
  assert.equal(event.time, '15:00');
  const task = createOf('Her pazar saat 11’de evi temizlemeyi hatırlat.')[0];
  assert.equal(task.repeat, 'weekly');
  assert.equal(task.date, '2026-09-13');
  assert.equal(task.time, '11:00');
});
void test('debt direction and name', () => {
  const a = createOf('Ahmet’e 500 lira borç verdim.')[0];
  assert.equal(a.title, 'Ahmet');
  assert.equal(a.status, 'receivable');
  const b = createOf('Mehmet bana 750 lira borçlu.')[0];
  assert.equal(b.title, 'Mehmet');
  assert.equal(b.status, 'receivable');
  const c = createOf('Ayşe’den 500 TL borç aldım.')[0];
  assert.equal(c.status, 'payable');
  assert.equal(c.title, 'Ayşe');
});
void test('subscription payment uses existing id', () => {
  const s = make([
    { kind: 'subscription', title: 'Spotify', amount: 9990, repeat: 'monthly' },
  ]);
  const p = parse('Spotify’ı ödedim.', s);
  assert.deepEqual(p.operations, [{ type: 'pay', id: 'i0' }]);
});
void test('compound trip shares time and creates all products', () => {
  const p = parse(
    'Yarın markete gideceğim. Süt, yumurta, ekmek ve deterjan ekle, akşam 7’ye de hatırlatma koy.',
  );
  assert.equal(p.operations.length, 5);
  const task = (p.operations.at(-1) as Extract<Operation, { type: 'create' }>)
    .item;
  assert.equal(task.kind, 'task');
  assert.equal(task.time, '19:00');
  assert.equal(task.date, '2026-09-08');
  assert.equal(task.reminder, 0);
});
void test('fuel and mileage are one atomic action group', () => {
  const s = make([{ kind: 'vehicle', title: 'Arabam', mileage: 84000 }]);
  const p = parse('Arabaya 2.000 liralık yakıt aldım, kilometre 84.200.', s);
  const next = applyOperations(s, p.operations, 'assistant', 'Yakıt', now);
  assert.equal(next.items.find((i) => i.kind === 'vehicle')?.mileage, 84200);
  assert.equal(next.items.find((i) => i.kind === 'expense')?.vehicleId, 'i0');
  assert.equal(next.items.find((i) => i.kind === 'expense')?.amount, 200000);
  assert.equal(undo(next).items.length, 1);
});
void test('short conversation context resolves defer', () => {
  const s = make([{ title: 'Ahmet’i ara' }]);
  const p = parse('Onu yarına ertele.', s, { lastId: 'i0' });
  assert.equal(p.operations[0].type, 'update');
  assert.equal(
    (p.operations[0] as Extract<Operation, { type: 'update' }>).changes.date,
    '2026-09-08',
  );
});
void test('postponing yarınki sporu cumaya chooses destination', () => {
  const s = make([{ title: 'Spor', date: '2026-09-08' }]);
  const p = parse('Yarınki sporu cumaya taşı.', s);
  assert.equal(
    (p.operations[0] as Extract<Operation, { type: 'update' }>)?.changes.date,
    '2026-09-11',
  );
});
void test('unrecognized or ambiguous commands cannot mutate', () => {
  assert.equal(parse('Dünyanın en iyi şehrini bul.').operations.length, 0);
  const s = make([{ title: 'Ev temizliği' }, { title: 'Ofis temizliği' }]);
  assert.equal(parse('Temizliği tamamla.', s).operations.length, 0);
});
void test('financial query only reads selected category and month', () => {
  const s = make([
    { kind: 'expense', title: 'Market', category: 'Market', amount: 35000 },
    { kind: 'expense', title: 'Yemek', category: 'Yemek', amount: 90000 },
    {
      kind: 'expense',
      title: 'Eski',
      category: 'Market',
      amount: 80000,
      date: '2026-08-01',
    },
  ]);
  const p = parse('Bu ay markete ne kadar para harcadım?', s);
  assert.equal(p.operations.length, 0);
  assert.match(p.reply, /350/);
  assert.doesNotMatch(p.reply, /1.250/);
});
void test('bulk low stocks and repeat purchase skip existing items', () => {
  const s = make([
    { kind: 'stock', title: 'Kahve', quantity: 0, status: 'out' },
    { kind: 'stock', title: 'Süt', quantity: 1, status: 'low' },
    { kind: 'shopping', title: 'Süt', done: false },
  ]);
  const p = parse(
    'Evde bitmek üzere olan ürünleri alışveriş listesine ekle.',
    s,
  );
  assert.equal(p.operations.length, 1);
  assert.equal(
    (p.operations[0] as Extract<Operation, { type: 'create' }>).item.title,
    'Kahve',
  );
});
void test('confirmation covers money, destructive and multi actions', () => {
  assert.equal(
    needsConfirmation([
      {
        type: 'create',
        item: { kind: 'expense', title: 'Ev', amount: 500000 },
      },
    ]),
    true,
  );
  assert.equal(needsConfirmation([{ type: 'delete', id: '1' }]), true);
  assert.equal(
    needsConfirmation([
      { type: 'create', item: { kind: 'shopping', title: 'Süt' } },
    ]),
    false,
  );
});
void test('transfers preserve total balance and do not inflate income', () => {
  const s = make([
    { kind: 'account', title: 'A', balance: 100000 },
    { kind: 'account', title: 'B', balance: 20000 },
  ]);
  const next = applyOperations(
    s,
    [
      {
        type: 'create',
        item: {
          kind: 'transfer',
          title: 'Transfer',
          amount: 50000,
          accountId: 'i0',
          toAccountId: 'i1',
        },
      },
    ],
    'manual',
    'Transfer',
    now,
  );
  assert.equal(accountBalance(next, 'i0'), 50000);
  assert.equal(accountBalance(next, 'i1'), 70000);
  assert.equal(finance(next, day).expense, 0);
  assert.equal(finance(next, day).income, 0);
});
void test('same transfer accounts rejected with input unchanged', () => {
  const s = make([{ kind: 'account', title: 'A', balance: 100 }]);
  const before = JSON.stringify(s);
  assert.throws(() =>
    applyOperations(s, [
      {
        type: 'create',
        item: {
          kind: 'transfer',
          title: 'X',
          amount: 10,
          accountId: 'i0',
          toAccountId: 'i0',
        },
      },
    ]),
  );
  assert.equal(JSON.stringify(s), before);
});
void test('invalid second operation leaves original untouched', () => {
  const s = emptyState();
  assert.throws(() =>
    applyOperations(s, [
      { type: 'create', item: { kind: 'shopping', title: 'Süt' } },
      { type: 'create', item: { kind: 'expense', title: 'Hata', amount: -1 } },
    ]),
  );
  assert.equal(s.items.length, 0);
});
void test('payment advances recurrence, links expense and can undo', () => {
  const s = make([
    {
      kind: 'subscription',
      title: 'Spotify',
      amount: 9990,
      date: '2026-01-31',
      repeat: 'monthly',
    },
  ]);
  const next = applyOperations(
    s,
    [{ type: 'pay', id: 'i0' }],
    'assistant',
    'Spotify',
    now,
  );
  assert.equal(next.items[0].date, '2026-02-28');
  assert.deepEqual(next.items[0].paidDates, ['2026-01-31']);
  assert.equal(next.items[1].amount, 9990);
  const after = applyOperations(
    next,
    [{ type: 'pay', id: 'i0' }],
    'assistant',
    'Spotify',
    now,
  );
  assert.equal(after.items[0].date, '2026-03-31');
  assert.deepEqual(undo(next).items, s.items);
});
void test('one-off and finished installment cannot be paid twice', () => {
  let s = make([
    {
      kind: 'bill',
      title: 'Taksit',
      amount: 10000,
      installmentCount: 2,
      repeat: 'monthly',
    },
  ]);
  s = applyOperations(s, [{ type: 'pay', id: 'i0' }], 'manual', 'Taksit', now);
  assert.equal(s.items[0].done, undefined);
  s = applyOperations(s, [{ type: 'pay', id: 'i0' }], 'manual', 'Taksit', now);
  assert.equal(s.items[0].done, true);
  assert.throws(() => applyOperations(s, [{ type: 'pay', id: 'i0' }]));
});
void test('task recurrence creates clean next occurrence and undo removes it', () => {
  const s = make([
    {
      title: 'Temizlik',
      repeat: 'weekly',
      subtasks: [{ id: 'sub', title: 'Mutfak', done: true }],
    },
  ]);
  const next = applyOperations(
    s,
    [{ type: 'complete', id: 'i0' }],
    'manual',
    'Temizlik',
    now,
  );
  assert.equal(next.items.length, 2);
  assert.equal(next.items[1].date, '2026-09-14');
  assert.equal(next.items[1].subtasks?.[0].done, false);
  assert.deepEqual(undo(next).items, s.items);
});
void test('habits toggle a single day without duplicates', () => {
  const s = make([{ kind: 'habit', title: 'Spor' }]);
  const one = applyOperations(
    s,
    [{ type: 'complete', id: 'i0' }],
    'manual',
    'Spor',
    now,
  );
  assert.deepEqual(one.items[0].completedDates, [day]);
  const two = applyOperations(
    one,
    [{ type: 'complete', id: 'i0' }],
    'manual',
    'Spor',
    now,
  );
  assert.deepEqual(two.items[0].completedDates, []);
});
void test('sequential undo preserves earlier state and history', () => {
  let s = emptyState();
  s = applyOperations(
    s,
    [{ type: 'create', item: { kind: 'shopping', title: 'Süt' } }],
    'manual',
    'Süt',
    now,
  );
  s = applyOperations(
    s,
    [{ type: 'create', item: { kind: 'shopping', title: 'Ekmek' } }],
    'manual',
    'Ekmek',
    now,
  );
  s = undo(s);
  assert.equal(s.items[0].title, 'Süt');
  assert.equal(s.items.length, 1);
  s = undo(s);
  assert.equal(s.items.length, 0);
  assert.throws(() => undo(s));
});
void test('linked account cannot be deleted', () => {
  const s = make([
    { kind: 'account', title: 'Banka' },
    { kind: 'expense', title: 'Market', amount: 100, accountId: 'i0' },
  ]);
  assert.throws(
    () => applyOperations(s, [{ type: 'delete', id: 'i0' }]),
    /bağlı/,
  );
});
void test('malformed import, links and money rejected', () => {
  const valid = make([{ kind: 'expense', title: 'Yemek', amount: 100 }]);
  assert.doesNotThrow(() => validateImport(valid));
  assert.throws(() =>
    validateImport({ ...valid, items: [{ ...valid.items[0], amount: 10.5 }] }),
  );
  assert.throws(() =>
    validateImport({
      ...valid,
      items: [{ ...valid.items[0], accountId: 'missing' }],
    }),
  );
  assert.throws(() =>
    validateImport({
      ...valid,
      items: [{ ...valid.items[0], url: 'javascript:alert(1)' }],
    }),
  );
  assert.throws(() =>
    validateImport({
      ...valid,
      items: [{ ...valid.items[0], date: '2026-02-31' }],
    }),
  );
});
void test('server validation denies unknown ops and protected fields', () => {
  const s = make();
  assert.throws(() =>
    applyOperations(s, [{ type: 'sql' } as unknown as Operation]),
  );
  assert.throws(() =>
    applyOperations(make([{ title: 'A' }]), [
      { type: 'update', id: 'i0', changes: { id: 'evil' } },
    ]),
  );
});
void test('calendar exports UTC time, recurrence and alarms', () => {
  const s = make([
    {
      kind: 'event',
      title: 'Dişçi, kontrol',
      time: '15:00',
      repeat: 'weekly',
      reminder: 30,
    },
  ]);
  const ics = exportCalendar(s);
  assert.match(ics, /DTSTART:20260907T120000Z/);
  assert.match(ics, /SUMMARY:Dişçi\\, kontrol/);
  assert.match(ics, /RRULE:FREQ=WEEKLY/);
  assert.match(ics, /TRIGGER:-PT30M/);
});
void test('annual subscription cost, shopping quantities and briefings', () => {
  const s = make([
    { kind: 'subscription', title: 'Yıllık', amount: 120000, repeat: 'yearly' },
    { kind: 'shopping', title: 'Süt', quantity: 2, price: 5000 },
  ]);
  assert.equal(monthlySubscriptions(s.items), 10000);
  assert.equal(shoppingTotal(s.items), 10000);
  assert.match(briefing(s, day), /1 ürün/);
});
