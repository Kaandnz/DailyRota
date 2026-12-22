import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyState } from '../lib/core/types';
import { acceptProposal } from '../lib/assistant/proposal';
import { buildGeminiSystemPrompt } from '../lib/assistant/providers';

const accept = (operations: unknown[], state = emptyState()) =>
  acceptProposal({ reply: 'Tamam', operations }, state, {}).operations;

void test('modelin başka adla yazdığı alanlar düzelir (gerçek Gemini yanıtı)', () => {
  assert.deepEqual(
    accept([
      {
        type: 'create',
        item: {
          kind: 'task',
          title: 'Anneme hediye bak',
          dueDate: '2026-12-24',
          category: 'Kişisel',
          confidence: 0.9,
          amount: null,
        },
      },
    ]),
    [
      {
        type: 'create',
        item: {
          kind: 'task',
          title: 'Anneme hediye bak',
          date: '2026-12-24',
          category: 'Kişisel',
        },
      },
    ],
  );
});
void test('uydurma gider kategorisi bilinen kategoriye döner, seninki kalır', () => {
  const expense = {
    type: 'create',
    item: {
      kind: 'expense',
      title: 'Arkadaşlarla yemek',
      amount: 120000,
      category: 'Yeme İçme',
    },
  };
  const [first] = accept([expense]);
  assert.equal(first.type === 'create' && first.item.category, 'Yemek');
  const state = emptyState();
  state.items.push({
    id: 'a',
    kind: 'expense',
    title: 'Eski',
    amount: 100,
    category: 'Yeme İçme',
    date: '2026-12-01',
    createdAt: '2026-12-01T10:00:00.000Z',
  });
  const [own] = accept([expense], state);
  assert.equal(own.type === 'create' && own.item.category, 'Yeme İçme');
});
void test('model ayarları, kimlikleri ve geçmiş alanlarını değiştiremez', () => {
  assert.throws(
    () =>
      accept([
        { type: 'settings', changes: { endpoint: 'https://kotu.example' } },
      ]),
    /desteklenmeyen/,
  );
  assert.throws(
    () => accept([{ type: 'create', item: { kind: 'admin', title: 'x' } }]),
    /bilinmeyen/,
  );
  const [task] = accept([
    {
      type: 'create',
      item: { kind: 'task', title: 'x', id: 'sahte', createdAt: '2020' },
    },
  ]);
  assert.deepEqual(task, {
    type: 'create',
    item: { kind: 'task', title: 'x' },
  });
  // Onarılamayan öneri yine motorun doğrulamasına takılır.
  assert.throws(() =>
    accept([{ type: 'create', item: { kind: 'expense', title: 'x' } }]),
  );
  assert.throws(() => accept([{ type: 'delete', id: 'yok' }]));
});
void test('model bugünü, takvimi ve bu ayın toplamını hazır alır', () => {
  const state = emptyState();
  state.items.push({
    id: 'a',
    kind: 'expense',
    title: 'Market',
    amount: 35000,
    category: 'Market',
    date: '2026-12-22',
    createdAt: '2026-12-22T10:00:00.000Z',
  });
  const prompt = buildGeminiSystemPrompt(state, {}, '2026-12-22');
  assert.match(prompt, /2026-12-22 \(22 Aralık Salı\)/);
  assert.match(prompt, /2026-12-24 Perşembe/);
  assert.match(prompt, /gider 35000/);
  assert.match(prompt, /installmentCount/);
});
