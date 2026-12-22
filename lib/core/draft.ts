import {
  labels,
  type Item,
  type ItemChanges,
  type Kind,
  type Operation,
  type PurchaseLine,
} from './types';
import {
  amountToInput,
  number,
  parseAmountInput,
  parseQuantity,
} from './amount';
import { money, today } from './date';

export interface DraftLine {
  id: string;
  title: string;
  amount: string;
  source?: PurchaseLine;
}
/** Kayıt formunun ham hâli: sayılar yazıldığı gibi metin olarak durur. */
export interface Draft {
  kind: Kind;
  title: string;
  amount: string;
  balance: string;
  negative: boolean;
  price: string;
  target: string;
  current: string;
  quantity: string;
  mileage: string;
  installmentCount: string;
  category: string;
  date: string;
  endDate: string;
  time: string;
  accountId: string;
  toAccountId: string;
  vehicleId: string;
  repeat: string;
  reminder: string;
  priority: string;
  status: string;
  unit: string;
  url: string;
  notes: string;
  subtasks: { id: string; title: string; done: boolean }[];
  lines: DraftLine[];
}

type Field = keyof Item;
const common: Field[] = ['notes', 'category'];
/** Her türün formda düzenlenen alanları. */
export const kindFields: Record<Kind, Field[]> = {
  expense: [
    ...common,
    'amount',
    'date',
    'accountId',
    'vehicleId',
    'purchaseLines',
  ],
  income: [...common, 'amount', 'date', 'accountId'],
  transfer: ['notes', 'amount', 'date', 'accountId', 'toAccountId'],
  account: [...common, 'balance'],
  budget: ['category', 'amount'],
  task: [
    ...common,
    'date',
    'time',
    'priority',
    'repeat',
    'reminder',
    'subtasks',
    'vehicleId',
  ],
  event: [
    ...common,
    'date',
    'time',
    'priority',
    'repeat',
    'reminder',
    'subtasks',
    'vehicleId',
  ],
  shopping: [...common, 'quantity', 'unit', 'price', 'priority'],
  stock: [...common, 'quantity', 'unit', 'status'],
  bill: [
    ...common,
    'amount',
    'date',
    'repeat',
    'reminder',
    'installmentCount',
    'accountId',
    'vehicleId',
  ],
  subscription: [
    ...common,
    'amount',
    'date',
    'repeat',
    'reminder',
    'accountId',
  ],
  debt: ['notes', 'amount', 'date', 'status', 'accountId'],
  goal: [...common, 'date', 'target', 'current', 'unit'],
  habit: ['notes', 'target', 'unit'],
  inventory: [...common, 'amount', 'date', 'endDate', 'url'],
  vehicle: [...common, 'date', 'mileage'],
  note: [...common],
};
const defaultCategory: Partial<Record<Kind, string>> = {
  income: 'Maaş',
  account: 'Banka',
  stock: 'Mutfak',
  bill: 'Faturalar',
  subscription: 'Abonelik',
  inventory: 'Elektronik',
  expense: 'Market',
  budget: 'Market',
};

export function createDraft(
  kind: Kind,
  source: Partial<Item> = {},
  editing = false,
): Draft {
  const base: Partial<Item> = editing
    ? {}
    : {
        date: ['goal', 'vehicle'].includes(kind) ? undefined : today(),
        quantity: ['shopping', 'stock'].includes(kind) ? 1 : undefined,
        unit: ['shopping', 'stock'].includes(kind)
          ? 'adet'
          : kind === 'goal'
            ? 'TL'
            : undefined,
        repeat: kind === 'subscription' ? 'monthly' : 'none',
        reminder: ['bill', 'subscription'].includes(kind) ? 1440 : 15,
        priority: 'normal',
        category: defaultCategory[kind] || 'Diğer',
        status:
          kind === 'stock'
            ? 'available'
            : kind === 'debt'
              ? 'receivable'
              : undefined,
      };
  const item = { ...base, ...source };
  const text = (value?: string | number | null) => String(value ?? '');
  const measured = (value?: number) =>
    item.unit === 'TL'
      ? amountToInput(value)
      : value === undefined
        ? ''
        : number(value);
  const draft: Draft = {
    kind,
    title: text(item.title),
    amount: amountToInput(item.amount),
    balance: amountToInput(item.balance),
    negative: (item.balance || 0) < 0,
    price: amountToInput(item.price),
    target: measured(item.target),
    current: measured(item.current),
    quantity: item.quantity === undefined ? '' : number(item.quantity),
    mileage: item.mileage === undefined ? '' : number(item.mileage),
    installmentCount: text(item.installmentCount),
    category: text(item.category),
    date: text(item.date),
    endDate: text(item.endDate),
    time: text(item.time),
    accountId: text(item.accountId),
    toAccountId: text(item.toAccountId),
    vehicleId: text(item.vehicleId),
    repeat: text(item.repeat) || 'none',
    reminder: text(item.reminder),
    priority: text(item.priority) || 'normal',
    status: text(item.status),
    unit: text(item.unit),
    url: text(item.url),
    notes: text(item.notes),
    subtasks: (item.subtasks || []).map((s) => ({ ...s })),
    lines: (item.purchaseLines || []).map((line, n) => ({
      id: line.id || `satir-${n}`,
      title: line.title,
      amount: amountToInput(line.amount),
      source: line,
    })),
  };
  // Kendiliğinden verilmiş ad, kategori veya not değişince yenilensin.
  if (editing && draft.title === defaultTitle(draft)) draft.title = '';
  return draft;
}

const required = (value: number | undefined, message: string) => {
  if (!value) throw new Error(message);
  return value;
};
function readValue(draft: Draft, field: Field): unknown {
  const money = (text: string) => parseAmountInput(text);
  const count = (text: string, label: string) => {
    if (!text.trim()) return undefined;
    const value = parseQuantity(text);
    if (value === undefined) throw new Error(`${label} alanını kontrol et.`);
    return value;
  };
  switch (field) {
    case 'amount':
      return draft.kind === 'inventory'
        ? money(draft.amount)
        : required(money(draft.amount), 'Tutarı yaz.');
    case 'balance': {
      const value = money(draft.balance) || 0;
      return draft.negative ? -value : value;
    }
    case 'price':
      return money(draft.price) || undefined;
    case 'target':
    case 'current': {
      if (draft.kind === 'habit') return count(draft.target, 'Hedef');
      const value =
        draft.unit === 'TL'
          ? money(draft[field])
          : count(draft[field], field === 'target' ? 'Hedef' : 'İlerleme');
      if (value !== undefined && !Number.isInteger(value))
        throw new Error('Hedef ve ilerleme tam sayı olmalı.');
      return field === 'target'
        ? required(value, 'Hedeflediğin miktarı yaz.')
        : value;
    }
    case 'quantity':
      return count(draft.quantity, 'Miktar') ?? 1;
    case 'mileage':
      return count(draft.mileage, 'Kilometre') ?? 0;
    case 'installmentCount':
      return count(draft.installmentCount, 'Taksit sayısı') || undefined;
    case 'reminder':
      return draft.reminder === '' ? undefined : Number(draft.reminder);
    case 'subtasks': {
      const list = draft.subtasks
        .map((s) => ({ ...s, title: s.title.trim() }))
        .filter((s) => s.title);
      return list.length ? list : undefined;
    }
    case 'purchaseLines': {
      const list = draft.lines
        .filter((l) => l.title.trim() || l.amount)
        .map((l) => ({
          ...l.source,
          title: l.title.trim() || 'Ürün',
          amount: required(
            money(l.amount),
            `${l.title.trim() || 'Ürün'} için tutar yaz.`,
          ),
        }));
      const total = list.reduce((sum, l) => sum + l.amount, 0);
      if (total > (parseAmountInput(draft.amount) || 0))
        throw new Error('Ürünlerin toplamı gider tutarını aşıyor.');
      return list.length ? list : undefined;
    }
    case 'unit':
      return draft.unit.trim() || undefined;
    case 'repeat':
      return draft.repeat === 'none' ? 'none' : draft.repeat;
    default: {
      const value = draft[field as keyof Draft];
      return typeof value === 'string' && value.trim()
        ? value.trim()
        : undefined;
    }
  }
}

function defaultTitle(draft: Draft): string {
  if (['expense', 'income', 'budget'].includes(draft.kind))
    return draft.category || labels[draft.kind];
  if (draft.kind === 'transfer') return 'Transfer';
  if (draft.kind === 'note')
    return draft.notes.trim().split('\n')[0].slice(0, 60);
  return '';
}

/** Formu doğrulanabilir işleme çevirir; değişiklik yoksa `null` döner. */
export function draftOperation(draft: Draft, initial?: Item): Operation | null {
  const title = draft.title.trim() || defaultTitle(draft);
  if (!title)
    throw new Error(draft.kind === 'debt' ? 'Kişinin adını yaz.' : 'Ad yaz.');
  if (
    ['bill', 'subscription', 'debt', 'expense', 'income', 'transfer'].includes(
      draft.kind,
    ) &&
    !draft.date
  )
    throw new Error('Tarih seç.');
  if (draft.kind === 'transfer') {
    if (!draft.accountId || !draft.toAccountId)
      throw new Error('Paranın çıktığı ve girdiği hesabı seç.');
    if (draft.accountId === draft.toAccountId)
      throw new Error('İki farklı hesap seç.');
  }
  if (
    ['task', 'event'].includes(draft.kind) &&
    !draft.date &&
    (draft.repeat !== 'none' || draft.time)
  )
    throw new Error('Saat veya tekrar için bir gün seç.');
  const values: Record<string, unknown> = { title };
  for (const field of kindFields[draft.kind])
    values[field] = readValue(draft, field);
  if (draft.kind === 'subscription' && values.repeat === 'none')
    values.repeat = 'monthly';
  if (draft.kind === 'budget') values.date = initial?.date || today();
  if (draft.kind === 'debt' && !values.status) values.status = 'receivable';
  if (draft.kind === 'habit') values.unit = values.target ? 'gün' : undefined;
  if (!initial)
    return {
      type: 'create',
      item: {
        kind: draft.kind,
        date: undefined,
        done: ['task', 'event', 'shopping'].includes(draft.kind)
          ? false
          : undefined,
        ...values,
      } as Extract<Operation, { type: 'create' }>['item'],
    };
  const changes: Record<string, unknown> = {};
  for (const [field, value] of Object.entries(values)) {
    const before = initial[field as Field];
    if (JSON.stringify(before) === JSON.stringify(value)) continue;
    if (field === 'repeat' && value === 'none' && before === undefined)
      continue;
    changes[field] = value === undefined ? null : value;
  }
  // Tekrarın ay günü yeni tarihe göre yeniden hesaplanmalı.
  if (changes.date && initial.anchorDay !== undefined)
    changes.anchorDay = Number(draft.date.slice(-2));
  return Object.keys(changes).length
    ? { type: 'update', id: initial.id, changes: changes as ItemChanges }
    : null;
}

export function draftSummary(draft: Draft, initial?: Item): string {
  const title = draft.title.trim() || defaultTitle(draft);
  const amount = parseAmountInput(draft.amount);
  return initial
    ? `${title} düzenlendi`
    : `${labels[draft.kind]} eklendi: ${title}${amount ? `, ${money(amount)}` : ''}`;
}
