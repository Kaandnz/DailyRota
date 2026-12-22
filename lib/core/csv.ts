import { labels, type State } from './types';
const cell = (value = '') => {
  let text = value;
  // Elektronik tablolar bu işaretlerle başlayan metni formül sayar.
  if (/^[=+\-@\t]/.test(text) && !/^-?\d+(,\d+)?$/.test(text))
    text = `'${text}`;
  return /[";\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};
/** Türkçe Excel'in doğrudan açtığı biçim: noktalı virgül ve BOM. */
export function exportCsv(state: State): string {
  const name = (id?: string) => state.items.find((i) => i.id === id)?.title;
  const rows = state.items
    .filter((i) => ['expense', 'income', 'transfer'].includes(i.kind))
    .sort((a, b) => (a.date || '').localeCompare(b.date || ''))
    .map((i) => [
      i.date,
      labels[i.kind],
      i.title,
      i.category,
      ((i.amount || 0) / 100).toFixed(2).replace('.', ','),
      name(i.accountId),
      name(i.toAccountId),
      i.notes,
    ]);
  return (
    '\uFEFF' +
    [
      [
        'Tarih',
        'Tür',
        'Açıklama',
        'Kategori',
        'Tutar',
        'Hesap',
        'Giriş hesabı',
        'Not',
      ],
      ...rows,
    ]
      .map((row) => row.map(cell).join(';'))
      .join('\r\n')
  );
}
