import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyState, type State } from '../lib/core/types';
import { applyOperations } from '../lib/core/engine';
import {
  addProducts,
  aisleOf,
  finishShopping,
  inCart,
  missingStock,
  parseQuickProducts,
} from '../lib/core/shopping';

const brief = (text: string) =>
  parseQuickProducts(text).map((p) => [p.title, p.quantity, p.unit]);
void test('ürünler miktar ve birimiyle okunur', () => {
  assert.deepEqual(brief('2 litre süt, ekmek, 1,5 kg domates ve 3 yumurta'), [
    ['Süt', 2, 'litre'],
    ['Ekmek', 1, 'adet'],
    ['Domates', 1.5, 'kg'],
    ['Yumurta', 3, 'adet'],
  ]);
  assert.deepEqual(brief("30'lu yumurta\n30 lu yumurta"), [
    ["30'lu yumurta", 1, 'adet'],
    ['30 lu yumurta', 1, 'adet'],
  ]);
  assert.deepEqual(brief('süt 2 litre; ekmek x2; 2x su; yarım kilo peynir'), [
    ['Süt', 2, 'litre'],
    ['Ekmek', 2, 'adet'],
    ['Su', 2, 'adet'],
    ['Peynir', 0.5, 'kg'],
  ]);
  assert.deepEqual(brief('iki paket makarna, 500gr kıyma, on'), [
    ['Makarna', 2, 'paket'],
    ['Kıyma', 500, 'gram'],
    ['On', 1, 'adet'],
  ]);
  assert.deepEqual(brief(' , ;\n'), []);
});
const add = (state: State, text: string) =>
  applyOperations(
    state,
    addProducts(state, parseQuickProducts(text)),
    'manual',
    'ekle',
  );
const list = (state: State) =>
  state.items
    .filter((i) => i.kind === 'shopping')
    .map((i) => [i.title, i.quantity, i.unit]);
void test('listedeki ürün çoğalmaz, yazılan miktar eklenir', () => {
  let state = add(emptyState(), '2,5 kg domates, süt, süt');
  assert.deepEqual(list(state), [
    ['Domates', 2.5, 'kg'],
    ['Süt', 2, 'adet'],
  ]);
  assert.deepEqual(addProducts(state, parseQuickProducts('domates')), []);
  state = add(state, '1 kg domates, 3 litre süt');
  assert.deepEqual(list(state), [
    ['Domates', 3.5, 'kg'],
    ['Süt', 3, 'litre'],
  ]);
});
void test('reyon ürün adından bulunur, kullanıcının seçimi korunur', () => {
  assert.equal(aisleOf({ title: 'Süt' }), 'Süt ve kahvaltılık');
  assert.equal(aisleOf({ title: 'Bulaşık deterjanı' }), 'Temizlik');
  assert.equal(aisleOf({ title: 'Süt', category: 'Fırın' }), 'Fırın');
  assert.equal(aisleOf({ title: 'Pil' }), 'Diğer');
});
void test('alışveriş kapanınca gider ve stok birlikte güncellenir', () => {
  let state = applyOperations(
    emptyState(),
    [
      { type: 'create', item: { kind: 'account', title: 'Banka' } },
      {
        type: 'create',
        item: { kind: 'stock', title: 'Süt', quantity: 0, status: 'out' },
      },
    ],
    'manual',
    'hazırlık',
  );
  assert.deepEqual(
    missingStock(state).map((o) => o.type === 'create' && o.item.title),
    ['Süt'],
  );
  state = add(state, '2 litre süt, ekmek');
  assert.deepEqual(missingStock(state), []);
  const ids = state.items.filter((i) => i.kind === 'shopping').map((i) => i.id);
  state = applyOperations(
    state,
    ids.map((id) => ({ type: 'complete' as const, id })),
    'manual',
    'sepet',
  );
  const cart = state.items.filter(inCart);
  assert.equal(cart.length, 2);
  const account = state.items.find((i) => i.kind === 'account')!.id;
  state = applyOperations(
    state,
    finishShopping(state, cart, 12550, account),
    'manual',
    'bitti',
  );
  const expense = state.items.find((i) => i.kind === 'expense');
  assert.equal(expense?.amount, 12550);
  assert.equal(expense?.accountId, account);
  assert.equal(state.items.filter(inCart).length, 0);
  const stock = state.items.find((i) => i.kind === 'stock');
  assert.deepEqual([stock?.quantity, stock?.status], [2, 'available']);
});
void test('unutulan eski alışveriş sepette kalmaz', () => {
  const item = {
    id: 'a',
    kind: 'shopping' as const,
    title: 'Süt',
    done: true,
    createdAt: '',
  };
  assert.equal(inCart({ ...item, completedAt: '2020-01-01T10:00:00Z' }), false);
  assert.equal(
    inCart({ ...item, completedAt: new Date().toISOString() }),
    true,
  );
});
