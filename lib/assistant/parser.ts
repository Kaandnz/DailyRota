import { planSummary } from '../core/planner';
import {
  type State,
  type Plan,
  type Context,
  type Item,
  type Operation,
} from '../core/types';
import {
  today,
  normalize,
  parseAmount,
  parseDate,
  parseTime,
  addDays,
  addMonths,
  money,
  weekStart,
} from '../core/date';
import {
  briefing,
  finance,
  shoppingTotal,
  monthlySubscriptions,
} from '../core/selectors';

const knownCategories: Record<string, string> = {
  market: 'Market',
  yemek: 'Yemek',
  restoran: 'Yemek',
  kahve: 'Yemek',
  yakit: 'Yakıt',
  benzin: 'Yakıt',
  motorin: 'Yakıt',
  ulasim: 'Ulaşım',
  taksi: 'Ulaşım',
  otobus: 'Ulaşım',
  fatura: 'Faturalar',
  elektrik: 'Faturalar',
  internet: 'Faturalar',
  eglence: 'Eğlence',
  sinema: 'Eğlence',
  saglik: 'Sağlık',
  eczane: 'Sağlık',
  giyim: 'Giyim',
  egitim: 'Eğitim',
  spor: 'Spor',
};
function category(text: string) {
  return (
    Object.entries(knownCategories).find(([key]) => text.includes(key))?.[1] ||
    'Diğer'
  );
}
function titleCase(s: string) {
  return s.length ? s.charAt(0).toLocaleUpperCase('tr-TR') + s.slice(1) : s;
}
function cleanProduct(s: string) {
  return s
    .replace(
      /^(?:bugün |yarın |marketten |markete |market |alışverişe |alışveriş listesine |alışveriş listeme |listeye |evde |ev için )+/gi,
      '',
    )
    .replace(
      /\s*(?:almam (?:lazım|gerek|gerekiyor)|almalıyım|almayı|ekle|yaz|kalmadı|bitti|bitmiş|alınacak|alacağım|almak istiyorum|lazım|gerekiyor)[.!?]*$/gi,
      '',
    )
    .replace(/\s*(?:ve)?\s*$/, '')
    .replace(/[.!?]+$/, '')
    .trim();
}
function products(s: string): { title: string; quantity: number }[] {
  const cleaned = cleanProduct(s);
  const chunks = cleaned.split(/\s*,\s*|\s+ve\s+/i);
  const known = new Set([
    'süt',
    'yumurta',
    'ekmek',
    'deterjan',
    'kahve',
    'pirinç',
    'makarna',
    'peynir',
    'yoğurt',
    'su',
    'çay',
    'şeker',
    'tuz',
  ]);
  const parts = chunks.flatMap((chunk) => {
    const words = chunk.trim().split(/\s+/);
    return words.length > 1 &&
      words.every((w) => known.has(w.toLocaleLowerCase('tr-TR')))
      ? words
      : [chunk];
  });
  return parts
    .map((p) => {
      const m = p
        .trim()
        .match(
          /^(\d+(?:[.,]\d+)?)\s*(?:adet|paket|kilo|kg|litre|tane)?\s*(.+)$/i,
        );
      return {
        title: titleCase(cleanProduct(m ? m[2] : p)),
        quantity: m ? Number(m[1].replace(',', '.')) : 1,
      };
    })
    .filter((p) => p.title && p.title.length <= 100);
}
function matchItem(text: string, items: Item[], ctx: Context) {
  const searchable = (value: string) =>
    normalize(value).replace(/\btemiz[a-z]*/g, 'temiz');
  const s = searchable(text);
  if (/\b(onu|ona|bunu|buna)\b/.test(s) && ctx.lastId)
    return items.find((i) => i.id === ctx.lastId);
  const direct = items.filter((i) => s.includes(searchable(i.title)));
  if (direct.length === 1) return direct[0];
  const scored = items
    .map((i) => {
      const words = searchable(i.title)
        .split(/\s+/)
        .filter((w) => w.length > 2);
      const hits = words.filter(
        (w) => s.includes(w) || (w.endsWith('i') && s.includes(w.slice(0, -1))),
      );
      return {
        item: i,
        score: words.length ? hits.length / words.length : 0,
        hits: hits.length,
      };
    })
    .filter((x) => x.score >= 0.5)
    .sort((a, b) => b.hits - a.hits);
  if (scored.length === 1 || scored[0]?.hits > scored[1]?.hits)
    return scored[0].item;
  return undefined;
}
export function parseCommand(
  raw: string,
  state: State,
  context: Context = {},
  base = today(),
): Plan {
  const text = raw.trim();
  const s = normalize(text);
  const answer = (
    reply: string,
    operations: Operation[] = [],
    ctx: Context = context,
    recognized = true,
  ): Plan => ({ reply, operations, context: ctx, recognized });
  if (!text || text.length > 3000)
    return answer(
      'Komutunu 1–3.000 karakter arasında yaz.',
      [],
      context,
      false,
    );
  const date = parseDate(text, base);
  const time = parseTime(text);
  const amount = parseAmount(text);
  const items = state.items;
  if (/(?:bugun|sabah).*(?:neler var|ne var|ne yapmam|ozet|brifing)/.test(s))
    return answer(briefing(state, base), [], { ...context, topic: 'plan' });
  if (/(?:bugun|aksam).*(?:ne yaptim|neler yaptim|neler tamamladim)/.test(s)) {
    const done = items.filter(
      (i) => i.completedAt && today(new Date(i.completedAt)) === base,
    );
    const spent = finance(state, base).daily;
    const habits = items.filter(
      (i) => i.kind === 'habit' && i.completedDates?.includes(base),
    );
    const added = items.filter(
      (i) => i.kind === 'shopping' && today(new Date(i.createdAt)) === base,
    );
    const goals = state.history
      .filter((h) => !h.undone && today(new Date(h.at)) === base)
      .flatMap((h) =>
        h.patches
          .filter((p) => p.before?.kind === 'goal')
          .map((p) => p.before!.title),
      );
    return answer(
      `Bugün ${done.filter((i) => i.kind === 'task').length} görev ve ${done.filter((i) => i.kind === 'event').length} randevu tamamladın. ${money(spent)} harcadın. ${added.length} alışveriş ürünü ekledin. ${habits.length} alışkanlığını tamamladın.${goals.length ? ` İlerleme kaydettiğin hedefler: ${[...new Set(goals)].join(', ')}.` : ''}${done.length ? ' Tamamlananlar: ' + done.map((i) => i.title).join(', ') + '.' : ''}`,
    );
  }
  if (
    /(?:bu hafta|bugun|gunluk).*(?:plan (?:hazirla|yap)|ne yapayim|yapmam gereken|onemli sey|bitirmedigim|yogun olmayan)/.test(
      s,
    )
  ) {
    return answer(planSummary(state, base, /bu hafta/.test(s)), [], {
      ...context,
      topic: 'plan',
    });
  }
  if (/abonelik.*(?:toplam|maliyet|kadar|kac)/.test(s))
    return answer(
      `Aktif aboneliklerinin aylık eşdeğer maliyeti ${money(monthlySubscriptions(items))}. Yıllık ödemeler 12 aya bölünerek hesaplandı.`,
      [],
      { ...context, topic: 'finance' },
    );
  if (/(?:onumuzdeki|yaklasan).*(?:odeme|odemem|fatura)/.test(s)) {
    const list = items
      .filter(
        (i) =>
          ['bill', 'subscription', 'debt'].includes(i.kind) &&
          !i.done &&
          i.date &&
          i.date <= addDays(base, 7),
      )
      .sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    return answer(
      list.length
        ? 'Gecikmiş ve önümüzdeki 7 günün ödemeleri:\n' +
            list
              .map((i) => `${i.date} — ${i.title}: ${money(i.amount)}`)
              .join('\n')
        : 'Önümüzdeki 7 gün içinde kayıtlı bir ödemen yok.',
    );
  }
  if (/(?:ne kadar borclu|ne kadar borcum|borcu ne kadar)/.test(s)) {
    const debts = items.filter((i) => i.kind === 'debt' && !i.done);
    const uniquePeople = debts.filter(
      (item, index) =>
        debts.findIndex(
          (other) => normalize(other.title) === normalize(item.title),
        ) === index,
    );
    const match = matchItem(text, uniquePeople, context);
    const list = match
      ? debts.filter((i) => normalize(i.title) === normalize(match.title))
      : [];
    if (!match)
      return answer(
        'Kişinin adını açıkça yaz; örneğin “Mehmet bana ne kadar borçlu?”.',
      );
    const receivable = list
      .filter((i) => i.status === 'receivable')
      .reduce((a, i) => a + (i.amount || 0), 0);
    const payable = list
      .filter((i) => i.status === 'payable')
      .reduce((a, i) => a + (i.amount || 0), 0);
    return answer(
      `${match.title}: ${money(receivable)} alacağın, ${money(payable)} borcun var.`,
      [],
      { lastId: match.id, topic: 'finance' },
    );
  }
  if (/(?:kac para kaldi|kalan butce|butcem ne|param ne durumda)/.test(s)) {
    const f = finance(state, base);
    return answer(
      state.settings.monthlyBudget
        ? `Bu ay bütçende ${money(f.remaining)} kaldı. ${money(state.settings.monthlyBudget)} bütçenin ${money(f.expense)} tutarını kullandın.`
        : 'Henüz aylık bütçe belirlemedin. Finans bölümünden bütçeni girebilirsin.',
      [],
      { ...context, topic: 'finance' },
    );
  }
  if (
    /(?:ne kadar|kadar para|en cok|gereksiz|karsilastir|gecen ay|harcamalarim).*(?:harca|gider)|(?:harca|gider).*(?:ne kadar|toplam|gereksiz|karsilastir)/.test(
      s,
    )
  ) {
    let start = base.slice(0, 7) + '-01';
    if (/son 3 ay/.test(s)) start = addMonths(start, -2);
    else if (/bu hafta/.test(s)) start = weekStart(base);
    else if (/bugun/.test(s)) start = base;
    const cat = category(s);
    const expenses = items.filter(
      (i) =>
        i.kind === 'expense' &&
        i.date &&
        i.date >= start &&
        i.date <= base &&
        (cat === 'Diğer' || i.category === cat),
    );
    const total = expenses.reduce((a, i) => a + (i.amount || 0), 0);
    const sums: Record<string, number> = {};
    expenses.forEach((i) => {
      const k = i.category || 'Diğer';
      sums[k] = (sums[k] || 0) + (i.amount || 0);
    });
    let reply = `${start} – ${base} arasında ${cat === 'Diğer' ? 'toplam' : cat.toLocaleLowerCase('tr-TR') + ' için'} ${money(total)} harcadın.`;
    if (/en cok|gereksiz|harcamalarim|karsilastir/.test(s))
      reply +=
        '\n' +
        Object.entries(sums)
          .sort((a, b) => b[1] - a[1])
          .map(([c, a]) => `${c}: ${money(a)}`)
          .join('\n');
    if (/gecen ay|karsilastir/.test(s)) {
      const prev = addMonths(base.slice(0, 7) + '-01', -1).slice(0, 7);
      const last = items
        .filter(
          (i) =>
            i.kind === 'expense' &&
            i.date?.startsWith(prev) &&
            (cat === 'Diğer' || i.category === cat),
        )
        .reduce((a, i) => a + (i.amount || 0), 0);
      reply += `\nGeçen ayın tamamı: ${money(last)}.${last ? ` Fark: %${Math.round(((total - last) / last) * 100)} (bu ay henüz tamamlanmadı).` : ' Önceki ayda harcama yok; yüzde karşılaştırması yapılamaz.'}`;
    }
    if (/gereksiz/.test(s))
      reply +=
        '\nHangi harcamaların gereksiz olduğuna sen karar verirsin; yüksek tutarlı kategorileri gözden geçirebilirsin.';
    return answer(reply, [], { ...context, topic: 'finance' });
  }
  if (/hedeflerim.*(?:nasil|gidiyor|durum)/.test(s)) {
    const goals = items.filter((i) => i.kind === 'goal');
    return answer(
      goals.length
        ? goals
            .map(
              (i) =>
                `${i.title}: ${i.unit === 'TL' ? money(i.current) : i.current || 0} / ${i.unit === 'TL' ? money(i.target) : i.target} ${i.unit === 'TL' ? '' : i.unit || ''} (%${Math.round(((i.current || 0) / (i.target || 1)) * 100)})`,
            )
            .join('\n')
        : 'Henüz bir hedefin yok. Plan bölümünden ekleyebilirsin.',
    );
  }
  if (
    /(?:evde|stok|ev ihtiyac).*(?:ne (?:eksik|var)|ihtiyac|bitmek|bitmis|azalan)/.test(
      s,
    )
  ) {
    const low = items.filter(
      (i) =>
        i.kind === 'stock' &&
        (i.status === 'low' || i.status === 'out' || i.quantity === 0),
    );
    if (/(?:liste|alisveris).*(?:ekle|yaz)/.test(s)) {
      const missing = low.filter(
        (i) =>
          !items.some(
            (x) =>
              x.kind === 'shopping' &&
              !x.done &&
              normalize(x.title) === normalize(i.title),
          ),
      );
      return answer(
        missing.length
          ? `${missing.map((i) => i.title).join(', ')} alışveriş listesine eklenecek.`
          : 'Eksik ürünlerin zaten listede veya stoklarda eksik kayıt yok.',
        missing.map((i) => ({
          type: 'create',
          item: {
            kind: 'shopping',
            title: i.title,
            quantity: 1,
            category: i.category,
            priority: 'normal',
          },
        })),
      );
    }
    return answer(
      low.length
        ? 'Evde azalan veya bitenler: ' +
            low.map((i) => i.title).join(', ') +
            '.'
        : 'Stok kayıtlarında eksik görünen ürün yok.',
    );
  }
  if (
    /(?:listeyi (?:soyle|goster)|alisveris (?:listem|listesi)|markete gidiyorum|temizlik urunlerini goster|yaklasik ne kadar tutar)/.test(
      s,
    ) &&
    !/(?:ekle|sil|yaz|tekrar)/.test(s)
  ) {
    const list = items.filter(
      (i) =>
        i.kind === 'shopping' &&
        !i.done &&
        (!/temizlik urun/.test(s) ||
          normalize(i.category || '') === 'temizlik'),
    );
    return answer(
      list.length
        ? `${list.map((i) => `${i.title} (${i.quantity || 1} ${i.unit || 'adet'})`).join(', ')}.\nTahmini toplam: ${money(shoppingTotal(list))}. ${list.some((i) => !i.price) ? 'Fiyatı girilmeyen ürünler toplama dahil değil.' : ''}`
        : 'Alışveriş listen şu an boş.',
    );
  }
  if (/^not (?:al|olustur)|not (?:ekle|birak)/.test(s)) {
    const note = text.replace(/^not\s+(?:al|oluştur|ekle|bırak)[,:]?\s*/i, '');
    return answer('Notun kaydedilecek.', [
      {
        type: 'create',
        item: {
          kind: 'note',
          title: titleCase(note.slice(0, 80)),
          notes: note,
          date,
        },
      },
    ]);
  }
  if (/(?:odedi[mn]|odendi|tahsil ettim|borcumu kapattim)/.test(s)) {
    const item = matchItem(
      text,
      items.filter(
        (i) => ['bill', 'subscription', 'debt'].includes(i.kind) && !i.done,
      ),
      context,
    );
    if (!item)
      return answer(
        'Ödenecek kaydı tek bir adla bulamadım. Fatura, abonelik veya kişinin tam adını söyle.',
      );
    return answer(
      `${item.title} için ${money(item.amount)} ödeme kaydedilecek ve ilgili gelir/gider oluşturulacak.`,
      [{ type: 'pay', id: item.id }],
      { lastId: item.id, topic: 'finance' },
    );
  }
  if (/(?:ertele|tasi|vaktim yok)/.test(s)) {
    const item = matchItem(
      text,
      items.filter((i) => ['task', 'event'].includes(i.kind) && !i.done),
      context,
    );
    if (!item) return answer('Hangi planı erteleyeceğini tam adıyla söyle.');
    const target = /vaktim yok/.test(s)
      ? addDays(base, 1)
      : parseDate(
          text.replace(
            /^.*?\s+(?=(?:cumaya|cumartesiye|pazara|pazartesiye|saliya|carsambaya|persembeye)\b)/i,
            '',
          ),
          base,
        );
    return answer(
      `${item.title}, ${target}${time ? ' ' + time : ''} tarihine taşınacak.${/vaktim yok/.test(s) ? '\n\n' + planSummary({ ...state, items: state.items.map((i) => (i.id === item.id ? { ...i, date: target } : i)) }, base) : ''}`,
      [
        {
          type: 'update',
          id: item.id,
          changes: { date: target, ...(time ? { time } : {}) },
        },
      ],
      { lastId: item.id, topic: 'plan' },
    );
  }
  if (
    /(?:bitirdim|tamamladim|tamamla|spor yaptim|yuruyus yaptim|su ictim|kitap okudum)/.test(
      s,
    )
  ) {
    const list = items.filter(
      (i) => ['task', 'event', 'habit'].includes(i.kind) && !i.done,
    );
    let item = matchItem(text, list, context);
    if (!item && /spor yaptim/.test(s))
      item = list.find(
        (i) => i.kind === 'habit' && /spor/.test(normalize(i.title)),
      );
    if (!item)
      return answer('Tamamlanacak görev veya alışkanlığı tam adıyla söyle.');
    return answer(
      `${item.title} tamamlanacak.`,
      [{ type: 'complete', id: item.id }],
      { lastId: item.id, topic: 'plan' },
    );
  }
  if (/(?:aldim|alindi)/.test(s) && !amount) {
    const item = matchItem(
      text,
      items.filter((i) => i.kind === 'shopping' && !i.done),
      context,
    );
    if (item) {
      const operations: Operation[] = [{ type: 'complete', id: item.id }];
      const stock = items.find(
        (i) =>
          i.kind === 'stock' && normalize(i.title) === normalize(item.title),
      );
      if (stock)
        operations.push({
          type: 'update',
          id: stock.id,
          changes: {
            quantity: (stock.quantity || 0) + (item.quantity || 1),
            status: 'available',
          },
        });
      return answer(
        `${item.title} alındı olarak işaretlenecek.${stock ? ' Ev stoğuna da eklenecek.' : ''}`,
        operations,
        { lastId: item.id, lastProduct: item.title },
      );
    }
  }
  if (/(?:listeden|alisveristen).*(?:sil|cikar|kaldir)/.test(s)) {
    const item = matchItem(
      text,
      items.filter((i) => i.kind === 'shopping' && !i.done),
      context,
    );
    return item
      ? answer(
          `${item.title} alışveriş listesinden silinecek.`,
          [{ type: 'delete', id: item.id }],
          { lastProduct: item.title },
        )
      : answer(
          'Silinecek ürünü tek bir kayıtla eşleştiremedim. Ürünün tam adını söyle.',
        );
  }
  if (/(?:gecen sefer|son aldigim).*(?:tekrar|ekle)/.test(s)) {
    const names = new Set<string>();
    const list = items
      .filter((i) => i.kind === 'shopping' && i.done)
      .filter((i) => {
        const key = normalize(i.title);
        if (
          names.has(key) ||
          items.some(
            (x) =>
              x.kind === 'shopping' && !x.done && normalize(x.title) === key,
          )
        )
          return false;
        names.add(key);
        return true;
      });
    return answer(
      list.length
        ? `${list.length} ürün tekrar listeye eklenecek.`
        : 'Tekrar eklenecek tamamlanmış alışveriş ürünü yok.',
      list.map((i) => ({
        type: 'create',
        item: {
          kind: 'shopping',
          title: i.title,
          quantity: i.quantity,
          price: i.price,
          category: i.category,
          done: false,
        },
      })),
    );
  }
  if (/listeye de ekle/.test(s) && context.lastProduct) {
    if (
      items.some(
        (i) =>
          i.kind === 'shopping' &&
          !i.done &&
          normalize(i.title) === normalize(context.lastProduct!),
      )
    )
      return answer(`${context.lastProduct} zaten alışveriş listende.`);
    return answer(`${context.lastProduct} listeye eklenecek.`, [
      {
        type: 'create',
        item: { kind: 'shopping', title: context.lastProduct, quantity: 1 },
      },
    ]);
  }
  if (/(?:stok).*(?:guncelle|adet|paket|kg|litre)/.test(s)) {
    const item = matchItem(
      text,
      items.filter((i) => i.kind === 'stock'),
      context,
    );
    const count = s.match(/(\d+)\s*(?:adet|paket|kg|litre)/);
    if (!item || !count)
      return answer(
        'Stok adını ve miktarı söyle; örneğin “Pirinç stokta 3 kg”.',
      );
    const quantity = Number(count[1]);
    return answer(
      `${item.title} stoğu ${quantity} olacak.`,
      [
        {
          type: 'update',
          id: item.id,
          changes: {
            quantity,
            status:
              quantity === 0 ? 'out' : quantity === 1 ? 'low' : 'available',
          },
        },
      ],
      { lastId: item.id, lastProduct: item.title },
    );
  }
  if (/bitti|kalmadi/.test(s) && !amount) {
    const name = cleanProduct(text);
    if (!name) return answer('Biten ürünün adını söyle.');
    const found = items.find(
      (i) => i.kind === 'stock' && normalize(i.title) === normalize(name),
    );
    const ops: Operation[] = [
      found
        ? {
            type: 'update',
            id: found.id,
            changes: { quantity: 0, status: 'out' },
          }
        : {
            type: 'create',
            item: {
              kind: 'stock',
              title: titleCase(name),
              quantity: 0,
              status: 'out',
              category: /deterjan|temiz|sabun/.test(normalize(name))
                ? 'Temizlik'
                : 'Market',
            },
          },
    ];
    if (
      !items.some(
        (i) =>
          i.kind === 'shopping' &&
          !i.done &&
          normalize(i.title) === normalize(name),
      )
    )
      ops.push({
        type: 'create',
        item: {
          kind: 'shopping',
          title: titleCase(name),
          quantity: 1,
          category:
            found?.category ||
            (/deterjan|temiz|sabun/.test(normalize(name))
              ? 'Temizlik'
              : 'Market'),
        },
      });
    return answer(
      `${titleCase(name)} bitmiş olarak işaretlenecek ve alışveriş listende yer alacak.`,
      ops,
      { lastProduct: titleCase(name), lastId: found?.id },
    );
  }
  if (/borc/.test(s) && amount) {
    const name = text
      .split(/\d/)[0]
      .replace(/^(bugün|dün)\s+/i, '')
      .replace(/\s*(?:bana|benden|için)\s*$/i, '')
      .replace(/['’](?:e|a|ye|ya|den|dan|ten|tan)\s*$/i, '')
      .trim();
    if (!name || name.length > 100)
      return answer('Borç veya alacak için kişinin adını belirt.');
    const receivable = /borc verdim|bana.*borclu/.test(s);
    return answer(
      `${name} için ${money(amount)} ${receivable ? 'alacak' : 'borç'} kaydedilecek.`,
      [
        {
          type: 'create',
          item: {
            kind: 'debt',
            title: name,
            amount,
            date,
            status: receivable ? 'receivable' : 'payable',
          },
        },
      ],
      { topic: 'finance' },
    );
  }
  if (/(?:hedefime|hedefine).*(?:ekle|biriktirdim)/.test(s) && amount) {
    const item = matchItem(
      text,
      items.filter((i) => i.kind === 'goal'),
      context,
    );
    return item
      ? answer(
          `${item.title} hedefine ${money(amount)} ilerleme eklenecek.`,
          [{ type: 'contribute', id: item.id, amount }],
          { lastId: item.id },
        )
      : answer('İlerleyeceğin hedefin tam adını söyle.');
  }
  if (/(?:hedef|birikim)/.test(s) && /ekle|olustur|hedefim|biriktir/.test(s)) {
    const title = text
      .replace(/[\d.,]+\s*(?:TL|lira|₺)/gi, '')
      .replace(
        /\b(?:için|birikim|hedefi|hedef|oluştur|ekle|biriktirmek istiyorum)\b/gi,
        '',
      )
      .trim();
    const count = s.match(/(\d+)\s*(kitap|gun|km)/);
    if (!amount && !count)
      return answer('Hedefin adını ve ulaşmak istediğin miktarı belirt.');
    return answer('Yeni hedefin oluşturulacak.', [
      {
        type: 'create',
        item: {
          kind: 'goal',
          title: titleCase(title) || 'Yeni hedef',
          target: amount || Number(count![1]),
          unit: amount ? 'TL' : count![2],
          current: 0,
          date,
        },
      },
    ]);
  }
  if (/(?:fatura)/.test(s) && amount) {
    const before = text.match(/^(.*?)\s*fatura/i)?.[1] || 'Fatura';
    const title =
      titleCase(before.replace(/^(bugün|yeni)\s+/i, '')) + ' faturası';
    return answer(
      `${title}: ${money(amount)}, ödeme tarihi ${date}.`,
      [
        {
          type: 'create',
          item: {
            kind: 'bill',
            title,
            amount,
            date,
            category: 'Faturalar',
            reminder: 1440,
            repeat: 'none',
          },
        },
      ],
      { topic: 'finance' },
    );
  }
  if (/(?:abonelik|abone)/.test(s) && amount) {
    const title = text
      .split(/\d/)[0]
      .replace(/\s*(?:aboneliği|abonelik|için)\s*/gi, '')
      .trim();
    return answer(
      `${title} aboneliği kaydedilecek.`,
      [
        {
          type: 'create',
          item: {
            kind: 'subscription',
            title: titleCase(title) || 'Abonelik',
            amount,
            date,
            repeat: /yillik/.test(s) ? 'yearly' : 'monthly',
            category: 'Abonelik',
          },
        },
      ],
      { topic: 'finance' },
    );
  }
  if (amount && /gelir|maas|kazandim|hesabima yatti/.test(s)) {
    return answer(
      `${money(amount)} gelir kaydedilecek.`,
      [
        {
          type: 'create',
          item: {
            kind: 'income',
            title: /maas/.test(s) ? 'Maaş' : 'Gelir',
            amount,
            date,
            category: /maas/.test(s) ? 'Maaş' : 'Diğer',
          },
        },
      ],
      { topic: 'finance' },
    );
  }
  if (amount && /harca|yedim|aldim|gider|yakit|benzin|motorin/.test(s)) {
    const cat = category(s);
    const ops: Operation[] = [
      {
        type: 'create',
        item: {
          kind: 'expense',
          title: cat === 'Diğer' ? text.slice(0, 120) : `${cat} harcaması`,
          amount,
          category: cat,
          date,
        },
      },
    ];
    if (/yakit|benzin|motorin|arabaya|arac/.test(s)) {
      const vehicles = items.filter((i) => i.kind === 'vehicle');
      const vehicle =
        matchItem(text, vehicles, context) ||
        (vehicles.length === 1 ? vehicles[0] : undefined);
      if (vehicle && ops[0].type === 'create')
        ops[0].item.vehicleId = vehicle.id;
    }
    const km = s.match(/kilometre\s*([\d.]+)/);
    if (km) {
      const vehicles = items.filter((i) => i.kind === 'vehicle');
      const vehicle =
        matchItem(text, vehicles, context) ||
        (vehicles.length === 1 ? vehicles[0] : undefined);
      if (!vehicle)
        return answer(
          'Kilometreyi güncellemek için önce Ev → Araç bölümünde aracını ekle veya hangi araç olduğunu söyle.',
        );
      const mileage = Number(km[1].replace(/\./g, ''));
      if (mileage < (vehicle.mileage || 0))
        return answer(
          'Yeni kilometre mevcut kilometreden düşük. Araç kaydını kontrol et.',
        );
      ops[0] = {
        type: 'create',
        item: {
          kind: 'expense',
          title: 'Yakıt',
          amount,
          category: 'Yakıt',
          date,
          vehicleId: vehicle.id,
        },
      };
      ops.push({ type: 'update', id: vehicle.id, changes: { mileage } });
    }
    return answer(
      `${money(amount)} ${cat.toLocaleLowerCase('tr-TR')} gideri kaydedilecek.${km ? ' Araç kilometresi de güncellenecek.' : ''}`,
      ops,
      { topic: 'finance' },
    );
  }
  // A compound shopping trip carries one shared date/time across its actions.
  if (/markete gidecegim/.test(s) && /ekle/.test(s)) {
    const listText = text.match(/(?:gideceğim[.!]?\s*)(.*?)\s+ekle/i)?.[1];
    if (!listText) return answer('Alışveriş ürünlerini açıkça söyle.');
    const goods = products(listText);
    const ops: Operation[] = goods
      .filter(
        (p) =>
          !items.some(
            (i) =>
              i.kind === 'shopping' &&
              !i.done &&
              normalize(i.title) === normalize(p.title),
          ),
      )
      .map((p) => ({ type: 'create', item: { kind: 'shopping', ...p } }));
    ops.push({
      type: 'create',
      item: {
        kind: 'task',
        title: 'Market alışverişi',
        date,
        time: time || '19:00',
        category: 'Ev',
        reminder: 0,
        priority: 'normal',
      },
    });
    return answer(
      `${goods.length} ürün ve ${date} ${time || '19:00'} için market hatırlatması oluşturulacak.`,
      ops,
      { lastProduct: goods.at(-1)?.title, topic: 'plan' },
    );
  }
  if (/randevu|hatirlat|gorev|temizlemeyi|aramayi/.test(s)) {
    const title = text
      .replace(
        /^(?:bugün|yarın|her\s+\S+|pazartesi|salı|çarşamba|perşembe|cuma|cumartesi|pazar)\s+/i,
        '',
      )
      .replace(
        /saat\s*\d{1,2}(?:[.:]\d{2})?(?:['’](?:te|ta|de|da|e|a))?\s*/i,
        '',
      )
      .replace(
        /\s*(?:randevum var|hatırlat|hatırlatma oluştur|görev oluştur|görev ekle|lazım)[.!]*$/i,
        '',
      )
      .trim();
    if (!title) return answer('Hatırlatılacak işin adını da söyle.');
    const repeat = /her gun/.test(s)
      ? 'daily'
      : /her ay/.test(s)
        ? 'monthly'
        : /her yil/.test(s)
          ? 'yearly'
          : /her (pazar|pazartesi|sali|carsamba|persembe|cuma|cumartesi)/.test(
                s,
              )
            ? 'weekly'
            : 'none';
    return answer(
      `${titleCase(title)}, ${date}${time ? ' ' + time : ''} için kaydedilecek.`,
      [
        {
          type: 'create',
          item: {
            kind: /randevu/.test(s) ? 'event' : 'task',
            title: titleCase(title),
            date,
            ...(time ? { time } : {}),
            repeat,
            priority: /onemli|acil/.test(s) ? 'high' : 'normal',
            reminder: 15,
            category: /temiz|ev/.test(s) ? 'Ev' : 'Kişisel',
          },
        },
      ],
      { topic: 'plan' },
    );
  }
  if (/(?:fatura|abonelik|gelir|gider|borc|harcadim|butce|hedef)/.test(s))
    return answer(
      'Bu kayıt için türü ve tutarı açıkça belirt. Örneğin “350 TL market harcadım” veya “Elektrik faturası 1.350 TL, ayın 15’inde”.',
      [],
      context,
      false,
    );
  if (
    /(?:almam lazim|almam gerek|almaliyim|alisverise|markete .*ekle|listeye .*ekle|alisveris.*ekle|.*\bekle[.!]?$|alisverise.*yaz)/.test(
      s,
    )
  ) {
    const goods = products(text);
    if (!goods.length) return answer('Listeye eklenecek ürünün adını söyle.');
    const missing = goods.filter(
      (p) =>
        !items.some(
          (i) =>
            i.kind === 'shopping' &&
            !i.done &&
            normalize(i.title) === normalize(p.title),
        ),
    );
    return answer(
      missing.length
        ? `${missing.map((p) => p.title).join(', ')} alışveriş listesine eklenecek.`
        : 'Bu ürünler zaten alışveriş listende.',
      missing.map((p) => ({
        type: 'create',
        item: {
          kind: 'shopping',
          ...p,
          category: /deterjan|temiz|sabun/.test(normalize(p.title))
            ? 'Temizlik'
            : 'Market',
          priority: 'normal',
        },
      })),
      { lastProduct: goods.at(-1)?.title },
    );
  }
  return answer(
    'Bunu güvenle bir işlemle eşleştiremedim. Biraz daha açık yazabilir veya + düğmesinden kayıt ekleyebilirsin. Örneğin: “450 TL market harcadım”, “Yarın Ahmet’i aramayı hatırlat”, “Süt almam lazım”.',
    [],
    context,
    false,
  );
}
