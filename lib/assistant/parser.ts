import type {
  Context,
  Item,
  ItemChanges,
  Operation,
  Plan,
  State,
} from '../core/types';
import { addDays, money, normalize, today } from '../core/date';
import { number } from '../core/amount';
import { planCategory, spendingMatch } from '../core/categorize';
import { isPayment, isPlan } from '../core/insights';
import {
  Phrase,
  clearAmounts,
  plainVerb,
  takeAmount,
  tidy,
  toKurus,
} from '../core/phrase';
import { planSummary } from '../core/planner';
import {
  addProducts,
  parseProduct,
  parseQuickProducts,
  type QuickProduct,
} from '../core/shopping';
import { takeWhen, type When } from '../core/when';
import { answerQuestion, isQuestion } from './answers';
import { findAll, findItem, whichOne } from './match';
import { parsePurchaseFlow } from './purchase';
import { dayText, reply, unsure, type Rule, type Scene } from './scene';
import { parseFinancialSetupFlow } from './setup';

export { parsePurchaseFlow, parseFinancialSetupFlow };

type Create = Extract<Operation, { type: 'create' }>;
const create = (item: Create['item']): Operation => ({ type: 'create', item });
const update = (id: string, changes: ItemChanges): Operation => ({
  type: 'update',
  id,
  changes,
});
const repeats: Record<string, string> = {
  daily: 'her gün',
  weekly: 'her hafta',
  monthly: 'her ay',
  yearly: 'her yıl',
};
const lower = (text: string) => text.toLocaleLowerCase('tr-TR');
/** Tutar arandığında bulunan ilk para miktarı; metni değiştirmez. */
const amountOf = (c: Scene) => takeAmount(c.phrase.clone());

/** Hesap adı geçiyorsa bağlar ve adı metinden çıkarır: "Ziraat'ten". */
function takeAccount(
  p: Phrase,
  items: Item[],
  direction: 'from' | 'to' | 'any' = 'any',
): Item | undefined {
  const tail = {
    from: "'?(?:[dt][ae]n|n?d[ae]n)",
    to: "'?(?:y?[ae]|n[ae])",
    any: "(?:'?(?:[dt][ae]n?|n?d[ae]n?|yl[ae]|l[ae]|y?[ae]|n[ae]))?",
  }[direction];
  for (const account of items.filter((i) => i.kind === 'account')) {
    const full = normalize(account.title).trim();
    const first = full.split(' ')[0];
    for (const name of new Set([full, first])) {
      if (name.length < 3) continue;
      const escaped = name.replace(/[^a-z0-9 ]/g, '.');
      const pattern = new RegExp(
        `\\b${escaped}(?: (?:hesa[bp]\\w*?|kart\\w*?|banka\\w*?))??${tail}(?![a-z0-9])`,
      );
      if (p.take(pattern)) return account;
    }
  }
  return undefined;
}

// ——— Not, ayar, düzeltme ———

const note: Rule = (c) => {
  const pattern =
    /^(?:sunu |bunu )?not(?: al| olustur| ekle| birak| et| tut|larima ekle)?(?:ar misin)?\s*[,:]\s*|^(?:sunu |bunu )?not(?: al| olustur| ekle| birak| et)\s+|^notlarima (?:sunu )?ekle[,:]?\s*/;
  const p = new Phrase(c.raw);
  let text = '';
  if (p.take(pattern)) text = p.text.trim();
  else if (p.take(/\s*(?:diye |bunu )?not (?:al|et|ekle|birak)[.!]?$/))
    text = p.text.trim();
  if (!text) return undefined;
  text = text.charAt(0).toLocaleUpperCase('tr-TR') + text.slice(1);
  return reply(
    c,
    'Notun kaydedilecek.',
    [
      create({
        kind: 'note',
        title: text.split('\n')[0].slice(0, 60).trim(),
        notes: text,
        category: 'Diğer',
        date: undefined,
      }),
    ],
    { topic: 'note' },
  );
};

const settings: Rule = (c) => {
  const amount = amountOf(c);
  if (amount && /\bbutce|\blimit|\bsinir/.test(c.s)) {
    const match = /aylik|toplam|genel/.test(c.s)
      ? undefined
      : spendingMatch(c.s.replace(/butce\w*|limit\w*|sinir\w*/g, ' '));
    if (!match)
      return reply(
        c,
        `Aylık bütçen ${money(amount)} olarak kaydedilecek.`,
        [{ type: 'settings', changes: { monthlyBudget: amount } }],
        { topic: 'finance' },
      );
    const found = c.items.find(
      (i) => i.kind === 'budget' && i.category === match.category,
    );
    return reply(
      c,
      `${match.category} için aylık sınır ${money(amount)} olarak kaydedilecek.`,
      [
        found
          ? update(found.id, { amount })
          : create({
              kind: 'budget',
              title: match.category,
              category: match.category,
              amount,
              date: c.base,
            }),
      ],
      { topic: 'finance' },
    );
  }
  const p = new Phrase(c.raw);
  const name =
    p.match(/^(?:benim )?(?:adim|ismim) ([a-z]+(?: [a-z]+)?)[.!]?$/) ||
    p.match(/^bana ([a-z]+) (?:de|diye seslen|diye hitap et)[.!]?$/);
  if (name?.index !== undefined) {
    const at = name.index + name[0].indexOf(name[1], name[0].indexOf(' '));
    const said = tidy(p.text.slice(at, at + name[1].length));
    return reply(c, `Sana ${said} diye seslenilecek.`, [
      { type: 'settings', changes: { name: said } },
    ]);
  }
  return undefined;
};

/** "Onu sil", "400 lira olacaktı", "kategorisi yemek olsun". */
const correction: Rule = (c) => {
  const item = c.items.find((i) => i.id === c.context.lastId);
  if (!item) return undefined;
  const amount = amountOf(c);
  if (
    amount &&
    item.amount &&
    /^(?:hayir|yok|pardon|yanlis)?[\s,]*(?:tutar\w* |onu |fiyat\w* )?(?:[\d.,]+ ?(?:tl|lira) degil[\s,]*)?(?:₺ ?)?[\d.,]+ ?(?:tl|lira)?(?: (?:olsun|olacakti|olacak|yap|idi|ydi|degistir|duzelt|guncelle))?[.!]?$/.test(
      c.s,
    )
  ) {
    const p = c.phrase.clone();
    const first = takeAmount(p);
    const value = (/degil/.test(c.s) && takeAmount(p)) || first;
    return reply(
      c,
      `${item.title} tutarı ${money(value)} olarak güncellenecek.`,
      [update(item.id, { amount: value })],
      { lastId: item.id },
    );
  }
  const category =
    /\bkategori/.test(c.s) && spendingMatch(c.s.replace(/kategori\w*/, ' '));
  if (category)
    return reply(
      c,
      `${item.title} kategorisi ${category.category} olarak güncellenecek.`,
      [update(item.id, { category: category.category })],
      { lastId: item.id },
    );
  return undefined;
};

const remove: Rule = (c) => {
  if (
    !/\b(?:sil|siler misin|iptal|kaldir|cikar|sildir)\b|\bvazgectim\b/.test(c.s)
  )
    return undefined;
  const list = /\b(?:liste|alisveris)/.test(c.s);
  if (/\bson (?:harca|gider|kayd|ekle)/.test(c.s)) {
    const last = c.items
      .filter((i) => /kayd|ekle/.test(c.s) || i.kind === 'expense')
      .reduce<Item | undefined>(
        (a, b) => (!a || b.createdAt >= a.createdAt ? b : a),
        undefined,
      );
    return last
      ? reply(
          c,
          `${last.title}${last.amount ? ` (${money(last.amount)})` : ''} silinecek.`,
          [{ type: 'delete', id: last.id }],
        )
      : unsure(c, 'Silinecek kayıt yok.');
  }
  const pool = c.items.filter((i) =>
    list ? i.kind === 'shopping' && !i.done : !i.done || i.kind === 'expense',
  );
  if (list) {
    const all = findAll(c.s, pool);
    if (all.length > 1)
      return reply(
        c,
        `${all.map((i) => i.title).join(', ')} listeden silinecek.`,
        all.map((i) => ({ type: 'delete', id: i.id })),
      );
  }
  const { item, candidates } = findItem(
    c.s.replace(/\b(?:iptal|sil|kaldir|cikar|listeden|listesinden)\w*/g, ' '),
    pool,
    c.context,
  );
  if (!item)
    return unsure(
      c,
      candidates.length
        ? whichOne(candidates)
        : 'Silinecek kaydı bulamadım. Adını kayıttaki gibi yaz.',
    );
  return reply(
    c,
    list
      ? `${item.title} alışveriş listesinden silinecek.`
      : `${item.title} silinecek.`,
    [{ type: 'delete', id: item.id }],
    item.kind === 'shopping' ? { lastProduct: item.title } : {},
  );
};

// ——— Ödeme, borç, hesap ———

const pay: Rule = (c) => {
  if (
    !/(?:odedi[mk]?\b|odendi|tahsil ettim|borcumu kapattim|borcunu (?:odedi|kapatti|verdi)|parami verdi|yatirdim)/.test(
      c.s,
    )
  )
    return undefined;
  const open = c.items.filter((i) => isPayment(i) && !i.done);
  const { item, candidates } = findItem(
    c.s.replace(/\b(?:odedi\w*|odendi|borc\w*|yatirdim)\b/g, ' '),
    open,
    c.context,
  );
  const amount = amountOf(c);
  if (!item) {
    // Kaydı yoksa "elektriğe 900 lira ödedim" düz bir giderdir.
    if (amount) return undefined;
    return unsure(
      c,
      candidates.length
        ? whichOne(candidates)
        : 'Bu ödemeyi kayıtlarında bulamadım. Tutarıyla söylersen gider olarak yazarım: “Elektriğe 900 lira ödedim”.',
    );
  }
  const operations: Operation[] = [];
  if (amount && amount !== item.amount)
    operations.push(update(item.id, { amount }));
  operations.push({ type: 'pay', id: item.id });
  return reply(
    c,
    `${item.title}, ${money(amount || item.amount)} ${item.status === 'receivable' ? 'tahsil edildi' : 'ödendi'} olarak kaydedilecek.`,
    operations,
    { lastId: item.id, topic: 'finance' },
  );
};

const debt: Rule = (c) => {
  if (!/\b(?:borc|odunc)/.test(c.s)) return undefined;
  const p = c.phrase.clone();
  const amount = takeAmount(p);
  if (!amount) return undefined;
  const theirs = /\bbana\b/.test(c.s);
  const receivable =
    /(?:borc|odunc) (?:olarak )?ver|verdim|bana.*borc|borc\w* aldi\b/.test(
      c.s,
    ) && !/bana .*verdi\b/.test(c.s);
  p.take(/\b(?:borc\w*|odunc\w*)(?: (?:olarak|para))?/);
  p.take(/\b(?:verdim|verdi|aldim|aldi|var|olarak|ekle|yaz)\b/);
  p.take(/\b(?:bana|benden|benim|ona)\b/);
  const when = takeWhen(p, c.base, { now: c.now });
  let name = tidy(p.text).replace(/\s*(?:için|olarak)$/i, '');
  const cut = name.search(/['’]/);
  if (cut > 1) name = name.slice(0, cut);
  else if (!theirs)
    name = name.replace(
      /(?<=[^\s]{2})(?:[dt][ae]n|y[ae]|(?<=[^aeıioöuü])[ae])$/i,
      '',
    );
  if (!name || name.length > 60)
    return unsure(
      c,
      'Kimin borcu olduğunu da söyle: “Ahmet’e 500 lira borç verdim”.',
    );
  return reply(
    c,
    `${name} için ${money(amount)} ${receivable ? 'alacak' : 'borç'}${when.date ? `, ${dayText(when.date, c.base)}` : ''} kaydedilecek.`,
    [
      create({
        kind: 'debt',
        title: name,
        amount,
        date: when.date || c.base,
        status: receivable ? 'receivable' : 'payable',
      }),
    ],
    { topic: 'finance' },
  );
};

const transfer: Rule = (c) => {
  if (
    !/\b(?:aktar|transfer|havale|eft|gonder|attim|gecirdim|cektim|yatirdim|kart borcu)/.test(
      c.s,
    )
  )
    return undefined;
  const p = c.phrase.clone();
  const amount = takeAmount(p);
  if (!amount) return undefined;
  let from = takeAccount(p, c.items, 'from');
  const rest = c.items.filter((i) => i.id !== from?.id);
  let to = takeAccount(p, rest, 'to');
  if (from && !to && /cektim/.test(c.s))
    to = rest.find(
      (i) =>
        i.kind === 'account' &&
        (i.category === 'Nakit' || /nakit|cuzdan/.test(normalize(i.title))),
    );
  if (!from || !to) {
    // Tek banka hesabı varsa kart borcu oradan ödenmiştir.
    const banks = rest.filter(
      (i) => i.kind === 'account' && i.category !== 'Kart' && i.id !== to?.id,
    );
    if (!from && to?.category === 'Kart' && banks.length) from = banks[0];
    else if (from || to)
      return reply(
        c,
        'Hangi hesaptan hangisine olduğunu söyle: “Ziraat’ten nakite 500 lira aktardım”.',
      );
    if (!from || !to) return undefined;
  }
  const when = takeWhen(p, c.base, { past: true, now: c.now });
  return reply(
    c,
    `${from.title} hesabından ${to.title} hesabına ${money(amount)} aktarım kaydedilecek.`,
    [
      create({
        kind: 'transfer',
        title: 'Transfer',
        amount,
        accountId: from.id,
        toAccountId: to.id,
        date: when.date || c.base,
      }),
    ],
    { topic: 'finance' },
  );
};

// ——— Plan ———

const moveVerbs =
  /\b(?:ertele\w*|tasi\w*|kaydir\w*|oteler?\w*|cek|alindi|degisti\w*|vaktim yok)\b/;
const reschedule: Rule = (c) => {
  const strong = moveVerbs.test(c.s);
  if (!strong && !/\b(?:al|aldim|oldu|olsun|yap)[.!]?$/.test(c.s))
    return undefined;
  if (amountOf(c)) return undefined;
  const plans = c.items.filter((i) => isPlan(i) && !i.done);
  const { item, candidates } = findItem(c.s, plans, c.context);
  const p = c.phrase.clone();
  // "Yarınki sporu cumaya taşı": ilk gün kaydı, ikincisi hedefi anlatır.
  let when = takeWhen(p, c.base, { now: c.now });
  const second = takeWhen(p, c.base, { now: c.now });
  if (second.date) when = { ...when, ...second };
  const noTime = /vaktim yok/.test(c.s);
  if (!item) {
    if (!strong)
      return eventWords.test(c.s) &&
        when.time &&
        /\b(?:al|oldu|olsun)\b/.test(c.s)
        ? reply(c, 'Böyle bir randevu bulamadım. Adını kayıttaki gibi söyle.')
        : undefined;
    return unsure(
      c,
      candidates.length
        ? whichOne(candidates)
        : 'Hangi işi taşıyacağımı bulamadım. Adını kayıttaki gibi söyle.',
    );
  }
  if (!strong && !when.date) return undefined;
  const saysDay =
    noTime || takeWhen(c.phrase.clone(), c.base, {}).date !== undefined;
  const target = noTime
    ? addDays(c.base, 1)
    : saysDay && when.date
      ? when.date
      : addDays(c.base, 1);
  const time = when.time && when.time !== item.time ? when.time : undefined;
  // Yalnız saat söylendiyse gün aynı kalır.
  const onlyTime =
    !!when.time &&
    !/(?:gun|yarin|hafta|ay|pazar|sali|carsamba|persembe|cuma|\d+ \w+)/.test(
      c.s.replace(/saat \S+|\d+[:.]\d+\S*|\d+'\S+/g, ''),
    );
  const changes: ItemChanges = {
    ...(onlyTime ? {} : { date: target }),
    ...(time ? { time } : {}),
  };
  if (!Object.keys(changes).length) return undefined;
  const day = onlyTime ? item.date : target;
  const advice = noTime
    ? '\n\n' +
      planSummary(
        {
          ...c.state,
          items: c.items.map((i) =>
            i.id === item.id ? { ...i, date: target } : i,
          ),
        },
        c.base,
      )
    : '';
  return reply(
    c,
    `${item.title}, ${dayText(day, c.base, time || item.time)} olarak taşınacak.${advice}`,
    [update(item.id, changes)],
    { lastId: item.id, topic: 'plan' },
  );
};

const complete: Rule = (c) => {
  if (
    !/\b(?:bitirdi[mk]|bitti|tamamla\w*|tamamdir|hallettim|hallettik|hallet|yapti[mk]|yapildi|gitti[mk]|ictim|okudum|kostum|yurudum|calistim|aradim|temizledim|supurdum|yikadim|suladim|uyudum|attim|goturdum|gonderdim)\b/.test(
      c.s,
    ) ||
    amountOf(c)
  )
    return undefined;
  const p = c.phrase.clone();
  const when = takeWhen(p, c.base, { past: true, now: c.now });
  const day = when.date && when.date <= c.base ? when.date : c.base;
  const habits = c.items.filter((i) => i.kind === 'habit');
  const goal = p.match(
    /\b(\d+|bir|iki|uc) ([a-z]+)\w* (?:bitirdim|okudum|kostum|yurudum)/,
  );
  if (goal) {
    const target = c.items.find(
      (i) =>
        i.kind === 'goal' &&
        i.unit !== 'TL' &&
        !!i.unit &&
        normalize(goal[2]).startsWith(normalize(i.unit).slice(0, 4)),
    );
    const count = Number({ bir: 1, iki: 2, uc: 3 }[goal[1]] ?? goal[1]);
    if (target && count)
      return reply(
        c,
        `${target.title} hedefine ${count} ${target.unit} eklenecek.`,
        [{ type: 'contribute', id: target.id, amount: count }],
        { lastId: target.id },
      );
  }
  const text = p.plain;
  const habit = findItem(text, habits, {}).item;
  const plan = findItem(
    text,
    c.items.filter((i) => isPlan(i) && !i.done),
    c.context,
  );
  if (
    habit &&
    !(
      plan.item &&
      normalize(plan.item.title) !== normalize(habit.title) &&
      /bitirdim|tamamla/.test(c.s)
    )
  ) {
    const dates = habit.completedDates || [];
    if (dates.includes(day))
      return reply(c, `${habit.title} ${dayText(day, c.base)} zaten işaretli.`);
    return reply(
      c,
      `${habit.title} ${dayText(day, c.base)} için işaretlenecek.`,
      [
        day === c.base
          ? { type: 'complete', id: habit.id }
          : update(habit.id, { completedDates: [...dates, day].sort() }),
      ],
      { lastId: habit.id, topic: 'plan' },
    );
  }
  if (plan.item)
    return reply(
      c,
      `${plan.item.title} tamamlanacak.`,
      [{ type: 'complete', id: plan.item.id }],
      { lastId: plan.item.id, topic: 'plan' },
    );
  if (/\bbitti\b/.test(c.s)) return undefined;
  return unsure(
    c,
    plan.candidates.length
      ? whichOne(plan.candidates)
      : 'Bunu açık işlerin veya alışkanlıkların arasında bulamadım.',
  );
};

const eventWords =
  /\b(?:randevu|toplanti|gorusme|bulusma|sinav|mulakat|dugun|nisan toreni|dogum gun|yil donum|yildonum|konser|mac(?![a-z])|ucus|muayene|kontrol(?:u|um)|parti|ders(?:i|im)|yemegi|sinema|tiyatro|disci|kuafor|berber|gorusmesi|kahvalti)/;
function planTitle(p: Phrase): string {
  // "…diye", "…hatırlat", "…görevi ekle" gibi söyleyiş kalıplarını at.
  const patterns = [
    /\b(?:diye |icin )?(?:bana )?(?:hatirlatma|animsatici|alarm)\w*(?: (?:kur|koy|olustur|ekle|ayarla))?(?:ar misin|er misin)?/,
    /\b(?:diye )?(?:bana )?hatirlat(?:ir misin|sana|in)?\b/,
    /\b(?:diye )?(?:yeni )?(?:gorev|is|yapilacak(?:lar)?(?:a|ima| listesine)?|takvim(?:e|ime)|ajanda(?:ya|ma)|plan(?:a|ima)?) (?:ekle|olustur|yaz|kaydet|koy)\b/,
    /\b(?:gorev|is) (?:olarak )?(?:ekle|olustur|yaz)\b/,
    /^\s*(?:yeni )?(?:gorev|randevu|toplanti|etkinlik) (?:ekle|olustur|kaydet)\s*[:,-]?/,
    /\b(?:ekle|olustur|kaydet|yaz|unutma(?:yayim|yalim)?)[.!]?\s*$/,
    /\b(?:lazim|gerek(?:iyor|li)?|gerekecek|istiyorum|zorundayim)[.!]?\s*$/,
    /\b(?:acil(?:en)?|onemli|mutlaka|kesinlikle|cok onemli)\b\s*[:,]?/,
    // "Perşembeye kadar": günü alınca geriye kalan söz.
    /(?<!\bne )\bkadar\b/,
    /(?<!dogum )\b(?:saat|gunu|gun)\s*$/,
  ];
  for (const pattern of patterns) while (p.take(pattern));
  if (p.has(/\brandevu(?:m|muz)?(?: var| al\w*)?\s*[.!]?\s*$/)) {
    p.take(/\brandevu(?:m|muz)?(?: var| al\w*)?\s*[.!]?\s*$/);
    const name = tidy(p.text);
    return name ? `${name} randevusu` : 'Randevu';
  }
  p.take(/(?<=[a-z]) (?:var|olacak|yapilacak)\s*[.!]?\s*$/);
  const title = tidy(p.text).replace(
    /(antı|ınav|ülakat|ers)(?:[ıi]m|m)$/i,
    '$1',
  );
  return tidy(plainVerb(title));
}
const plan: Rule = (c) => {
  const asked =
    /\b(?:hatirlat|gorev|yapilacak|takvim|ajanda|animsat|alarm|etkinlik)/.test(
      c.s,
    );
  const planned =
    /(?<!\bal)m[ae]m (?:lazim|gerek)|(?<!\bal)m[ae]l[iu]y[iu][mz]\b|(?<!\bal)[ae]c[ae]g[iu][mz]\b|\bunutma/.test(
      c.s,
    );
  const event = eventWords.test(c.s);
  const p = c.phrase.clone();
  if (takeAmount(p.clone()) && !asked) return undefined;
  const when: When = takeWhen(p, c.base, { now: c.now });
  const timed = !!(when.date || when.time || when.repeat);
  if (!asked && !planned && !timed && !(event && /\bvar\b|randevu/.test(c.s)))
    return undefined;
  if (!asked && !planned && !event && productRequest.test(c.s))
    return undefined;
  const urgent = /\b(?:acil|onemli|mutlaka|kesinlikle)/.test(c.s);
  const title = planTitle(p);
  if (!title || title.length < 2)
    return unsure(c, 'Ne yapılacağını da söyle: “Yarın 10’da bankayı ara”.');
  const birthday = /\b(?:dogum gun|yil ?donum)/.test(c.s);
  const kind = event ? 'event' : 'task';
  const repeat = when.repeat || (birthday ? 'yearly' : 'none');
  const vehicle = /\b(?:araba|arac|lastik|servis)/.test(c.s)
    ? c.items.filter((i) => i.kind === 'vehicle')
    : [];
  const item = (date?: string): Operation =>
    create({
      kind,
      title,
      date,
      ...(when.time ? { time: when.time } : {}),
      repeat,
      priority: urgent ? 'high' : 'normal',
      reminder: date ? (when.reminder ?? (birthday ? 1440 : 15)) : undefined,
      category: birthday ? 'Özel gün' : planCategory(c.s),
      done: false,
      ...(vehicle.length === 1 ? { vehicleId: vehicle[0].id } : {}),
    });
  const dates = [when.date, ...(when.also || [])];
  return reply(
    c,
    `${title}${
      when.date
        ? `, ${dates.map((d) => dayText(d, c.base)).join(' ve ')}${when.time ? ` ${when.time}` : ''}`
        : ''
    }${repeat !== 'none' ? `, ${repeats[repeat]},` : ''} ${when.date ? 'için' : 'işlerine'} ${when.date ? 'kaydedilecek' : 'eklenecek'}.`.replace(
      /, için/,
      ' için',
    ),
    dates.map(item),
    { topic: 'plan' },
  );
};

// ——— Alışveriş ve ev ———

const productRequest =
  /\b(?:al(?:mam|mamiz|mak)? (?:lazim|gerek)|almaliy|alinacak|alacag(?:im|iz)|alalim|lazim|gerek(?:iyor|li)?|siparis|ekle|yaz)\b|\balmaliyi[mz]\b|\balmay[iı] unutma|\b(?:listeye|listeme|alisverise|alisveris listesine)\b|\bal[.!]?$/;
const productPatterns = [
  /\b(?:lutfen|bugun|yarin|bir de|ayrica|eve|evde|ev icin|bana|bize)\b/,
  /\b(?:marketten|markete|market(?=\s)|bakkaldan|manavdan|kasaptan|pazardan|firindan|migros'?tan)\b/,
  /\b(?:alisveris(?:e)? ?(?:list(?:esine|eme|emize|esi|em)|icin)?|listeye|listeme|listemize)\b/,
  /\b(?:da |de )?(?:almam|almamiz|almak) (?:lazim|gerek\w*|istiyorum)/,
  /\b(?:da |de )?(?:almaliyi[mz]|alinacak(?:lar)?|alacag(?:im|iz)|alalim|almayi unutma\w*|alir misin)\b/,
  /\b(?:da |de )?(?:ekle(?:r misin|yelim|yiver)?|yaz(?:ar misin)?|koy|at|siparis (?:et|ver)\w*)\b/,
  /\b(?:lazim|gerek(?:iyor|li|ecek)?|istiyorum|kalmadi|bitmis|bitti|tukendi|kalmamis|azaldi|azalmis|azaliyor|bitiyor|bitmek uzere|az kaldi|almisim)\b/,
  /\bal(?=[.!]?\s*(?:$|[,;]|ve ))/,
];
const staples =
  'süt|yumurta|ekmek|deterjan|kahve|pirinç|makarna|peynir|yoğurt|su|çay|şeker|tuz|un|yağ|domates|salatalık|patates|soğan|zeytin|bal|tavuk|kıyma|muz|elma'
    .split('|')
    .map(normalize);
function products(raw: string): QuickProduct[] {
  const p = new Phrase(raw.replace(/[.!?]+\s*$/, ''));
  for (const pattern of productPatterns) while (p.take(pattern));
  const parts = p.text
    .split(/\s*[,;\n]\s*|\s+(?:ve|ile|bir de)\s+/i)
    .flatMap((chunk) => {
      const list = chunk.trim().split(/\s+/);
      // "süt yumurta ekmek" gibi noktalamasız listeler.
      return list.length > 1 &&
        list.every((w) => staples.includes(normalize(w)))
        ? list
        : [chunk];
    });
  return parts
    .map((part) => parseProduct(tidy(part)))
    .filter((x) => x.title && x.title.length <= 100);
}
const shopping: Rule = (c) => {
  if (
    !productRequest.test(c.s) ||
    amountOf(c) ||
    /\b(?:fatura|abonelik|gelir|gider|borc|butce|hedef|maas|kira|gorev|hatirlat)/.test(
      c.s,
    ) ||
    /[-−]\s*\d/.test(c.s)
  )
    return undefined;
  const p = c.phrase.clone();
  takeWhen(p, c.base, { now: c.now });
  const goods = products(p.text);
  if (!goods.length || goods.some((g) => g.title.split(' ').length > 5))
    return undefined;
  return addToList(c, goods);
};
function addToList(c: Scene, goods: QuickProduct[]): Plan {
  const operations = addProducts(c.state, goods);
  const waiting = new Set(
    c.items
      .filter((i) => i.kind === 'shopping' && !i.done)
      .map((i) => normalize(i.title)),
  );
  const added = goods.filter(
    (g) => g.counted || !waiting.has(normalize(g.title)),
  );
  return reply(
    c,
    operations.length
      ? `${[...new Set(added.map((g) => g.title))].join(', ')} alışveriş listesine eklenecek.`
      : goods.length > 1
        ? 'Hepsi zaten alışveriş listende.'
        : `${goods[0].title} zaten alışveriş listende.`,
    operations,
    { lastProduct: goods.at(-1)?.title, topic: 'shopping' },
  );
}
const listExtras: Rule = (c) => {
  if (/listeye de ekle/.test(c.s) && c.context.lastProduct)
    return addToList(c, [
      {
        title: c.context.lastProduct,
        quantity: 1,
        unit: 'adet',
        counted: false,
      },
    ]);
  if (
    /(?:gecen sefer|gecen alisveris|son aldigim).*(?:tekrar|ekle)/.test(c.s)
  ) {
    const seen = new Map<string, Item>();
    for (const item of c.items)
      if (item.kind === 'shopping' && item.done)
        seen.set(normalize(item.title), item);
    const operations = addProducts(
      c.state,
      [...seen.values()].map((i) => ({
        title: i.title,
        quantity: i.quantity ?? 1,
        unit: i.unit || 'adet',
      })),
    );
    return reply(
      c,
      operations.length
        ? `${operations.length} ürün yeniden listeye eklenecek.`
        : 'Yeniden eklenecek ürün yok.',
      operations,
    );
  }
  if (
    /(?:evde|stok|ihtiyac|eksik|bitmek|biten|azalan).*(?:liste|alisveris).*(?:ekle|yaz)/.test(
      c.s,
    )
  ) {
    const low = c.items.filter(
      (i) =>
        i.kind === 'stock' &&
        (i.status === 'low' || i.status === 'out' || i.quantity === 0),
    );
    const operations = addProducts(
      c.state,
      low.map((i) => ({ title: i.title, quantity: 1, unit: i.unit || 'adet' })),
    );
    return reply(
      c,
      operations.length
        ? `${operations
            .map((o) => (o.type === 'create' ? o.item.title : ''))
            .join(', ')} alışveriş listesine eklenecek.`
        : 'Eksik görünen ürün yok ya da hepsi zaten listede.',
      operations,
    );
  }
  return undefined;
};
/** "Yarın markete gideceğim. Süt, ekmek ekle, 7'ye hatırlatma koy." */
const trip: Rule = (c) => {
  if (!/\bmarkete gidece/.test(c.s) || !/\bekle\b/.test(c.s)) return undefined;
  const p = c.phrase.clone();
  const when = takeWhen(p, c.base, { now: c.now });
  const listed = p.text.match(
    /(?:gideceğim|gideceğiz)[.,!]?\s*(.*?)\s+ekle/i,
  )?.[1];
  if (!listed) return unsure(c, 'Alınacak ürünleri de söyle.');
  const goods = products(listed);
  const time = when.time || '19:00';
  return reply(
    c,
    `${goods.length} ürün listeye, market alışverişi ${dayText(when.date || c.base, c.base, time)} için eklenecek.`,
    [
      ...addProducts(c.state, goods),
      create({
        kind: 'task',
        title: 'Market alışverişi',
        date: when.date || c.base,
        time,
        category: 'Ev',
        reminder: 0,
        priority: 'normal',
      }),
    ],
    { lastProduct: goods.at(-1)?.title, topic: 'plan' },
  );
};
const bought: Rule = (c) => {
  if (
    !/\b(?:aldi[mk]|alindi|sepete (?:attim|koydum))\b/.test(c.s) ||
    amountOf(c)
  )
    return undefined;
  const open = c.items.filter((i) => i.kind === 'shopping' && !i.done);
  const all = /hepsini|her seyi|tumunu/.test(c.s) ? open : findAll(c.s, open);
  if (!all.length) return undefined;
  const operations = all.flatMap((item): Operation[] => {
    const stock = c.items.find(
      (i) => i.kind === 'stock' && normalize(i.title) === normalize(item.title),
    );
    return [
      { type: 'complete', id: item.id },
      ...(stock
        ? [
            update(stock.id, {
              quantity: (stock.quantity || 0) + (item.quantity || 1),
              status: 'available',
            }),
          ]
        : []),
    ];
  });
  return reply(
    c,
    `${all.map((i) => i.title).join(', ')} alındı olarak işaretlenecek.`,
    operations.slice(0, 100),
    { lastId: all[0].id, lastProduct: all.at(-1)!.title },
  );
};
const stock: Rule = (c) => {
  if (amountOf(c)) return undefined;
  const all = c.items.filter((i) => i.kind === 'stock');
  const out = /\b(?:bitti|bitmis|kalmadi|kalmamis|tukendi)\b/.test(c.s);
  const low =
    /\b(?:azaldi|azalmis|azaliyor|bitiyor|bitmek uzere|az kaldi|bitecek)\b/.test(
      c.s,
    );
  if (out || low) {
    const goods = products(c.raw).filter((g) => g.title.split(' ').length < 5);
    if (!goods.length) return unsure(c, 'Hangi ürünün bittiğini söyle.');
    const operations: Operation[] = goods.map((good) => {
      const found = all.find(
        (i) => normalize(i.title) === normalize(good.title),
      );
      const changes = out ? { quantity: 0, status: 'out' } : { status: 'low' };
      return found
        ? update(found.id, changes)
        : create({
            kind: 'stock',
            title: good.title,
            category: /deterjan|temiz|sabun|cop poset/.test(
              normalize(good.title),
            )
              ? 'Temizlik'
              : 'Mutfak',
            quantity: out ? 0 : 1,
            unit: 'adet',
            status: changes.status,
            date: undefined,
          });
    });
    if (out) operations.push(...addProducts(c.state, goods));
    const names = goods.map((g) => g.title).join(', ');
    return reply(
      c,
      out
        ? `${names} bitti olarak işaretlenecek, alışveriş listesine eklenecek.`
        : `${names} azalıyor olarak işaretlenecek.`,
      operations,
      { lastProduct: goods.at(-1)!.title },
    );
  }
  if (!/\bstok|\bevde .*(?:var|kaldi)\b/.test(c.s)) return undefined;
  const p = c.phrase.clone();
  p.take(
    /\b(?:evde|stok(?:ta|ga|u|lar\w*)?|guncelle|var|kaldi|olarak|yap|toplam)\b/,
  );
  while (
    p.take(
      /\b(?:evde|stok(?:ta|ga|u|lar\w*)?|guncelle|var|kaldi|olarak|yap|toplam)\b/,
    )
  );
  const [good] = parseQuickProducts(tidy(p.text));
  if (!good?.counted)
    return unsure(c, 'Miktarını da söyle: “Evde 3 kg pirinç var”.');
  const { item } = findItem(good.title, all, c.context);
  const status =
    good.quantity <= 0 ? 'out' : good.quantity === 1 ? 'low' : 'available';
  return reply(
    c,
    `Evdeki ${lower(item?.title || good.title)} ${number(good.quantity)} ${good.unit} olarak güncellenecek.`,
    [
      item
        ? update(item.id, { quantity: good.quantity, unit: good.unit, status })
        : create({
            kind: 'stock',
            title: good.title,
            quantity: good.quantity,
            unit: good.unit,
            status: 'available',
            category: 'Mutfak',
            date: undefined,
          }),
    ],
    { lastId: item?.id, lastProduct: item?.title || good.title },
  );
};

// ——— Araç, hedef, alışkanlık ———

const mileage = (c: Scene) => {
  const m = c.s.match(
    /(?:kilometre\w*|km)\s*(?:oldu |su an |:)?\s*(\d[\d.]*)|(\d[\d.]*)(?:\s*(bin))?\s*(?:kilometre|km)(?:'?\w*)?/,
  );
  if (!m) return undefined;
  const value = Number((m[1] || m[2]).replace(/\./g, '')) * (m[3] ? 1000 : 1);
  return value > 0 ? value : undefined;
};
const findVehicle = (c: Scene) => {
  const list = c.items.filter((i) => i.kind === 'vehicle');
  return (
    findItem(c.s, list, c.context).item ||
    (list.length === 1 ? list[0] : undefined)
  );
};
const vehicle: Rule = (c) => {
  const km = mileage(c);
  if (!km || amountOf(c) || /\b(?:kostum|yurudum|kosu|hedef)/.test(c.s))
    return undefined;
  if (
    !/\b(?:araba|arac|kilometre|oto)/.test(c.s) &&
    !findItem(
      c.s,
      c.items.filter((i) => i.kind === 'vehicle'),
      {},
    ).item
  )
    return undefined;
  const item = findVehicle(c);
  if (!item)
    return unsure(
      c,
      'Önce Ev bölümünden aracını ekle ya da hangi araç olduğunu söyle.',
    );
  if (km < (item.mileage || 0))
    return unsure(
      c,
      `${item.title} kaydında ${number(item.mileage)} km yazıyor, yeni değer bundan düşük olamaz.`,
    );
  return reply(
    c,
    `${item.title} kilometresi ${number(km)} olarak güncellenecek.`,
    [update(item.id, { mileage: km })],
    { lastId: item.id },
  );
};

const goal: Rule = (c) => {
  if (!/\b(?:hede[fv]|birik)/.test(c.s)) return undefined;
  const p = c.phrase.clone();
  const amount = takeAmount(p);
  const goals = c.items.filter((i) => i.kind === 'goal');
  const unit = p.match(/(\d+)\s*(kitap|gun|km|sayfa|kilo|kez|saat|adet|film)?/);
  if (/ekle|biriktirdim|koydum|attim|ilerle/.test(c.s)) {
    const { item, candidates } = findItem(
      c.s.replace(/\b(?:hede[fv]|birik)\w*/g, ' '),
      goals,
      c.context,
    );
    const target =
      item ||
      (goals.length === 1 && !/hedef ekle/.test(c.s) ? goals[0] : undefined);
    const value = amount || (target?.unit !== 'TL' && Number(unit?.[1])) || 0;
    if (target && value && !!amount === (target.unit === 'TL'))
      return reply(
        c,
        `${target.title} hedefine ${amount ? money(amount) : `${value} ${target.unit || ''}`.trim()} eklenecek.`,
        [{ type: 'contribute', id: target.id, amount: value }],
        { lastId: target.id },
      );
    if (/biriktirdim|hedefine|hedefime/.test(c.s))
      return unsure(
        c,
        candidates.length
          ? whichOne(candidates)
          : 'Bu hedefi bulamadım. Hedefin adını kayıttaki gibi söyle.',
      );
  }
  if (!amount && !unit)
    return unsure(
      c,
      'Hedefin adını ve miktarını söyle: “Tatil için 30.000 lira biriktirmek istiyorum”.',
    );
  const when = takeWhen(p, c.base, { now: c.now });
  if (!amount && unit)
    p.take(/(\d+)\s*(?:kitap|gun|km|sayfa|kilo|kez|saat|adet|film)?/);
  for (const pattern of [
    /\b(?:biriktirmek|biriktirmeyi|biriktirecegim|biriktir)\w*/,
    /\b(?:birikim\w*|hedefi\w*|hedef\w*)\b/,
    /\b(?:istiyorum|ekle|olustur|koy|kadar|icin|okumak|okuma|yeni|var|yilda|ayda)\b/,
  ])
    while (p.take(pattern));
  const title =
    tidy(p.text) ||
    (amount ? 'Birikim' : `${unit![1]} ${unit![2] || ''}`.trim());
  return reply(
    c,
    `${title} hedefi, ${amount ? money(amount) : `${unit![1]} ${unit![2] || ''}`.trim()}, oluşturulacak.`,
    [
      create({
        kind: 'goal',
        title,
        target: amount || Number(unit![1]),
        unit: amount ? 'TL' : unit![2] || 'adet',
        current: 0,
        category: amount ? 'Birikim' : 'Kişisel',
        date: when.date,
      }),
    ],
    { topic: 'plan' },
  );
};

const habit: Rule = (c) => {
  if (
    !/\baliskanli/.test(c.s) &&
    !/\bhaftada (?:\d|bir|iki|uc|dort|bes|alti) (?:gun|kez|kere|defa)/.test(c.s)
  )
    return undefined;
  const p = c.phrase.clone();
  const weekly = p.take(
    /\bhaftada (\d|bir|iki|uc|dort|bes|alti) (?:gun|kez|kere|defa)\b/,
  );
  const count = weekly
    ? Number(
        { bir: 1, iki: 2, uc: 3, dort: 4, bes: 5, alti: 6 }[weekly[1]] ??
          weekly[1],
      )
    : p.take(/\bher gun\b/)
      ? 7
      : undefined;
  for (const pattern of [
    /\b(?:yeni )?aliskanli\w*(?: (?:ekle|olustur|olarak|haline|edin|yap|getir|kazan|takip)\w*)*/,
    /\b(?:ekle|olustur|takip et|istiyorum|edinmek|getirmek|baslat)\w*/,
  ])
    while (p.take(pattern));
  const said = plainVerb(tidy(p.text));
  const title = /aliskanlik (?:olarak|haline|yap)/.test(c.s)
    ? plainObject(said)
    : said;
  if (!title || title.length > 80)
    return unsure(
      c,
      'Alışkanlığın adını söyle: “Kitap okumayı alışkanlık olarak ekle”.',
    );
  return reply(
    c,
    `${title} alışkanlığı${count ? `, haftada ${count} gün,` : ''} oluşturulacak.`,
    [
      create({
        kind: 'habit',
        title,
        date: undefined,
        ...(count ? { target: count, unit: 'gün' } : {}),
      }),
    ],
    { topic: 'plan' },
  );
};

// ——— Gelir, gider, fatura ———

const pastPay =
  /\b(?:odedi[mk]|verdi[mk]|yatirdi[mk]|harcadi[mk]|harcama|gitti|tuttu)\b/;
const subscription: Rule = (c) => {
  if (!/\babone/.test(c.s)) return undefined;
  const p = c.phrase.clone();
  const amount = takeAmount(p);
  if (!amount) return undefined;
  const yearly = /\b(?:yillik|yilda|senelik)/.test(c.s);
  const when = takeWhen(p, c.base, { now: c.now });
  while (
    p.take(
      /\b(?:abone\w*|aylik|yillik|senelik|ayda|yilda|icin|ekle|oldum|var|basladi|yeni)\b/,
    )
  );
  const title = tidy(p.text) || 'Abonelik';
  const found = c.items.find(
    (i) =>
      i.kind === 'subscription' &&
      !i.done &&
      normalize(i.title) === normalize(title),
  );
  return reply(
    c,
    found
      ? `${found.title} aboneliği ${money(amount)} olarak güncellenecek.`
      : `${title} aboneliği, ${yearly ? 'yılda' : 'ayda'} ${money(amount)}, kaydedilecek.`,
    [
      found
        ? update(found.id, { amount })
        : create({
            kind: 'subscription',
            title,
            amount,
            date: when.date || c.base,
            repeat: yearly ? 'yearly' : 'monthly',
            category: 'Abonelik',
            reminder: 1440,
          }),
    ],
    { topic: 'finance' },
  );
};
const bill: Rule = (c) => {
  const p = c.phrase.clone();
  const named = /\b(?:fatura|taksit|aidat|kira(?!z)|kredi(?! kart))/.test(c.s);
  const future =
    /\b(?:odeyece[gk]|yatiraca[gk]|odenecek|odemem (?:lazim|gerek)|son odeme|vadesi|geldi)/.test(
      c.s,
    );
  if (!named && !future) return undefined;
  const amount = takeAmount(p);
  if (!amount || (pastPay.test(c.s) && !/geldi|odeyece/.test(c.s)))
    return undefined;
  if (/\bgelir/.test(c.s)) return undefined;
  const parts = p.take(/\b(\d{1,2})\s*(?:ay(?:lik)? )?taksit\w*/);
  const when = takeWhen(p, c.base, { now: c.now });
  const isBill = /\bfatura/.test(c.s);
  for (const pattern of [
    /\b(?:fatura\w*|taksit\w*|odeme\w*|son|gunu|tarihi|vadesi)\b/,
    /\b(?:geldi|gelmis|odeyece\w*|yatiraca\w*|odenecek|lazim|gerek\w*|ekle|var|kaydet|tuttu|bu ay|olarak)\b/,
  ])
    while (p.take(pattern));
  let title = tidy(p.text).replace(/['’]\S*$/, '');
  if (isBill) title = title ? `${title} faturası` : 'Fatura';
  else if (parts) title = title ? `${title} taksiti` : 'Taksit';
  else if (/^kira(?:m|si)?$/.test(normalize(title))) title = 'Kira';
  if (!title) return undefined;
  const found = c.items.find(
    (i) =>
      i.kind === 'bill' && !i.done && normalize(i.title) === normalize(title),
  );
  const monthly =
    when.repeat ||
    (parts || /\b(?:kira|aidat|kredi)/.test(c.s) ? 'monthly' : 'none');
  if (found)
    return reply(
      c,
      `${found.title} ${money(amount)}${when.date ? `, ${dayText(when.date, c.base)}` : ''} olarak güncellenecek.`,
      [update(found.id, { amount, ...(when.date ? { date: when.date } : {}) })],
      { lastId: found.id, topic: 'finance' },
    );
  return reply(
    c,
    `${title}, ${money(amount)}${parts ? `, ${parts[1]} taksit` : ''}, ${dayText(when.date || c.base, c.base)} için kaydedilecek.`,
    [
      create({
        kind: 'bill',
        title,
        amount,
        date: when.date || c.base,
        category: /\b(?:kira|aidat)/.test(c.s) ? 'Ev' : 'Faturalar',
        reminder: 1440,
        repeat: monthly,
        ...(parts ? { installmentCount: Number(parts[1]) } : {}),
      }),
    ],
    { topic: 'finance' },
  );
};
const income: Rule = (c) => {
  if (
    !/\b(?:gelir|maas|kazandi[mk]|yatti|prim|ikramiye|sattim|iade)/.test(c.s) &&
    !/\b(?:hesabima|bana) .*(?:geldi|gonderdi|yolladi)\b/.test(c.s)
  )
    return undefined;
  const p = c.phrase.clone();
  const amount = takeAmount(p);
  if (!amount) return undefined;
  const account = takeAccount(p, c.items);
  const when = takeWhen(p, c.base, { past: true, now: c.now });
  while (
    p.take(
      /\b(?:gelir\w*|kazandi[mk]|yatti|geldi|aldi[mk]|hesabima|ekle|kaydet|var|oldu|gonderdi|yolladi|elde ettim|bana|sattim)\b/,
    )
  );
  const salary = /\bmaas/.test(c.s);
  const rent = /\bkira/.test(c.s);
  const title = salary
    ? 'Maaş'
    : rent
      ? 'Kira geliri'
      : plainObject(tidy(p.text).replace(/['’]?[dt]en$/i, '')).slice(0, 80) ||
        'Gelir';
  return reply(
    c,
    `${title === 'Gelir' ? '' : `${title}, `}${money(amount)} gelir${when.date && when.date !== c.base ? ` (${dayText(when.date, c.base)})` : ''} kaydedilecek.`,
    [
      create({
        kind: 'income',
        title,
        amount,
        date: when.date || c.base,
        category: salary
          ? 'Maaş'
          : rent
            ? 'Kira'
            : /\bsattim/.test(c.s)
              ? 'Satış'
              : 'Ek gelir',
        ...(when.repeat ? { repeat: when.repeat } : {}),
        ...(account ? { accountId: account.id } : {}),
      }),
    ],
    { topic: 'finance' },
  );
};

const spendVerb =
  /\b(?:harca\w*|verdi[mk]|odedi[mk]|yedi[mk]|icti[mk]|aldi[mk]|alisveris\w*|yapti[mk]|gider\w*|gitti|tuttu|yatirdi[mk]|bayildi[mk]|odeme\w*|masraf\w*|doldurdu[mk]|biraktim)\b/;
/** "Eski telefonu" → "Eski telefon", "arabayı" → "araba". */
function plainObject(title: string) {
  if (title.length < 6) return title;
  return title
    .replace(/(?<=[aeıioöuü])y[ıiuü]$/i, '')
    .replace(/(?<=[^aeıioöuüy\s])[ıiuü]$/i, '');
}
/** "Ayakkabıcıya" → "Ayakkabıcı"; yalnızca "…e verdim" kalıbında. */
const plainPlace = (title: string) => {
  const quoted = title.match(/^(.+?)['’](?:y?[ae]|[dt][ae]n?)$/i);
  if (quoted) return quoted[1];
  const stripped = title
    .replace(/([ıiuü])n[ae]$/i, '$1')
    .replace(/(?<=[aeıioöuü])y[ae]$/i, '')
    .replace(/(?<=[a-zçğıöşü]{4}[^aeıioöuü\s])[ae]$/i, '');
  return stripped.replace(/ğ$/, 'k').replace(/b$/, 'p');
};
const expense: Rule = (c) => {
  const p = c.phrase.clone();
  const verb = spendVerb.test(c.s);
  let amount = takeAmount(p);
  if (
    !amount &&
    verb &&
    !/\b(?:adet|kilo|kg|litre|paket|km|saat|gun|kitap)\b/.test(c.s)
  ) {
    // "Markete 350 verdim": tek sayı varsa liradır.
    const bare = [...p.plain.matchAll(/(?<![\d.,'])\d[\d.,]*(?![\d'])/g)];
    if (
      bare.length === 1 &&
      /\b(?:harca|verdi|odedi|tuttu|gitti|yatirdi)/.test(c.s)
    ) {
      amount = toKurus(bare[0][0]);
      if (amount) p.take(/(?<![\d.,'])\d[\d.,]*(?![\d'])/);
    }
  }
  if (!amount) return undefined;
  const account = takeAccount(p, c.items);
  if (!account)
    p.take(
      /\b(?:nakit|kredi karti(?:yla|mla|mdan)?|kartla|banka karti(?:yla|mla)?)\b/,
    );
  const km = mileage(c);
  const when = takeWhen(p, c.base, { past: true, now: c.now });
  if (when.date && when.date > c.base && verb)
    return unsure(
      c,
      'Gelecek bir güne gider yazamam. Ödeme planıysa “fatura” veya “ödeyeceğim” diye söyle.',
    );
  const about = /\b(?:araba|arac|otomobil)/.test(c.s);
  if (/\b(?:yakit|benzin|motorin|mazot|lpg)/.test(c.s))
    p.take(/\b(?:araba|arac)\w*/);
  const known = spendingMatch(
    p.plain.replace(/\bmarket alisveris\w*/, 'market'),
  );
  if (!verb && !known && p.plain.trim().split(/\s+/).length > 4)
    return undefined;
  const dative = /\b(?:verdi|odedi|harca|gitti|yatirdi|biraktim)/.test(c.s);
  while (p.take(spendVerb));
  while (
    p.take(
      /\b(?:toplam|tutarinda|kadar|icin|ekle|kaydet|yaz|para|disarida|bir seyler|olarak|kilometre\w*|km|birlikte)\b/,
    )
  );
  if (km) p.take(/\d[\d.]*/);
  let title = tidy(p.text.replace(/\s*[,;].*$/, (rest) => (km ? '' : rest)));
  const size = title.split(' ').filter(Boolean).length;
  const place =
    known && known.word.length > 2
      ? known.word.charAt(0).toLocaleUpperCase('tr-TR') + known.word.slice(1)
      : '';
  if (!title || (size <= 2 && place && spendingMatch(title))) {
    const last = title.split(' ').slice(0, -1).join(' ');
    const lead = spendingMatch(last) || !last ? '' : `${last} `;
    title = place ? tidy(lead + (lead ? lower(place) : place)) : title;
  } else if (dative) title = plainPlace(title);
  const category = known?.category || (about ? 'Ulaşım' : 'Diğer');
  if (/^(?:yedim|yedik)$/i.test(title)) title = 'Yemek';
  const item: Create['item'] = {
    kind: 'expense',
    title: title.slice(0, 120) || (category === 'Diğer' ? 'Gider' : category),
    amount,
    category,
    date: when.date || c.base,
    ...(account ? { accountId: account.id } : {}),
  };
  const operations = [create(item)];
  const car =
    category === 'Yakıt' ||
    /\b(?:araba|arac|otomobil|lastik|muayene)/.test(c.s) ||
    km
      ? findVehicle(c)
      : undefined;
  if (car) item.vehicleId = car.id;
  if (km) {
    if (!car)
      return unsure(
        c,
        'Kilometreyi yazabilmem için önce Ev bölümünden aracını ekle ya da hangi araç olduğunu söyle.',
      );
    if (km < (car.mileage || 0))
      return unsure(
        c,
        `${car.title} kaydında ${number(car.mileage)} km yazıyor, yeni değer bundan düşük olamaz.`,
      );
    operations.push(update(car.id, { mileage: km }));
  }
  return reply(
    c,
    `${item.title === 'Gider' ? '' : `${item.title}, `}${money(amount)} gider${when.date && when.date !== c.base ? ` (${dayText(when.date, c.base)})` : ''} kaydedilecek.`,
    operations,
    { topic: 'finance' },
  );
};
/** "Markete 350, yemeğe 200 lira verdim": her biri ayrı gider. */
const expenses: Rule = (c) => {
  if (!/\b(?:verdi[mk]|harcadi[mk]|odedi[mk])\b/.test(c.s)) return undefined;
  const parts = c.phrase.text.split(/\s*,\s*(?!\d)|\s+ve\s+/i);
  if (parts.length < 2 || !parts.every((p) => /\d/.test(p))) return undefined;
  const p = c.phrase.clone();
  const day = takeWhen(p, c.base, { past: true, now: c.now }).date;
  const plans = parts.map((part) => {
    const text = /(?:TL|lira|₺)/i.test(part)
      ? part
      : part.replace(/(\d[\d.,]*)/, '$1 lira');
    return expense(makeScene(`${text.replace(/[.!]+$/, '')} harcadım`, c));
  });
  if (plans.some((x) => !x?.operations.length)) return undefined;
  const operations = plans.flatMap((x) => x!.operations);
  for (const o of operations) if (o.type === 'create' && day) o.item.date = day;
  const total = operations.reduce(
    (s, o) => s + (o.type === 'create' ? o.item.amount || 0 : 0),
    0,
  );
  return reply(
    c,
    `${operations.length} gider, toplam ${money(total)}, kaydedilecek.`,
    operations,
    { topic: 'finance' },
  );
};

const needsAmount: Rule = (c) =>
  /\b(?:fatura|abonelik|gelir|gider|borc|harcadim|butce|hedef|maas)/.test(c.s)
    ? unsure(
        c,
        'Bunun için tutarı da söyle. Örneğin “Markete 350 lira verdim” veya “Elektrik faturası 1.350 lira, ayın 15’inde”.',
      )
    : undefined;

const rules: Rule[] = [
  note,
  trip,
  settings,
  correction,
  listExtras,
  remove,
  pay,
  vehicle,
  debt,
  transfer,
  goal,
  habit,
  subscription,
  bill,
  income,
  expenses,
  expense,
  bought,
  reschedule,
  complete,
  stock,
  plan,
  shopping,
  needsAmount,
];

function makeScene(
  raw: string,
  from: Omit<Scene, 'raw' | 'phrase' | 's'>,
): Scene {
  const phrase = new Phrase(clearAmounts(raw));
  return { ...from, raw, phrase, s: phrase.plain };
}
function interpret(c: Scene): Plan | undefined {
  const question = isQuestion(c.s);
  if (question && !/\b(?:hatirlat|not al)\b/.test(c.s)) {
    const plan = answerQuestion(c);
    if (plan) return plan;
  }
  let doubt: Plan | undefined;
  for (const rule of rules) {
    const plan = rule(c);
    if (plan?.recognized) return plan;
    doubt ||= plan;
  }
  return doubt || answerQuestion(c);
}

const wholePurchase = (c: Scene) =>
  parsePurchaseFlow(
    c.phrase.text,
    c.s,
    c.state,
    c.context,
    c.base,
    takeWhen(c.phrase.clone(), c.base, { past: true }).date,
  );

const intentWords =
  '(?:lazim|gerek\\w*|var|bitti|bitmis|kalmadi|kalmamis|azaldi|azalmis|azaliyor|tukendi|ekle|yaz|hatirlat\\w*|harcadi[mk]|verdi[mk]|odedi[mk]|aldi[mk]|yedi[mk]|icti[mk]|yatti|kazandi[mk]|sattim|sil|iptal(?: et)?|tamamla|bitirdi[mk]|yapti[mk]|okudum|not al|ertele|tasi|geldi|tuttu|gitti|al|ara|[a-z]+[ae]c[ae]g[iu][mz]|borclu(?:yum)?)';
const intent = new RegExp(`\\b${intentWords}\\b|\\d\\s*(?:tl|lira|₺)`);
/** Parça kendi başına bir istek mi, yoksa öncekinin devamı mı? */
function standsAlone(fragment: string, c: Scene): boolean {
  const scene = makeScene(fragment, c);
  if (!intent.test(scene.s)) return false;
  // "ayın 15'inde ödeyeceğim", "18000 lira": günü, tutarı ve fiili çıkınca
  // söz kalmıyorsa yeni bir istek değil, öncekinin devamıdır.
  const p = scene.phrase.clone();
  takeAmount(p);
  takeWhen(p, c.base, { now: c.now });
  while (p.take(new RegExp(`\\b${intentWords}\\b`)));
  return tidy(p.text).length > 1;
}
// Ses tanıma virgül koymaz; istek çoğu kez bu fiillerle biter.
const requestEnd =
  '(?<=(?<![a-zçğıöşü])(?:var|lazım|gerek|gerekiyor|bitti|bitmiş|kalmadı|kalmamış|azaldı|azalmış|tükendi|verdim|verdik|harcadım|ödedim|aldım|aldık|yedim|içtim|yattı|kazandım|geldi|ekle|yaz|hatırlat|bitirdim|tamamladım|yaptım|okudum|ertele|sil|gideceğim|yapacağım))';
const separators = new RegExp(
  `(\\s*[.;!\\n]\\s+|\\s*,\\s*(?!\\d)|\\s+(?:ve|bir de|ayrıca|sonra da)\\s+|${requestEnd}\\s+(?!m[ıiuü](?![a-zçğıöşü])))`,
  'i',
);
/**
 * Türkçede fiil sonda olduğundan, fiilsiz parçalar bir sonrakine eklenir:
 * "kuaför var peynir ve zeytin lazım" → ["kuaför var", "peynir ve zeytin lazım"].
 */
function splitRequests(c: Scene): string[] {
  const parts = c.raw.replace(/[.!\s]+$/, '').split(separators);
  const requests: string[] = [];
  let waiting = '';
  let before = '';
  const attach = (separator: string, text: string) => {
    requests[requests.length - 1] += separator + text;
  };
  for (let n = 0; n < parts.length; n += 2) {
    const separator = n ? parts[n - 1] : '';
    if (!waiting) before = separator;
    const text = waiting ? waiting + separator + parts[n] : parts[n];
    waiting = '';
    if (standsAlone(text, c)) requests.push(text.trim());
    else if (requests.length && intent.test(normalize(parts[n])))
      attach(before, text);
    else waiting = text;
  }
  if (waiting && requests.length) attach(before, waiting);
  return requests;
}
/** Birden çok isteği ayrı ayrı yorumlar; hepsi anlaşılıyorsa birleştirir. */
function interpretAll(c: Scene): Plan | undefined {
  const requests = splitRequests(c);
  if (requests.length < 2 || requests.length > 12) return undefined;
  const plans = requests.map((request) => {
    const scene = makeScene(request, c);
    return isQuestion(scene.s)
      ? undefined
      : wholePurchase(scene) || interpret(scene);
  });
  // Zaten listede olan ürün gibi işlemsiz ama anlaşılmış parçalar da sayılır.
  if (
    !plans.every((x) => x?.recognized) ||
    !plans.some((x) => x?.operations.length)
  )
    return undefined;
  return {
    reply: plans.map((x) => x!.reply).join('\n'),
    operations: plans.flatMap((x) => x!.operations).slice(0, 100),
    context: Object.assign({}, ...plans.map((x) => x!.context)) as Context,
    recognized: true,
  };
}

export function parseCommand(
  raw: string,
  state: State,
  context: Context = {},
  base = today(),
  now: Date | undefined = base === today() ? new Date() : undefined,
): Plan {
  const text = raw.trim();
  const shared = { state, items: state.items, context, base, now };
  const scene = makeScene(text, shared);
  if (!text || text.length > 3000)
    return unsure(scene, 'Komutunu 1–3.000 karakter arasında yaz.');
  const planned =
    trip(scene) ||
    (isQuestion(scene.s) ? undefined : note(scene)) ||
    (pastPay.test(scene.s)
      ? undefined
      : parseFinancialSetupFlow(text, normalize(text), state, context, base)) ||
    wholePurchase(scene) ||
    interpretAll(scene) ||
    interpret(scene);
  return (
    planned ||
    unsure(
      scene,
      'Bunu bir işlemle eşleştiremedim. Şöyle deneyebilirsin: “Markete 350 lira verdim”, “Süt lazım”, “Yarın 10’da Ahmet’i aramayı hatırlat”.',
    )
  );
}
