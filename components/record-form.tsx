'use client';
import { useState } from 'react';
import { Plus, Save } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  kinds,
  labels,
  categories,
  type Item,
  type Kind,
  type State,
  type Operation,
  type ItemChanges,
} from '@/lib/core/types';
import { today, money } from '@/lib/core/date';
export function Choice({
  value,
  onChange,
  options,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  label: string;
}) {
  return (
    <Select value={value} onValueChange={(v) => onChange(String(v))}>
      <SelectTrigger className="field-select" aria-label={label}>
        <SelectValue>
          {options.find((o) => o.value === value)?.label || 'Seç'}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem value={o.value} key={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
export type Editor = {
  kind?: Kind;
  item?: Item;
  defaults?: Partial<Item>;
} | null;
export function RecordForm({
  editor,
  onClose,
  state,
  onSave,
  busy,
}: {
  editor: NonNullable<Editor>;
  onClose: () => void;
  state: State;
  onSave: (ops: Operation[], summary: string) => Promise<boolean>;
  busy: boolean;
}) {
  const initial = editor.item;
  const [kind, setKind] = useState<Kind | undefined>(
    initial?.kind || editor.kind,
  );
  const [values, setValues] = useState<Record<string, string>>(() => {
    const selected = initial?.kind || editor.kind;
    const source = {
      date: today(),
      quantity: 1,
      reminder: 15,
      priority: 'normal',
      category:
        selected === 'account'
          ? 'Banka'
          : selected === 'stock'
            ? 'Mutfak'
            : 'Diğer',
      repeat: selected === 'subscription' ? 'monthly' : 'none',
      unit: ['stock', 'shopping'].includes(selected || '')
        ? 'adet'
        : selected === 'habit'
          ? 'kez'
          : 'TL',
      status: selected === 'stock' ? 'available' : 'receivable',
      ...editor.defaults,
      ...initial,
    };
    const result: Record<string, string> = {};
    for (const [k, v] of Object.entries(source))
      if (v !== undefined && typeof v !== 'object') result[k] = String(v);
    for (const k of ['amount', 'price', 'balance'])
      if (result[k]) result[k] = String(Number(result[k]) / 100);
    if (source.unit === 'TL')
      for (const k of ['target', 'current'])
        if (result[k]) result[k] = String(Number(result[k]) / 100);
    result.subtasks = initial?.subtasks?.map((s) => s.title).join('\n') || '';
    return result;
  });
  const [error, setError] = useState('');
  const set = (field: string, value: string) =>
    setValues((v) => ({ ...v, [field]: value }));
  const monetary =
    kind &&
    [
      'expense',
      'income',
      'transfer',
      'bill',
      'subscription',
      'debt',
      'budget',
      'inventory',
    ].includes(kind);
  const scheduled =
    kind &&
    [
      'task',
      'event',
      'bill',
      'subscription',
      'debt',
      'goal',
      'vehicle',
    ].includes(kind);
  const accounts = state.items.filter((i) => i.kind === 'account');
  const field = (
    name: string,
    label: string,
    type = 'text',
    required = false,
    extra: Record<string, unknown> = {},
  ) => (
    <label className="form-field" key={name}>
      <span>
        {label}
        {required && ' *'}
      </span>
      <Input
        type={type}
        required={required}
        value={values[name] || ''}
        onChange={(e) => set(name, e.target.value)}
        maxLength={name === 'title' ? 200 : undefined}
        {...extra}
      />
    </label>
  );
  const select = (
    name: string,
    label: string,
    options: { value: string; label: string }[],
  ) => (
    <label className="form-field" key={name}>
      <span>{label}</span>
      <Choice
        label={label}
        value={values[name] || options[0]?.value || ''}
        onChange={(v) => set(name, v)}
        options={options}
      />
    </label>
  );
  const submit = async (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!kind) return;
    setError('');
    try {
      const data: Partial<Item> & Pick<Item, 'kind' | 'title'> = {
        kind,
        title: (values.title || '').trim(),
      };
      const fields = new Set(['notes', 'category']);
      if (monetary) fields.add('amount');
      if (
        scheduled ||
        ['expense', 'income', 'transfer', 'inventory', 'note'].includes(kind)
      )
        fields.add('date');
      if (['task', 'event'].includes(kind)) {
        ['time', 'priority', 'repeat', 'reminder', 'subtasks'].forEach((f) =>
          fields.add(f),
        );
      }
      if (['bill', 'subscription'].includes(kind)) {
        ['repeat', 'reminder', 'installmentCount'].forEach((f) =>
          fields.add(f),
        );
      }
      if (
        [
          'expense',
          'income',
          'transfer',
          'bill',
          'subscription',
          'debt',
        ].includes(kind)
      )
        fields.add('accountId');
      if (kind === 'transfer') fields.add('toAccountId');
      if (kind === 'account') fields.add('balance');
      if (kind === 'debt') fields.add('status');
      if (['shopping', 'stock'].includes(kind)) {
        fields.add('quantity');
        fields.add('unit');
        fields.add('priority');
        if (kind === 'shopping') fields.add('price');
        else fields.add('status');
      }
      if (['goal', 'habit'].includes(kind)) {
        fields.add('target');
        fields.add('current');
        fields.add('unit');
      }
      if (kind === 'vehicle') fields.add('mileage');
      if (['expense', 'task', 'event', 'bill'].includes(kind))
        fields.add('vehicleId');
      if (kind === 'inventory') {
        fields.add('endDate');
        fields.add('url');
      }
      const numeric = new Set([
        'amount',
        'balance',
        'quantity',
        'price',
        'target',
        'current',
        'reminder',
        'mileage',
        'installmentCount',
      ]);
      for (const f of fields) {
        const v = values[f];
        if (v !== undefined && v !== '') {
          if (f === 'subtasks') {
            data.subtasks = v
              .split('\n')
              .filter((t) => t.trim())
              .map((t) => {
                const existing = initial?.subtasks?.find(
                  (s) => s.title === t.trim(),
                );
                return (
                  existing || {
                    id: crypto.randomUUID(),
                    title: t.trim(),
                    done: false,
                  }
                );
              });
          } else if (numeric.has(f)) {
            const isMoney =
              ['amount', 'balance', 'price'].includes(f) ||
              (['target', 'current'].includes(f) && values.unit === 'TL');
            (data as unknown as Record<string, unknown>)[f] = isMoney
              ? Math.round(Number(v) * 100)
              : Number(v);
          } else (data as unknown as Record<string, unknown>)[f] = v;
        }
      }
      if (kind === 'subscription' && (!data.repeat || data.repeat === 'none'))
        data.repeat = 'monthly';
      if (
        kind === 'stock' &&
        !['available', 'low', 'out'].includes(data.status || '')
      )
        data.status = 'available';
      if (['shopping', 'stock'].includes(kind) && !data.unit)
        data.unit = 'adet';
      if (!initial) {
        data.done = false;
        if (kind === 'habit') data.completedDates = [];
      }
      const { kind: _, ...built } = data;
      const changes: ItemChanges = built;
      if (initial) {
        for (const f of fields) {
          if (values[f] === '' && initial[f as keyof Item] !== undefined)
            (changes as Record<string, unknown>)[f] =
              f === 'subtasks' ? [] : null;
        }
        for (const f of Object.keys(changes))
          if (
            JSON.stringify(changes[f as keyof Item]) ===
            JSON.stringify(initial[f as keyof Item])
          )
            delete changes[f as keyof Item];
        if (!Object.keys(changes).length) {
          onClose();
          return;
        }
      }
      const ok = await onSave(
        [
          initial
            ? { type: 'update', id: initial.id, changes }
            : { type: 'create', item: data },
        ],
        `${data.title} ${initial ? 'güncellenecek' : 'eklenecek'}.`,
      );
      if (ok) onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Alanları kontrol et.');
    }
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="record-dialog">
        <DialogHeader>
          <DialogTitle>
            {initial
              ? 'Kaydı düzenle'
              : kind
                ? `${labels[kind]} ekle`
                : 'Aklında ne var?'}
          </DialogTitle>
          <DialogDescription>
            {kind
              ? 'Detayları gir, Rota senin için bir arada tutsun.'
              : 'Eklemek istediğin kaydı seç.'}
          </DialogDescription>
        </DialogHeader>
        {!kind ? (
          <div className="kind-picker">
            {kinds.map((k) => (
              <button
                key={k}
                onClick={() => {
                  setKind(k);
                  if (k === 'subscription') set('repeat', 'monthly');
                  if (['stock', 'shopping'].includes(k)) set('unit', 'adet');
                  if (k === 'stock') set('status', 'available');
                  if (k === 'habit') set('unit', 'kez');
                }}
              >
                <Plus size={17} />
                {labels[k]}
              </button>
            ))}
          </div>
        ) : (
          <form onSubmit={submit} className="record-form">
            <div className="form-grid">
              <div className="full">
                {field(
                  'title',
                  kind === 'debt' ? 'Kişi adı' : 'Başlık',
                  'text',
                  true,
                )}
              </div>
              {monetary &&
                field(
                  'amount',
                  kind === 'bill' ? 'Dönem / taksit tutarı (TL)' : 'Tutar (TL)',
                  'number',
                  kind !== 'inventory',
                  { min: 0.01, step: 0.01 },
                )}
              {initial?.purchaseLines && initial.purchaseLines.length > 0 && (
                <div
                  className="full"
                  style={{
                    background: '#f8fafc',
                    padding: '12px 14px',
                    borderRadius: '8px',
                    border: '1px solid #e2e8f0',
                  }}
                >
                  <div
                    style={{
                      fontSize: '13px',
                      fontWeight: 600,
                      marginBottom: '6px',
                      color: '#1e293b',
                    }}
                  >
                    Alışveriş Kalemleri ({initial.purchaseLines.length} ürün)
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '4px',
                      fontSize: '12px',
                      color: '#64748b',
                    }}
                  >
                    {initial.purchaseLines.map((pl, idx) => (
                      <div
                        key={pl.id || idx}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                        }}
                      >
                        <span>
                          {pl.title}
                          {pl.quantity
                            ? ` (${pl.quantity} ${pl.unit || 'adet'})`
                            : ''}{' '}
                          · {pl.category || 'Diğer'}
                        </span>
                        <span style={{ fontWeight: 500, color: '#0f172a' }}>
                          {money(pl.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {kind === 'account' &&
                field('balance', 'Başlangıç bakiyesi (TL)', 'number', true, {
                  step: 0.01,
                })}
              {select(
                'category',
                'Kategori',
                (kind === 'account'
                  ? ['Nakit', 'Banka', 'Kart']
                  : kind === 'stock'
                    ? ['Mutfak', 'Temizlik', 'Banyo', 'Diğer']
                    : kind === 'inventory'
                      ? ['Elektronik', 'Mobilya', 'Beyaz eşya', 'Diğer']
                      : categories
                ).map((c) => ({ value: c, label: c })),
              )}
              {(scheduled ||
                ['expense', 'income', 'transfer', 'inventory'].includes(
                  kind,
                )) &&
                field(
                  'date',
                  kind === 'inventory'
                    ? 'Satın alma tarihi'
                    : kind === 'goal'
                      ? 'Hedef tarihi'
                      : kind === 'vehicle'
                        ? 'Sonraki işlem tarihi'
                        : 'Tarih',
                  'date',
                  true,
                )}
              {['task', 'event'].includes(kind) &&
                field('time', 'Saat', 'time')}
              {['task', 'event', 'shopping'].includes(kind) &&
                select('priority', 'Öncelik', [
                  { value: 'normal', label: 'Normal' },
                  { value: 'high', label: 'Yüksek' },
                  { value: 'low', label: 'Düşük' },
                ])}
              {['task', 'event', 'bill', 'subscription'].includes(kind) &&
                select(
                  'repeat',
                  'Tekrar',
                  kind === 'subscription'
                    ? [
                        { value: 'monthly', label: 'Her ay' },
                        { value: 'yearly', label: 'Her yıl' },
                      ]
                    : [
                        { value: 'none', label: 'Tek sefer' },
                        { value: 'daily', label: 'Her gün' },
                        { value: 'weekly', label: 'Her hafta' },
                        { value: 'monthly', label: 'Her ay' },
                        { value: 'yearly', label: 'Her yıl' },
                      ],
                )}
              {['task', 'event', 'bill', 'subscription'].includes(kind) &&
                select('reminder', 'Hatırlatma', [
                  { value: '0', label: 'Tam zamanında' },
                  { value: '15', label: '15 dakika önce' },
                  { value: '30', label: '30 dakika önce' },
                  { value: '60', label: '1 saat önce' },
                  { value: '1440', label: '1 gün önce' },
                ])}
              {kind === 'bill' &&
                field(
                  'installmentCount',
                  'Taksit sayısı (isteğe bağlı)',
                  'number',
                  false,
                  { min: 1, max: 360, step: 1 },
                )}
              {[
                'expense',
                'income',
                'transfer',
                'bill',
                'subscription',
                'debt',
              ].includes(kind) &&
                select(
                  'accountId',
                  kind === 'transfer' ? 'Çıkış hesabı' : 'Hesap',
                  [
                    { value: '', label: 'Hesapsız kayıt' },
                    ...accounts.map((i) => ({ value: i.id, label: i.title })),
                  ],
                )}
              {kind === 'transfer' &&
                select('toAccountId', 'Giriş hesabı', [
                  { value: '', label: 'Hesap seç' },
                  ...accounts.map((i) => ({ value: i.id, label: i.title })),
                ])}
              {kind === 'debt' &&
                select('status', 'Tür', [
                  { value: 'receivable', label: 'Alacağım var' },
                  { value: 'payable', label: 'Borcum var' },
                ])}
              {['shopping', 'stock'].includes(kind) &&
                field('quantity', 'Miktar', 'number', true, {
                  min: 0,
                  step: 0.1,
                })}
              {['shopping', 'stock', 'goal', 'habit'].includes(kind) &&
                field('unit', 'Birim (TL, adet, kitap…)', 'text', true)}
              {kind === 'shopping' &&
                field('price', 'Tahmini birim fiyat (TL)', 'number', false, {
                  min: 0,
                  step: 0.01,
                })}
              {kind === 'stock' &&
                select('status', 'Stok durumu', [
                  { value: 'available', label: 'Yeterli' },
                  { value: 'low', label: 'Azalıyor' },
                  { value: 'out', label: 'Bitti' },
                ])}
              {['goal', 'habit'].includes(kind) &&
                field('target', 'Hedef miktar', 'number', kind === 'goal', {
                  min: 0.01,
                  step: 0.01,
                })}
              {kind === 'goal' &&
                field('current', 'Mevcut ilerleme', 'number', false, {
                  min: 0,
                  step: 0.01,
                })}
              {kind === 'vehicle' &&
                field('mileage', 'Kilometre', 'number', true, {
                  min: 0,
                  step: 1,
                })}
              {['expense', 'task', 'event', 'bill'].includes(kind) &&
                select('vehicleId', 'İlgili araç', [
                  { value: '', label: 'Araçla ilgili değil' },
                  ...state.items
                    .filter((i) => i.kind === 'vehicle')
                    .map((i) => ({ value: i.id, label: i.title })),
                ])}
              {kind === 'inventory' && (
                <>
                  {field('endDate', 'Garanti bitiş tarihi', 'date')}
                  {field('url', 'Belge bağlantısı', 'url')}
                </>
              )}
              {['task', 'event'].includes(kind) && (
                <label className="form-field full">
                  <span>Alt görevler (her satıra bir tane)</span>
                  <Textarea
                    value={values.subtasks || ''}
                    onChange={(e) => set('subtasks', e.target.value)}
                    rows={3}
                  />
                </label>
              )}
              <label className="form-field full">
                <span>{kind === 'note' ? 'Notun' : 'Açıklama / detaylar'}</span>
                <Textarea
                  value={values.notes || ''}
                  onChange={(e) => set('notes', e.target.value)}
                  rows={kind === 'note' ? 6 : 3}
                  maxLength={10000}
                />
              </label>
            </div>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <div className="form-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={onClose}
              >
                Vazgeç
              </button>
              <button type="submit" className="primary-button" disabled={busy}>
                <Save size={17} />
                {busy ? 'Kaydediliyor…' : 'Kaydet'}
              </button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
