import { emptyState, type Item } from './types';
import { today, addDays, addMonths, monthStart } from './date';
export function demoState() {
  const state = emptyState();
  state.demo = true;
  state.settings.name = '';
  state.settings.monthlyBudget = 3500000;
  const day = today();
  let seq = 0;
  const put = (item: Partial<Item> & Pick<Item, 'title' | 'kind'>) => {
    const r = {
      date: day,
      id: `demo-${++seq}`,
      createdAt: new Date().toISOString(),
      ...item,
    };
    state.items.push(r);
    return r.id;
  };
  const bank = put({
    kind: 'account',
    title: 'Banka hesabım',
    category: 'Banka',
    balance: 2400000,
  });
  put({ kind: 'account', title: 'Cüzdan', category: 'Nakit', balance: 250000 });
  put({
    kind: 'income',
    title: 'Aylık maaş',
    amount: 5500000,
    category: 'Maaş',
    accountId: bank,
    date: monthStart(day),
  });
  const car = put({
    kind: 'vehicle',
    title: 'Arabam',
    mileage: 84200,
    notes: 'Periyodik bakım: 90.000 km',
    date: addDays(day, 60),
    category: 'Muayene',
  });
  const expenses: [string, number, string][] = [
    ['Haftalık market', 168450, 'Market'],
    ['Öğle yemeği', 42000, 'Yemek'],
    ['Akaryakıt', 200000, 'Yakıt'],
    ['Kahve molası', 16500, 'Yemek'],
    ['İnternet faturası', 75000, 'Faturalar'],
    ['Spor salonu', 120000, 'Spor'],
    ['Market alışverişi', 94000, 'Market'],
  ];
  expenses.forEach(([title, amount, category], i) =>
    put({
      kind: 'expense',
      title,
      amount,
      category,
      accountId: bank,
      date: addDays(day, -i),
      ...(category === 'Yakıt' ? { vehicleId: car } : {}),
    }),
  );
  // Önceki aylar: grafikler ve aylık karşılaştırma boş görünmesin.
  const usual: [string, string, number, number][] = [
    ['Haftalık market', 'Market', 172000, 3],
    ['Pazar alışverişi', 'Market', 64000, 11],
    ['Akaryakıt', 'Yakıt', 190000, 8],
    ['Dışarıda yemek', 'Yemek', 88000, 14],
    ['İnternet faturası', 'Faturalar', 75000, 16],
    ['Spor salonu', 'Spor', 120000, 17],
    ['Sinema', 'Eğlence', 46000, 20],
    ['Haftalık market', 'Market', 158000, 23],
  ];
  for (let back = 1; back <= 5; back++) {
    const month = addMonths(monthStart(day), -back);
    put({
      kind: 'income',
      title: 'Aylık maaş',
      amount: 5500000,
      category: 'Maaş',
      date: month,
    });
    usual.forEach(([title, category, amount, dayOfMonth], i) =>
      put({
        kind: 'expense',
        title,
        category,
        amount: amount + ((back * 37 + i * 53) % 11) * 4000,
        date: addDays(month, dayOfMonth),
        ...(category === 'Yakıt' ? { vehicleId: car } : {}),
      }),
    );
  }
  put({
    kind: 'task',
    title: 'Haftalık market alışverişi',
    time: '09:00',
    category: 'Ev',
    priority: 'normal',
    subtasks: [
      { id: 'd-sub1', title: 'Listeyi kontrol et', done: true },
      { id: 'd-sub2', title: 'Manava uğra', done: false },
    ],
  });
  put({
    kind: 'task',
    title: 'Kitabın yeni bölümünü oku',
    time: '20:30',
    category: 'Kişisel',
    priority: 'low',
  });
  put({
    kind: 'event',
    title: 'Dişçi randevusu',
    time: '15:00',
    category: 'Sağlık',
    priority: 'high',
    reminder: 30,
  });
  put({
    kind: 'task',
    title: 'Haftalık ev temizliği',
    date: addDays(day, 2),
    time: '11:00',
    category: 'Ev',
    repeat: 'weekly',
    priority: 'normal',
  });
  put({
    kind: 'bill',
    title: 'Elektrik faturası',
    amount: 135000,
    category: 'Faturalar',
    date: addDays(day, 2),
    accountId: bank,
    repeat: 'monthly',
  });
  put({
    kind: 'subscription',
    title: 'Spotify Premium',
    amount: 9990,
    category: 'Abonelik',
    date: addDays(day, 4),
    repeat: 'monthly',
    accountId: bank,
  });
  put({
    kind: 'subscription',
    title: 'Netflix',
    amount: 29999,
    date: addDays(day, 6),
    repeat: 'monthly',
    accountId: bank,
  });
  [
    ['Süt', 2, 4990, 'Süt ürünleri'],
    ['Yumurta', 1, 12000, 'Temel gıda'],
    ['Ekmek', 2, 1500, 'Fırın'],
    ['Deterjan', 1, 18500, 'Temizlik'],
  ].forEach(([title, quantity, price, category]) =>
    put({
      kind: 'shopping',
      title: String(title),
      quantity: Number(quantity),
      price: Number(price),
      category: String(category),
      priority: 'normal',
      done: false,
    }),
  );
  put({
    kind: 'stock',
    title: 'Kahve',
    quantity: 1,
    unit: 'paket',
    category: 'Mutfak',
    status: 'low',
  });
  put({
    kind: 'stock',
    title: 'Deterjan',
    quantity: 0,
    unit: 'şişe',
    category: 'Temizlik',
    status: 'out',
  });
  put({
    kind: 'stock',
    title: 'Pirinç',
    quantity: 2,
    unit: 'kg',
    category: 'Mutfak',
    status: 'available',
  });
  put({
    kind: 'goal',
    title: 'Yaz tatili',
    target: 4500000,
    current: 1800000,
    unit: 'TL',
    date: addDays(day, 180),
    category: 'Birikim',
  });
  put({
    kind: 'goal',
    title: 'Bu yıl 12 kitap',
    target: 12,
    current: 7,
    unit: 'kitap',
    date: day.slice(0, 4) + '-12-31',
  });
  put({
    kind: 'habit',
    title: 'Su iç',
    target: 8,
    unit: 'bardak',
    completedDates: [],
  });
  put({
    kind: 'habit',
    title: '30 dakika yürüyüş',
    completedDates: [day, addDays(day, -1)],
  });
  put({
    kind: 'habit',
    title: 'Kitap oku',
    completedDates: [addDays(day, -1)],
  });
  put({
    kind: 'debt',
    title: 'Ahmet',
    amount: 50000,
    status: 'receivable',
    date: addDays(day, 10),
  });
  put({
    kind: 'inventory',
    title: 'Çamaşır makinesi',
    category: 'Beyaz eşya',
    amount: 2200000,
    date: addDays(day, -180),
    endDate: addDays(day, 550),
    notes:
      'Fatura ve garanti belgesini belge bağlantısı alanında saklayabilirsin.',
  });
  put({
    kind: 'note',
    title: 'Salon perde ölçüsü',
    notes: 'Genişlik 220 cm, yükseklik 180 cm.',
    category: 'Ev',
  });
  put({
    kind: 'budget',
    title: 'Market bütçesi',
    category: 'Market',
    amount: 800000,
  });
  return state;
}
