import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyState, type Item, type Operation } from '../lib/core/types';
import { applyOperations } from '../lib/core/engine';
import { parseCommand } from '../lib/assistant/parser';
import { doneText, summaryOf } from '../lib/assistant/describe';
import {
  Phrase,
  clearAmounts,
  plainVerb,
  takeAmount,
  tidy,
} from '../lib/core/phrase';
import { takeWhen } from '../lib/core/when';
import { spendingCategory } from '../lib/core/categorize';

// Salı, 15:00 (İstanbul)
const base = '2026-12-22';
const now = new Date('2026-12-22T12:00:00Z');

function home() {
  const state = emptyState();
  state.settings.monthlyBudget = 3000000;
  const add = (item: Partial<Item> & Pick<Item, 'id' | 'kind' | 'title'>) =>
    state.items.push({ createdAt: '2026-12-20T10:00:00.000Z', ...item });
  add({
    id: 'ziraat',
    kind: 'account',
    title: 'Ziraat Bankası',
    balance: 1500000,
    category: 'Banka',
  });
  add({
    id: 'cuzdan',
    kind: 'account',
    title: 'Cüzdan',
    balance: 50000,
    category: 'Nakit',
  });
  add({
    id: 'kart',
    kind: 'account',
    title: 'Kredi kartı',
    balance: -200000,
    category: 'Kart',
  });
  add({
    id: 'elektrik',
    kind: 'bill',
    title: 'Elektrik faturası',
    amount: 90000,
    date: '2026-12-24',
    repeat: 'monthly',
  });
  add({
    id: 'ahmet',
    kind: 'debt',
    title: 'Ahmet',
    amount: 50000,
    status: 'receivable',
    date: '2026-12-30',
  });
  add({ id: 'rapor', kind: 'task', title: 'Rapor', date: base });
  add({
    id: 'disci',
    kind: 'event',
    title: 'Dişçi randevusu',
    date: '2026-12-23',
    time: '15:00',
  });
  add({
    id: 'kitap',
    kind: 'habit',
    title: 'Kitap oku',
    completedDates: ['2026-12-21'],
  });
  add({
    id: 'tatil',
    kind: 'goal',
    title: 'Tatil',
    target: 3000000,
    current: 500000,
    unit: 'TL',
  });
  add({
    id: 'sut',
    kind: 'shopping',
    title: 'Süt',
    quantity: 2,
    unit: 'litre',
    done: false,
  });
  add({
    id: 'ekmek',
    kind: 'shopping',
    title: 'Ekmek',
    quantity: 1,
    done: false,
  });
  add({
    id: 'kahve',
    kind: 'stock',
    title: 'Kahve',
    quantity: 1,
    status: 'available',
  });
  add({ id: 'clio', kind: 'vehicle', title: 'Clio', mileage: 84200 });
  add({
    id: 'dolap',
    kind: 'inventory',
    title: 'Buzdolabı',
    endDate: '2028-06-01',
  });
  add({
    id: 'perde',
    kind: 'note',
    title: 'Salon perdesi',
    notes: 'Salon perdesi 220x180',
  });
  add({
    id: 'migros',
    kind: 'expense',
    title: 'Migros',
    amount: 120000,
    category: 'Market',
    date: '2026-12-20',
  });
  add({
    id: 'eski',
    kind: 'expense',
    title: 'Migros',
    amount: 80000,
    category: 'Market',
    date: '2026-11-10',
  });
  return state;
}
const ask = (text: string, context = {}, state = home()) =>
  parseCommand(text, state, context, base, now);
/** İşlemin denetlenecek alanları: "expense Market 35000". */
const brief = (operation: Operation): string => {
  if (operation.type === 'settings')
    return `settings ${JSON.stringify(operation.changes)}`;
  if (operation.type !== 'create')
    return [
      operation.type,
      operation.id,
      operation.type === 'update' ? JSON.stringify(operation.changes) : '',
      operation.type === 'contribute' ? operation.amount : '',
    ]
      .filter(Boolean)
      .join(' ');
  const i = operation.item;
  return [
    i.kind,
    i.title,
    i.amount ?? i.target,
    i.date && i.date !== base ? i.date : '',
    i.time,
    i.repeat && i.repeat !== 'none' ? i.repeat : '',
    ['expense', 'income'].includes(i.kind) && i.category !== i.title
      ? i.category
      : '',
    i.accountId && `<${i.accountId}`,
    i.toAccountId && `>${i.toAccountId}`,
    i.kind === 'debt' && i.status,
  ]
    .filter(Boolean)
    .join(' ');
};
const cases = (table: Record<string, string[]>) => {
  for (const [text, expected] of Object.entries(table))
    void test(text, () => {
      const plan = ask(text);
      assert.equal(plan.recognized, true, plan.reply);
      assert.deepEqual(plan.operations.map(brief), expected);
      assert.doesNotMatch(plan.reply, /undefined|NaN|\d{4}-\d{2}-\d{2}/);
      // Her öneri gerçek doğrulamadan geçmeli.
      if (plan.operations.length)
        applyOperations(home(), plan.operations, 'assistant', 'deneme', now);
    });
};

// Para
cases({
  'Markete 350 lira harcadım': ['expense Market 35000'],
  'eczaneye 120 lira verdim': ['expense Eczane 12000 Sağlık'],
  'dün akşam yemeğe 450 TL verdim': ['expense Yemek 45000 2026-12-21'],
  'Kuaföre 400 lira ödedim': ['expense Kuaför 40000 Diğer'],
  'Markete 350 verdim': ['expense Market 35000'],
  'taksiye 180 lira': ['expense Taksi 18000 Ulaşım'],
  'iki bin beş yüz liraya ayakkabı aldım': ['expense Ayakkabı 250000 Giyim'],
  'cuma günü 300 lira harcadım': ['expense Gider 30000 2026-12-18 Diğer'],
  "Migros'tan 800 lira alışveriş yaptım": ['expense Migros 80000 Market'],
  'Kredi kartıyla 750 lira benzin aldım': ['expense Benzin 75000 Yakıt <kart'],
  'Annemin doğum günü hediyesine 1200 lira verdim': [
    'expense Annemin doğum günü hediyesi 120000 Diğer',
  ],
  'Markete 350, yemeğe 200 lira verdim': [
    'expense Market 35000',
    'expense Yemek 20000',
  ],
  'Arabaya 2.000 liralık yakıt aldım, kilometre 85.200': [
    'expense Yakıt 200000',
    'update clio {"mileage":85200}',
  ],
  'Maaşım yattı 45 bin lira': ['income Maaş 4500000'],
  'bana 5000 lira geldi': ['income Gelir 500000 Ek gelir'],
  'Eski telefonu 6000 liraya sattım': ['income Eski telefon 600000 Satış'],
  "Ziraat'ten 500 lira çektim": ['transfer Transfer 50000 <ziraat >cuzdan'],
  "Ziraat'ten cüzdana 500 lira aktardım": [
    'transfer Transfer 50000 <ziraat >cuzdan',
  ],
  'elektriği ödedim': ['pay elektrik'],
  'Elektriğe 950 lira ödedim': [
    'update elektrik {"amount":95000}',
    'pay elektrik',
  ],
  'Ahmet borcunu ödedi': ['pay ahmet'],
  "internet faturası 500 lira her ayın 20'sinde": [
    'bill İnternet faturası 50000 2027-01-20 monthly',
  ],
  "kira 18 bin lira her ayın 5'inde": ['bill Kira 1800000 2027-01-05 monthly'],
  '12 taksit telefon 2.500 lira': ['bill Telefon taksiti 250000 monthly'],
  'Netflix aboneliği 229,99 lira': ['subscription Netflix 22999 monthly'],
  "Ahmet'e 500 lira borç verdim": ['debt Ahmet 50000 receivable'],
  "Ali'den 1000 lira borç aldım": ['debt Ali 100000 payable'],
  'Ayşe bana 750 lira borçlu': ['debt Ayşe 75000 receivable'],
  "Mustafa'ya 3 bin lira borcum var": ['debt Mustafa 300000 payable'],
  'Aylık bütçem 30.000 TL': ['settings {"monthlyBudget":3000000}'],
  'market bütçem 6000 lira': ['budget Market 600000'],
});
// Plan
cases({
  "Yarın saat 3'te dişçi randevum var": [
    'event Dişçi randevusu 2026-12-23 15:00',
  ],
  "cuma akşam 8'de sinema": ['event Sinema 2026-12-25 20:00'],
  'her pazartesi ve perşembe spor yapmayı hatırlat': [
    'task Spor yap 2026-12-28 weekly',
    'task Spor yap 2026-12-24 weekly',
  ],
  "15 Mart Ayşe'nin doğum günü": [
    "event Ayşe'nin doğum günü 2027-03-15 yearly",
  ],
  'akşam çöpü atmayı hatırlat': ['task Çöpü at 19:00'],
  '2 saat sonra annemi aramamı hatırlat': ['task Annemi ara 17:00'],
  "yarın 10'da bankaya gideceğim": ['task Bankaya git 2026-12-23 10:00'],
  'arabayı servise götürmem lazım': ['task Arabayı servise götür'],
  'görev ekle: kargoyu iade et': ['task Kargoyu iade et'],
  "her sabah 8'de ilacımı içmeyi hatırlat": [
    'task İlacımı iç 2026-12-23 08:00 daily',
  ],
  'dişçiyi cumaya al': ['update disci {"date":"2026-12-25"}'],
  'dişçi saat 4 oldu': ['update disci {"time":"16:00"}'],
  'raporu yarına ertele': ['update rapor {"date":"2026-12-23"}'],
  'raporu bitirdim': ['complete rapor'],
  'dişçi randevusunu iptal et': ['delete disci'],
  'son harcamayı sil': ['delete eski'],
  'kitap okudum': ['complete kitap'],
  'dün kitap okudum': [],
  'tatil için 1000 lira biriktirdim': ['contribute tatil 100000'],
  'araba için 200.000 lira biriktirmek istiyorum': ['goal Araba 20000000'],
  'haftada 3 gün koşmak istiyorum': ['habit Koş 3'],
});
// Ev
cases({
  'Süt, ekmek ve yumurta lazım': ['shopping Yumurta'],
  '2 litre süt ve 1 kilo domates al': [
    'update sut {"quantity":4}',
    'shopping Domates',
  ],
  "30'lu yumurta lazım": ["shopping 30'lu yumurta"],
  'marketten çöp poşeti alacağım': ['shopping Çöp poşeti'],
  'süt ve ekmeği aldım': ['complete sut', 'complete ekmek'],
  'Listeden ekmeği çıkar': ['delete ekmek'],
  'kahve bitti': [
    'update kahve {"quantity":0,"status":"out"}',
    'shopping Kahve',
  ],
  'kahve azaldı': ['update kahve {"status":"low"}'],
  'evde 3 kg pirinç var': ['stock Pirinç'],
  'araba 86 bin km oldu': ['update clio {"mileage":86000}'],
  "Not al, salon için perde ölçüsü 220'ye 180": [
    "note Salon için perde ölçüsü 220'ye 180",
  ],
});
// Ses tanımanın gerçekte yazdığı biçim: virgülsüz, "üçte" yerine "03.00'te"
cases({
  "Yarın 03.00'te Kuaför var peynir ve zeytin lazım markete 350 lira verdim": [
    'event Kuaför 2026-12-23 15:00',
    'shopping Peynir',
    'shopping Zeytin',
    'expense Market 35000',
  ],
  "yarın akşam 20.30'da sinema var": ['event Sinema 2026-12-23 20:30'],
  "her pazartesi saat 11.00'de spor yapmayı hatırlat": [
    'task Spor yap 2026-12-28 11:00 weekly',
  ],
  "elektrik faturası 950 lira ayın 20'sinde": [
    'update elektrik {"amount":95000,"date":"2027-01-20"}',
  ],
  'deterjan bitti raporu bitirdim': [
    'stock Deterjan',
    'shopping Deterjan',
    'complete rapor',
  ],
  'Anneme perşembeye kadar bir hediye bakmam lazım, bir de evde kahve azalmış':
    ['task Anneme bir hediye bak 2026-12-24', 'update kahve {"status":"low"}'],
  'kirayı ödedim 18000 lira': ['expense Kira 1800000 Ev'],
  "Ahmet'e 500 lira verdim borç olarak": ['debt Ahmet 50000 receivable'],
});
// Tek cümlede birden çok iş
cases({
  'Yarın 3’te kuaför var, peynir ve zeytin lazım, markete 350 lira verdim': [
    'event Kuaför 2026-12-23 15:00',
    'shopping Peynir',
    'shopping Zeytin',
    'expense Market 35000',
  ],
  'raporu bitirdim, dişçiyi cumaya ertele': [
    'complete rapor',
    'update disci {"date":"2026-12-25"}',
  ],
  'Zeynep’e 200 lira borç verdim, haftaya alacağım': [
    'debt Zeynep 20000 2026-12-29 receivable',
  ],
  "kira 18 bin lira, aidat 750 lira, her ayın 5'inde": [
    'bill Ev kirası 1800000 2027-01-05 monthly',
    'bill Apartman aidatı 75000 2027-01-05 monthly',
  ],
  "Yarın 3'te kuaför var, yumurta al ve markete 200 lira verdim": [
    'event Kuaför 2026-12-23 15:00',
    'shopping Yumurta',
    'expense Market 20000',
  ],
  "Deterjan bitti. Yarın Ali'yi aramayı hatırlat. 90 lira kahve içtim.": [
    'stock Deterjan',
    'shopping Deterjan',
    "task Ali'yi ara 2026-12-23",
    'expense Kahve 9000 Yemek',
  ],
});

for (const [text, expected] of [
  ['Bu ay markete ne kadar harcadım?', /₺1\.200.*\n.*₺800/],
  ['geçen ay ne kadar harcadım', /Geçen ay ₺800/],
  ['en çok neye para harcadım', /Market: ₺1\.200/],
  ['Bütçemde ne kadar kaldı?', /₺28\.800/],
  ["Ziraat'te ne kadar var", /Ziraat Bankası: ₺15\.000/],
  ['Bu hafta hangi ödemeler var?', /Elektrik faturası ₺900/],
  ['Ahmet bana ne kadar borçlu', /₺500/],
  ['Alışveriş listemi göster', /Süt \(2 litre\), Ekmek/],
  ['yarın ne var', /15:00 Dişçi randevusu/],
  ['dişçi ne zaman?', /Yarın 15:00/],
  ['buzdolabının garantisi ne zaman bitiyor', /1 Haziran 2028/],
  ['salon perdesi kaça kaçtı?', /220x180/],
  ['araba kaç kilometrede', /84\.200 km/],
  ['kahve var mı', /Kahve: 1 adet/],
  ['hedeflerim nasıl gidiyor', /%16/],
  ['neler yapabilirsin', /Markete 350 lira/],
] as const)
  void test(`soru: ${text}`, () => {
    const plan = ask(text);
    assert.equal(plan.operations.length, 0);
    assert.equal(plan.recognized, true);
    assert.match(plan.reply, expected);
  });
void test('anlaşılmayan söz hiçbir şeyi değiştirmez', () => {
  assert.equal(ask('yarın markete 350 lira verdim').recognized, false);
  for (const text of [
    'asdf',
    'hava nasıl',
    'Dünyanın en iyi şehrini bul.',
    '',
  ]) {
    const plan = ask(text);
    assert.equal(plan.operations.length, 0, text);
    assert.equal(plan.recognized, false, text);
  }
});
void test('son kayda dönen kısa düzeltmeler', () => {
  const context = { lastId: 'migros' };
  assert.deepEqual(ask('hayır 400 lira', context).operations.map(brief), [
    'update migros {"amount":40000}',
  ]);
  assert.deepEqual(
    ask('350 lira değil 400 lira', context).operations.map(brief),
    ['update migros {"amount":40000}'],
  );
  assert.deepEqual(
    ask('kategorisi yemek olsun', context).operations.map(brief),
    ['update migros {"category":"Yemek"}'],
  );
  assert.deepEqual(ask('onu sil', context).operations.map(brief), [
    'delete migros',
  ]);
});

void test('gün ve saat anlatımları', () => {
  for (const [text, date, time, rest] of [
    ['haftaya pazartesi sabah 9’da tahlil', '2026-12-28', '09:00', 'Tahlil'],
    ['3 gün sonra servis', '2026-12-25', undefined, 'Servis'],
    ['ayın beşinde kira', '2027-01-05', undefined, 'Kira'],
    ['ay sonunda rapor', '2026-12-31', undefined, 'Rapor'],
    ["bugün 8'de maç", base, '20:00', 'Maç'],
    ['yarım saat sonra ocak', base, '15:30', 'Ocak'],
    ["saat 03.00'te ara", base, '15:00', 'Ara'],
    ['yarın 03:00 uçak', '2026-12-23', '03:00', 'Uçak'],
    ["3'ü çeyrek geçe otobüs", base, '15:15', 'Otobüs'],
    ["5'e çeyrek kala çıkış", base, '16:45', 'Çıkış'],
    ['25/12 parti', '2026-12-25', undefined, 'Parti'],
    ['pazardan domates', undefined, undefined, 'Pazardan domates'],
    ["220'ye 180 perde", undefined, undefined, "220'ye 180 perde"],
  ] as const) {
    const phrase = new Phrase(text);
    const when = takeWhen(phrase, base, { now });
    assert.deepEqual([when.date, when.time], [date, time], text);
    assert.equal(tidy(phrase.text), rest);
  }
});
void test('yazıyla söylenen tutarlar', () => {
  for (const [text, kurus] of [
    ['iki bin beş yüz lira', 250000],
    ['2 bin 500 lira', 250000],
    ['1,5 bin TL', 150000],
    ['üç yüz elli buçuk lira', 35050],
    ['1 milyon 200 bin lira', 120000000],
    ["200 TL'lik", 20000],
    ['2.500,75 TL', 250075],
    ['-50 TL', undefined],
  ] as const)
    assert.equal(takeAmount(new Phrase(clearAmounts(text))), kurus, text);
});
void test('fiiller yalın başlığa döner, adlar bozulmaz', () => {
  for (const [text, expected] of [
    ["Ahmet'i aramayı", "Ahmet'i ara"],
    ['bankaya gideceğim', 'bankaya git'],
    ['faturayı yatırmam', 'faturayı yatır'],
    ['ekmek', 'ekmek'],
    ['akşam yemek', 'akşam yemek'],
  ])
    assert.equal(plainVerb(text), expected);
  assert.equal(spendingCategory('kitaba'), 'Eğitim');
  assert.equal(spendingCategory('kargo gelmadı'), undefined);
});
void test('öneri uygulanınca geçmiş zamana döner', () => {
  assert.equal(
    doneText('Süt alışveriş listesine eklenecek.'),
    'Süt alışveriş listesine eklendi.',
  );
  const plan = ask('süt ve ekmeği aldım');
  assert.equal(summaryOf(plan.operations, home(), 'x\ny'), 'Süt, Ekmek');
  assert.equal(
    summaryOf(
      ask('Markete 350 lira harcadım').operations,
      home(),
      'Market, ₺350 gider kaydedilecek.',
    ),
    'Market, ₺350 gider kaydedildi',
  );
});
