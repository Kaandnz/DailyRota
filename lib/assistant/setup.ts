import type { Context, Operation, Plan, State } from '../core/types';
import { lastBusinessDayOfMonth, money, normalize } from '../core/date';
import { accountBalance } from '../core/engine';
import { relativeDay } from '../core/insights';
import { Phrase } from '../core/phrase';
import { takeWhen } from '../core/when';

const titleCase = (s: string) =>
  s && s.charAt(0).toLocaleUpperCase('tr-TR') + s.slice(1);

const bankKeywords = [
  {
    key: 'yapikredi',
    name: 'Yapı Kredi',
    pattern: /\byap[iı]\s*kred[iı](?:(?:de|da|ye|ya|e|a)?\b)?/i,
  },
  { key: 'akbank', name: 'Akbank', pattern: /\bakbank(?:(?:ta|te|a|e)?\b)?/i },
  {
    key: 'garanti',
    name: 'Garanti BBVA',
    pattern: /\bgaranti(?:\s*bbva)?(?:(?:da|de|ya|ye|a|e)?\b)?/i,
  },
  {
    key: 'isbank',
    name: 'İş Bankası',
    pattern: /\bi[sş]\s*bankas[iı](?:(?:nda|nde|na|ne)?\b)?/i,
  },
  {
    key: 'ziraat',
    name: 'Ziraat Bankası',
    pattern: /\bziraat(?:\s*bankas[iı])?(?:(?:ta|te|a|e)?\b)?/i,
  },
  {
    key: 'vakifbank',
    name: 'VakıfBank',
    pattern: /\bvak[iı]f(?:bank)?(?:(?:ta|te|a|e)?\b)?/i,
  },
  {
    key: 'halkbank',
    name: 'Halkbank',
    pattern: /\bhalk(?:bank)?(?:(?:ta|te|a|e)?\b)?/i,
  },
  {
    key: 'enpara',
    name: 'Enpara',
    pattern: /\benpara(?:(?:da|de|ya|ye)?\b)?/i,
  },
  {
    key: 'qnb',
    name: 'QNB Finansbank',
    pattern: /\b(?:qnb|finansbank)(?:(?:da|de)?\b)?/i,
  },
  {
    key: 'denizbank',
    name: 'DenizBank',
    pattern: /\bdeniz(?:bank)?(?:(?:te|ta)?\b)?/i,
  },
  { key: 'teb', name: 'TEB', pattern: /\bteb(?:(?:de|da)?\b)?/i },
  { key: 'ing', name: 'ING', pattern: /\bing(?:(?:\s*bank)?(?:de|da)?\b)?/i },
  {
    key: 'kuveytturk',
    name: 'Kuveyt Türk',
    pattern: /\bkuveyt\s*t[uü]rk(?:(?:te|ta)?\b)?/i,
  },
  {
    key: 'fibabanka',
    name: 'Fibabanka',
    pattern: /\bfibabanka(?:(?:da|de)?\b)?/i,
  },
  { key: 'papara', name: 'Papara', pattern: /\bpapara(?:(?:da|de)?\b)?/i },
  { key: 'tosla', name: 'Tosla', pattern: /\btosla(?:(?:da|de)?\b)?/i },
  { key: 'nakit', name: 'Nakit', pattern: /\bnakit(?:(?:te|ta)?\b)?/i },
];

const bankPatternNames =
  'yap[iı]\\s*kred[iı]|akbank|garanti(?:\\s*bbva)?|i[sş]\\s*bankas[iı]|ziraat(?:\\s*bankas[iı])?|vak[iı]f(?:bank)?|halk(?:bank)?|enpara|qnb|finansbank|deniz(?:bank)?|teb|ing|kuveyt\\s*t[uü]rk|fibabanka|papara|tosla|nakit';

const billKeywords = [
  {
    key: 'telefon',
    title: 'Telefon faturası',
    category: 'Faturalar',
    pattern: /\btelefon(?:\s*faturas[iı]|\s*faturam)?\b/i,
  },
  {
    key: 'internet',
    title: 'İnternet faturası',
    category: 'Faturalar',
    pattern: /\binternet(?:\s*faturas[iı]|\s*faturam)?\b/i,
  },
  {
    key: 'elektrik',
    title: 'Elektrik faturası',
    category: 'Faturalar',
    pattern: /\belektrik(?:\s*faturas[iı]|\s*faturam)?\b/i,
  },
  {
    key: 'su',
    title: 'Su faturası',
    category: 'Faturalar',
    pattern: /\bsu(?:\s*faturas[iı]|\s*faturam)?\b/i,
  },
  {
    key: 'dogalgaz',
    title: 'Doğalgaz faturası',
    category: 'Faturalar',
    pattern: /\b(?:do[gğ]algaz|gaz)(?:\s*faturas[iı]|\s*faturam)?\b/i,
  },
  {
    key: 'kira',
    title: 'Ev kirası',
    category: 'Ev',
    pattern: /\b(?:ev\s*)?kiras?[iı]?(?:m)?\b/i,
  },
  {
    key: 'aidat',
    title: 'Apartman aidatı',
    category: 'Ev',
    pattern: /\b(?:apartman\s*)?aidat(?:[iı]m)?\b/i,
  },
  {
    key: 'netflix',
    title: 'Netflix',
    category: 'Abonelik',
    pattern: /\bnetflix\b/i,
  },
  {
    key: 'spotify',
    title: 'Spotify',
    category: 'Abonelik',
    pattern: /\bspotify\b/i,
  },
  {
    key: 'youtube',
    title: 'YouTube Premium',
    category: 'Abonelik',
    pattern: /\byoutube(?:\s*premium)?\b/i,
  },
];

function parseAmountValue(str: string): number | undefined {
  if (!str) return undefined;
  let cleaned = str.trim().replace(/\s+/g, '');
  cleaned = cleaned.replace(/tl|lira|₺/gi, '');
  const binMatch = str.match(/(\d+(?:[.,]\d+)?)\s*bin/i);
  if (binMatch) {
    const n = Number(binMatch[1].replace(',', '.'));
    if (Number.isFinite(n) && n > 0) return Math.round(n * 1000 * 100);
  }
  if (cleaned.includes(','))
    cleaned = cleaned.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(cleaned))
    cleaned = cleaned.replace(/\./g, '');
  const num = Math.round(Number(cleaned) * 100);
  return Number.isFinite(num) && num > 0 ? num : undefined;
}

/** Banka, borç, maaş ve faturaların bir arada anlatıldığı ilk kurulum. */
export function parseFinancialSetupFlow(
  raw: string,
  s: string,
  state: State,
  context: Context,
  base: string,
): Plan | undefined {
  if (
    /(?:ne kadar|kadar para|kac para|en cok|karsilastir|durum|goster|ozet|liste)/i.test(
      s,
    )
  ) {
    return undefined;
  }

  const ops: Operation[] = [];
  const explanations: string[] = [];
  const consumedRanges: [number, number][] = [];

  function isConsumed(start: number, end: number) {
    return consumedRanges.some(
      ([cs, ce]) => Math.max(start, cs) < Math.min(end, ce),
    );
  }
  function markConsumed(start: number, end: number) {
    consumedRanges.push([start, end]);
  }

  // 1. Credit card debts & loans
  const debtPattern = new RegExp(
    `(?:\\b(${bankPatternNames})\\s+)?\\b(?:kred[iı]+(?:\\s*kart[iı]?(?:na|ma|a|e|inda|inde)?)|kart[iı]?(?:na|ma|a|e|inda|inde)?)\\s+([\\d.,]+(?:\\s*bin)?)\\s*(?:tl|lira|₺)?\\s*(?:borcluyum|borcum\\s*var|borcu)`,
    'gi',
  );

  let dMatch: RegExpExecArray | null;
  while ((dMatch = debtPattern.exec(s)) !== null) {
    const fullMatch = dMatch[0];
    const bankPrefix = dMatch[1] ? dMatch[1].trim() : '';
    const amtStr = dMatch[2];
    const amt = parseAmountValue(amtStr);

    let bankName = '';
    if (bankPrefix) {
      for (const b of bankKeywords) {
        if (b.pattern.test(bankPrefix)) {
          bankName = b.name;
          break;
        }
      }
    }
    const title = bankName ? `${bankName} Kredi Kartı` : 'Kredi Kartı';
    if (amt) {
      const existing = state.items.find(
        (i) =>
          i.kind === 'debt' &&
          !i.done &&
          normalize(i.title).includes(normalize(title)),
      );
      if (existing) {
        ops.push({ type: 'update', id: existing.id, changes: { amount: amt } });
      } else {
        ops.push({
          type: 'create',
          item: {
            kind: 'debt',
            title,
            amount: amt,
            status: 'payable',
            category: bankName ? 'Kredi Kartı' : 'Diğer',
            date: base,
          },
        });
      }
      explanations.push(`${title}: ${money(amt)} borç`);
      markConsumed(dMatch.index, dMatch.index + fullMatch.length);
    }
  }

  // Standalone personal debts
  const personalDebtPattern =
    /\b([a-zçğıöşü]+)['’]?(?:e|a|ye|ya)\s+([\d.,]+(?:\s*bin)?)\s*(?:tl|lira|₺)?\s*(?:borcluyum|borcum\s*var)/gi;
  let pdMatch: RegExpExecArray | null;
  while ((pdMatch = personalDebtPattern.exec(s)) !== null) {
    if (isConsumed(pdMatch.index, pdMatch.index + pdMatch[0].length)) continue;
    const person = pdMatch[1];
    if (['kredi', 'kart', 'karta', 'hesabima'].includes(person)) continue;
    const amt = parseAmountValue(pdMatch[2]);
    if (amt) {
      const title = titleCase(person);
      const existing = state.items.find(
        (i) =>
          i.kind === 'debt' &&
          !i.done &&
          normalize(i.title) === normalize(title),
      );
      if (existing) {
        ops.push({ type: 'update', id: existing.id, changes: { amount: amt } });
      } else {
        ops.push({
          type: 'create',
          item: {
            kind: 'debt',
            title,
            amount: amt,
            status: 'payable',
            category: 'Diğer',
            date: base,
          },
        });
      }
      explanations.push(`${title}: ${money(amt)} borç`);
      markConsumed(pdMatch.index, pdMatch.index + pdMatch[0].length);
    }
  }

  // 2. Bank Accounts
  for (const b of bankKeywords) {
    const bankMatches = [...s.matchAll(new RegExp(b.pattern.source, 'gi'))];
    for (const bm of bankMatches) {
      const idx = bm.index ?? 0;
      if (isConsumed(idx, idx + bm[0].length)) continue;

      const afterText = s.slice(idx + bm[0].length, idx + bm[0].length + 60);
      const amtMatch = afterText.match(
        /^\s*(?:hesab[iı]mda\s+)?(?:bakiyem\s+)?([\d.,]+(?:\s*bin)?)\s*(?:tl|lira|₺)?(?:\s*var|\s*param\s*var|\s*bakiye)?/i,
      );
      if (amtMatch) {
        const amt = parseAmountValue(amtMatch[1]);
        if (amt) {
          const existing = state.items.find(
            (i) =>
              i.kind === 'account' &&
              normalize(i.title).includes(normalize(b.name)),
          );
          if (existing) {
            ops.push({
              type: 'update',
              id: existing.id,
              // Bakiye, hesaba bağlı hareketlerin üstüne kurulur.
              changes: {
                balance:
                  amt -
                  accountBalance(state, existing.id) +
                  (existing.balance || 0),
              },
            });
          } else {
            ops.push({
              type: 'create',
              item: {
                kind: 'account',
                title: b.name,
                balance: amt,
                category: 'Banka',
              },
            });
          }
          explanations.push(`${b.name} hesabı: ${money(amt)} bakiye`);
          markConsumed(idx, idx + bm[0].length + amtMatch[0].length);
        }
      }
    }
  }

  // 3. Salary / Income
  if (/maas|gelir/i.test(s) && /her\s*ay|yatiyor|hesabima/i.test(s)) {
    const isLastBusinessDay = /son\s*[iı][sş]\s*g[uü]n[uü]/i.test(s);
    const dayMatch = s.match(/her\s*ay[iı]n\s*(\d{1,2})/i);
    const salaryAmtMatch = s.match(
      /maas[iı]m\s*([\d.,]+(?:\s*bin)?)\s*(?:tl|lira|₺)?/i,
    );
    const salaryAmt = salaryAmtMatch
      ? parseAmountValue(salaryAmtMatch[1])
      : undefined;

    const [yearStr, monthStr] = base.split('-');
    let salaryDate = base;
    if (isLastBusinessDay) {
      salaryDate = lastBusinessDayOfMonth(Number(yearStr), Number(monthStr));
    } else if (dayMatch) {
      salaryDate = `${base.slice(0, 8)}${dayMatch[1].padStart(2, '0')}`;
    }

    if (salaryAmt) {
      const existing = state.items.find(
        (i) =>
          i.kind === 'income' &&
          normalize(i.title).includes('maas') &&
          i.repeat === 'monthly',
      );
      if (existing) {
        ops.push({
          type: 'update',
          id: existing.id,
          changes: { amount: salaryAmt, date: salaryDate },
        });
      } else {
        ops.push({
          type: 'create',
          item: {
            kind: 'income',
            title: 'Maaş',
            amount: salaryAmt,
            date: salaryDate,
            repeat: 'monthly',
            category: 'Maaş',
          },
        });
      }
      explanations.push(`Maaş: ${money(salaryAmt)} (aylık düzenli gelir)`);
    } else {
      const existing = state.items.find(
        (i) =>
          (i.kind === 'event' || i.kind === 'task') &&
          normalize(i.title).includes('maas'),
      );
      if (existing) {
        ops.push({
          type: 'update',
          id: existing.id,
          changes: { date: salaryDate, repeat: 'monthly' },
        });
      } else {
        ops.push({
          type: 'create',
          item: {
            kind: 'event',
            title: 'Maaş günü',
            date: salaryDate,
            repeat: 'monthly',
            category: 'Maaş',
            reminder: 1440,
          },
        });
      }
      explanations.push(
        `Maaş günü hatırlatması: ${relativeDay(salaryDate, base)} (${isLastBusinessDay ? 'ayın son iş günü' : 'aylık'})`,
      );
    }
  }

  // 4. Bills (Faturalar)
  // "…her ayın 5'inde" maaş için değilse faturaların ödeme günüdür.
  const due = /maas/.test(s)
    ? base
    : (takeWhen(new Phrase(raw), base).date ?? base);
  for (const bill of billKeywords) {
    const billMatch = s.match(
      new RegExp(
        `${bill.pattern.source}\\s*[:=-]?\\s*([\\d.,]+(?:\\s*bin)?)\\s*(?:tl|lira|₺)?`,
        'i',
      ),
    );
    if (billMatch) {
      const matchIdx = billMatch.index ?? 0;
      if (isConsumed(matchIdx, matchIdx + billMatch[0].length)) continue;
      const amt = parseAmountValue(billMatch[1]);
      if (amt) {
        const existing = state.items.find(
          (i) =>
            ['bill', 'subscription'].includes(i.kind) &&
            !i.done &&
            normalize(i.title).includes(normalize(bill.title)),
        );
        if (existing) {
          ops.push({
            type: 'update',
            id: existing.id,
            changes: { amount: amt },
          });
        } else {
          ops.push({
            type: 'create',
            item: {
              kind: bill.category === 'Abonelik' ? 'subscription' : 'bill',
              title: bill.title,
              amount: amt,
              category: bill.category,
              repeat: 'monthly',
              date: due,
              reminder: 1440,
            },
          });
        }
        explanations.push(`${bill.title}: ${money(amt)}`);
        markConsumed(matchIdx, matchIdx + billMatch[0].length);
      }
    }
  }

  const hasAccount = ops.some(
    (o) =>
      (o.type === 'create' && o.item.kind === 'account') ||
      (o.type === 'update' &&
        state.items.find((i) => i.id === o.id)?.kind === 'account'),
  );

  if (ops.length === 0) return undefined;
  if (!hasAccount && ops.length < 2) return undefined;

  const reply = `Finansal durumun ayrıştırıldı:\n${explanations.map((e) => '• ' + e).join('\n')}\nİşlemler onay bekliyor.`;

  return {
    reply,
    operations: ops,
    context: { ...context, topic: 'finance' },
    recognized: true,
    draftDetails: {
      kind: 'financial_setup',
      status: 'ready',
    },
  };
}
