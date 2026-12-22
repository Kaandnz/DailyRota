import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyState, type Item, type State } from '../lib/core/types';
import { applyOperations } from '../lib/core/engine';
import { mergeStates, sameContent } from '../lib/storage/merge';

const item = (id: string, extra: Partial<Item> = {}): Item => ({
  id,
  kind: 'task',
  title: id,
  createdAt: '2026-01-01T08:00:00.000Z',
  date: '2026-01-10',
  ...extra,
});
const state = (items: Item[], version = 1): State => ({
  ...emptyState(),
  items,
  version,
});
const ids = (s: State) => s.items.map((i) => i.id).sort();

void test('merge keeps records added on both sides', () => {
  const base = state([item('ortak')]);
  const merged = mergeStates(
    base,
    state([item('ortak'), item('bulut')], 2),
    state([item('ortak'), item('cihaz')], 5),
  );
  assert.deepEqual(ids(merged), ['bulut', 'cihaz', 'ortak']);
  assert.equal(merged.version, 2);
});

void test('merge combines different fields of the same record', () => {
  const base = state([item('a', { notes: 'eski' })]);
  const merged = mergeStates(
    base,
    state([item('a', { notes: 'yeni not' })], 2),
    state([item('a', { notes: 'eski', time: '14:00' })], 2),
  );
  assert.equal(merged.items[0].notes, 'yeni not');
  assert.equal(merged.items[0].time, '14:00');
});

void test('merge prefers the device on a same-field conflict', () => {
  const merged = mergeStates(
    state([item('a')]),
    state([item('a', { title: 'bulut' })], 2),
    state([item('a', { title: 'cihaz' })], 2),
  );
  assert.equal(merged.items[0].title, 'cihaz');
});

void test('merge applies clean deletions but never drops an edit', () => {
  const base = state([item('sil'), item('duzenlendi')]);
  const merged = mergeStates(
    base,
    state([item('sil'), item('duzenlendi', { title: 'yeni' })], 2),
    state([], 2),
  );
  assert.deepEqual(ids(merged), ['duzenlendi']);
});

void test('merge joins habit days and respects an unticked day', () => {
  const habit = (days: string[]) =>
    item('h', { kind: 'habit', completedDates: days });
  const merged = mergeStates(
    state([habit(['2026-01-01', '2026-01-02'])]),
    state([habit(['2026-01-01', '2026-01-02', '2026-01-03'])], 2),
    state([habit(['2026-01-02', '2026-01-04'])], 2),
  );
  assert.deepEqual(merged.items[0].completedDates, [
    '2026-01-02',
    '2026-01-03',
    '2026-01-04',
  ]);
});

void test('the same bill paid on two devices leaves one movement', () => {
  const bill = item('fatura', {
    kind: 'bill',
    amount: 10000,
    date: '2026-01-15',
    repeat: 'monthly',
  });
  const base = state([bill]);
  const pay = () =>
    applyOperations(
      base,
      [{ type: 'pay', id: 'fatura' }],
      'manual',
      'ödendi',
      new Date('2026-01-14T10:00:00Z'),
    );
  const remote = pay();
  const local = pay();
  const merged = mergeStates(base, remote, local);
  assert.equal(merged.items.filter((i) => i.kind === 'expense').length, 1);
  const paid = merged.items.find((i) => i.id === 'fatura')!;
  assert.deepEqual(paid.paidDates, ['2026-01-15']);
  assert.equal(paid.paidCount, 1);
  assert.equal(paid.date, '2026-02-15');
});

void test('an account deleted elsewhere comes back when a new record uses it', () => {
  const account = item('hesap', { kind: 'account', balance: 0 });
  const merged = mergeStates(
    state([account]),
    state([], 2),
    state(
      [
        account,
        item('gider', { kind: 'expense', amount: 500, accountId: 'hesap' }),
      ],
      2,
    ),
  );
  assert.deepEqual(ids(merged), ['gider', 'hesap']);
});

void test('sameContent ignores version and record order', () => {
  assert.ok(
    sameContent(
      state([item('a'), item('b')], 1),
      state([item('b'), item('a')], 9),
    ),
  );
  assert.ok(!sameContent(state([item('a')]), state([item('b')])));
});
