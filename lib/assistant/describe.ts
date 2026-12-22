import { labels, type Item, type Operation, type State } from '../core/types';
import { money } from '../core/date';
import { number } from '../core/amount';
import { relativeDay } from '../core/insights';

export interface OperationLine {
  title: string;
  detail: string;
}
const measure = (item: Partial<Item>, value?: number) =>
  item.unit === 'TL'
    ? money(value)
    : `${number(value)}${item.unit ? ` ${item.unit}` : ''}`;
const repeats: Record<string, string> = {
  daily: 'her gün',
  weekly: 'her hafta',
  monthly: 'her ay',
  yearly: 'her yıl',
};

function created(item: Partial<Item> & Pick<Item, 'kind'>, state: State) {
  const account = state.items.find((i) => i.id === item.accountId)?.title;
  const parts: string[] = [];
  if (item.kind === 'debt')
    parts.push(item.status === 'payable' ? 'Borcun' : 'Alacağın');
  else if (item.kind === 'shopping') parts.push('Alışveriş listesine');
  else if (item.kind === 'stock') parts.push('Ev stoğuna');
  else parts.push(labels[item.kind]);
  if (item.amount) parts.push(money(item.amount));
  if (item.kind === 'account' && item.balance !== undefined)
    parts.push(money(item.balance));
  if (item.target) parts.push(`hedef ${measure(item, item.target)}`);
  if (item.quantity !== undefined && (item.quantity !== 1 || item.unit))
    parts.push(`${number(item.quantity)} ${item.unit || 'adet'}`);
  if (
    item.category &&
    ['expense', 'income', 'budget'].includes(item.kind) &&
    item.category !== item.title
  )
    parts.push(item.category);
  if (
    item.date &&
    !['shopping', 'stock', 'note', 'account'].includes(item.kind)
  )
    parts.push(relativeDay(item.date) + (item.time ? ` ${item.time}` : ''));
  if (item.repeat && item.repeat !== 'none') parts.push(repeats[item.repeat]);
  if (account) parts.push(account);
  return parts.join(' · ');
}
const fieldText: Partial<
  Record<keyof Item, (value: never, item: Item) => string>
> = {
  amount: (v: number) => `tutar ${money(v)}`,
  balance: (v: number) => `bakiye ${money(v)}`,
  price: (v: number) => `fiyat ${money(v)}`,
  current: (v: number, item) => `ilerleme ${measure(item, v)}`,
  target: (v: number, item) => `hedef ${measure(item, v)}`,
  quantity: (v: number, item) => `miktar ${measure(item, v)}`,
  mileage: (v: number) => `${number(v)} km`,
  date: (v: string) => relativeDay(v),
  time: (v: string) => `saat ${v}`,
  title: (v: string) => `yeni adı ${v}`,
  category: (v: string) => v,
  status: (v: string) =>
    ({
      out: 'bitti',
      low: 'azalıyor',
      available: 'evde var',
      receivable: 'alacak',
      payable: 'borç',
      settled: 'alındı',
    })[v] || v,
  done: (v: boolean) => (v ? 'tamamlandı' : 'yeniden açıldı'),
  priority: (v: string) => (v === 'high' ? 'önemli' : 'normal öncelik'),
  repeat: (v: string) => repeats[v] || 'tek sefer',
};

/** Önizlemede her işlem için bir satır. */
export function describeOperation(
  operation: Operation,
  state: State,
): OperationLine {
  if (operation.type === 'create')
    return {
      title: operation.item.title,
      detail: created(operation.item, state),
    };
  if (operation.type === 'settings') {
    const { monthlyBudget } = operation.changes;
    return {
      title: monthlyBudget !== undefined ? 'Aylık bütçe' : 'Ayarlar',
      detail:
        monthlyBudget !== undefined ? money(monthlyBudget) : 'güncellenecek',
    };
  }
  const item = state.items.find((i) => i.id === operation.id);
  if (!item) return { title: 'Kayıt', detail: 'bulunamadı' };
  const label = labels[item.kind];
  switch (operation.type) {
    case 'delete':
      return { title: item.title, detail: `${label} silinecek` };
    case 'complete':
      return {
        title: item.title,
        detail: item.done ? 'yeniden açılacak' : 'tamamlanacak',
      };
    case 'pay':
      return {
        title: item.title,
        detail: `${money(item.amount)} ${item.status === 'receivable' ? 'tahsil edildi' : 'ödendi'} olarak işlenecek`,
      };
    case 'contribute':
      return {
        title: item.title,
        detail: `${measure(item, operation.amount)} eklenecek`,
      };
    case 'update': {
      const parts = Object.entries(operation.changes).flatMap(
        ([key, value]) => {
          const write = fieldText[key as keyof Item] as
            | ((value: unknown, item: Item) => string)
            | undefined;
          return write && value !== null && value !== undefined
            ? [write(value, item)]
            : [];
        },
      );
      return {
        title: item.title,
        detail: parts.length ? parts.join(' · ') : `${label} güncellenecek`,
      };
    }
  }
}

/**
 * Önizleme satırları. Alışveriş ve stok işlemleri ürün ürün değil, tek
 * satırda toplanır: "Listeden alındı: Süt, Ekmek".
 */
export function previewLines(
  operations: Operation[],
  state: State,
): OperationLine[] {
  const lines: OperationLine[] = [];
  const groups = new Map<string, string[]>();
  for (const operation of operations) {
    const item =
      operation.type === 'create'
        ? operation.item
        : operation.type === 'settings'
          ? undefined
          : state.items.find((i) => i.id === operation.id);
    const bought =
      item?.kind === 'shopping' &&
      (operation.type === 'complete' ||
        (operation.type === 'create' && operation.item.done));
    const group = bought
      ? 'Alındı işaretlenecek'
      : item?.kind === 'shopping' && operation.type === 'create'
        ? 'Alışveriş listesine eklenecek'
        : item?.kind === 'stock' && operation.type !== 'delete'
          ? (operation.type === 'create' && operation.item.status === 'out') ||
            (operation.type === 'update' && operation.changes.status === 'out')
            ? 'Evde bitti işaretlenecek'
            : 'Ev stoğunda güncellenecek'
          : '';
    if (!group || !item) {
      lines.push(describeOperation(operation, state));
      continue;
    }
    const names = groups.get(group);
    const quantity =
      operation.type === 'create' &&
      operation.item.quantity &&
      (operation.item.quantity !== 1 || operation.item.unit !== 'adet')
        ? `${number(operation.item.quantity)} ${operation.item.unit || 'adet'} `
        : '';
    const name =
      item.kind === 'shopping' && quantity
        ? `${quantity}${item.title.toLocaleLowerCase('tr-TR')}`
        : item.title;
    if (names) names.push(name);
    else {
      groups.set(group, [name]);
      lines.push({ title: group, detail: group });
    }
  }
  return lines.map((line) => {
    const names = groups.get(line.title);
    return names ? { title: names.join(', '), detail: line.title } : line;
  });
}

const past: [RegExp, string][] = [
  [/edilecek/g, 'edildi'],
  [/eklenecek/g, 'eklendi'],
  [/güncellenecek/g, 'güncellendi'],
  [/işaretlenecek/g, 'işaretlendi'],
  [/silinecek/g, 'silindi'],
  [/tamamlanacak/g, 'tamamlandı'],
  [/taşınacak/g, 'taşındı'],
  [/oluşturulacak/g, 'oluşturuldu'],
];
/** "…kaydedilecek." önerisi uygulandıktan sonra "…kaydedildi." olur. */
export const doneText = (reply: string) =>
  past.reduce((text, [from, to]) => text.replace(from, to), reply);
/** Geçmişte görünecek tek satırlık özet. */
export function summaryOf(operations: Operation[], state: State, reply = '') {
  if (operations.length === 1 && reply && !reply.includes('\n'))
    return doneText(reply).replace(/\.$/, '');
  const names = [
    ...new Set(operations.map((o) => describeOperation(o, state).title)),
  ];
  return `${names.slice(0, 4).join(', ')}${names.length > 4 ? ` ve ${names.length - 4} kayıt daha` : ''}`;
}

type Create = Extract<Operation, { type: 'create' }>;
export function purchaseOperation(
  operations: Operation[] = [],
): Create | undefined {
  return operations.find(
    (o): o is Create =>
      o.type === 'create' &&
      o.item.kind === 'expense' &&
      Array.isArray(o.item.purchaseLines),
  );
}
/** Taslaktaki bir ürünün tutarını değiştirir; eski liste değişmeden kalır. */
export function correctPurchase(
  operations: Operation[],
  index: number,
  amount: number,
): Operation[] {
  const expense = purchaseOperation(operations);
  const line = expense?.item.purchaseLines?.[index];
  if (!expense || !line) return operations;
  return operations.map((operation) => {
    if (operation === expense)
      return {
        ...expense,
        item: {
          ...expense.item,
          purchaseLines: expense.item.purchaseLines!.map((l, n) =>
            n === index ? { ...l, amount } : l,
          ),
        },
      };
    if (
      operation.type === 'create' &&
      operation.item.kind === 'shopping' &&
      operation.item.title.toLocaleLowerCase('tr-TR') ===
        line.title.toLocaleLowerCase('tr-TR')
    )
      return { ...operation, item: { ...operation.item, price: amount } };
    return operation;
  });
}
export const linesTotal = (operation?: Create) =>
  (operation?.item.purchaseLines || []).reduce((sum, l) => sum + l.amount, 0);
