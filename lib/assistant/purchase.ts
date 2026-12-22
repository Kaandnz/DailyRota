import type {
  Context,
  DraftDetails,
  Operation,
  Plan,
  State,
} from '../core/types';
import { money, normalize, parseAmount } from '../core/date';
import { spendingCategory } from '../core/categorize';
import { parseProduct } from '../core/shopping';

const category = (text: string) => spendingCategory(text) || 'Diğer';
const productName = (text: string) =>
  parseProduct(text.replace(/^(?:marketten|markete|market)\s+/i, '')).title;

const skipped =
  /^(?:alisveris|harcama|market|bugun|dun|yarin|aldi[mk]|yapti[mk]|ettim|harcadi[mk]|alindi|odendi|tl|lira|ve|icin|kadar|tutarinda|dolar|euro)\b/;

/** Toplamı ve ürün tutarları söylenen alışveriş: tek gider, çok satır. */
export function parsePurchaseFlow(
  text: string,
  s: string,
  state: State,
  context: Context,
  base: string,
  date?: string,
): Plan | undefined {
  if (!/(?:alisveris|harca|aldim|market)/.test(s)) return undefined;
  if (
    /(?:ne kadar|kadar para|en cok|gereksiz|karsilastir|gecen ay|harcamalarim|butce|kac|borc|borç|yakit|yakıt|benzin|mazot|kilometre|km|fatura|maas|maaş|transfer|havale|eft|kira|abone|aidat)/i.test(
      text,
    )
  )
    return undefined;

  // "80 TL deterjan 50 si peynir": paradan sonraki çıplak sayılar da liradır.
  text = text.replace(
    /(\d[\d.,]*)\s*['’]?(?:s[ıi]|[ıiuü])\s+(?=[a-zçğıöşü])/gi,
    '$1 TL ',
  );
  let statedTotal: number | undefined;
  const totalMatch = text.match(
    /(?:bugün\s+)?([\d.,]+)\s*(?:TL|lira|₺)\s*(?:'lik|lik|lık|lük|luk)?\s*(?:alışveriş|harcama|market\s+harcaması)/i,
  );
  if (totalMatch) {
    statedTotal = parseAmount(`${totalMatch[1]} TL`);
  }

  const lines: {
    title: string;
    amount: number;
    quantity?: number;
    unit?: string;
    category: string;
  }[] = [];

  // Toplamın kendisi ürün satırı sanılmasın.
  const rest = totalMatch ? text.replace(totalMatch[0], ' ') : text;
  const letters = '[a-zçğıöşü][a-zçğıöşü0-9]*';
  const count =
    '(?:(\\d+(?:[.,]\\d+)?)\\s*(adet|paket|kilo|kg|litre|tane)?\\s+)?';
  const push = (amount: string, title: string, quantity = '', unit = '') => {
    const name = title
      .replace(
        /^(?:bugün|dün|marketten|marketten|markete|ve|bir|aldım)\s+/i,
        '',
      )
      .replace(/\s+(?:aldım|aldık|yaptım|ettim|harcadım|alındı)$/i, '')
      .trim();
    const value = parseAmount(`${amount} TL`);
    if (!value || name.length < 2 || skipped.test(normalize(name))) return;
    lines.push({
      title: productName(name),
      amount: value,
      quantity: quantity ? Number(quantity.replace(',', '.')) : undefined,
      unit: unit || undefined,
      category: category(name),
    });
  };
  // "100 TL elma", "199 TL çöp poşeti"
  for (const m of rest.matchAll(
    new RegExp(
      `([\\d.,]+)\\s*(?:TL|lira|₺)\\s+${count}(${letters}(?:\\s+${letters})?)`,
      'gi',
    ),
  ))
    push(m[1], m[4], m[2], m[3]);
  // "elma 100 TL, sünger 199 TL"; "Migros'tan 800 TL" ürün değildir.
  if (!lines.length)
    for (const m of rest.matchAll(
      new RegExp(
        `${count}(?<!['’a-zçğıöşü])(${letters}(?:\\s+${letters})?)\\s+([\\d.,]+)\\s*(?:TL|lira|₺)`,
        'gi',
      ),
    ))
      if (!/[dt][ae]n$/i.test(normalize(m[3]))) push(m[4], m[3], m[1], m[2]);

  if (lines.length === 0) return undefined;
  if (statedTotal === undefined && lines.length < 2) return undefined;

  const linesTotal = lines.reduce((sum, l) => sum + l.amount, 0);
  const totalAmount = statedTotal !== undefined ? statedTotal : linesTotal;

  if (linesTotal > totalAmount) {
    return {
      reply: `Ürün tutarları toplamı (${money(linesTotal)}), belirtilen harcama toplamını (${money(totalAmount)}) aşıyor. Lütfen tutarları kontrol edip açıkla.`,
      operations: [],
      context,
      recognized: false,
      draftDetails: {
        kind: 'purchase',
        status: 'needs_clarification',
        totalAmount,
        lines,
        unallocatedAmount: 0,
        unallocatedCategory: 'Diğer',
      },
    };
  }

  // Check multiple matching stocks for ambiguity
  for (const line of lines) {
    const stockMatches = state.items.filter(
      (i) =>
        i.kind === 'stock' &&
        normalize(i.title).includes(normalize(line.title)),
    );
    if (stockMatches.length > 1) {
      return {
        reply: `Birden fazla "${line.title}" stok kaydı bulundu (${stockMatches.map((x) => x.title).join(', ')}). Hangisini güncellemek istediğini açıkça belirt.`,
        operations: [],
        context,
        recognized: false,
        draftDetails: {
          kind: 'purchase',
          status: 'needs_clarification',
          totalAmount,
          lines,
          unallocatedAmount: totalAmount - linesTotal,
          unallocatedCategory: 'Diğer',
        },
      };
    }
  }

  const unallocated = totalAmount - linesTotal;
  const stamp = new Date().toISOString();
  const ops: Operation[] = [];

  // 1. Single expense with purchase lines
  ops.push({
    type: 'create',
    item: {
      kind: 'expense',
      title: 'Alışveriş',
      amount: totalAmount,
      category: 'Market',
      date: date || base,
      purchaseLines: lines.map((l) => ({
        title: l.title,
        amount: l.amount,
        category: l.category,
        quantity: l.quantity,
        unit: l.unit,
      })),
    },
  });

  const shoppingSummary: {
    title: string;
    action: 'complete' | 'create';
    matchedId?: string;
  }[] = [];
  const stockSummary: {
    title: string;
    action: 'update' | 'create';
    quantity?: number;
    note?: string;
    matchedId?: string;
  }[] = [];

  // 2. Shopping list items
  for (const line of lines) {
    const match = state.items.find(
      (i) =>
        i.kind === 'shopping' &&
        !i.done &&
        normalize(i.title) === normalize(line.title),
    );
    if (match) {
      ops.push({ type: 'complete', id: match.id });
      shoppingSummary.push({
        title: line.title,
        action: 'complete',
        matchedId: match.id,
      });
    } else {
      ops.push({
        type: 'create',
        item: {
          kind: 'shopping',
          title: line.title,
          category: line.category,
          quantity: line.quantity || 1,
          unit: line.unit || 'adet',
          price: line.amount,
          done: true,
          completedAt: stamp,
        },
      });
      shoppingSummary.push({ title: line.title, action: 'create' });
    }
  }

  // 3. Stock items
  for (const line of lines) {
    const match = state.items.find(
      (i) => i.kind === 'stock' && normalize(i.title) === normalize(line.title),
    );
    if (match) {
      if (line.quantity) {
        ops.push({
          type: 'update',
          id: match.id,
          changes: {
            quantity: (match.quantity || 0) + line.quantity,
            status: 'available',
          },
        });
        stockSummary.push({
          title: line.title,
          action: 'update',
          quantity: (match.quantity || 0) + line.quantity,
          matchedId: match.id,
        });
      } else {
        ops.push({
          type: 'update',
          id: match.id,
          changes: { status: 'available' },
        });
        stockSummary.push({
          title: line.title,
          action: 'update',
          note: 'Miktar bilinmiyor',
          matchedId: match.id,
        });
      }
    } else {
      if (line.quantity) {
        ops.push({
          type: 'create',
          item: {
            kind: 'stock',
            title: line.title,
            quantity: line.quantity,
            unit: line.unit || 'adet',
            status: 'available',
            category: line.category,
          },
        });
        stockSummary.push({
          title: line.title,
          action: 'create',
          quantity: line.quantity,
        });
      } else {
        ops.push({
          type: 'create',
          item: {
            kind: 'stock',
            title: line.title,
            status: 'available',
            category: line.category,
          },
        });
        stockSummary.push({
          title: line.title,
          action: 'create',
          note: 'Miktar bilinmiyor',
        });
      }
    }
  }

  let reply = `Finans: Bugüne tek alışveriş gideri: ${money(totalAmount)}\n`;
  reply += `Ürün detayları: ${lines.map((l) => `${l.title} ${money(l.amount)}`).join(', ')}\n`;
  if (unallocated > 0) {
    reply += `Açıklanmayan bölüm: ${money(unallocated)} — Diğer\n`;
  }
  reply +=
    'Alışveriş listesi: Eşleşen ürünler alındı işaretlenecek; bulunmayanlar alınmış olarak eklenecek\n';
  reply += `Ev stoğu: ${lines.map((l) => l.title).join(' ve ')} güncellenecek; miktar söylenmediyse “Miktar bilinmiyor” görünecek`;

  const draftDetails: DraftDetails = {
    kind: 'purchase',
    status: 'ready',
    totalAmount,
    lines: lines.map((l) => ({
      title: l.title,
      amount: l.amount,
      category: l.category,
      quantity: l.quantity,
      unit: l.unit,
    })),
    unallocatedAmount: unallocated,
    unallocatedCategory: 'Diğer',
    shoppingItems: shoppingSummary,
    stockItems: stockSummary,
  };

  return {
    reply,
    operations: ops,
    context: { ...context, topic: 'finance', lastProduct: lines.at(-1)?.title },
    recognized: true,
    draftDetails,
  };
}
