import type { Context, Item } from '../core/types';
import { normalize } from '../core/date';

const split = (text: string) =>
  normalize(text)
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
const ignored = new Set(['icin', 'ile', 've', 'bir', 'gunu', 'olan']);

/** Kayıttaki kelime, ek almış veya yumuşamış hâliyle söylenmiş olabilir. */
export function sameWord(word: string, said: string): boolean {
  if (word === said) return true;
  if (word.length <= 3)
    return said.startsWith(word) && said.length - word.length <= 2;
  let common = 0;
  while (common < word.length && word[common] === said[common]) common++;
  return common >= Math.max(4, word.length - 2) && said.length - common <= 6;
}

export interface Match {
  item?: Item;
  /** Birden fazla kayıt aynı ölçüde uyuyorsa hepsi. */
  candidates: Item[];
}
/** Komutta adı geçen kaydı bulur; kararsız kalırsa kayıt döndürmez. */
export function findItem(text: string, items: Item[], context: Context): Match {
  const said = split(text);
  if (
    context.lastId &&
    said.some((w) => ['onu', 'ona', 'bunu', 'buna', 'sunu'].includes(w))
  ) {
    const item = items.find((i) => i.id === context.lastId);
    return { item, candidates: item ? [item] : [] };
  }
  const scored = items
    .map((item) => {
      const words = split(item.title).filter(
        (w) => !ignored.has(w) && w.length > 1,
      );
      const hits = words.filter((w) => said.some((s) => sameWord(w, s))).length;
      return { item, hits, ratio: words.length ? hits / words.length : 0 };
    })
    .filter((x) => x.hits && (x.ratio >= 0.5 || x.hits > 1))
    .sort((a, b) => b.hits - a.hits || b.ratio - a.ratio);
  if (!scored.length) return { candidates: [] };
  const best = scored.filter((x) => x.hits === scored[0].hits);
  // "Rapor" hem "Rapor" hem "Rapor sunumu" kaydına uyarsa tam uyan seçilir.
  const exact = best.filter((x) => x.ratio === 1);
  const top = exact.length ? exact : best;
  const titles = new Set(top.map((x) => normalize(x.item.title)));
  if (titles.size > 1) return { candidates: top.map((x) => x.item) };
  const [first] = top
    .map((x) => x.item)
    .sort((a, b) => (a.date || '9').localeCompare(b.date || '9'));
  return { item: first, candidates: [first] };
}
/** Adı geçen bütün kayıtlar: "süt ve ekmeği aldım". */
export function findAll(text: string, items: Item[]): Item[] {
  const said = split(text);
  return items.filter((item) => {
    const words = split(item.title).filter((w) => !ignored.has(w));
    return (
      words.length > 0 && words.every((w) => said.some((s) => sameWord(w, s)))
    );
  });
}
export const whichOne = (candidates: Item[]) =>
  `Hangisi: ${candidates
    .slice(0, 4)
    .map((i) => i.title)
    .join(', ')}? Adını biraz daha açık söyle.`;
