import { normalize } from './date';

/**
 * Komut metni: sade (küçük harf, Türkçe işaretsiz) hâlinde aranır, bulunan
 * parça özgün metinden de çıkarılır. Böylece "Yarın 3'te Ayşe'yi ara"dan
 * tarih ve saat alındığında geriye "Ayşe'yi ara" kalır.
 */
export class Phrase {
  text: string;
  plain: string;
  constructor(text: string) {
    this.text = text.normalize('NFC');
    this.plain = normalize(this.text);
    if (this.plain.length !== this.text.length) this.text = this.plain;
  }
  has(pattern: RegExp) {
    return pattern.test(this.plain);
  }
  match(pattern: RegExp): RegExpMatchArray | null {
    return this.plain.match(pattern);
  }
  /** Eşleşen ilk parçayı metinden çıkarır. */
  take(pattern: RegExp): RegExpMatchArray | null {
    const found = this.plain.match(pattern);
    if (!found || found.index === undefined) return null;
    const end = found.index + found[0].length;
    this.text = `${this.text.slice(0, found.index)} ${this.text.slice(end)}`;
    this.plain = `${this.plain.slice(0, found.index)} ${this.plain.slice(end)}`;
    return found;
  }
  clone() {
    return new Phrase(this.text);
  }
}

const units: Record<string, number> = {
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
  yirmi: 20,
  otuz: 30,
  kirk: 40,
  elli: 50,
  altmis: 60,
  yetmis: 70,
  seksen: 80,
  doksan: 90,
};
const numberWord = `(?:${Object.keys(units).join('|')}|yuz|bin|milyon|bucuk|yarim)`;

const digits = (text: string) => {
  if (text.includes(','))
    return Number(text.replace(/\./g, '').replace(',', '.'));
  return Number(
    /^\d{1,3}(\.\d{3})+$/.test(text) ? text.replace(/\./g, '') : text,
  );
};
/** "iki bin beş yüz", "2 bin 500", "1,5 milyon" → sayı. */
export function wordsToNumber(text: string): number | undefined {
  let total = 0;
  let current = 0;
  let any = false;
  for (const token of normalize(text).trim().split(/\s+/)) {
    if (/^\d/.test(token)) current += digits(token.replace(/[.,]$/, ''));
    else if (token === 'yarim' || token === 'bucuk') current += 0.5;
    else if (token === 'yuz') current = (current || 1) * 100;
    else if (token === 'bin' || token === 'milyon') {
      total += (current || 1) * (token === 'bin' ? 1000 : 1000000);
      current = 0;
    } else if (units[token]) current += units[token];
    else return undefined;
    any = true;
  }
  const value = total + current;
  return any && Number.isFinite(value) ? value : undefined;
}

const sequence = new RegExp(
  `(?<![a-z0-9.,])((?:(?:\\d[\\d.,]*|${numberWord})\\s+)*(?:\\d[\\d.,]*|${numberWord}))(?=\\s*(?:tl|lira|₺|kurus))`,
  'g',
);
/**
 * Para tutarlarını rakama çevirir ("iki bin beş yüz lira" → "2500 lira") ve
 * paradan sonraki ekleri atar ("200 TL'lik", "80 TL si" → "200 TL", "80 TL").
 */
export function clearAmounts(raw: string): string {
  const source = new Phrase(raw.replace(/\s+/g, ' ').trim());
  let text = '';
  let at = 0;
  for (const match of source.plain.matchAll(sequence)) {
    if (!/[a-z]/.test(match[1])) continue;
    const value = wordsToNumber(match[1]);
    if (value === undefined) continue;
    text +=
      source.text.slice(at, match.index) + String(value).replace('.', ',');
    at = match.index + match[1].length;
  }
  text += source.text.slice(at);
  return text.replace(
    /(\d\s*(?:TL|lira|₺)|₺\s*\d[\d.,]*\d|₺\s*\d)\s?['’]?(?:m[ıi]?z?|l[ıiuü]k|s[ıi]n[ıiea]|s[ıi]|y[ıiea]|[dt][ae]n|ya|ye)(?![a-zçğıöşü])/gi,
    '$1',
  );
}

const moneyPattern =
  /(?<![\d.,])(?:₺\s*(\d[\d.,]*)|(\d[\d.,]*)\s*(?:tl|lira|₺)(?![a-z]))/;
export const toKurus = (text: string) => {
  const value = Math.round(digits(text.replace(/[.,]+$/, '')) * 100);
  return Number.isFinite(value) && value > 0 ? value : undefined;
};
/** İlk para tutarını kuruş olarak alır ve metinden çıkarır. */
export function takeAmount(phrase: Phrase): number | undefined {
  const found = phrase.plain.match(moneyPattern);
  if (!found || found.index === undefined) return undefined;
  if (/[-−]\s*$/.test(phrase.plain.slice(0, found.index))) return undefined;
  const value = toKurus(found[1] || found[2]);
  if (value) phrase.take(moneyPattern);
  return value;
}

const filler =
  /^(?:[\s,.;:!-]+|(?:ve|bir de|birde|ayrica|sonra|sonrasinda|lutfen|kanka|hey|rota|bana|benim|benimki|simdi|hemen|selam|merhaba|tamam|evet|acaba|bi|sunu)(?![a-z0-9']))/;
/** Baştaki dolgu sözleri ve uçlardaki noktalamayı atar, ilk harfi büyütür. */
export function tidy(raw: string): string {
  const phrase = new Phrase(raw.replace(/\s+/g, ' '));
  while (phrase.take(filler)) {
    phrase.text = phrase.text.trimStart();
    phrase.plain = phrase.plain.trimStart();
  }
  const text = phrase.text
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.!?])/g, '$1')
    .replace(/[\s,.;:!?-]+$/, '')
    .replace(/\s+(?:ve|de|da|diye|için)$/i, '')
    .trim();
  return text && text.charAt(0).toLocaleUpperCase('tr-TR') + text.slice(1);
}

const nouns = new Set([
  'yemek',
  'ekmek',
  'kaymak',
  'cakmak',
  'parmak',
  'irmak',
]);
const stems: Record<string, string> = { gid: 'git', ed: 'et', tad: 'tat' };
/**
 * Son kelimedeki fiili yalın hâle getirir: "Ahmet'i aramayı" → "Ahmet'i ara",
 * "arabayı yıkatmam" → "arabayı yıkat", "bankaya gideceğim" → "bankaya git".
 */
export function plainVerb(title: string): string {
  const match = title.match(
    /^(.*?)([^\s]+?)(?:m[ae]y[ıi]|m[ae]m[ıi]?|m[ae]m[ıi]z|m[ae]k|m[ae]l[ıi]y[ıi][mz]|y?[ae]ca[gğ][ıi][mz]|y?ece[gğ]i[mz])$/i,
  );
  const last = normalize(title.split(' ').at(-1) || '');
  if (!match || match[2].length < 2 || nouns.has(last)) return title;
  const stem = stems[normalize(match[2])] || match[2];
  return `${match[1]}${stem}`;
}
