import { kinds, type Item, type Settings, type State } from './types';
import { validDate } from './date';
const safeString = (v: unknown, max = 200) =>
  typeof v === 'string' && v.length <= max;
const cash = (v: unknown) =>
  typeof v === 'number' &&
  Number.isSafeInteger(v) &&
  v >= 0 &&
  v <= 100000000000;
const allowedKeys = new Set([
  'id',
  'kind',
  'title',
  'createdAt',
  'notes',
  'category',
  'date',
  'time',
  'amount',
  'accountId',
  'toAccountId',
  'referenceId',
  'balance',
  'priority',
  'repeat',
  'done',
  'completedAt',
  'quantity',
  'unit',
  'price',
  'status',
  'target',
  'current',
  'paidDates',
  'completedDates',
  'subtasks',
  'reminder',
  'mileage',
  'vehicleId',
  'endDate',
  'url',
  'installmentCount',
  'paidCount',
  'anchorDay',
]);
export function validateItem(value: unknown): asserts value is Item {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Kayıt biçimi geçersiz.');
  const r = value as Item;
  if (Object.keys(r).some((k) => !allowedKeys.has(k)))
    throw new Error('Bilinmeyen kayıt alanı.');
  if (
    !safeString(r.id, 100) ||
    !r.id ||
    !kinds.includes(r.kind) ||
    !safeString(r.title) ||
    !r.title.trim() ||
    !safeString(r.createdAt, 40)
  )
    throw new Error('Kayıt başlığını ve türünü kontrol et.');
  for (const field of ['amount', 'price', 'target', 'current'] as const)
    if (r[field] !== undefined && !cash(r[field]))
      throw new Error('Tutar sıfır veya pozitif olmalı; en fazla 1 milyar TL.');
  if (
    [
      'expense',
      'income',
      'transfer',
      'bill',
      'subscription',
      'debt',
      'budget',
    ].includes(r.kind) &&
    (!cash(r.amount) || !r.amount)
  )
    throw new Error('Sıfırdan büyük bir tutar gir.');
  if (r.kind === 'goal' && (!r.target || !cash(r.target)))
    throw new Error('Hedef değeri sıfırdan büyük olmalı.');
  if (
    r.balance !== undefined &&
    (typeof r.balance !== 'number' ||
      !Number.isSafeInteger(r.balance) ||
      Math.abs(r.balance) > 100000000000)
  )
    throw new Error('Hesap bakiyesi geçersiz.');
  for (const field of ['date', 'endDate'] as const)
    if (r[field] !== undefined && !validDate(r[field]))
      throw new Error('Geçerli bir tarih gir.');
  if (r.time !== undefined && !/^([01]\d|2[0-3]):[0-5]\d$/.test(r.time))
    throw new Error('Saat geçersiz.');
  if (
    r.priority !== undefined &&
    !['low', 'normal', 'high'].includes(r.priority)
  )
    throw new Error('Öncelik geçersiz.');
  if (
    r.repeat !== undefined &&
    !['none', 'daily', 'weekly', 'monthly', 'yearly'].includes(r.repeat)
  )
    throw new Error('Tekrar aralığı geçersiz.');
  if (r.done !== undefined && typeof r.done !== 'boolean')
    throw new Error('Tamamlama değeri geçersiz.');
  for (const field of [
    'quantity',
    'mileage',
    'reminder',
    'installmentCount',
    'paidCount',
    'anchorDay',
  ] as const)
    if (
      r[field] !== undefined &&
      (!Number.isFinite(r[field]) || r[field]! < 0 || r[field]! > 10000000)
    )
      throw new Error('Sayı alanını kontrol et.');
  if (
    r.installmentCount !== undefined &&
    (!Number.isInteger(r.installmentCount) ||
      r.installmentCount < 1 ||
      r.installmentCount > 360)
  )
    throw new Error('Taksit sayısı 1–360 olmalı.');
  for (const field of [
    'accountId',
    'toAccountId',
    'referenceId',
    'vehicleId',
    'unit',
    'status',
    'category',
    'completedAt',
  ] as const)
    if (r[field] !== undefined && !safeString(r[field]))
      throw new Error('Metin alanı çok uzun.');
  if (r.notes !== undefined && !safeString(r.notes, 10000))
    throw new Error('Not en fazla 10.000 karakter olabilir.');
  if (
    r.url !== undefined &&
    (!safeString(r.url, 2048) || (r.url !== '' && !/^https?:\/\//i.test(r.url)))
  )
    throw new Error('Belge bağlantısı http veya https ile başlamalı.');
  for (const field of ['paidDates', 'completedDates'] as const)
    if (
      r[field] !== undefined &&
      (!Array.isArray(r[field]) ||
        r[field]!.length > 5000 ||
        r[field]!.some((d) => !validDate(d)))
    )
      throw new Error('Geçmiş tarihleri geçersiz.');
  if (
    r.subtasks !== undefined &&
    (!Array.isArray(r.subtasks) ||
      r.subtasks.length > 100 ||
      r.subtasks.some(
        (s) =>
          !s ||
          !safeString(s.id, 100) ||
          !safeString(s.title) ||
          !s.title.trim() ||
          typeof s.done !== 'boolean',
      ))
  )
    throw new Error('Alt görevler geçersiz.');
  if (
    r.kind === 'transfer' &&
    (!r.accountId || !r.toAccountId || r.accountId === r.toAccountId)
  )
    throw new Error('Transfer için iki farklı hesap seç.');
  if (r.kind === 'debt' && !['receivable', 'payable'].includes(r.status || ''))
    throw new Error('Borç veya alacak türünü seç.');
}
export function validateSettings(s: Settings) {
  if (
    !s ||
    !safeString(s.name, 80) ||
    !cash(s.monthlyBudget) ||
    !['rules', 'ollama'].includes(s.aiProvider) ||
    !['browser', 'whisper'].includes(s.sttProvider) ||
    !safeString(s.model, 100) ||
    !safeString(s.endpoint, 2048) ||
    !safeString(s.sttEndpoint, 2048)
  )
    throw new Error('Ayarlar geçersiz.');
  for (const k of ['voiceReply', 'morningBriefing', 'notifications'] as const)
    if (typeof s[k] !== 'boolean') throw new Error('Ayar değeri geçersiz.');
  for (const k of ['endpoint', 'sttEndpoint'] as const) {
    let u;
    try {
      u = new URL(s[k]);
    } catch {
      throw new Error('Sağlayıcı adresi geçersiz.');
    }
    if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password)
      throw new Error('Sağlayıcı adresini kontrol et.');
  }
}
export function validateLinks(items: Item[]) {
  const ids = new Set<string>();
  for (const r of items) {
    if (ids.has(r.id)) throw new Error('Yinelenen kayıt kimliği.');
    ids.add(r.id);
    validateItem(r);
  }
  for (const r of items) {
    for (const f of ['accountId', 'toAccountId'] as const)
      if (r[f] && !items.some((i) => i.id === r[f] && i.kind === 'account'))
        throw new Error('Bağlı hesap bulunamadı.');
    if (
      r.vehicleId &&
      !items.some((i) => i.id === r.vehicleId && i.kind === 'vehicle')
    )
      throw new Error('Bağlı araç bulunamadı.');
  }
}
export function validateImport(value: unknown): asserts value is State {
  const s = value as State;
  if (
    !s ||
    s.schemaVersion !== 1 ||
    !Array.isArray(s.items) ||
    s.items.length > 3000
  )
    throw new Error(
      'Bu dosya geçerli bir Rota yedeği değil (en fazla 3.000 kayıt).',
    );
  validateSettings(s.settings);
  validateLinks(s.items);
}
