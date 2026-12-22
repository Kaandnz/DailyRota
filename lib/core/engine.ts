import {
  type State,
  type Item,
  type Operation,
  type Activity,
  emptyState,
} from './types';
import { today, nextDate } from './date';
import { validateItem, validateLinks, validateSettings } from './validation';
export function needsConfirmation(ops: Operation[], state?: State): boolean {
  return (
    ops.length > 1 ||
    ops.some(
      (o) =>
        o.type === 'delete' ||
        o.type === 'pay' ||
        o.type === 'contribute' ||
        (o.type === 'create' &&
          (o.item.kind === 'transfer' || (o.item.amount ?? 0) >= 500000)) ||
        (o.type === 'update' &&
          ([
            'amount',
            'balance',
            'current',
            'accountId',
            'toAccountId',
            'target',
            'referenceId',
            'paidDates',
            'paidCount',
          ].some((k) => k in o.changes) ||
            ('date' in o.changes &&
              !!state?.items.some(
                (i) =>
                  i.id === o.id &&
                  ['expense', 'income', 'transfer'].includes(i.kind),
              )))),
    )
  );
}
export function applyOperations(
  input: State,
  ops: Operation[],
  source: 'manual' | 'assistant' = 'manual',
  summary = 'Kayıt güncellendi',
  now = new Date(),
): State {
  if (!Array.isArray(ops) || ops.length < 1 || ops.length > 100)
    throw new Error('Bir seferde 1–100 işlem yapılabilir.');
  const state = structuredClone(input);
  const day = today(now);
  const stamp = now.toISOString();
  const find = (id: string) => {
    const x = state.items.find((i) => i.id === id);
    if (!x) throw new Error('Kayıt bulunamadı. Listeyi yenileyip tekrar dene.');
    return x;
  };
  const add = (data: Partial<Item> & Pick<Item, 'kind' | 'title'>) => {
    const item = {
      date: day,
      ...data,
      id: crypto.randomUUID(),
      createdAt: stamp,
    };
    validateItem(item);
    state.items.push(item);
    return item;
  };
  for (const op of ops) {
    if (!op || typeof op !== 'object') throw new Error('İşlem geçersiz.');
    switch (op.type) {
      case 'create': {
        if (!op.item || typeof op.item !== 'object')
          throw new Error('Kayıt eksik.');
        add(op.item);
        break;
      }
      case 'update': {
        const item = find(op.id);
        if (
          !op.changes ||
          [
            'id',
            'kind',
            'createdAt',
            '__proto__',
            'constructor',
            'prototype',
          ].some((k) => Object.prototype.hasOwnProperty.call(op.changes, k))
        )
          throw new Error('Bu alan değiştirilemez.');
        for (const [key, value] of Object.entries(op.changes)) {
          if (value === null || value === undefined) {
            delete (item as unknown as Record<string, unknown>)[key];
          } else (item as unknown as Record<string, unknown>)[key] = value;
        }
        validateItem(item);
        break;
      }
      case 'delete': {
        const item = find(op.id);
        if (
          state.items.some(
            (i) =>
              i.accountId === item.id ||
              i.toAccountId === item.id ||
              i.vehicleId === item.id ||
              i.referenceId === item.id,
          )
        )
          throw new Error(
            'Bu kayda bağlı işlemler var. Önce bağlı kayıtları düzenle veya sil.',
          );
        if (item.referenceId && ['expense', 'income'].includes(item.kind))
          throw new Error(
            'Bu hareket bir ödeme kaydına bağlı. Ödeme işlemini geçmişten geri alabilirsin.',
          );
        state.items = state.items.filter((i) => i.id !== op.id);
        break;
      }
      case 'settings': {
        const defaults = emptyState().settings;
        const keys = Object.keys(op.changes);
        if (
          keys.some(
            (k) =>
              !(k in defaults) ||
              ['__proto__', 'constructor', 'prototype'].includes(k),
          )
        )
          throw new Error('Bilinmeyen ayar.');
        state.settings = { ...state.settings, ...op.changes };
        if (Array.isArray(state.settings.customApiChain)) {
          state.settings.customApiChain = state.settings.customApiChain.map(
            (entry) => ({
              ...entry,
              apiKey: '',
            }),
          );
        }
        validateSettings(state.settings);
        break;
      }
      case 'complete': {
        const item = find(op.id);
        if (item.kind === 'habit') {
          item.completedDates = item.completedDates || [];
          item.completedDates = item.completedDates.includes(day)
            ? item.completedDates.filter((d) => d !== day)
            : [...item.completedDates, day];
          break;
        }
        if (!['task', 'event', 'shopping', 'stock'].includes(item.kind))
          throw new Error('Bu kayıt görev gibi tamamlanamaz.');
        if (item.kind === 'stock') {
          item.quantity = Math.max(1, item.quantity || 1);
          item.status = 'available';
          break;
        }
        if (item.done) {
          if (
            state.items.some(
              (i) =>
                i.referenceId === item.id && ['task', 'event'].includes(i.kind),
            )
          )
            throw new Error(
              'Bu tekrardan sonraki görev oluşturuldu. Tekrarı çoğaltmadan düzeltmek için tamamlama işlemini geri al.',
            );
          item.done = false;
          delete item.completedAt;
          break;
        }
        item.done = true;
        item.completedAt = stamp;
        if (
          item.repeat &&
          item.repeat !== 'none' &&
          ['task', 'event'].includes(item.kind)
        ) {
          if (!item.date) throw new Error('Tekrarlayan görevin tarihi olmalı.');
          const following = nextDate(
            item.date,
            item.repeat,
            item.anchorDay ?? Number(item.date.slice(-2)),
          );
          add({
            ...item,
            date: following,
            referenceId: item.id,
            done: false,
            completedAt: undefined,
            anchorDay: item.anchorDay ?? Number(item.date.slice(-2)),
            subtasks: item.subtasks?.map((s) => ({ ...s, done: false })),
          });
        }
        break;
      }
      case 'pay': {
        const item = find(op.id);
        if (!['bill', 'subscription', 'debt'].includes(item.kind))
          throw new Error('Bu kayıtta ödeme işlemi yok.');
        if (item.done) throw new Error('Bu ödeme zaten tamamlandı.');
        if (!item.amount || !item.date)
          throw new Error('Ödeme tutarı ve tarihi gerekli.');
        const due = item.date;
        if (
          item.paidDates?.includes(due) ||
          state.items.some(
            (i) => i.referenceId === item.id && i.notes === `Dönem: ${due}`,
          )
        )
          throw new Error('Bu dönem zaten ödendi.');
        add({
          kind:
            item.kind === 'debt' && item.status === 'receivable'
              ? 'income'
              : 'expense',
          title:
            item.kind === 'debt'
              ? `${item.title} · ${item.status === 'receivable' ? 'tahsilat' : 'borç ödemesi'}`
              : item.title,
          amount: item.amount,
          category:
            item.category ||
            (item.kind === 'subscription'
              ? 'Abonelik'
              : item.kind === 'debt'
                ? 'Diğer'
                : 'Faturalar'),
          date: day,
          accountId: op.accountId || item.accountId,
          referenceId: item.id,
          notes: `Dönem: ${due}`,
        });
        item.paidDates = [...(item.paidDates || []), due];
        item.paidCount = (item.paidCount || 0) + 1;
        if (
          item.kind === 'subscription' ||
          (item.repeat &&
            item.repeat !== 'none' &&
            (!item.installmentCount || item.paidCount < item.installmentCount))
        ) {
          item.anchorDay = item.anchorDay ?? Number(due.slice(-2));
          item.date = nextDate(due, item.repeat || 'monthly', item.anchorDay);
        } else {
          item.done = true;
          item.completedAt = stamp;
        }
        break;
      }
      case 'contribute': {
        const item = find(op.id);
        if (
          item.kind !== 'goal' ||
          !Number.isSafeInteger(op.amount) ||
          op.amount <= 0
        )
          throw new Error('Hedefe pozitif bir ilerleme ekle.');
        item.current = (item.current || 0) + op.amount;
        validateItem(item);
        break;
      }
      default:
        throw new Error('Desteklenmeyen işlem.');
    }
  }
  if (state.items.length > 3000)
    throw new Error(
      'Kayıt sınırına ulaştın. Yedek alıp eski kayıtları azaltabilirsin.',
    );
  validateLinks(state.items);
  const patches: Activity['patches'] = [];
  const allIds = new Set([
    ...input.items.map((i) => i.id),
    ...state.items.map((i) => i.id),
  ]);
  for (const id of allIds) {
    const before = input.items.find((i) => i.id === id) || null;
    const after = state.items.find((i) => i.id === id) || null;
    if (JSON.stringify(before) !== JSON.stringify(after))
      patches.push({ id, before });
  }
  const settingsChanged =
    JSON.stringify(input.settings) !== JSON.stringify(state.settings);
  if (patches.length || settingsChanged) {
    state.history.unshift({
      id: crypto.randomUUID(),
      at: stamp,
      source,
      summary: summary.slice(0, 400),
      patches,
      ...(settingsChanged ? { settingsBefore: input.settings } : {}),
    });
    state.history = state.history.slice(0, 100);
  }
  state.version = input.version + 1;
  return state;
}
export function undo(input: State, id?: string): State {
  const state = structuredClone(input);
  const h = state.history.find((i) => !i.undone);
  if (!h) throw new Error('Geri alınacak işlem yok.');
  if (id && h.id !== id)
    throw new Error(
      state.history.some((i) => i.id === id && i.undone)
        ? 'Bu işlem zaten geri alındı.'
        : 'Bu işlemden sonra başka bir değişiklik oldu. Profildeki geçmişten sırayla geri alabilirsin.',
    );
  for (const p of h.patches) {
    state.items = state.items.filter((i) => i.id !== p.id);
    if (p.before) state.items.push(p.before);
  }
  if (h.settingsBefore) state.settings = h.settingsBefore;
  h.undone = true;
  state.version++;
  validateLinks(state.items);
  return state;
}
export function accountBalance(state: State, id: string): number {
  const opening = state.items.find((i) => i.id === id)?.balance || 0;
  return state.items.reduce(
    (sum, i) =>
      sum +
      (i.accountId === id
        ? i.kind === 'income'
          ? i.amount || 0
          : ['expense', 'transfer'].includes(i.kind)
            ? -(i.amount || 0)
            : 0
        : 0) +
      (i.toAccountId === id && i.kind === 'transfer' ? i.amount || 0 : 0),
    opening,
  );
}
