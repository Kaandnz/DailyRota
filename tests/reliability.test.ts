import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyState, type Item } from '../lib/core/types';
import { applyOperations, undo } from '../lib/core/engine';
import { performAction } from '../lib/core/actions';
import { parseCommand } from '../lib/assistant/parser';
import { suggestedPlan } from '../lib/core/planner';
import { validateStoredState } from '../lib/core/validation';
const day = '2026-09-08';
function state(items: Partial<Item>[]) {
  const s = emptyState();
  s.items = items.map((i, n) => ({
    id: `i${n}`,
    title: 'Görev',
    kind: 'task',
    date: day,
    createdAt: '2026-09-08T06:00:00.000Z',
    ...i,
  }));
  return s;
}
void test('contribution increases existing goal and never creates another goal', () => {
  const s = state([
    {
      kind: 'goal',
      title: 'Tatil',
      target: 100000,
      current: 10000,
      unit: 'TL',
    },
  ]);
  const p = parseCommand('Tatil hedefine 500 TL ekle.', s, {}, day);
  assert.deepEqual(p.operations, [
    { type: 'contribute', id: 'i0', amount: 50000 },
  ]);
  const next = performAction(s, {
    version: 0,
    operations: p.operations,
    confirmed: true,
  });
  assert.equal(next.items.length, 1);
  assert.equal(next.items[0].current, 60000);
  assert.deepEqual(undo(next).items, s.items);
});
void test('daily planner schedules around fixed meetings with breaks and priority', () => {
  const s = state([
    { title: 'Dişçi', kind: 'event', time: '09:00' },
    { title: 'Spor', priority: 'normal' },
    { title: 'Elektrik', kind: 'bill', amount: 10000, priority: 'high' },
    { title: 'Yarınki görev', date: '2026-09-09' },
  ]);
  const plan = suggestedPlan(s, day);
  assert.equal(plan.slots[0].item.title, 'Dişçi');
  assert.equal(plan.slots[0].time, '09:00');
  assert.equal(plan.slots[1].item.title, 'Elektrik');
  assert.equal(plan.slots[1].time, '10:15');
  assert.equal(plan.slots[2].time, '10:45');
  assert.equal(plan.slots.length, 3);
  assert.equal(s.items[1].time, undefined);
});
void test('weekly planner limits flexible tasks and flags fixed conflicts', () => {
  const s = state([
    { kind: 'event', title: 'A', time: '10:00' },
    { kind: 'event', title: 'B', time: '10:30' },
    ...Array.from({ length: 25 }, (_, n) => ({ title: `İş ${n}` })),
  ]);
  const plan = suggestedPlan(s, day, true);
  assert.equal(plan.slots.filter((s) => s.conflict).length, 2);
  assert.ok(plan.overflow.length > 0);
  for (const d of new Set(plan.slots.map((s) => s.date)))
    assert.ok(plan.slots.filter((s) => s.date === d && !s.fixed).length <= 3);
});
void test('replanning excludes explicitly deferred task from today', () => {
  const s = state([{ title: 'Spor' }, { title: 'Market' }]);
  const p = parseCommand('Spora vaktim yok.', s, {}, day);
  assert.equal(p.operations[0].type, 'update');
  const next = applyOperations(s, p.operations);
  assert.equal(next.items[0].date, '2026-09-09');
  assert.ok(
    suggestedPlan(next, day).slots.every((x) => x.item.title !== 'Spor'),
  );
});
void test('clearing optional fields is persisted and undoable', () => {
  const s = state([
    {
      notes: 'Bir not',
      time: '10:00',
      reminder: 30,
      subtasks: [{ id: 's', title: 'Alt', done: false }],
    },
  ]);
  const next = applyOperations(s, [
    {
      type: 'update',
      id: 'i0',
      changes: { notes: null, time: null, reminder: null, subtasks: [] },
    },
  ]);
  assert.equal('time' in next.items[0], false);
  assert.equal('notes' in next.items[0], false);
  assert.deepEqual(next.items[0].subtasks, []);
  assert.deepEqual(undo(next).items, s.items);
  assert.throws(() =>
    applyOperations(s, [
      { type: 'update', id: 'i0', changes: { title: null } },
    ]),
  );
});
void test('repeat completion cannot multiply the next occurrence by toggling twice', () => {
  const s = state([{ repeat: 'weekly' }]);
  const next = applyOperations(s, [{ type: 'complete', id: 'i0' }]);
  assert.equal(next.items[1].referenceId, 'i0');
  assert.throws(
    () => applyOperations(next, [{ type: 'complete', id: 'i0' }]),
    /geri al/,
  );
  assert.deepEqual(undo(next).items, s.items);
});
void test('storage validates history timestamps and inverse record identities', () => {
  const next = applyOperations(state([{ title: 'A' }]), [
    { type: 'update', id: 'i0', changes: { title: 'B' } },
  ]);
  assert.doesNotThrow(() => validateStoredState(next));
  assert.throws(() =>
    validateStoredState({
      ...next,
      history: [{ ...next.history[0], at: 'invalid' }],
    }),
  );
  assert.throws(() =>
    validateStoredState({
      ...next,
      history: [
        {
          ...next.history[0],
          patches: [{ id: 'wrong', before: next.items[0] }],
        },
      ],
    }),
  );
  assert.throws(() => validateStoredState({ ...next, version: -1 }));
});
void test('replacement and critical actions require confirmation and exact version', () => {
  const s = state([{ title: 'Important' }]);
  assert.throws(() => performAction(s, { version: 0, type: 'reset' }), /onay/);
  assert.throws(
    () => performAction(s, { version: 9, type: 'reset', confirmed: true }),
    /başka bir sekmede/,
  );
  assert.throws(
    () => performAction(s, { version: 0, type: 'import', state: emptyState() }),
    /onay/,
  );
  assert.throws(
    () =>
      performAction(s, {
        version: 0,
        operations: [{ type: 'delete', id: 'i0' }],
      }),
    /onay/,
  );
  assert.equal(
    performAction(s, { version: 0, type: 'reset', confirmed: true }).items
      .length,
    0,
  );
  assert.equal(s.items.length, 1);
});
void test('a financial request without required amount never becomes a shopping product', () => {
  for (const text of [
    'Elektrik faturası ekle',
    'Maaş geliri ekle',
    '-50 TL gider ekle',
  ])
    assert.equal(
      parseCommand(text, emptyState(), {}, day).operations.length,
      0,
      text,
    );
});
void test('decimal currency is not mistaken for a date or time', () => {
  const p = parseCommand(
    'Bugün 12.05 TL market harcadım.',
    emptyState(),
    {},
    day,
  );
  assert.equal(p.operations[0].type, 'create');
  if (p.operations[0].type === 'create') {
    assert.equal(p.operations[0].item.amount, 1205);
    assert.equal(p.operations[0].item.date, day);
    assert.equal(p.operations[0].item.time, undefined);
  }
});
void test('multiple debts to the same person are totaled without an ambiguous match', () => {
  const s = state([
    { kind: 'debt', title: 'Mehmet', amount: 50000, status: 'receivable' },
    { kind: 'debt', title: 'Mehmet', amount: 25000, status: 'receivable' },
    { kind: 'debt', title: 'Ahmet', amount: 90000, status: 'receivable' },
  ]);
  const p = parseCommand('Mehmet bana ne kadar borçlu?', s, {}, day);
  assert.equal(p.operations.length, 0);
  assert.match(p.reply, /750/);
  assert.doesNotMatch(p.reply, /900/);
});
void test('fuel command without mileage still associates the sole vehicle', () => {
  const p = parseCommand(
    'Arabaya yakıt aldım 1.800 TL.',
    state([{ kind: 'vehicle', title: 'Arabam', mileage: 80000 }]),
    {},
    day,
  );
  assert.equal(p.operations[0].type, 'create');
  if (p.operations[0].type === 'create') {
    assert.equal(p.operations[0].item.vehicleId, 'i0');
    assert.equal(p.operations[0].item.category, 'Yakıt');
  }
});
