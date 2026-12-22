import type { Item, Operation, State } from './types';
import { normalize } from './date';
import { parseQuantity } from './amount';

const units: Record<string, string> = {
  adet: 'adet',
  tane: 'adet',
  kilo: 'kg',
  kg: 'kg',
  gram: 'gram',
  gr: 'gram',
  g: 'gram',
  litre: 'litre',
  lt: 'litre',
  l: 'litre',
  paket: 'paket',
  sise: 'şişe',
  kutu: 'kutu',
  poset: 'poşet',
  demet: 'demet',
  dilim: 'dilim',
  kavanoz: 'kavanoz',
  koli: 'koli',
};
const words: Record<string, number> = {
  yarim: 0.5,
  bir: 1,
  iki: 2,
  uc: 3,
  dort: 4,
  bes: 5,
  alti: 6,
  yedi: 7,
  sekiz: 8,
  dokuz: 9,
  on: 10,
};
export interface QuickProduct {
  title: string;
  quantity: number;
  unit: string;
  /** Miktar yazılmış mı, yoksa 1 adet mi varsayıldı? */
  counted: boolean;
}
const count = (word = '') =>
  /^\d+(?:[.,]\d+)?$/.test(word) ? parseQuantity(word) : words[normalize(word)];

/** Tek ürün: "2 litre süt", "süt 2 litre", "yarım kilo peynir", "ekmek x2". */
export function parseProduct(text: string): QuickProduct {
  const parts = text
    .trim()
    // "2lt süt" ve "2 x süt"; "30'lu yumurta" bir üründür, miktar değil.
    .replace(/(\d)\s*x\s+/gi, '$1 ')
    .replace(/\s+x\s*(\d)/gi, ' $1')
    .replace(/(\d)(kg|kilo|gr|gram|lt|litre|l|g)(?=\s|$)/gi, '$1 $2')
    .split(/\s+/);
  let quantity: number | undefined;
  let unit = '';
  const suffix = /^['’]?l[iıuü]$/i;
  const first = count(parts[0]);
  if (first && parts.length > 1 && !suffix.test(parts[1])) {
    quantity = first;
    parts.shift();
    const known = units[normalize(parts[0])];
    if (known && parts.length > 1) {
      unit = known;
      parts.shift();
    }
  } else if (parts.length > 1) {
    const known = units[normalize(parts.at(-1)!)];
    const at = parts.length - (known ? 2 : 1);
    const last = /^\d/.test(parts[at] || '') ? count(parts[at]) : undefined;
    if (last && at > 0) {
      quantity = last;
      unit = known || '';
      parts.length = at;
    }
  }
  const title = parts.join(' ');
  return {
    title: title.charAt(0).toLocaleUpperCase('tr-TR') + title.slice(1),
    quantity: quantity || 1,
    unit: unit || 'adet',
    counted: !!quantity,
  };
}
/** "2 litre süt, ekmek, 1,5 kg domates" → ürünler. */
export function parseQuickProducts(text: string): QuickProduct[] {
  return text
    .split(/\n|;|,(?!\d)|\s+(?:ve|ile)\s+/i)
    .map((part) => part.trim())
    .filter(Boolean)
    .map(parseProduct)
    .filter((product) => product.title)
    .slice(0, 50);
}

const groups: [string, RegExp][] = [
  [
    'Manav',
    /domates|biber|salatalik|patates|sogan|sarimsak|elma|muz|portakal|mandalina|limon|marul|maydanoz|dereotu|havuc|kabak|patlican|ispanak|meyve|sebze|uzum|cilek|karpuz|kavun|avokado|roka/,
  ],
  [
    'Süt ve kahvaltılık',
    /\bsut\b|yogurt|peynir|tereyag|yumurta|kaymak|zeytin(?!yag)|recel|\bbal\b|ayran|kefir|labne/,
  ],
  ['Fırın', /ekmek|simit|pogaca|borek|lavas|yufka/],
  [
    'Et ve balık',
    /\bet\b|kiyma|tavuk|balik|sucuk|sosis|salam|hindi|kofte|pastirma/,
  ],
  [
    'Temizlik',
    /deterjan|sabun|camasir|bulasik|temizl|cop poset|sunger|yumusatici|kagit havlu|tuvalet kagidi|pecete|domestos|cif/,
  ],
  [
    'Kişisel bakım',
    /sampuan|dis (?:macun|firca)|krem|deodorant|tiras|kolonya|islak mendil|\bped\b/,
  ],
  [
    'İçecek',
    /\bsu\b|kola|gazoz|meyve suyu|\bcay\b|kahve|soda|maden suyu|bira|sarap/,
  ],
  [
    'Temel gıda',
    /pirinc|makarna|bulgur|\bun\b|seker|\btuz\b|\byag|zeytinyag|salca|mercimek|nohut|fasulye|baharat|sirke|\bpul\b/,
  ],
  [
    'Atıştırmalık',
    /cikolata|biskuvi|cips|kuruyemis|findik|fistik|dondurma|kraker|seker(?:leme)/,
  ],
];
/** Reyon tahmini; kullanıcının kendi kategorisi varsa ona dokunulmaz. */
export function aisleOf(
  item: Pick<Item, 'title'> & { category?: string },
): string {
  const own = item.category;
  if (own && !['Diğer', 'Market', 'Alışveriş'].includes(own)) return own;
  const title = normalize(item.title);
  return groups.find(([, pattern]) => pattern.test(title))?.[0] || 'Diğer';
}

const sameTitle = (a: string, b: string) =>
  normalize(a).trim() === normalize(b).trim();

/**
 * Listede bekleyen ürünü çoğaltmaz. Miktar açıkça yazılmış ve birimi aynıysa
 * üstüne ekler; yalnızca adı yazılmışsa olduğu gibi bırakır.
 */
export function addProducts(
  state: State,
  products: (Omit<QuickProduct, 'counted'> & { counted?: boolean })[],
): Operation[] {
  const operations: Operation[] = [];
  const pending = new Map<string, Operation>();
  for (const product of products) {
    const key = normalize(product.title).trim();
    const again = pending.get(key);
    if (again?.type === 'create') {
      again.item.quantity = (again.item.quantity || 1) + product.quantity;
      continue;
    }
    const open = state.items.find(
      (i) =>
        i.kind === 'shopping' && !i.done && sameTitle(i.title, product.title),
    );
    if (open) {
      if (product.counted)
        operations.push({
          type: 'update',
          id: open.id,
          changes:
            (open.unit || 'adet') === product.unit
              ? { quantity: (open.quantity ?? 1) + product.quantity }
              : { quantity: product.quantity, unit: product.unit },
        });
      continue;
    }
    const last = state.items.findLast(
      (i) => i.kind === 'shopping' && sameTitle(i.title, product.title),
    );
    const create: Operation = {
      type: 'create',
      item: {
        kind: 'shopping',
        title: product.title,
        quantity: product.quantity,
        unit: product.unit,
        category: last?.category || aisleOf(product),
        price: last?.price,
        priority: 'normal',
        done: false,
        date: undefined,
      },
    };
    pending.set(key, create);
    operations.push(create);
  }
  return operations;
}

/** Sepete atılmış ama henüz kasada kapatılmamış ürünler. */
export const inCart = (item: Item) =>
  item.kind === 'shopping' &&
  !!item.done &&
  item.status !== 'settled' &&
  // Kapatılması unutulan eski alışverişler geçmişte görünür.
  Date.now() - Date.parse(item.completedAt || '') < 3 * 86400000;

/** Alışverişi kapat: tek gider kaydı, ürün satırları ve güncel ev stoğu. */
export function finishShopping(
  state: State,
  items: Item[],
  total: number | undefined,
  accountId?: string,
): Operation[] {
  const operations: Operation[] = [];
  if (total) {
    const lines = items
      .filter((i) => i.price)
      .map((i) => ({
        title: i.title,
        amount: Math.round((i.price || 0) * (i.quantity ?? 1)),
        category: 'Market',
        quantity: i.quantity ?? 1,
        unit: i.unit || 'adet',
      }))
      .filter((l) => l.amount > 0);
    const sum = lines.reduce((s, l) => s + l.amount, 0);
    if (lines.length && sum < total)
      lines.push({
        title: 'Diğer ürünler',
        amount: total - sum,
        category: 'Market',
        quantity: 1,
        unit: 'adet',
      });
    operations.push({
      type: 'create',
      item: {
        kind: 'expense',
        title: 'Market alışverişi',
        category: 'Market',
        amount: total,
        accountId: accountId || undefined,
        notes: items
          .map((i) => i.title)
          .join(', ')
          .slice(0, 2000),
        purchaseLines: lines.length && sum <= total ? lines : undefined,
      },
    });
  }
  for (const item of items) {
    operations.push({
      type: 'update',
      id: item.id,
      changes: { status: 'settled' },
    });
    const stock = state.items.find(
      (i) => i.kind === 'stock' && sameTitle(i.title, item.title),
    );
    if (stock)
      operations.push({
        type: 'update',
        id: stock.id,
        changes: {
          status: 'available',
          quantity:
            (stock.status === 'available' ? stock.quantity || 0 : 0) +
            (item.quantity ?? 1),
        },
      });
  }
  return operations.slice(0, 100);
}

/** Azalan ve biten stoklardan listede olmayanları ekler. */
export function missingStock(state: State): Operation[] {
  const missing = state.items.filter(
    (i) =>
      i.kind === 'stock' &&
      (i.status === 'low' || i.status === 'out' || i.quantity === 0) &&
      !state.items.some(
        (s) => s.kind === 'shopping' && !s.done && sameTitle(s.title, i.title),
      ),
  );
  return addProducts(
    state,
    missing.map((i) => ({
      title: i.title,
      quantity: 1,
      unit: i.unit || 'adet',
    })),
  );
}
