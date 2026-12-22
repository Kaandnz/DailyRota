/** Yazılırken tutar biçimlendirme: "1250,5" → "1.250,5". */
export function formatAmountInput(raw: string, previous = ''): string {
  let text = raw.replace(/[^\d.,]/g, '');
  // Klavyesinde yalnızca nokta olanlar için: sona yazılan nokta ondalıktır.
  if (
    text.endsWith('.') &&
    text.length > previous.length &&
    !text.includes(',')
  )
    text = text.slice(0, -1) + ',';
  const comma = text.indexOf(',');
  const whole = (comma < 0 ? text : text.slice(0, comma))
    .replace(/\D/g, '')
    .replace(/^0+(?=\d)/, '')
    .slice(0, 10);
  const cents =
    comma < 0 ? undefined : text.slice(comma).replace(/\D/g, '').slice(0, 2);
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return cents === undefined ? grouped : `${grouped || '0'},${cents}`;
}
/** Biçimlenmiş tutarı kuruşa çevirir; boş ya da geçersizse `undefined`. */
export function parseAmountInput(text: string): number | undefined {
  const clean = text.trim();
  if (!/\d/.test(clean)) return undefined;
  const value = Number(clean.replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(value) ? Math.round(value * 100) : undefined;
}
export function amountToInput(kurus?: number): string {
  if (kurus === undefined) return '';
  const absolute = Math.abs(kurus);
  const cents = absolute % 100;
  return formatAmountInput(
    String(Math.floor(absolute / 100)) +
      (cents ? ',' + String(cents).padStart(2, '0') : ''),
  );
}
/** "1,5" ve "1.5" için sayı; miktar ve kilometre alanlarında kullanılır. */
export function parseQuantity(text: string): number | undefined {
  const clean = text.trim();
  if (!clean) return undefined;
  const value = Number(
    clean.includes(',') || /^\d{1,3}(\.\d{3})+$/.test(clean)
      ? clean.replace(/\./g, '').replace(',', '.')
      : clean,
  );
  return Number.isFinite(value) && value >= 0 ? value : undefined;
}
export const number = (value = 0) =>
  new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 }).format(value);
