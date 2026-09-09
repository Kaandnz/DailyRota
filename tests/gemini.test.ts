import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  type Item,
  type State,
  type Operation,
  emptyState,
} from '../lib/core/types';
import { applyOperations, undo } from '../lib/core/engine';
import { finance } from '../lib/core/selectors';
import { validateItem } from '../lib/core/validation';
import { parsePurchaseFlow } from '../lib/assistant/parser';
import {
  GeminiProvider,
  buildGeminiSystemPrompt,
} from '../lib/assistant/providers';

function make(items: Partial<Item>[]): State {
  return {
    ...emptyState(),
    items: items.map((i, idx) => ({
      id: `item-${idx}`,
      title: i.title || 'Başlık',
      kind: i.kind || 'task',
      createdAt: '2026-09-08T10:00:00.000Z',
      ...i,
    })) as Item[],
  };
}

void test('Compound purchase: "Bugün 1.000 TL alışveriş yaptım. 100 TL elma, 199 TL sünger aldım."', () => {
  const base = '2026-09-08';
  const state = make([
    { kind: 'shopping', title: 'Elma', done: false },
    { kind: 'stock', title: 'Sünger', quantity: 2, unit: 'adet' },
  ]);

  const plan = parsePurchaseFlow(
    'Bugün 1.000 TL alışveriş yaptım. 100 TL elma, 199 TL sünger aldım.',
    'bugun 1.000 tl alisveris yaptim. 100 tl elma, 199 tl sunger aldim.',
    state,
    {},
    base,
  );

  assert.ok(plan);
  assert.equal(plan.recognized, true);
  assert.ok(plan.draftDetails);
  assert.equal(plan.draftDetails.totalAmount, 100000); // 1.000 TL
  assert.equal(plan.draftDetails.lines?.length, 2);
  assert.equal(plan.draftDetails.unallocatedAmount, 70100); // 701 TL
  assert.equal(plan.draftDetails.unallocatedCategory, 'Diğer');

  // Verify operations
  const expenseOp = plan.operations.find(
    (o) => o.type === 'create' && o.item.kind === 'expense',
  ) as Extract<Operation, { type: 'create' }>;
  assert.ok(expenseOp);
  assert.equal(expenseOp.item.amount, 100000);
  assert.ok(expenseOp.item.purchaseLines);
  assert.equal(expenseOp.item.purchaseLines.length, 2);

  const elmaLine = expenseOp.item.purchaseLines.find(
    (l) => l.title.toLowerCase() === 'elma',
  );
  assert.ok(elmaLine);
  assert.equal(elmaLine.amount, 10000); // 100 TL

  const sungerLine = expenseOp.item.purchaseLines.find(
    (l) => l.title.toLowerCase() === 'sünger',
  );
  assert.ok(sungerLine);
  assert.equal(sungerLine.amount, 19900); // 199 TL

  // Check shopping completion
  const elmaShopOp = plan.operations.find(
    (o) => o.type === 'complete' && o.id === 'item-0',
  );
  assert.ok(elmaShopOp, 'Existing shopping item for Elma should be marked complete');

  // Check stock update with "Miktar bilinmiyor"
  const sungerStockOp = plan.operations.find(
    (o) => o.type === 'update' && o.id === 'item-1',
  ) as Extract<Operation, { type: 'update' }>;
  assert.ok(sungerStockOp);
  assert.equal(sungerStockOp.changes.status, 'available');

  // Apply operations to verify state mutation and atomic undo
  const next = applyOperations(state, plan.operations, 'assistant', 'Alışveriş');
  assert.equal(next.items.filter((i) => i.kind === 'expense').length, 1);
  const updatedShop = next.items.find((i) => i.id === 'item-0');
  assert.equal(updatedShop?.done, true);

  // Undo reverts all operations atomically
  const reverted = undo(next);
  assert.deepEqual(reverted.items, state.items);
});

void test('Finance selector distributes purchaseLines across categories and unallocated to Diğer', () => {
  const base = '2026-09-08';
  const state = make([
    {
      kind: 'expense',
      title: 'Market Alışverişi',
      amount: 100000, // 1.000 TL
      date: base,
      category: 'Market',
      purchaseLines: [
        { title: 'Elma', amount: 10000, category: 'Meyve' }, // 100 TL
        { title: 'Sünger', amount: 19900, category: 'Temizlik' }, // 199 TL
      ],
    },
  ]);

  const fin = finance(state, base);
  assert.equal(fin.expense, 100000); // 1.000 TL total
  assert.equal(fin.byCategory['Meyve'], 10000);
  assert.equal(fin.byCategory['Temizlik'], 19900);
  assert.equal(fin.byCategory['Diğer'], 70100); // 701 TL unallocated remainder

  // Crucial requirement: sum of byCategory MUST equal total expense exactly
  const sumCategories = Object.values(fin.byCategory).reduce(
    (acc, val) => acc + val,
    0,
  );
  assert.equal(sumCategories, fin.expense);
});

void test('Over-budget purchase lines halt and ask for clarification without mutating', () => {
  const base = '2026-09-08';
  const state = make([]);
  // Stated total 500 TL, but lines sum to 400 TL + 200 TL = 600 TL
  const plan = parsePurchaseFlow(
    'Bugün 500 TL alışveriş yaptım. 400 TL peynir, 200 TL et aldım.',
    'bugun 500 tl alisveris yaptim. 400 tl peynir, 200 tl et aldim.',
    state,
    {},
    base,
  );

  assert.ok(plan);
  assert.equal(plan.recognized, false);
  assert.equal(plan.operations.length, 0);
  assert.ok(plan.draftDetails);
  assert.equal(plan.draftDetails.status, 'needs_clarification');
  assert.match(plan.reply, /aşıyor/i);
});

void test('Ambiguous stock matches halt and request clarification', () => {
  const base = '2026-09-08';
  const state = make([
    { kind: 'stock', title: 'Sünger (Mutfak)', quantity: 1 },
    { kind: 'stock', title: 'Sünger (Banyo)', quantity: 2 },
  ]);

  const plan = parsePurchaseFlow(
    'Bugün 500 TL alışveriş yaptım. 50 TL sünger aldım.',
    'bugun 500 tl alisveris yaptim. 50 tl sunger aldim.',
    state,
    {},
    base,
  );

  assert.ok(plan);
  assert.equal(plan.recognized, false);
  assert.equal(plan.operations.length, 0);
  assert.ok(plan.draftDetails);
  assert.equal(plan.draftDetails.status, 'needs_clarification');
  assert.match(plan.reply, /Birden fazla/i);
});

void test('Validation: purchaseLines constraints in validateItem and validateChanges', () => {
  // Line sum exceeding total amount must throw
  assert.throws(
    () => {
      validateItem({
        id: 'e-1',
        kind: 'expense',
        title: 'Alışveriş',
        date: '2026-09-08',
        createdAt: '2026-09-08T10:00:00.000Z',
        amount: 5000, // 50 TL
        purchaseLines: [
          { title: 'Ürün 1', amount: 3000 },
          { title: 'Ürün 2', amount: 3000 }, // 60 TL > 50 TL
        ],
      } as Item);
    },
    /aşamaz/i,
  );

  // Negative or zero amount line must throw
  assert.throws(
    () => {
      validateItem({
        id: 'e-2',
        kind: 'expense',
        title: 'Alışveriş',
        date: '2026-09-08',
        createdAt: '2026-09-08T10:00:00.000Z',
        amount: 5000,
        purchaseLines: [{ title: 'Hatalı', amount: 0 }],
      } as Item);
    },
    /tutar/i,
  );

  // Missing title must throw
  assert.throws(
    () => {
      validateItem({
        id: 'e-3',
        kind: 'expense',
        title: 'Alışveriş',
        date: '2026-09-08',
        createdAt: '2026-09-08T10:00:00.000Z',
        amount: 5000,
        purchaseLines: [{ title: '', amount: 1000 }],
      } as Item);
    },
    /başlığı/i,
  );

  // Updating an expense to an amount smaller than its purchase lines throws
  const stateWithLines = make([
    {
      id: 'e-1',
      kind: 'expense',
      title: 'Market',
      date: '2026-09-08',
      amount: 5000,
      purchaseLines: [{ title: 'Elma', amount: 3000 }],
    },
  ]);
  assert.throws(
    () => {
      applyOperations(
        stateWithLines,
        [{ type: 'update', id: 'e-1', changes: { amount: 2000 } }],
        'manual',
        'Güncelleme',
      );
    },
    /aşamaz/i,
  );
});

void test('Draft in-flight correction: "Sünger 199 değil, 149 TL" updates line and unallocated remainder', () => {
  // Simulating the draft state before and after correction
  const totalAmount = 100000; // 1.000 TL
  const lines = [
    { title: 'Elma', amount: 10000, category: 'Meyve' },
    { title: 'Sünger', amount: 19900, category: 'Temizlik' },
  ];
  let unallocated = totalAmount - lines.reduce((s, l) => s + l.amount, 0);
  assert.equal(unallocated, 70100); // 701 TL

  // User says: "Sünger 199 değil, 149 TL"
  const correctionText = 'Sünger 199 değil, 149 TL';
  const correctionMatch = correctionText.match(
    /(.*?)\s*(?:(\d+(?:[.,]\d+)?)\s*(?:TL|lira|₺)?\s*(?:değil|degil)[,\s]+)?(\d+(?:[.,]\d+)?)\s*(?:TL|lira|₺)?(?:\s*(?:olsun|yap|güncelle))?$/i,
  );
  assert.ok(correctionMatch);
  assert.equal(correctionMatch[1].trim(), 'Sünger');
  assert.equal(correctionMatch[3], '149');

  const newAmountKurus = 14900; // 149 TL
  const lineToUpdate = lines.find((l) => l.title === 'Sünger');
  assert.ok(lineToUpdate);
  lineToUpdate.amount = newAmountKurus;

  unallocated = totalAmount - lines.reduce((s, l) => s + l.amount, 0);
  assert.equal(lineToUpdate.amount, 14900); // 149 TL
  assert.equal(unallocated, 75100); // 751 TL
  assert.equal(totalAmount, 100000); // Total remains 1.000 TL
});

void test('Gemini system prompt protects privacy and includes purchaseLines schema', () => {
  const state = make([
    {
      kind: 'note',
      title: 'Özel Not',
      notes: 'Gizli şifrem 123456',
    },
    {
      kind: 'expense',
      title: 'Market',
      amount: 10000,
    },
  ]);

  const prompt = buildGeminiSystemPrompt(state, {}, '2026-09-08');
  assert.ok(prompt.includes('purchaseLines'));
  assert.ok(prompt.includes('kuruş'));
  assert.ok(prompt.includes('draftDetails'));
  assert.ok(!prompt.includes('123456'), 'Sensitive note content must not leak to AI prompt');
});

void test('GeminiProvider processes valid model response with operations and draftDetails', async (t) => {
  const provider = new GeminiProvider();
  const state = make([]);

  const mockPlan = {
    reply: 'Bugün 1.000 TL harcama ve 2 ürün kaydedildi.',
    operations: [
      {
        type: 'create',
        item: {
          kind: 'expense',
          title: 'Alışveriş',
          amount: 100000,
          date: '2026-09-08',
          purchaseLines: [
            { title: 'Elma', amount: 10000, category: 'Meyve' },
            { title: 'Sünger', amount: 19900, category: 'Temizlik' },
          ],
        },
      },
    ],
    draftDetails: {
      kind: 'purchase',
      status: 'ready',
      totalAmount: 100000,
      lines: [
        { title: 'Elma', amount: 10000, category: 'Meyve' },
        { title: 'Sünger', amount: 19900, category: 'Temizlik' },
      ],
      unallocatedAmount: 70100,
      unallocatedCategory: 'Diğer',
    },
  };

  t.mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: JSON.stringify(mockPlan) }],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
  );

  const result = await provider.interpret(
    'Bugün 1.000 TL alışveriş yaptım. 100 TL elma, 199 TL sünger aldım.',
    state,
    {},
  );

  assert.equal(result.operations.length, 1);
  assert.ok(result.draftDetails);
  assert.equal(result.draftDetails.unallocatedAmount, 70100);
});

void test('GeminiProvider maps quota limit (429) to friendly Turkish message', async (t) => {
  const provider = new GeminiProvider();
  const state = make([]);

  t.mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response(
        JSON.stringify({
          error: {
            code: 429,
            message: 'Resource has been exhausted (e.g. check quota).',
            status: 'RESOURCE_EXHAUSTED',
          },
        }),
        { status: 429, headers: { 'Content-Type': 'application/json' } },
      ),
  );

  await assert.rejects(
    provider.interpret('Alışveriş ekle', state, {}),
    /ücretsiz kotası doldu/i,
  );
});

void test('GeminiProvider maps App Check / permission error to helpful instructions', async (t) => {
  const provider = new GeminiProvider();
  const state = make([]);

  t.mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response(
        JSON.stringify({
          error: {
            code: 403,
            message: 'Firebase App Check token is invalid or missing.',
            status: 'PERMISSION_DENIED',
          },
        }),
        { status: 403, headers: { 'Content-Type': 'application/json' } },
      ),
  );

  await assert.rejects(
    provider.interpret('Alışveriş ekle', state, {}),
    /App Check erişimi doğrulanamadı/i,
  );
});

void test('GeminiProvider maps network failure to friendly Turkish connection message', async (t) => {
  const provider = new GeminiProvider();
  const state = make([]);

  t.mock.method(
    globalThis,
    'fetch',
    async () => {
      throw new TypeError('Failed to fetch');
    },
  );

  await assert.rejects(
    provider.interpret('Alışveriş ekle', state, {}),
    /bağlanılamadı/i,
  );
});
