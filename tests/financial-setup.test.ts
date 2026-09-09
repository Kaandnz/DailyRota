import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCommand } from '../lib/assistant/parser';
import { emptyState } from '../lib/core/types';
import { applyOperations } from '../lib/core/engine';
import { lastBusinessDayOfMonth } from '../lib/core/date';
import { buildGeminiSystemPrompt } from '../lib/assistant/providers';

const day = '2026-09-09';

void test('lastBusinessDayOfMonth calculates correct Friday when month ends on weekend', () => {
  // September 2026 ends on Wednesday 30th -> 2026-09-30
  assert.equal(lastBusinessDayOfMonth(2026, 9), '2026-09-30');
  // October 2026 ends on Saturday 31st -> Friday 2026-10-30
  assert.equal(lastBusinessDayOfMonth(2026, 10), '2026-10-30');
  // February 2026 ends on Saturday 28th -> Friday 2026-02-27
  assert.equal(lastBusinessDayOfMonth(2026, 2), '2026-02-27');
  // May 2026 ends on Sunday 31st -> Friday 2026-05-29
  assert.equal(lastBusinessDayOfMonth(2026, 5), '2026-05-29');
});

void test('compound financial setup: parses multiple bank accounts, credit card debt, salary schedule and bills', () => {
  const state = emptyState();
  const text =
    'Kanka selam simdi banka hesabimda yapikredide 51000 tl var akbankta 14000 tl akbank kredii kartina 13000 tl borcluyum maasim her ayin son is gunu icinde yatiyor telefon faturam 500 tl internet 900';

  const plan = parseCommand(text, state, {}, day);

  assert.equal(plan.recognized, true);
  assert.equal(plan.draftDetails?.kind, 'financial_setup');
  assert.equal(plan.operations.length, 6);

  // 1. Akbank Kredi Kartı debt
  const debtOp = plan.operations.find(
    (o) => o.type === 'create' && o.item.kind === 'debt',
  );
  assert.ok(debtOp && debtOp.type === 'create');
  assert.equal(debtOp.item.title, 'Akbank Kredi Kartı');
  assert.equal(debtOp.item.amount, 1300000);
  assert.equal(debtOp.item.status, 'payable');
  assert.equal(debtOp.item.date, day);

  // 2. Yapı Kredi account
  const ykOp = plan.operations.find(
    (o) =>
      o.type === 'create' &&
      o.item.kind === 'account' &&
      o.item.title === 'Yapı Kredi',
  );
  assert.ok(ykOp && ykOp.type === 'create');
  assert.equal(ykOp.item.balance, 5100000);
  assert.equal(ykOp.item.category, 'Banka');

  // 3. Akbank account
  const akOp = plan.operations.find(
    (o) =>
      o.type === 'create' &&
      o.item.kind === 'account' &&
      o.item.title === 'Akbank',
  );
  assert.ok(akOp && akOp.type === 'create');
  assert.equal(akOp.item.balance, 1400000);
  assert.equal(akOp.item.category, 'Banka');

  // 4. Maaş günü event (without explicit amount)
  const salaryOp = plan.operations.find(
    (o) =>
      o.type === 'create' &&
      o.item.kind === 'event' &&
      o.item.title === 'Maaş günü',
  );
  assert.ok(salaryOp && salaryOp.type === 'create');
  assert.equal(salaryOp.item.date, '2026-09-30');
  assert.equal(salaryOp.item.repeat, 'monthly');

  // 5. Telefon faturası
  const phoneOp = plan.operations.find(
    (o) =>
      o.type === 'create' &&
      o.item.kind === 'bill' &&
      o.item.title === 'Telefon faturası',
  );
  assert.ok(phoneOp && phoneOp.type === 'create');
  assert.equal(phoneOp.item.amount, 50000);
  assert.equal(phoneOp.item.repeat, 'monthly');
  assert.equal(phoneOp.item.date, day);

  // 6. İnternet faturası
  const netOp = plan.operations.find(
    (o) =>
      o.type === 'create' &&
      o.item.kind === 'bill' &&
      o.item.title === 'İnternet faturası',
  );
  assert.ok(netOp && netOp.type === 'create');
  assert.equal(netOp.item.amount, 90000);
  assert.equal(netOp.item.repeat, 'monthly');
  assert.equal(netOp.item.date, day);

  // Validate applying operations to state
  const next = applyOperations(
    state,
    plan.operations,
    'assistant',
    'Finansal durum kurulumu',
    new Date(day + 'T12:00:00Z'),
  );

  assert.equal(next.items.length, 6);
  assert.equal(
    next.items.find((i) => i.title === 'Yapı Kredi')?.balance,
    5100000,
  );
  assert.equal(next.items.find((i) => i.title === 'Akbank')?.balance, 1400000);
  assert.equal(
    next.items.find((i) => i.title === 'Akbank Kredi Kartı')?.amount,
    1300000,
  );
  assert.equal(
    next.items.find((i) => i.title === 'Telefon faturası')?.amount,
    50000,
  );
  assert.equal(
    next.items.find((i) => i.title === 'İnternet faturası')?.amount,
    90000,
  );
});

void test('compound financial setup: updates existing account balance instead of duplicating', () => {
  const state = emptyState();
  state.items.push({
    id: 'acc-yk',
    kind: 'account',
    title: 'Yapı Kredi',
    balance: 1000000,
    createdAt: '2026-09-01T10:00:00.000Z',
    category: 'Banka',
  });

  const plan = parseCommand(
    'Yapıkredi hesabımda 51000 TL var, elektrik faturam 750 TL',
    state,
    {},
    day,
  );

  assert.equal(plan.recognized, true);
  assert.equal(plan.operations.length, 2);

  const updateOp = plan.operations.find(
    (o) => o.type === 'update' && o.id === 'acc-yk',
  );
  assert.ok(updateOp && updateOp.type === 'update');
  assert.equal(updateOp.changes.balance, 5100000);

  const billOp = plan.operations.find(
    (o) => o.type === 'create' && o.item.kind === 'bill',
  );
  assert.ok(billOp && billOp.type === 'create');
  assert.equal(billOp.item.amount, 75000);
});

void test('compound financial setup: parses salary with explicit amount as monthly recurring income', () => {
  const state = emptyState();
  const text =
    'Maaşım 55000 TL her ayın son iş günü yatıyor, ev kirası 18000 TL';
  const plan = parseCommand(text, state, {}, day);

  assert.equal(plan.recognized, true);
  assert.equal(plan.operations.length, 2);

  const incomeOp = plan.operations.find(
    (o) => o.type === 'create' && o.item.kind === 'income',
  );
  assert.ok(incomeOp && incomeOp.type === 'create');
  assert.equal(incomeOp.item.title, 'Maaş');
  assert.equal(incomeOp.item.amount, 5500000);
  assert.equal(incomeOp.item.repeat, 'monthly');
  assert.equal(incomeOp.item.date, '2026-09-30');

  const rentOp = plan.operations.find(
    (o) => o.type === 'create' && o.item.kind === 'bill',
  );
  assert.ok(rentOp && rentOp.type === 'create');
  assert.equal(rentOp.item.amount, 1800000);
});

void test('single bank account declaration is recognized and mapped to account creation', () => {
  const state = emptyState();
  const plan = parseCommand('Garanti BBVA hesabımda 25.000 TL var', state, {}, day);

  assert.equal(plan.recognized, true);
  assert.equal(plan.operations.length, 1);
  const op = plan.operations[0];
  assert.equal(op.type, 'create');
  if (op.type === 'create') {
    assert.equal(op.item.kind, 'account');
    assert.equal(op.item.title, 'Garanti BBVA');
    assert.equal(op.item.balance, 2500000);
  }
});

void test('Gemini system prompt includes financial setup schema instructions', () => {
  const state = emptyState();
  const prompt = buildGeminiSystemPrompt(state, {});
  assert.ok(prompt.includes('HESAPLAR, BORÇLAR, FATURALAR VE BİLEŞİK FİNANSAL BİLDİRİMLER:'));
  assert.ok(prompt.includes('Yapı Kredi'));
  assert.ok(prompt.includes('Akbank Kredi Kartı'));
  assert.ok(prompt.includes('Maaş'));
});
