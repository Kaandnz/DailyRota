import type { Item, State } from '../core/types';
import {
  addDays,
  addMonths,
  money,
  monthStart,
  normalize,
  today,
  weekStart,
} from '../core/date';
import { number } from '../core/amount';
import { spendingMatch } from '../core/categorize';
import { accountBalance } from '../core/engine';
import {
  calendarMap,
  dailyAllowance,
  dayRoute,
  daySentence,
  dueLabel,
  habitStreak,
  isOutgoing,
  isPayment,
  isPlan,
  longDate,
  occurrences,
  relativeDay,
  weekdayName,
} from '../core/insights';
import { planSummary } from '../core/planner';
import { searchItems } from '../core/search';
import {
  finance,
  monthlySubscriptions,
  shoppingTotal,
} from '../core/selectors';
import { aisleOf } from '../core/shopping';
import { takeWhen } from '../core/when';
import { findItem, sameWord } from './match';
import { reply, type Rule, type Scene } from './scene';

const months =
  'ocak|subat|mart|nisan|mayis|haziran|temmuz|agustos|eylul|ekim|kasim|aralik'.split(
    '|',
  );
interface Range {
  from: string;
  to: string;
  label: string;
}
const lastDay = (month: string) => addDays(addMonths(monthStart(month), 1), -1);
export function readRange(s: string, base: string): Range {
  const month = monthStart(base);
  const past = s.match(/\bson (\d+) (gun|hafta|ay)/);
  if (past) {
    const n = Number(past[1]);
    const from =
      past[2] === 'ay'
        ? addMonths(month, 1 - n)
        : addDays(base, 1 - n * (past[2] === 'hafta' ? 7 : 1));
    return {
      from,
      to: base,
      label: `Son ${n} ${{ gun: 'günde', hafta: 'haftada', ay: 'ayda' }[past[2]]}`,
    };
  }
  if (/\bbugun/.test(s)) return { from: base, to: base, label: 'Bugün' };
  if (/\bdun/.test(s)) {
    const day = addDays(base, -1);
    return { from: day, to: day, label: 'Dün' };
  }
  if (/\bgecen hafta/.test(s)) {
    const from = addDays(weekStart(base), -7);
    return { from, to: addDays(from, 6), label: 'Geçen hafta' };
  }
  if (/\bbu hafta/.test(s))
    return { from: weekStart(base), to: base, label: 'Bu hafta' };
  if (/\bgecen (?:yil|sene)/.test(s)) {
    const year = Number(base.slice(0, 4)) - 1;
    return { from: `${year}-01-01`, to: `${year}-12-31`, label: 'Geçen yıl' };
  }
  if (/\bbu (?:yil|sene)/.test(s))
    return { from: `${base.slice(0, 4)}-01-01`, to: base, label: 'Bu yıl' };
  const named = months.findIndex((m) =>
    new RegExp(`\\b${m}(?:'?[dt]a| ayi)`).test(s),
  );
  if (named >= 0) {
    let from = `${base.slice(0, 4)}-${String(named + 1).padStart(2, '0')}-01`;
    if (from > base) from = addMonths(from, -12);
    return {
      from,
      to: lastDay(from),
      label: `${longDate(from).split(' ')[1]} ayında`,
    };
  }
  if (/\bgecen ay/.test(s) && !/\bbu ay/.test(s)) {
    const from = addMonths(month, -1);
    return { from, to: lastDay(from), label: 'Geçen ay' };
  }
  return { from: month, to: base, label: 'Bu ay' };
}

/** Ürün satırlarıyla birlikte, aralıktaki giderlerin kategori toplamları. */
function byCategory(items: Item[]): [string, number][] {
  const sums = new Map<string, number>();
  const add = (name = 'Diğer', amount = 0) =>
    sums.set(name, (sums.get(name) || 0) + amount);
  for (const item of items) {
    const lines = item.purchaseLines || [];
    for (const line of lines) add(line.category, line.amount);
    const rest = (item.amount || 0) - lines.reduce((s, l) => s + l.amount, 0);
    if (rest > 0) add(lines.length ? 'Diğer' : item.category, rest);
  }
  return [...sums].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
}
const sum = (items: Item[]) => items.reduce((s, i) => s + (i.amount || 0), 0);

const spending: Rule = (c) => {
  if (
    !/(?:ne kadar|kac (?:para|lira|tl)|en cok|gereksiz|karsilastir|gecen aya gore|nereye|neye|neler|toplam|harcamalarim|giderlerim|goster|listele|ozet).*(?:harca|gider|gitti|verdi|tuttu)|(?:harca|gider|verdi).*(?:ne kadar|kac|toplam|gereksiz|karsilastir|goster|listele|neler|ozet|en cok)|\bne harcadim|nereye harcadim/.test(
      c.s,
    )
  )
    return undefined;
  const range = readRange(c.s, c.base);
  const inRange = (from: string, to: string) =>
    c.items.filter(
      (i) => i.kind === 'expense' && !!i.date && i.date >= from && i.date <= to,
    );
  let list = inRange(range.from, range.to);
  let about = '';
  const vehicle = /\b(?:araba|arac|otomobil)/.test(c.s)
    ? c.items.find((i) => i.kind === 'vehicle')
    : undefined;
  const match = spendingMatch(c.s.replace(/harca\w*|gider\w*/g, ' '));
  const words = c.s
    .replace(
      /\b(?:bu|gecen|son|ay|ayda|hafta|yil|ne|kadar|kac|para|lira|toplam|harca\w*|gider\w*|verdi\w*|bugun|dun|en|cok|neye|nereye|icin|goster|bana)\b|\d+/g,
      ' ',
    )
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2);
  const filter = (keep: (i: Item) => boolean) => (source: Item[]) =>
    source.filter(keep);
  let narrow = filter(() => true);
  if (vehicle) {
    narrow = filter((i) => i.vehicleId === vehicle.id);
    about = `${vehicle.title} için`;
  } else if (words.length) {
    const named = (i: Item) =>
      normalize(i.title)
        .split(/[^a-z0-9]+/)
        .some((t) => t.length > 2 && words.some((w) => sameWord(t, w)));
    if (match) {
      // "Migros'a" derken yalnız Migros kayıtları, "markete" derken kategori.
      const exact = normalize(match.category) !== normalize(match.word);
      const titled = exact ? list.filter(named) : [];
      narrow = titled.length
        ? filter(named)
        : filter((i) => i.category === match.category);
      about = titled.length
        ? `${titled[0].title} için`
        : `${match.category.toLocaleLowerCase('tr-TR')} için`;
    } else if (list.some(named)) {
      narrow = filter(named);
      about = `${list.find(named)!.title} için`;
    }
  }
  list = narrow(list);
  const total = sum(list);
  const lines = [
    `${range.label} ${about ? about + ' ' : ''}${total ? `${money(total)} harcadın` : 'gider kaydın yok'}${list.length > 1 ? `, ${list.length} kayıt` : ''}.`,
  ];
  if (
    !about &&
    total &&
    /en cok|gereksiz|nereye|neye|neler|goster|listele|ozet|harcamalarim|karsilastir/.test(
      c.s,
    )
  )
    lines.push(
      ...byCategory(list)
        .slice(0, 6)
        .map(
          ([name, amount]) =>
            `${name}: ${money(amount)} (%${Math.round((amount / total) * 100)})`,
        ),
    );
  if (
    range.label === 'Bu ay' &&
    (about || /gore|karsilastir|gecen/.test(c.s))
  ) {
    const from = addMonths(range.from, -1);
    const before = sum(narrow(inRange(from, addMonths(range.to, -1))));
    if (before)
      lines.push(
        `Geçen ay aynı güne kadar ${money(before)}: ${total >= before ? `${money(total - before)} fazla` : `${money(before - total)} az`}.`,
      );
  }
  if (/gereksiz/.test(c.s) && total)
    lines.push(
      'Hangisinin gereksiz olduğuna sen karar verirsin; en yüksek kalemlerden başlayabilirsin.',
    );
  return reply(c, lines.join('\n'), [], { topic: 'finance' });
};

const budget: Rule = (c) => {
  if (
    !/kac para(?:m)? kaldi|ne kadar (?:param )?(?:kaldi|harcayabilir)|kalan butce|butce\w* (?:ne|kac|nasil|durum)|param ne durumda|harcayabilirim/.test(
      c.s,
    )
  )
    return undefined;
  const f = finance(c.state, c.base);
  const allowance = dailyAllowance(c.state, c.base);
  if (!allowance)
    return reply(
      c,
      `Bu ay ${money(f.expense)} harcadın. Kalanı söyleyebilmem için bütçeni yaz: “Aylık bütçem 30.000 TL”.`,
      [],
      { topic: 'finance' },
    );
  return reply(
    c,
    [
      f.remaining >= 0
        ? `Bu ayki ${money(c.state.settings.monthlyBudget)} bütçenden ${money(f.remaining)} kaldı.`
        : `Bu ayki bütçeni ${money(-f.remaining)} aştın.`,
      allowance.reserved
        ? `Bunun ${money(allowance.reserved)} kadarı bekleyen ödemelerin.`
        : '',
      allowance.left > 0
        ? `Bugün ${money(Math.trunc(allowance.left / 100) * 100)} harcayabilirsin.`
        : 'Bugünkü payını doldurdun.',
    ]
      .filter(Boolean)
      .join(' '),
    [],
    { topic: 'finance' },
  );
};

const income: Rule = (c) => {
  if (
    !/(?:ne kadar|kac para|toplam).*(?:kazan|gelir)|(?:kazan|gelir)\w*.*(?:ne kadar|kac|toplam)/.test(
      c.s,
    )
  )
    return undefined;
  const range = readRange(c.s, c.base);
  const total = sum(
    c.items.filter(
      (i) =>
        i.kind === 'income' &&
        !!i.date &&
        i.date >= range.from &&
        i.date <= range.to,
    ),
  );
  return reply(
    c,
    total
      ? `${range.label} ${money(total)} gelirin oldu.`
      : `${range.label} gelir kaydın yok.`,
    [],
    { topic: 'finance' },
  );
};

const accounts: Rule = (c) => {
  const list = c.items.filter((i) => i.kind === 'account');
  const asked =
    /(?:hesa[bp]\w*|bakiye\w*|banka\w*|kart\w*|cuzdan\w*|nakit\w*|para[mn]?).*(?:ne kadar|kac|nedir|goster)|(?:ne kadar|kac) (?:param|para) var|toplam (?:param|bakiye)|bakiyem/.test(
      c.s,
    ) ||
    (/ne kadar|kac/.test(c.s) && !!findItem(c.s, list, {}).item);
  if (!asked) return undefined;
  if (!list.length)
    return reply(
      c,
      'Kayıtlı hesabın yok. “Ziraat hesabımda 5.000 lira var” dersen eklerim.',
    );
  const { item } = findItem(c.s, list, {});
  const text = (i: Item) =>
    `${i.title}: ${money(accountBalance(c.state, i.id))}`;
  return reply(
    c,
    item
      ? text(item)
      : [
          ...list.map(text),
          ...(list.length > 1
            ? [
                `Toplam ${money(list.reduce((s, i) => s + accountBalance(c.state, i.id), 0))}`,
              ]
            : []),
        ].join('\n'),
    [],
    { topic: 'finance' },
  );
};

const subscriptions: Rule = (c) => {
  if (
    !/abonelik\w*.*(?:toplam|maliyet|kadar|kac|neler|goster|hangi|var)|(?:hangi|neler).*abone/.test(
      c.s,
    )
  )
    return undefined;
  const list = c.items.filter((i) => i.kind === 'subscription' && !i.done);
  if (!list.length) return reply(c, 'Kayıtlı aboneliğin yok.');
  return reply(
    c,
    [
      `Aboneliklerin ayda ${money(monthlySubscriptions(c.items))} tutuyor.`,
      ...list.map(
        (i) =>
          `${i.title}: ${money(i.amount)}${i.repeat === 'yearly' ? ' (yıllık)' : ''}`,
      ),
    ].join('\n'),
    [],
    { topic: 'finance' },
  );
};

const debts: Rule = (c) => {
  if (
    !/borc\w*.*(?:ne kadar|kac|var mi|kime|kim|toplam|neler|goster|listele)|(?:ne kadar|kac|kime|kim|toplam).*(?:borc|alaca[gk])|alaca[gk]\w*.*(?:ne kadar|neler|goster|toplam)/.test(
      c.s,
    )
  )
    return undefined;
  const open = c.items.filter((i) => i.kind === 'debt' && !i.done);
  const { item } = findItem(c.s.replace(/borc\w*|alaca\w*/g, ' '), open, {});
  const list = item
    ? open.filter((i) => normalize(i.title) === normalize(item.title))
    : open;
  const owed = list.filter((i) => i.status === 'receivable');
  const owe = list.filter((i) => i.status !== 'receivable');
  if (item) {
    const parts = [
      owed.length ? `sana ${money(sum(owed))} borçlu` : '',
      owe.length ? `ona ${money(sum(owe))} borcun var` : '',
    ].filter(Boolean);
    return reply(
      c,
      `${item.title} ${parts.join(', ')}.`.replace(/^(.*?) ona/, '$1: ona'),
      [],
      {
        lastId: item.id,
        topic: 'finance',
      },
    );
  }
  if (!open.length) return reply(c, 'Açık borç veya alacak kaydın yok.');
  const row = (i: Item) =>
    `${i.title}: ${money(i.amount)}${i.date ? `, ${relativeDay(i.date, c.base)}` : ''}`;
  return reply(
    c,
    [
      owe.length ? `Borcun toplam ${money(sum(owe))}` : 'Borcun yok.',
      ...owe.map(row),
      owed.length ? `Alacağın toplam ${money(sum(owed))}` : '',
      ...owed.map(row),
    ]
      .filter(Boolean)
      .join('\n'),
    [],
    { topic: 'finance' },
  );
};

const payments: Rule = (c) => {
  if (
    !/(?:onumuzdeki|yaklasan|bekleyen|bu hafta|bu ay|bugun|yarin|hangi|geciken|neler).*(?:odeme|odemem|odeyec|fatura|taksit)|(?:odeme|fatura|taksit)\w*.*(?:neler|hangi|goster|listele|var mi|ne zaman|ne kadar)/.test(
      c.s,
    )
  )
    return undefined;
  const open = c.items.filter((i) => isOutgoing(i) && !i.done && i.date);
  const { item } = findItem(
    c.s.replace(/(?:fatura|odeme|taksit)\w*/g, ' '),
    open,
    {},
  );
  if (item && /ne zaman|ne kadar/.test(c.s))
    return reply(
      c,
      `${item.title}: ${money(item.amount)}, ${relativeDay(item.date, c.base)} (${dueLabel(item.date!, c.base)}).`,
      [],
      { lastId: item.id, topic: 'finance' },
    );
  const days = c.s.match(/(\d+) gun/);
  const end = /bugun/.test(c.s)
    ? c.base
    : /yarin/.test(c.s)
      ? addDays(c.base, 1)
      : /bu ay/.test(c.s)
        ? lastDay(c.base)
        : addDays(c.base, days ? Number(days[1]) : 7);
  const list = open
    .flatMap((i) => occurrences(i, '0000-01-01', end))
    .sort((a, b) => a.date.localeCompare(b.date));
  if (!list.length)
    return reply(
      c,
      end === lastDay(c.base) && /bu ay/.test(c.s)
        ? 'Ay sonuna kadar bekleyen ödemen yok.'
        : `${relativeDay(end, c.base)} dahil bekleyen ödemen yok.`,
    );
  return reply(
    c,
    [
      `${list.length} ödeme, toplam ${money(sum(list.map((e) => e.item)))}:`,
      ...list
        .slice(0, 12)
        .map(
          (e) =>
            `${e.date < c.base ? dueLabel(e.date, c.base) : relativeDay(e.date, c.base)}: ${e.item.title} ${money(e.item.amount)}`,
        ),
    ].join('\n'),
    [],
    { topic: 'finance' },
  );
};

const line = (item: Item) =>
  [
    item.time,
    item.title,
    item.amount && isPayment(item) ? money(item.amount) : '',
  ]
    .filter(Boolean)
    .join(' ');
function dayAgenda(state: State, day: string, base: string): string[] {
  const route = dayRoute(state, day, base);
  return [
    ...route.timed.map((e) => line(e.item)),
    ...route.untimed.map((e) => line(e.item)),
    ...(route.overdue.length
      ? [
          `Önceki günlerden kalan: ${route.overdue
            .slice(0, 5)
            .map((i) => i.title)
            .join(', ')}`,
        ]
      : []),
  ];
}
const evening: Rule = (c) => {
  if (
    !/(?:bugun|aksam|dun).*(?:ne|neler) (?:yaptim|tamamladim|bitirdim)/.test(
      c.s,
    )
  )
    return undefined;
  const day = /\bdun\b/.test(c.s) ? addDays(c.base, -1) : c.base;
  const done = c.items.filter(
    (i) => isPlan(i) && i.completedAt && today(new Date(i.completedAt)) === day,
  );
  const habits = c.items.filter(
    (i) => i.kind === 'habit' && i.completedDates?.includes(day),
  );
  const spent = sum(
    c.items.filter((i) => i.kind === 'expense' && i.date === day),
  );
  const tasks = done.filter((i) => i.kind === 'task').length;
  const events = done.length - tasks;
  const parts = [
    tasks && `${tasks} görev bitirdin`,
    events && `${events} randevuya gittin`,
    habits.length && `${habits.length} alışkanlığını yaptın`,
    spent && `${money(spent)} harcadın`,
  ].filter(Boolean);
  const added = c.items.filter(
    (i) => i.kind === 'shopping' && today(new Date(i.createdAt)) === day,
  ).length;
  if (added) parts.push(`${added} ürünü listeye ekledin`);
  // Hedefe eklenen tutar kayıtta değil, işlem geçmişinde görünür.
  const goals = new Set(
    c.state.history
      .filter((h) => !h.undone && today(new Date(h.at)) === day)
      .flatMap((h) => h.patches)
      .filter((p) => p.before?.kind === 'goal')
      .map((p) => p.before!.title),
  );
  const names = [...done, ...habits].map((i) => i.title);
  if (goals.size) names.push(`ilerleyen hedef: ${[...goals].join(', ')}`);
  return reply(
    c,
    parts.length
      ? `${day === c.base ? 'Bugün' : 'Dün'} ${parts.join(', ')}.${names.length ? `\n${names.join(', ')}` : ''}`
      : `${day === c.base ? 'Bugün' : 'Dün'} için işaretlenmiş bir şey yok.`,
  );
};
const planning: Rule = (c) =>
  /(?:bu hafta|bugun|gunluk|haftalik|gunumu|haftami).*(?:plan\w* (?:hazirla|yap|cikar)|planla|ne yapayim|onemli sey|yogun olmayan)/.test(
    c.s,
  )
    ? reply(c, planSummary(c.state, c.base, /hafta/.test(c.s)), [], {
        topic: 'plan',
      })
    : undefined;
const agenda: Rule = (c) => {
  if (
    !/(?:neler|ne) (?:var|yapacagim|yapmam|yapmaliyim)|yapmam gereken|programim|ajanda|islerim|gorevlerim|randevularim|planim ne|planlarim|(?:randevu|toplanti|is|plan)\w* var mi|brifing|gunum nasil|ozetle|ne isim var|musait mi/.test(
      c.s,
    ) ||
    /\b(?:evde|listede|dolapta|sepette|stok)/.test(c.s)
  )
    return undefined;
  const p = c.phrase.clone();
  if (/\bbu hafta\b|\bhaftalik\b|onumuzdeki 7 gun/.test(c.s)) {
    const map = calendarMap(c.state, c.base, addDays(c.base, 6));
    const lines = Array.from({ length: 7 }, (_, n) =>
      addDays(c.base, n),
    ).flatMap((day) => {
      const list = (map.get(day) || []).filter(
        (e) => isPlan(e.item) || isPayment(e.item),
      );
      return list.length
        ? [
            `${shortDay(day, c.base)}: ${list.map((e) => line(e.item)).join(', ')}`,
          ]
        : [];
    });
    return reply(
      c,
      lines.length ? lines.join('\n') : 'Önümüzdeki yedi gün boş.',
      [],
      { topic: 'plan' },
    );
  }
  const when = takeWhen(p, c.base, {});
  const day = when.date || c.base;
  const lines = dayAgenda(c.state, day, c.base);
  const label = relativeDay(day, c.base);
  const shopping =
    day === c.base
      ? c.items.filter((i) => i.kind === 'shopping' && !i.done).length
      : 0;
  if (shopping) lines.push(`Alışveriş listesinde ${shopping} ürün`);
  return reply(
    c,
    lines.length
      ? `${label}:\n${lines.join('\n')}`
      : `${label} için kaydın yok.`,
    [],
    { topic: 'plan' },
  );
};
const shortDay = (day: string, base: string) =>
  ['Bugün', 'Yarın'].includes(relativeDay(day, base))
    ? relativeDay(day, base)
    : weekdayName(day);

const shoppingList: Rule = (c) => {
  if (
    /\b(?:ekle|sil|yaz|tekrar|cikar|temizle)\b/.test(c.s) ||
    !/listey?i? (?:soyle|goster|oku)|alisveris list|listede (?:ne|neler)|markete gidiyorum|temizlik urunleri|yaklasik ne kadar tutar|ne almam|neler almam|alinacak(?:lar)? (?:ne|neler|goster)|ne alacag|ne alacakt/.test(
      c.s,
    )
  )
    return undefined;
  const cleaning = /temizlik urun/.test(c.s);
  const list = c.items.filter(
    (i) =>
      i.kind === 'shopping' &&
      !i.done &&
      (!cleaning || aisleOf(i) === 'Temizlik'),
  );
  const total = shoppingTotal(list);
  return reply(
    c,
    list.length
      ? `${list
          .map((i) =>
            i.quantity && (i.quantity !== 1 || (i.unit && i.unit !== 'adet'))
              ? `${i.title} (${number(i.quantity)} ${i.unit || 'adet'})`
              : i.title,
          )
          .join(
            ', ',
          )}.${total ? `\nTahminen ${money(total)}${list.some((i) => !i.price) ? ', fiyatı olmayanlar hariç' : ''}.` : ''}`
      : 'Alışveriş listen boş.',
  );
};
const stock: Rule = (c) => {
  if (/\b(?:ekle|yaz)\b/.test(c.s)) return undefined;
  const list = c.items.filter((i) => i.kind === 'stock');
  if (
    /(?:evde|stok|ev ihtiyac|dolapta|mutfakta).*(?:ne (?:eksik|var|bitti|azal)|neler|ihtiyac|bitmek|bitmis|azalan|eksik)|(?:ne|neler) (?:bitti|azaldi|eksik|bitmis)/.test(
      c.s,
    )
  ) {
    if (/neler var|ne var/.test(c.s) && list.length)
      return reply(
        c,
        list
          .filter((i) => i.status !== 'out' && i.quantity !== 0)
          .map((i) => i.title)
          .join(', ') || 'Evde kayıtlı ürün kalmamış.',
      );
    const low = list.filter(
      (i) => i.status === 'low' || i.status === 'out' || i.quantity === 0,
    );
    return reply(
      c,
      low.length
        ? `Azalan veya biten: ${low.map((i) => i.title).join(', ')}.`
        : 'Evdeki ürünlerde eksik görünmüyor.',
    );
  }
  if (!/var mi|kaldi mi|bitti mi|ne kadar .*(?:var|kaldi)/.test(c.s))
    return undefined;
  const { item } = findItem(c.s, list, {});
  if (!item) return undefined;
  return reply(
    c,
    item.status === 'out' || item.quantity === 0
      ? `${item.title} bitmiş görünüyor.`
      : `${item.title}: ${number(item.quantity ?? 1)} ${item.unit || 'adet'}${item.status === 'low' ? ', azalıyor' : ''}.`,
    [],
    { lastId: item.id, lastProduct: item.title },
  );
};
const goals: Rule = (c) => {
  if (!/hedef\w*.*(?:nasil|gidiyor|durum|ne kadar|kac|goster|neler)/.test(c.s))
    return undefined;
  const list = c.items.filter((i) => i.kind === 'goal');
  const value = (i: Item, v = 0) =>
    i.unit === 'TL' ? money(v) : `${number(v)} ${i.unit || ''}`.trim();
  return reply(
    c,
    list.length
      ? list
          .map(
            (i) =>
              `${i.title}: ${value(i, i.current)} / ${value(i, i.target)} (%${Math.floor(((i.current || 0) / (i.target || 1)) * 100)})`,
          )
          .join('\n')
      : 'Henüz hedefin yok. “Tatil için 30.000 lira biriktirmek istiyorum” diyebilirsin.',
  );
};
const habits: Rule = (c) => {
  if (!/aliskanlik\w*.*(?:nasil|durum|goster|neler|kac)|kac gundur/.test(c.s))
    return undefined;
  const list = c.items.filter((i) => i.kind === 'habit');
  if (!list.length) return reply(c, 'Takip ettiğin alışkanlık yok.');
  const { item } = findItem(c.s, list, {});
  return reply(
    c,
    (item ? [item] : list)
      .map((i) => {
        const streak = habitStreak(i, c.base);
        return `${i.title}: ${streak ? `${streak} gündür aralıksız` : 'seri yok'}${i.completedDates?.includes(c.base) ? ', bugün yapıldı' : ''}`;
      })
      .join('\n'),
  );
};
const vehicle: Rule = (c) => {
  if (!/kac (?:km|kilometre)|kilometre(?:m|si)? (?:kac|ne)/.test(c.s))
    return undefined;
  const list = c.items.filter((i) => i.kind === 'vehicle');
  return reply(
    c,
    list.length
      ? list.map((i) => `${i.title}: ${number(i.mileage)} km`).join('\n')
      : 'Kayıtlı aracın yok.',
  );
};

/** Belirli bir kayıt sorulmuşsa ("dişçi ne zaman", "perde ölçüsü neydi"). */
const lookup: Rule = (c) => {
  if (!isQuestion(c.s)) return undefined;
  const query = c.s
    .replace(
      /\b(?:ne|zaman|neydi|nedir|kac|kacti|kaca|nerede|hangi|gun|gunu|saat|saatte|notlar\w*|not|goster|bul|ara|benim|bana|vardi|var|mi|mu|bitiyor|bitecek|soyle|kim|kimin|icin|garanti\w*|ile|en|son|yazmistim|demistim)\b|\?/g,
      ' ',
    )
    .trim();
  if (query.length < 2) return undefined;
  const { item, candidates } = findItem(
    query,
    c.items.filter((i) => !i.done && i.kind !== 'expense'),
    c.context,
  );
  const found =
    item ||
    candidates[0] ||
    searchItems(c.state, query, 1)[0] ||
    c.items.find(
      (i) =>
        i.kind === 'note' &&
        query
          .split(/\s+/)
          .filter((w) => w.length > 2)
          .some((w) =>
            normalize(`${i.title} ${i.notes || ''}`)
              .split(/[^a-z0-9]+/)
              .some((t) => t.length > 2 && sameWord(t, w)),
          ),
    );
  if (!found) return undefined;
  const text =
    found.kind === 'note'
      ? found.notes || found.title
      : found.endDate
        ? `${found.title}: garanti bitişi ${relativeDay(found.endDate, c.base)}, ${dueLabel(found.endDate, c.base)}.`
        : [
            `${found.title}:`,
            found.amount ? money(found.amount) : '',
            found.date
              ? `${relativeDay(found.date, c.base)}${found.time ? ` ${found.time}` : ''}`
              : '',
          ]
            .filter(Boolean)
            .join(' ')
            .concat('.');
  return reply(c, text, [], { lastId: found.id });
};
const greeting: Rule = (c) =>
  /^(?:merhaba|selam|gunaydin|iyi aksamlar|naber|hey)\b[\s!.,a-z]{0,12}$/.test(
    c.s,
  )
    ? reply(
        c,
        `Merhaba${c.state.settings.name ? ` ${c.state.settings.name}` : ''}. ${daySentence(c.state, c.base) || 'Bugün için kaydın yok. Aklındakini söyle, yerine yazayım.'}`,
      )
    : /^(?:cok )?(?:tesekkur|sag ?ol|eyvallah|super|harika)/.test(c.s)
      ? reply(c, 'Rica ederim.')
      : undefined;
const help: Rule = (c) =>
  /neler yapabil|ne yapabil|nasil kullan|^yardim|ne soyleyebilir|komutlar/.test(
    c.s,
  )
    ? reply(
        c,
        [
          'Konuşur gibi yazabilir ya da söyleyebilirsin:',
          '“Markete 350 lira verdim”',
          '“Süt, ekmek ve yumurta lazım”',
          '“Yarın 3’te dişçi randevum var”',
          '“Elektrik faturası 900 lira, ayın 20’sinde”',
          '“Ahmet’e 500 lira borç verdim”',
          '“Bu ay markete ne kadar harcadım?”',
        ].join('\n'),
      )
    : undefined;

export const isQuestion = (s: string) =>
  /\?|\b(?:en cok|gereksiz|karsilastir|ne durumda|kacta|yaklasan|bekleyen odeme|gecen aya gore|(?:gunluk|haftalik|bugun|bu hafta).* plan\w* (?:hazirla|yap|cikar)|ne eksik|ne kadar|kac|kaca|kacti|neler|ne var|nedir|neydi|nerede|ne zaman|hangi|kim|kime|goster|listele|soyle|oku|nasil|var mi|kaldi mi|bitti mi|mi|mu|ne almam|ne yaptim|ne yapmam|ne harcadim)\b/.test(
    s,
  ) || /\b(?:brifing|harcayabilirim|islerim|programim|bakiyem)\b/.test(s);

const rules: Rule[] = [
  greeting,
  help,
  evening,
  planning,
  budget,
  debts,
  subscriptions,
  payments,
  income,
  spending,
  goals,
  habits,
  vehicle,
  shoppingList,
  stock,
  accounts,
  agenda,
  lookup,
];
/** Soruysa kayıtlardan yanıtlar; hiçbir şeyi değiştirmez. */
export function answerQuestion(scene: Scene) {
  for (const rule of rules) {
    const plan = rule(scene);
    if (plan) return plan;
  }
  return undefined;
}
