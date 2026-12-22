import type { Item, Settings, State } from '../core/types';
import { validateItem, validateLinks } from '../core/validation';

/**
 * Üç yönlü birleştirme: `base` cihazın sunucudan son gördüğü hâl, `remote`
 * sunucunun şimdiki hâli, `local` cihazdaki değişiklikler. Yalnızca bir tarafta
 * değişen kayıt o taraftan alınır; iki tarafta da değişen kayıt alan alan
 * birleşir ve aynı alanda cihazdaki değer kazanır. Silme, karşı tarafta
 * yapılmış bir düzenlemeyi yok etmez.
 */
const same = (a: unknown, b: unknown) => stable(a) === stable(b);

function stable(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v as Record<string, unknown>).sort(([a], [b]) =>
            a < b ? -1 : 1,
          ),
        )
      : v,
  );
}

function mergeDates(base?: string[], remote?: string[], local?: string[]) {
  const before = new Set(base);
  const theirs = new Set(remote);
  const ours = new Set(local);
  return [...new Set([...(remote || []), ...(local || [])])]
    .filter((day) => !before.has(day) || (theirs.has(day) && ours.has(day)))
    .sort();
}

function mergeFields<T extends object>(base: T, remote: T, local: T): T {
  const result: Record<string, unknown> = {
    ...(remote as Record<string, unknown>),
  };
  const b = base as Record<string, unknown>;
  const l = local as Record<string, unknown>;
  for (const key of new Set([...Object.keys(b), ...Object.keys(l)])) {
    if (same(b[key], l[key])) continue;
    if (l[key] === undefined) delete result[key];
    else result[key] = l[key];
  }
  return result as T;
}

function mergeItem(base: Item, remote: Item, local: Item): Item {
  const merged = mergeFields(base, remote, local);
  for (const key of ['completedDates', 'paidDates'] as const)
    if (base[key] || remote[key] || local[key])
      merged[key] = mergeDates(base[key], remote[key], local[key]);
  if (merged.paidDates && merged.paidCount !== undefined) {
    merged.paidCount =
      (base.paidCount || 0) +
      Math.max(0, merged.paidDates.length - (base.paidDates?.length || 0));
    if (merged.installmentCount)
      merged.paidCount = Math.min(merged.paidCount, merged.installmentCount);
  }
  try {
    validateItem(merged);
    return merged;
  } catch {
    return local;
  }
}

const paymentKey = (item: Item) =>
  item.referenceId && item.notes?.startsWith('Dönem: ')
    ? `${item.referenceId}|${item.notes}`
    : undefined;

export function mergeStates(base: State, remote: State, local: State): State {
  const index = (s: State) => new Map(s.items.map((i) => [i.id, i]));
  const b = index(base);
  const r = index(remote);
  const l = index(local);
  const items: Item[] = [];
  for (const id of new Set([...r.keys(), ...l.keys()])) {
    const before = b.get(id);
    const theirs = r.get(id);
    const ours = l.get(id);
    if (theirs && ours)
      items.push(
        same(theirs, ours) || same(before, ours)
          ? theirs
          : same(before, theirs)
            ? ours
            : before
              ? mergeItem(before, theirs, ours)
              : ours,
      );
    else if (theirs) {
      if (!before || !same(before, theirs)) items.push(theirs);
    } else if (ours) {
      if (!before || !same(before, ours)) items.push(ours);
    }
  }

  // Aynı dönem iki cihazda da ödendi olarak işaretlendiyse tek hareket kalır.
  const remotePayments = new Set(
    remote.items.map(paymentKey).filter((k) => k !== undefined),
  );
  const unique = items.filter((item) => {
    const key = paymentKey(item);
    return !(key && !r.has(item.id) && remotePayments.has(key));
  });

  // Bağlı olduğu hesap/araç karşı tarafta silinmişse o kaydı geri getir.
  const present = new Set(unique.map((i) => i.id));
  for (const item of unique)
    for (const link of [item.accountId, item.toAccountId, item.vehicleId]) {
      if (!link || present.has(link)) continue;
      const lost = l.get(link) || r.get(link) || b.get(link);
      if (lost) {
        unique.push(lost);
        present.add(link);
      }
    }
  validateLinks(unique);

  const seen = new Map(remote.history.map((h) => [h.id, h]));
  for (const h of local.history) {
    const other = seen.get(h.id);
    if (!other) {
      if (!base.history.some((x) => x.id === h.id)) seen.set(h.id, h);
    } else if (h.undone && !other.undone)
      seen.set(h.id, { ...other, undone: true });
  }

  return {
    schemaVersion: 1,
    version: remote.version,
    items: unique,
    settings: mergeFields<Settings>(
      base.settings,
      remote.settings,
      local.settings,
    ),
    history: [...seen.values()]
      .sort((x, y) => y.at.localeCompare(x.at))
      .slice(0, 100),
    demo: base.demo === local.demo ? remote.demo : local.demo,
  };
}

/** Sürüm numarası dışında iki durum aynı mı? */
export function sameContent(a: State, b: State): boolean {
  if (a === b) return true;
  const pick = (s: State) => ({
    items: [...s.items].sort((x, y) => (x.id < y.id ? -1 : 1)),
    settings: s.settings,
    history: s.history,
    demo: s.demo,
  });
  return same(pick(a), pick(b));
}
