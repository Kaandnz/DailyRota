export function today(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Istanbul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}
export function validDate(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T12:00:00Z');
  return !Number.isNaN(d.valueOf()) && d.toISOString().slice(0, 10) === s;
}
export function addDays(day: string, n: number): string {
  const d = new Date(day + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function addMonths(day: string, n: number, anchorDay?: number): string {
  const d = new Date(day + 'T12:00:00Z');
  const wanted = anchorDay ?? d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  const last = new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0),
  ).getUTCDate();
  d.setUTCDate(Math.min(wanted, last));
  return d.toISOString().slice(0, 10);
}
export function nextDate(day: string, repeat: string, anchor?: number): string {
  if (repeat === 'daily') return addDays(day, 1);
  if (repeat === 'weekly') return addDays(day, 7);
  if (repeat === 'yearly') return addMonths(day, 12, anchor);
  return addMonths(day, 1, anchor);
}
export function monthStart(day: string): string {
  return day.slice(0, 7) + '-01';
}
export function weekStart(day: string): string {
  const dow = new Date(day + 'T12:00:00Z').getUTCDay();
  return addDays(day, -((dow + 6) % 7));
}
export function dateLabel(day?: string): string {
  if (!day) return 'Tarih yok';
  const now = today();
  if (day === now) return 'Bugün';
  if (day === addDays(now, 1)) return 'Yarın';
  return new Intl.DateTimeFormat('tr-TR', {
    day: 'numeric',
    month: 'short',
  }).format(new Date(day + 'T12:00:00Z'));
}
export function money(amount = 0): string {
  return new Intl.NumberFormat('tr-TR', {
    style: 'currency',
    currency: 'TRY',
    maximumFractionDigits: amount % 100 ? 2 : 0,
  }).format(amount / 100);
}
export function normalize(t: string): string {
  return t
    .toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/[’‘]/g, "'");
}
export function parseAmount(input: string): number | undefined {
  const match =
    input.match(/(\d[\d.,]*)\s*(?:tl|lira|₺)/i) ||
    input.match(/₺\s*(\d[\d.,]*)/);
  if (!match) return undefined;
  if (/[-−]\s*$/.test(input.slice(0, match.index))) return undefined;
  let n = match[1];
  if (n.includes(',')) n = n.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(n)) n = n.replace(/\./g, '');
  const amount = Math.round(Number(n) * 100);
  return Number.isFinite(amount) && amount > 0 ? amount : undefined;
}
const weekdays = [
  'pazar',
  'pazartesi',
  'sali',
  'carsamba',
  'persembe',
  'cuma',
  'cumartesi',
];
export function lastBusinessDayOfMonth(year: number, month: number): string {
  const lastDay = new Date(Date.UTC(year, month, 0));
  const dow = lastDay.getUTCDay();
  if (dow === 6) lastDay.setUTCDate(lastDay.getUTCDate() - 1);
  else if (dow === 0) lastDay.setUTCDate(lastDay.getUTCDate() - 2);
  return lastDay.toISOString().slice(0, 10);
}
export function parseDate(text: string, base = today()): string {
  const s = normalize(text);
  const iso = s.match(/\b\d{4}-\d{2}-\d{2}\b/);
  if (iso && validDate(iso[0])) return iso[0];
  const withoutMoney = s
    .replace(/[-−]?\d[\d.,]*\s*(?:tl|lira|₺)/g, '')
    .replace(/₺\s*[-−]?\d[\d.,]*/g, '');
  const explicit = withoutMoney.match(
    /\b(\d{1,2})[./](\d{1,2})(?:[./](\d{4}))?\b/,
  );
  if (explicit) {
    const d = `${explicit[3] || base.slice(0, 4)}-${explicit[2].padStart(2, '0')}-${explicit[1].padStart(2, '0')}`;
    if (validDate(d)) return d;
  }
  if (/obur gun/.test(s)) return addDays(base, 2);
  if (/yarin/.test(s)) return addDays(base, 1);
  if (/dun\b/.test(s)) return addDays(base, -1);
  if (/son\s*[iı][sş]\s*g[uü]n[uü]/.test(s)) {
    const [y, m] = base.split('-').map(Number);
    const lbd = lastBusinessDayOfMonth(y, m);
    return lbd < base
      ? lastBusinessDayOfMonth(m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1)
      : lbd;
  }
  if (/ayin\s+son\s+gunu/.test(s)) {
    const [y, m] = base.split('-').map(Number);
    const lastDay = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
    return lastDay < base
      ? new Date(Date.UTC(m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1, 0))
          .toISOString()
          .slice(0, 10)
      : lastDay;
  }
  const monthDay = s.match(/ayin\s+(\d{1,2})/);
  if (monthDay) {
    const day = base.slice(0, 8) + monthDay[1].padStart(2, '0');
    if (validDate(day)) return day < base ? addMonths(day, 1) : day;
  }
  for (let i = 0; i < weekdays.length; i++)
    if (new RegExp('\\b' + weekdays[i] + '(?:\\b|ya|ye)').test(s)) {
      const dow = new Date(base + 'T12:00:00Z').getUTCDay();
      let delta = (i - dow + 7) % 7;
      if (delta === 0 && !/bugun/.test(s)) delta = 7;
      return addDays(base, delta);
    }
  return base;
}
export function parseTime(text: string): string | undefined {
  const s = normalize(text);
  const m =
    s.match(
      /(?:saat\s*|aksam\s*|sabah\s*|ogle[n]?\s*)(\d{1,2})(?:[.:](\d{2}))?/,
    ) || s.match(/\b(\d{1,2}):(\d{2})\s*(?:'?(?:te|ta|e|a))?/);
  if (!m) return undefined;
  let h = Number(m[1]);
  const min = Number(m[2] || 0);
  if (/aksam|ogle|gece/.test(s) && h < 12) h += 12;
  else if (h >= 1 && h <= 7 && !/sabah|gece/.test(s)) h += 12;
  return h <= 23 && min <= 59
    ? `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`
    : undefined;
}
