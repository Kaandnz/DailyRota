import {
  addDays,
  addMonths,
  lastBusinessDayOfMonth,
  today,
  validDate,
  weekStart,
} from './date';
import { Phrase, wordsToNumber } from './phrase';
import type { Repeat } from './types';

export interface When {
  date?: string;
  time?: string;
  repeat?: Repeat;
  /** "Her pazartesi ve perşembe" için ikinci ve sonraki günler. */
  also?: string[];
  /** Kaç dakika önce hatırlatılsın? */
  reminder?: number;
}
const months = [
  'ocak',
  'subat',
  'mart',
  'nisan',
  'mayis',
  'haziran',
  'temmuz',
  'agustos',
  'eylul',
  'ekim',
  'kasim',
  'aralik',
];
const weekdays = [
  'pazar',
  'pazartesi',
  'sali',
  'carsamba',
  'persembe',
  'cuma',
  'cumartesi',
];
const word =
  '(?:\\d{1,3}|(?:on |yirmi |otuz )?(?:bir|iki|uc|dort|bes|alti|yedi|sekiz|dokuz)|on|yirmi|otuz|yarim)';
/** "15'inde", "15 inde", "beşine", "3'ünden" gibi gün ekleri. */
const dayTail =
  "(?:'?\\s?(?:s?[iu]n?(?:[dt][ae]n?|[ae]|[iu]n)?|n?[dt][ae]n?))?";
const end = '(?![a-z0-9])';
// "Pazardan domates aldım" gün değil, semt pazarıdır.
const weekday =
  '(pazartesi|cumartesi|carsamba|persembe|cuma|sali|pazar(?!dan|da(?![a-z])|lik| alisveris|dan))' +
  "(?:l[ae]r[iae]?)?(?: gun(?:u|leri)(?:n[ae]|n[dt]en|nku)?)?(?:'?(?:y?[aeiu]|ki|n[iu]n|[dt]en))?" +
  end;
const part = '(sabah|ogleden sonra|oglen|ogle|aksamustu|aksam|gece)';
const defaults: Record<string, string> = {
  sabah: '09:00',
  ogle: '12:00',
  oglen: '12:00',
  'ogleden sonra': '15:00',
  aksamustu: '18:00',
  aksam: '19:00',
  gece: '22:00',
};

const monthEnd = (day: string) =>
  addDays(addMonths(day.slice(0, 8) + '01', 1), -1);
const dow = (day: string) => new Date(day + 'T12:00:00Z').getUTCDay();
const istanbul = (at: Date) =>
  new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'Europe/Istanbul',
  }).format(at);
const dayOfMonth = (base: string, day: number, past: boolean) => {
  if (day < 1 || day > 31) return undefined;
  const last = Number(monthEnd(base).slice(-2));
  const date = base.slice(0, 8) + String(Math.min(day, last)).padStart(2, '0');
  if (past) return date > base ? addMonths(date, -1, day) : date;
  return date < base ? addMonths(date, 1, day) : date;
};

function takeDate(
  p: Phrase,
  base: string,
  past: boolean,
  when: When,
): string | undefined {
  let m: RegExpMatchArray | null;
  if ((m = p.take(/\b(\d{4}-\d{2}-\d{2})\b/)) && validDate(m[1])) return m[1];

  const named = new RegExp(
    `\\b(\\d{1,2})\\s+(${months.join('|')})(?:\\s+(\\d{4}))?(?:'?(?:[dt][ae]n?|y?[aeiu]|n[iu]n|ki))?${end}`,
  );
  if ((m = p.plain.match(named))) {
    const month = String(months.indexOf(m[2]) + 1).padStart(2, '0');
    const tail = `-${month}-${m[1].padStart(2, '0')}`;
    let date = (m[3] || base.slice(0, 4)) + tail;
    if (!m[3] && past && date > base)
      date = `${Number(base.slice(0, 4)) - 1}${tail}`;
    if (!m[3] && !past && date < base)
      date = `${Number(base.slice(0, 4)) + 1}${tail}`;
    if (validDate(date)) {
      p.take(named);
      return date;
    }
  }
  const numeric =
    /(?<![\d.,])(\d{1,2})[./](\d{1,2})(?:[./](\d{4}))?(?:'?(?:[dt][ae]n?|y?[aeiu]|n[iu]n))?(?![\d.,]|\s*(?:tl|lira|₺|kg|kilo|litre|km))(?![a-z])/;
  if ((m = p.plain.match(numeric))) {
    const date = `${m[3] || base.slice(0, 4)}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    if (validDate(date)) {
      p.take(numeric);
      return date;
    }
  }
  if (p.take(/\b(?:evvelsi|evvelki|onceki) gun(?:ku)?\b/))
    return addDays(base, -2);
  if (p.take(/\bdun(?:ku|den)?\b/)) return addDays(base, -1);
  if (p.take(/\b(?:obur gun|ertesi gun|yarindan sonra)(?:ku|e|un)?\b/))
    return addDays(base, 2);
  if (p.take(/\byarin(?:ki|a|dan|i)?\b/)) return addDays(base, 1);
  if (p.take(/\bbugun(?:ku|e|un|den)?\b/)) return base;
  if (p.has(new RegExp(`\\bbu ${part}\\b`))) {
    p.take(/\bbu(?= (?:sabah|ogle|oglen|aksam|gece))/);
    return base;
  }
  m = p.take(
    new RegExp(
      `\\b(${word}) (gun|hafta|ay|yil|sene) (sonra|once)(?:ya|ye|ki|si|sine|den)?\\b`,
    ),
  );
  if (m) {
    const count =
      Math.round(wordsToNumber(m[1]) || 1) * (m[3] === 'once' ? -1 : 1);
    if (m[2] === 'gun') return addDays(base, count);
    if (m[2] === 'hafta') return addDays(base, count * 7);
    return addMonths(base, m[2] === 'ay' ? count : count * 12);
  }

  // Haftanın günleri, önündeki "haftaya", "geçen", "her" sözüyle birlikte.
  m = p.take(
    new RegExp(
      `\\b(?:(haftaya|gelecek hafta|onumuzdeki hafta|gecen hafta|onumuzdeki|gelecek|gecen|her|bu) )?${weekday}`,
    ),
  );
  if (m) {
    const index = weekdays.indexOf(m[2]);
    const prefix = m[1] || '';
    const monday = (index + 6) % 7;
    if (/hafta/.test(prefix))
      return addDays(
        weekStart(base),
        monday + (prefix === 'gecen hafta' ? -7 : 7),
      );
    const delta = (index - dow(base) + 7) % 7;
    if (prefix === 'her') {
      when.repeat = 'weekly';
      const more = new RegExp(`^\\s*(?:(?:,|ve) *)(?:her )?${weekday}`);
      const start = m.index || 0;
      let next: RegExpMatchArray | null;
      while ((next = p.plain.slice(start).match(more))) {
        (when.also ??= []).push(
          addDays(base, (weekdays.indexOf(next[1]) - dow(base) + 7) % 7),
        );
        const stop = start + next[0].length;
        p.text = `${p.text.slice(0, start)} ${p.text.slice(stop)}`;
        p.plain = `${p.plain.slice(0, start)} ${p.plain.slice(stop)}`;
      }
      return addDays(base, delta);
    }
    if (prefix === 'gecen' || (past && !prefix))
      return addDays(base, delta || prefix ? delta - 7 : 0);
    return addDays(base, delta || (prefix === 'bu' ? 0 : 7));
  }
  if (p.take(/\b(?:haftaya|gelecek hafta(?:ya)?|onumuzdeki hafta(?:ya)?)\b/))
    return addDays(base, 7);
  if (p.take(/\bgecen hafta(?:ki)?\b/)) return addDays(base, -7);
  if ((m = p.take(/\b(?:(gelecek|bu) )?hafta sonu(?:n[ae]|nda|nki)?\b/))) {
    const saturday = addDays(weekStart(base), 5);
    return m[1] === 'gelecek' || saturday < base
      ? addDays(saturday, 7)
      : saturday;
  }

  if (p.take(/\bay(?:in)? son is gun(?:u|unde|une|lerinde)?(?: icinde)?\b/)) {
    const [year, month] = base.split('-').map(Number);
    const day = lastBusinessDayOfMonth(year, month);
    return day < base
      ? lastBusinessDayOfMonth(
          month === 12 ? year + 1 : year,
          month === 12 ? 1 : month + 1,
        )
      : day;
  }
  if (p.take(/\b(?:bu )?ay(?:in)? son(?:u|una|unda| gunu| gunune| gununde)\b/))
    return monthEnd(base);
  if (p.take(/\bay bas(?:i|inda|ina)\b/))
    return addMonths(base.slice(0, 8) + '01', 1);
  m = p.take(
    new RegExp(
      `\\b(gelecek|onumuzdeki) ay(?:in)? (\\d{1,2})'?(?:s?[iu])?n?[dt][ae]n?${end}`,
    ),
  );
  if (m)
    return dayOfMonth(
      addMonths(base.slice(0, 8) + '01', 1),
      Number(m[2]),
      false,
    );
  m = p.take(
    new RegExp(
      `\\b(gelecek |onumuzdeki |gecen |her |bu )?ayin (${word})${dayTail}${end}`,
    ),
  );
  if (m) {
    const day = Math.round(wordsToNumber(m[2]) || 0);
    const prefix = m[1]?.trim();
    if (prefix === 'her') when.repeat = 'monthly';
    if (prefix === 'gelecek' || prefix === 'onumuzdeki')
      return dayOfMonth(addMonths(base.slice(0, 8) + '01', 1), day, false);
    if (prefix === 'gecen')
      return dayOfMonth(addMonths(monthEnd(base), -1, 31), day, true);
    return dayOfMonth(base, day, past);
  }
  if (p.take(/\b(?:gelecek|onumuzdeki) ay(?:a|ki)?\b/))
    return addMonths(base, 1);
  if (p.take(/\bgecen ay(?:ki)?\b/)) return addMonths(base, -1);
  return undefined;
}

function takeTime(
  p: Phrase,
  date: string | undefined,
  base: string,
  now?: Date,
): string | undefined {
  const format = (hour: number, minute: number, period = '', exact = false) => {
    let h = hour;
    if (/ogleden sonra|aksam/.test(period)) h += h < 12 ? 12 : 0;
    else if (/ogle/.test(period)) h += h < 6 ? 12 : 0;
    else if (period === 'gece') h = h === 12 ? 0 : h > 5 && h < 12 ? h + 12 : h;
    else if (!period && !exact) {
      if (h >= 1 && h <= 7) h += 12;
      else if (h < 12 && now && (!date || date === base)) {
        // Saat 15:00'te "8'de maç var" demek akşam 8 demektir.
        const clock = istanbul(now);
        const text = `${String(h).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
        if (text < clock) h += 12;
      }
    }
    return h >= 0 && h <= 23 && minute >= 0 && minute <= 59
      ? `${String(h).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
      : undefined;
  };
  const hourWord =
    '(\\d{1,2}|on bir|on iki|bir|iki|uc|dort|bes|alti|yedi|sekiz|dokuz|on)';
  const money = '(?!\\s*(?:tl|lira|₺|bin|yuz|kg|kilo|litre|adet|paket|km|gun))';
  let m = p.take(
    new RegExp(
      `\\b(?:${part}\\s+)?(?:saat )?${hourWord}'?(?:y?[iu])? (ceyrek|\\d{1,2}) (gece|geciyor)${end}`,
    ),
  );
  if (m)
    return format(
      wordsToNumber(m[2]) || 0,
      m[3] === 'ceyrek' ? 15 : Number(m[3]),
      m[1],
    );
  m = p.take(
    new RegExp(
      `\\b(?:${part}\\s+)?(?:saat )?${hourWord}'?(?:y?[ae])? (ceyrek|\\d{1,2}) (?:kala|var)${end}`,
    ),
  );
  if (m) {
    const text = format(wordsToNumber(m[2]) || 0, 0, m[1]);
    if (!text) return undefined;
    const total =
      Number(text.slice(0, 2)) * 60 - (m[3] === 'ceyrek' ? 15 : Number(m[3]));
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  }
  const tail =
    "(?:'?\\s?(?:[dt][ae]n?|[dt][ae]ki)|'y?[aeiu]|\\s?gibi|\\s?civari)";
  m = p.take(
    new RegExp(
      `\\b(?:${part}\\s+)?(saat\\s*)?(\\d{1,2})([:.])(\\d{2})(${tail})?${end}${money}`,
    ),
  );
  if (m) {
    if (m[4] === ':' || m[1] || m[2] || m[6])
      return format(
        Number(m[3]),
        Number(m[5]),
        m[1],
        // Ses tanıma "saat üçte"yi "03.00'te" yazar; yalnız "03:00" kesindir.
        (m[4] === ':' && m[3].length === 2) || Number(m[3]) > 12,
      );
    // Noktalı sayı saat değilmiş; metne geri koy.
    p.text += ` ${m[0]}`;
    p.plain += ` ${m[0]}`;
  }
  // Gün bölümü, "saat" sözü, buçuk veya ek yoksa çıplak sayı saat sayılmaz.
  for (const pattern of [
    `\\b${part}(?:l[ae]yin)?\\s+(?:saat\\s*)?${hourWord}( bucuk)?(?:${tail})?${end}${money}`,
    `\\b()saat\\s*${hourWord}( bucuk)?(?:${tail}|[dt][ae])?${end}${money}`,
    `\\b()(\\d{1,2})( bucuk)${tail}${end}${money}`,
    `\\b()(\\d{1,2})()(?:'\\s?[dt][ae]n?|\\s?[dt][ae]|'y?[ae])${end}${money}`,
    `\\b()(on bir|on iki|bir|iki|uc|dort|bes|alti|yedi|sekiz|dokuz|on)( bucuk)?[dt][ae]${end}`,
  ]) {
    const found = p.plain.match(new RegExp(pattern));
    if (!found) continue;
    const time = format(
      wordsToNumber(found[2]) || 0,
      found[3] ? 30 : 0,
      found[1],
    );
    if (!time) continue;
    p.take(new RegExp(pattern));
    return time;
  }
  m = p.take(new RegExp(`\\b${part}(?:l[ae]yin|a|e|ki)?${end}`));
  return m ? defaults[m[1]] : undefined;
}

/**
 * Metindeki gün, saat, tekrar ve hatırlatma süresini alır; bulduklarını
 * metinden çıkarır. `past` geçmiş anlatımlarda ("cuma 300 lira harcadım")
 * belirsiz günleri geriye doğru yorumlar.
 */
export function takeWhen(
  p: Phrase,
  base = today(),
  { past = false, now }: { past?: boolean; now?: Date } = {},
): When {
  const when: When = {};
  let m: RegExpMatchArray | null;

  if (!past) {
    m = p.take(
      new RegExp(
        `\\b(${word}|ceyrek) (saat|dakika|dk|gun) once(?:den|sinden)?(?= (?:hatirlat|haber|uyar)|[.!]?$)`,
      ),
    );
    if (m) {
      const count = m[1] === 'ceyrek' ? 15 : wordsToNumber(m[1]) || 0;
      when.reminder = Math.round(
        count * (m[2] === 'saat' ? 60 : m[2] === 'gun' ? 1440 : 1),
      );
    }
    m = p.take(
      new RegExp(
        `\\b(${word}|ceyrek) (saat|dakika|dk) sonra(?:ya|si|sina)?\\b`,
      ),
    );
    if (m && now) {
      const count = m[1] === 'ceyrek' ? 15 : wordsToNumber(m[1]) || 0;
      const at = new Date(
        now.getTime() + count * (m[2] === 'saat' ? 3600000 : 60000),
      );
      return { ...when, date: today(at), time: istanbul(at) };
    }
  }
  if (p.take(/\bher ?gun(?:u|ku)?\b/)) when.repeat = 'daily';
  else if (p.take(new RegExp(`\\bher (?=${part}\\b)`))) when.repeat = 'daily';
  else if (p.has(/\b(?:sabah|aksam|gece)l[ae]ri\b/)) {
    when.repeat = 'daily';
    p.take(/(?<=\b(?:sabah|aksam|gece))l[ae]ri\b/);
  } else if (p.take(/\b(?:her hafta(?! sonu)|haftada bir(?: kez| kere)?)\b/))
    when.repeat = 'weekly';
  else if (p.take(/\b(?:her ay(?!in)|ayda bir(?: kez| kere)?)\b/))
    when.repeat = 'monthly';
  else if (p.take(/\b(?:her (?:yil|sene)|yilda bir(?: kez| kere)?)\b/))
    when.repeat = 'yearly';
  else if (p.has(/\bher hafta sonu\b/)) {
    p.take(/\bher (?=hafta sonu)/);
    when.repeat = 'weekly';
  }

  when.date = takeDate(p, base, past, when);
  when.time = takeTime(p, when.date, base, now);
  // Saat söylendiyse ama gün söylenmediyse bugündür; geçtiyse yarın.
  if (!when.date && (when.time || when.repeat))
    when.date =
      when.time && now && !past && when.time < istanbul(now)
        ? addDays(base, 1)
        : base;
  return when;
}

export const parseDate = (text: string, base = today()): string =>
  takeWhen(new Phrase(text), base).date ?? base;
export const parseTime = (text: string): string | undefined =>
  takeWhen(new Phrase(text)).time;
