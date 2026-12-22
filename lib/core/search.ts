import { labels, type Item, type State } from './types';
import { money, normalize } from './date';

/** Bütün kelimeleri içeren kayıtlar; başlığı uyanlar ve yeniler önde. */
export function searchItems(state: State, query: string, limit = 50): Item[] {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return state.items
    .map((item) => {
      const title = normalize(item.title);
      const text = [
        title,
        normalize(
          [
            labels[item.kind],
            item.category,
            item.notes,
            item.amount ? money(item.amount) : '',
            ...(item.purchaseLines || []).map((l) => l.title),
            ...(item.subtasks || []).map((s) => s.title),
          ].join(' '),
        ),
      ].join(' ');
      if (!words.every((w) => text.includes(w))) return undefined;
      return {
        item,
        score:
          (title.startsWith(words[0]) ? 4 : 0) +
          (words.every((w) => title.includes(w)) ? 2 : 0) +
          (item.done ? 0 : 1),
      };
    })
    .filter((hit) => hit !== undefined)
    .sort(
      (a, b) =>
        b.score - a.score ||
        (b.item.date || b.item.createdAt).localeCompare(
          a.item.date || a.item.createdAt,
        ),
    )
    .slice(0, limit)
    .map((hit) => hit.item);
}
