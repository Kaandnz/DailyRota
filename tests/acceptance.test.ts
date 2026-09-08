import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyState, type Context, type Operation } from '../lib/core/types';
import { applyOperations } from '../lib/core/engine';
import { parseCommand } from '../lib/assistant/parser';
import { performAction } from '../lib/core/actions';
const now = new Date('2026-09-08T09:00:00Z');
const day = '2026-09-08';
void test('a full Turkish day connects shopping, home, plans, notes, habits and evening summary', () => {
  let s = emptyState();
  let context: Context = {};
  const apply = (ops: Operation[]) => {
    s = applyOperations(s, ops, 'assistant', 'Günlük kullanım', now);
  };
  const command = (text: string) => {
    const p = parseCommand(text, s, context, day);
    assert.equal(p.recognized, true, text);
    context = p.context;
    if (p.operations.length) apply(p.operations);
    return p;
  };
  command('Bugün marketten süt yumurta ve ekmek almam lazım.');
  command('Deterjan bitti.');
  assert.equal(s.items.filter((i) => i.kind === 'shopping').length, 4);
  assert.match(command('Temizlik ürünlerini göster.').reply, /Deterjan/);
  command('Deterjan aldım.');
  assert.equal(s.items.find((i) => i.kind === 'stock')?.status, 'available');
  assert.equal(
    s.items.find((i) => i.kind === 'shopping' && i.title === 'Deterjan')?.done,
    true,
  );
  command('Alışverişe temizlik sabunu ekle.');
  assert.match(command('Temizlik ürünlerini göster.').reply, /sabunu/);
  assert.match(command('Markete gidiyorum, listeyi söyle.').reply, /Süt/);
  command('Listeden yumurtayı sil.');
  assert.equal(
    s.items.filter((i) => i.kind === 'shopping' && i.title === 'Yumurta')
      .length,
    0,
  );
  command('Geçen sefer aldığım ürünleri tekrar ekle.');
  assert.equal(
    s.items.filter(
      (i) => i.kind === 'shopping' && i.title === 'Deterjan' && !i.done,
    ).length,
    1,
  );
  command('Not al, salon için yeni perde ölçüsü 220’ye 180.');
  assert.match(
    s.items.find((i) => i.kind === 'note')?.notes || '',
    /220’ye 180/,
  );
  command('Yarın saat 3’te dişçi randevum var.');
  assert.equal(s.items.find((i) => i.kind === 'event')?.time, '15:00');
  apply([
    { type: 'create', item: { kind: 'habit', title: 'Spor', unit: 'kez' } },
  ]);
  command('Bugün spor yaptım.');
  assert.deepEqual(s.items.find((i) => i.kind === 'habit')?.completedDates, [
    day,
  ]);
  command('Bugün evi temizlemeyi hatırlat.');
  command('Bugünkü temizlik işini bitirdim.');
  assert.equal(s.items.filter((i) => i.kind === 'task' && i.done).length, 1);
  command('Bugün dışarıda 420 lira yemek yedim.');
  const evening = command('Bugün ne yaptım?');
  assert.equal(evening.operations.length, 0);
  assert.match(evening.reply, /1 görev/);
  assert.match(evening.reply, /420/);
  assert.match(evening.reply, /1 alışkanlığını/);
});
void test('all finance summaries use actual records and preserve state', () => {
  let s = emptyState();
  s.settings.monthlyBudget = 100000;
  s = applyOperations(
    s,
    [
      {
        type: 'create',
        item: {
          kind: 'expense',
          title: 'Market',
          amount: 35000,
          date: day,
          category: 'Market',
        },
      },
      {
        type: 'create',
        item: {
          kind: 'expense',
          title: 'Önceki market',
          amount: 25000,
          date: '2026-08-08',
          category: 'Market',
        },
      },
      {
        type: 'create',
        item: {
          kind: 'subscription',
          title: 'Spotify',
          amount: 10000,
          date: '2026-09-10',
          repeat: 'monthly',
        },
      },
      {
        type: 'create',
        item: {
          kind: 'goal',
          title: 'Tatil',
          current: 25000,
          target: 100000,
          unit: 'TL',
        },
      },
    ],
    'manual',
    'Başlangıç',
    now,
  );
  const before = JSON.stringify(s);
  for (const [text, expected] of [
    ['Bu ay gereksiz harcamalarımı bul.', '350'],
    ['Önümüzdeki 7 gün içinde ödemem gereken şeyleri göster.', 'Spotify'],
    ['Son 3 ayda en çok neye para harcadım?', '600'],
    ['Aboneliklerimin toplam aylık maliyeti ne?', '100'],
    ['Kaç para kaldı?', '650'],
    ['Hedeflerim nasıl gidiyor?', '%25'],
  ] as const) {
    const p = parseCommand(text, s, {}, day);
    assert.equal(p.operations.length, 0, text);
    assert.ok(p.reply.includes(expected), `${text}: ${p.reply}`);
  }
  assert.equal(JSON.stringify(s), before);
  const payment = parseCommand('Spotify’ı ödedim.', s, {}, day);
  assert.throws(
    () =>
      performAction(s, { version: s.version, operations: payment.operations }),
    /onay/,
  );
  const paid = performAction(s, {
    version: s.version,
    operations: payment.operations,
    confirmed: true,
  });
  assert.equal(paid.items.filter((i) => i.kind === 'expense').length, 3);
});
