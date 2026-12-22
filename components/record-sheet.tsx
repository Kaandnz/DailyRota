'use client';
import { useState } from 'react';
import { ExternalLink, Plus, X } from 'lucide-react';
import { Sheet } from '@/components/ui/sheet';
import {
  Chips,
  DatePicker,
  Field,
  MoneyInput,
  SelectInput,
  TextInput,
  Tick,
  type Option,
} from '@/components/ui/fields';
import {
  categories,
  labels,
  type Item,
  type Kind,
  type State,
} from '@/lib/core/types';
import {
  createDraft,
  draftOperation,
  draftSummary,
  type Draft,
} from '@/lib/core/draft';
import { money } from '@/lib/core/date';
import { spendingCategory } from '@/lib/core/categorize';
import { aisleOf } from '@/lib/core/shopping';
import { parseAmountInput } from '@/lib/core/amount';
import { payItem, toggleItem, type Editor, type ViewProps } from './records';
import { isPayment } from '@/lib/core/insights';

const picker: [title: string, kinds: [Kind, string][]][] = [
  [
    'Para',
    [
      ['expense', 'Gider'],
      ['income', 'Gelir'],
      ['transfer', 'Hesaplar arası'],
      ['bill', 'Fatura veya taksit'],
      ['subscription', 'Abonelik'],
      ['debt', 'Borç veya alacak'],
      ['account', 'Hesap'],
      ['budget', 'Kategori sınırı'],
    ],
  ],
  [
    'Plan',
    [
      ['task', 'Yapılacak iş'],
      ['event', 'Randevu'],
      ['habit', 'Alışkanlık'],
      ['goal', 'Hedef'],
      ['note', 'Not'],
    ],
  ],
  [
    'Ev',
    [
      ['shopping', 'Alışveriş ürünü'],
      ['stock', 'Evdeki ürün'],
      ['inventory', 'Eşya ve garanti'],
      ['vehicle', 'Araç'],
    ],
  ],
];
const titleLabel: Partial<Record<Kind, [string, string]>> = {
  debt: ['Kişi', 'Ahmet'],
  expense: ['Ne için?', 'Boş bırakırsan kategori yazılır'],
  income: ['Nereden?', 'Boş bırakırsan kategori yazılır'],
  transfer: ['Açıklama', 'Transfer'],
  task: ['Ne yapılacak?', 'Halı yıkamaya ver'],
  event: ['Randevu', 'Dişçi'],
  habit: ['Alışkanlık', 'Kitap oku'],
  goal: ['Ne için?', 'Tatil birikimi'],
  shopping: ['Ürün', 'Süt'],
  stock: ['Ürün', 'Kahve'],
  bill: ['Fatura', 'Elektrik'],
  subscription: ['Abonelik', 'Spotify'],
  inventory: ['Eşya', 'Buzdolabı'],
  vehicle: ['Araç', 'Clio'],
  account: ['Hesap adı', 'Maaş hesabı'],
  note: ['Başlık', 'Boş bırakırsan ilk satır yazılır'],
};
const categoryOptions: Partial<Record<Kind, string[]>> = {
  account: ['Banka', 'Nakit', 'Kart', 'Birikim'],
  stock: ['Mutfak', 'Temizlik', 'Banyo', 'Diğer'],
  inventory: ['Elektronik', 'Beyaz eşya', 'Mobilya', 'Diğer'],
  income: ['Maaş', 'Ek gelir', 'Kira', 'Satış', 'Diğer'],
  shopping: [
    'Manav',
    'Süt ve kahvaltılık',
    'Fırın',
    'Et ve balık',
    'Temel gıda',
    'İçecek',
    'Atıştırmalık',
    'Temizlik',
    'Kişisel bakım',
    'Diğer',
  ],
  task: ['Kişisel', 'İş', 'Ev', 'Bakım', 'Sağlık', 'Ulaşım', 'Diğer'],
  event: ['Kişisel', 'İş', 'Sağlık', 'Aile', 'Özel gün', 'Ulaşım', 'Diğer'],
  vehicle: ['Bakım', 'Muayene', 'Sigorta', 'Vergi', 'Diğer'],
  goal: ['Birikim', 'Kişisel', 'Sağlık', 'Eğitim', 'Diğer'],
  note: ['Kişisel', 'İş', 'Ev', 'Alışveriş', 'Fikir', 'Diğer'],
};
const spending = categories.filter((c) => c !== 'Maaş');
const reminders: Option[] = [
  { value: '', label: 'Hatırlatma yok' },
  { value: '0', label: 'Tam zamanında' },
  { value: '15', label: '15 dakika önce' },
  { value: '30', label: '30 dakika önce' },
  { value: '60', label: '1 saat önce' },
  { value: '1440', label: '1 gün önce' },
  { value: '4320', label: '3 gün önce' },
];
const repeatOptions: Option[] = [
  { value: 'none', label: 'Tekrarlanmaz' },
  { value: 'daily', label: 'Her gün' },
  { value: 'weekly', label: 'Her hafta' },
  { value: 'monthly', label: 'Her ay' },
  { value: 'yearly', label: 'Her yıl' },
];
const plain = (list: string[]): Option[] =>
  list.map((value) => ({ value, label: value }));
const withCurrent = (options: Option[], value: string): Option[] =>
  value && !options.some((o) => o.value === value)
    ? [...options, { value, label: value }]
    : options;

export function KindPicker({
  open,
  onPick,
  onClose,
}: {
  open: boolean;
  onPick: (kind: Kind) => void;
  onClose: () => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title="Ne ekliyorsun?">
      {picker.map(([title, kinds]) => (
        <section className="picker" key={title}>
          <h3>{title}</h3>
          <div>
            {kinds.map(([kind, label]) => (
              <button key={kind} onClick={() => onPick(kind)}>
                {label}
              </button>
            ))}
          </div>
        </section>
      ))}
    </Sheet>
  );
}

export function RecordSheet({
  editor,
  open,
  onClose,
  props,
}: {
  editor: Editor & { kind: Kind };
  open: boolean;
  onClose: () => void;
  props: ViewProps;
}) {
  const { state, act } = props;
  const { kind } = editor;
  // Panel açıkken eşitleme kaydı değiştirse bile form ilk hâliyle kıyaslanır.
  const [initial] = useState(editor.item);
  const [draft, setDraft] = useState<Draft>(() =>
    createDraft(
      kind,
      {
        ...(!editor.item && usualAccount(state, kind)),
        ...editor.defaults,
        ...editor.item,
      },
      !!editor.item,
    ),
  );
  // Kategori elle seçilmediyse gider adından tahmin edilir.
  const [guessing, setGuessing] = useState(
    !editor.item &&
      ['expense', 'shopping'].includes(kind) &&
      !editor.defaults?.category,
  );
  const [error, setError] = useState('');
  const live = state.items.find((i) => i.id === initial?.id);
  const set = (changes: Partial<Draft>) => {
    setError('');
    if (changes.category) setGuessing(false);
    const guess =
      guessing &&
      changes.title !== undefined &&
      (kind === 'shopping'
        ? aisleOf({ title: changes.title })
        : spendingCategory(changes.title));
    setDraft((current) => ({
      ...current,
      ...(guess && { category: guess }),
      ...changes,
    }));
  };
  const save = (event: React.SyntheticEvent) => {
    event.preventDefault();
    try {
      const operation = draftOperation(draft, initial);
      if (!operation || act([operation], draftSummary(draft, initial)))
        onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Alanları kontrol et.');
    }
  };
  const remove = () => {
    if (
      initial &&
      act([{ type: 'delete', id: initial.id }], `${initial.title} silindi`)
    )
      onClose();
  };
  return (
    <Sheet
      open={open}
      onClose={onClose}
      focusFirst={!initial}
      title={initial ? labels[kind] : `Yeni ${lower(labels[kind])}`}
      footer={
        <div className="form-foot">
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          {initial && (
            <button
              type="button"
              className="button danger-text"
              onClick={remove}
            >
              Sil
            </button>
          )}
          <button type="submit" form="kayit-formu" className="button grow">
            Kaydet
          </button>
        </div>
      }
    >
      {live && <QuickActions item={live} props={props} onDone={onClose} />}
      <form id="kayit-formu" className="form" onSubmit={save} noValidate>
        <RecordFields
          draft={draft}
          set={set}
          state={state}
          editing={!!initial}
        />
      </form>
    </Sheet>
  );
}
/** Son harekette hangi hesap kullanıldıysa yeni kayıt da onunla başlar. */
function usualAccount(state: State, kind: Kind): Partial<Item> {
  if (kind === 'transfer') {
    // İki hesap varsa yön bellidir; ters olan tek dokunuşla değişir.
    const accounts = state.items.filter((i) => i.kind === 'account');
    return accounts.length === 2
      ? { accountId: accounts[0].id, toAccountId: accounts[1].id }
      : {};
  }
  if (!['expense', 'income'].includes(kind)) return {};
  const last = state.items
    .filter((i) => i.kind === kind)
    .reduce<Item | undefined>(
      (a, b) => (!a || b.createdAt >= a.createdAt ? b : a),
      undefined,
    );
  return last?.accountId ? { accountId: last.accountId } : {};
}
const lower = (text: string) => text.toLocaleLowerCase('tr-TR');

/** Kaydı açmışken en sık yapılan iş: bitirmek veya ödemek. */
function QuickActions({
  item,
  props,
  onDone,
}: {
  item: Item;
  props: ViewProps;
  onDone: () => void;
}) {
  if (isPayment(item))
    return item.done ? (
      <p className="notice">Bu ödeme tamamlandı.</p>
    ) : (
      <button
        className="button quiet wide"
        onClick={() => {
          payItem(item, props.act);
          onDone();
        }}
      >
        {item.status === 'receivable' ? 'Tahsil edildi' : 'Ödendi'} olarak
        işaretle, {money(item.amount)}
      </button>
    );
  if (['task', 'event'].includes(item.kind))
    return (
      <button
        className="button quiet wide"
        onClick={() => {
          toggleItem(item, props.act);
          onDone();
        }}
      >
        {item.done ? 'Yeniden aç' : 'Tamamlandı olarak işaretle'}
      </button>
    );
  return null;
}

export function RecordFields({
  draft,
  set,
  state,
  editing,
}: {
  draft: Draft;
  set: (changes: Partial<Draft>) => void;
  state: State;
  editing: boolean;
}) {
  const { kind } = draft;
  const accounts = state.items.filter((i) => i.kind === 'account');
  const vehicles = state.items.filter((i) => i.kind === 'vehicle');
  const moneyFirst = [
    'expense',
    'income',
    'transfer',
    'bill',
    'subscription',
    'debt',
    'budget',
  ].includes(kind);
  const [label, placeholder] = titleLabel[kind] || ['Ad', ''];
  const titleField = kind !== 'budget' && (
    <Field label={label}>
      {(id) => (
        <TextInput
          id={id}
          value={draft.title}
          placeholder={placeholder}
          maxLength={200}
          autoComplete="off"
          autoCapitalize="sentences"
          enterKeyHint="done"
          onChange={(e) => set({ title: e.target.value })}
        />
      )}
    </Field>
  );
  const accountOptions = [
    { value: '', label: 'Hesap seçme' },
    ...accounts.map((a) => ({ value: a.id, label: a.title })),
  ];
  const categoryList = withCurrent(
    plain(
      categoryOptions[kind] ||
        (kind === 'expense' ? rankCategories(state) : spending),
    ),
    draft.category,
  );
  const category = ![
    'transfer',
    'debt',
    'habit',
    'vehicle',
    'subscription',
  ].includes(kind) && (
    <Chips
      label={
        kind === 'account'
          ? 'Tür'
          : kind === 'shopping'
            ? 'Reyon'
            : 'Kategori'
      }
      options={categoryList}
      value={draft.category}
      onChange={(value) => set({ category: value })}
    />
  );
  const notes = (rows = 3, text = 'Not') => (
    <Field label={text}>
      {(id) => (
        <textarea
          id={id}
          className="input"
          rows={rows}
          maxLength={10000}
          value={draft.notes}
          onChange={(e) => set({ notes: e.target.value })}
        />
      )}
    </Field>
  );
  const account = (text = 'Hesap') =>
    accounts.length > 0 && (
      <Chips
        label={text}
        options={accountOptions}
        value={draft.accountId}
        onChange={(value) => set({ accountId: value })}
      />
    );
  const vehicle = vehicles.length > 0 && (
    <Field label="Araç">
      {(id) => (
        <SelectInput
          id={id}
          value={draft.vehicleId}
          onChange={(value) => set({ vehicleId: value })}
          options={[
            { value: '', label: 'Araçla ilgili değil' },
            ...vehicles.map((v) => ({ value: v.id, label: v.title })),
          ]}
        />
      )}
    </Field>
  );
  const reminder = (
    <Field
      label="Hatırlatma"
      hint={
        !draft.time && draft.reminder !== ''
          ? 'Saat yoksa hatırlatma sabah 09:00’a göre hesaplanır.'
          : undefined
      }
    >
      {(id) => (
        <SelectInput
          id={id}
          value={draft.reminder}
          onChange={(value) => set({ reminder: value })}
          options={withCurrent(reminders, draft.reminder)}
        />
      )}
    </Field>
  );

  if (moneyFirst)
    return (
      <>
        <MoneyInput
          big
          aria-label="Tutar"
          value={draft.amount}
          onChange={(amount) => set({ amount })}
          enterKeyHint="next"
        />
        {kind === 'debt' && (
          <Chips
            label="Yön"
            showLabel={false}
            value={draft.status}
            onChange={(status) => set({ status })}
            options={[
              { value: 'receivable', label: 'Bana borçlu' },
              { value: 'payable', label: 'Ben borçluyum' },
            ]}
          />
        )}
        {titleField}
        {kind === 'transfer' ? (
          accounts.length < 2 ? (
            <p className="notice">
              Transfer için en az iki hesap gerekiyor. Önce Finans, Hesaplar
              bölümünden hesap ekle.
            </p>
          ) : (
            <>
              <Chips
                label="Nereden"
                options={accountOptions.slice(1)}
                value={draft.accountId}
                onChange={(accountId) =>
                  set({
                    accountId,
                    // Aynı hesap seçilince yön değişir.
                    ...(accountId === draft.toAccountId && {
                      toAccountId: draft.accountId,
                    }),
                  })
                }
              />
              <Chips
                label="Nereye"
                options={accountOptions
                  .slice(1)
                  .filter((o) => o.value !== draft.accountId)}
                value={draft.toAccountId}
                onChange={(toAccountId) => set({ toAccountId })}
              />
            </>
          )
        ) : (
          kind !== 'bill' && category
        )}
        {kind !== 'budget' && (
          <DatePicker
            label={
              kind === 'bill' || kind === 'subscription'
                ? 'Sıradaki ödeme günü'
                : kind === 'debt'
                  ? 'Vade'
                  : 'Tarih'
            }
            quick={
              ['bill', 'subscription', 'debt'].includes(kind) ? [0, 7] : [0, -1]
            }
            value={draft.date}
            onChange={(date) => set({ date })}
          />
        )}
        {['bill', 'subscription'].includes(kind) && (
          <Chips
            label="Tekrar"
            value={draft.repeat}
            onChange={(repeat) => set({ repeat })}
            options={
              kind === 'subscription'
                ? repeatOptions.slice(3)
                : repeatOptions.filter((o) => o.value !== 'daily')
            }
          />
        )}
        {kind === 'bill' && (
          <Field
            label="Taksit sayısı"
            hint="Taksitliyse toplam taksit; yazdığın tutar bir taksidin tutarıdır."
          >
            {(id) => (
              <TextInput
                id={id}
                inputMode="numeric"
                placeholder="Taksitli değil"
                value={draft.installmentCount}
                onChange={(e) =>
                  set({
                    installmentCount: e.target.value.replace(/\D/g, ''),
                    ...(e.target.value && draft.repeat === 'none'
                      ? { repeat: 'monthly' }
                      : {}),
                  })
                }
              />
            )}
          </Field>
        )}
        {!['transfer', 'budget'].includes(kind) && account()}
        {draft.lines.length > 0 || kind === 'expense' ? (
          <Lines draft={draft} set={set} />
        ) : null}
        {kind !== 'budget' && (
          <details className="more" open={editing && !!draft.notes}>
            <summary>Ayrıntılar</summary>
            <div className="form">
              {kind === 'bill' && category}
              {['bill', 'subscription'].includes(kind) && reminder}
              {['expense', 'bill'].includes(kind) && vehicle}
              {notes()}
            </div>
          </details>
        )}
        {kind === 'debt' && !editing && (
          <p className="hint">
            Borç kaydı hesap bakiyeni değiştirmez. Ödediğinde veya tahsil
            ettiğinde gelir ya da gider yazılır.
          </p>
        )}
      </>
    );

  if (kind === 'task' || kind === 'event')
    return (
      <>
        {titleField}
        <DatePicker
          label="Gün"
          allowEmpty={kind === 'task'}
          value={draft.date}
          onChange={(date) =>
            set(date ? { date } : { date, time: '', repeat: 'none' })
          }
        />
        {draft.date && (
          <div className="pair">
            <Field label="Saat">
              {(id) => (
                <TextInput
                  id={id}
                  type="time"
                  value={draft.time}
                  onChange={(e) => set({ time: e.target.value })}
                />
              )}
            </Field>
            <Field label="Tekrar">
              {(id) => (
                <SelectInput
                  id={id}
                  value={draft.repeat}
                  onChange={(repeat) => set({ repeat })}
                  options={repeatOptions}
                />
              )}
            </Field>
          </div>
        )}
        <Chips
          label="Öncelik"
          value={draft.priority}
          onChange={(priority) => set({ priority })}
          options={[
            { value: 'normal', label: 'Normal' },
            { value: 'high', label: 'Önemli' },
            { value: 'low', label: 'Acelesi yok' },
          ]}
        />
        <Subtasks draft={draft} set={set} />
        <details
          className="more"
          open={editing && (!!draft.notes || !!draft.vehicleId)}
        >
          <summary>Ayrıntılar</summary>
          <div className="form">
            {category}
            {draft.date && reminder}
            {vehicle}
            {notes()}
          </div>
        </details>
      </>
    );

  if (kind === 'shopping' || kind === 'stock')
    return (
      <>
        {titleField}
        <div className="pair">
          <Field label="Miktar">
            {(id) => (
              <TextInput
                id={id}
                inputMode="decimal"
                value={draft.quantity}
                onChange={(e) => set({ quantity: e.target.value })}
              />
            )}
          </Field>
          <Field label="Birim">
            {(id) => (
              <SelectInput
                id={id}
                value={draft.unit || 'adet'}
                onChange={(unit) => set({ unit })}
                options={withCurrent(
                  plain([
                    'adet',
                    'kg',
                    'gram',
                    'litre',
                    'paket',
                    'şişe',
                    'kutu',
                    'demet',
                  ]),
                  draft.unit,
                )}
              />
            )}
          </Field>
        </div>
        {kind === 'shopping' ? (
          <Field label="Birim fiyat (tahmini)">
            {(id) => (
              <MoneyInput
                id={id}
                value={draft.price}
                onChange={(price) => set({ price })}
              />
            )}
          </Field>
        ) : (
          <Chips
            label="Durum"
            value={draft.status || 'available'}
            onChange={(status) => set({ status })}
            options={[
              { value: 'available', label: 'Var' },
              { value: 'low', label: 'Azalıyor' },
              { value: 'out', label: 'Bitti' },
            ]}
          />
        )}
        {category}
        {notes(2)}
      </>
    );

  if (kind === 'goal')
    return (
      <>
        {titleField}
        <Chips
          label="Ölçü"
          value={draft.unit === 'TL' ? 'TL' : 'other'}
          onChange={(value) =>
            set({
              unit: value === 'TL' ? 'TL' : 'kitap',
              target: '',
              current: '',
            })
          }
          options={[
            { value: 'TL', label: 'Para' },
            { value: 'other', label: 'Başka bir şey' },
          ]}
        />
        {draft.unit === 'TL' ? (
          <div className="pair">
            <Field label="Hedef tutar">
              {(id) => (
                <MoneyInput
                  id={id}
                  value={draft.target}
                  onChange={(target) => set({ target })}
                />
              )}
            </Field>
            <Field label="Şu an biriken">
              {(id) => (
                <MoneyInput
                  id={id}
                  value={draft.current}
                  onChange={(current) => set({ current })}
                />
              )}
            </Field>
          </div>
        ) : (
          <div className="trio">
            <Field label="Hedef">
              {(id) => (
                <TextInput
                  id={id}
                  inputMode="numeric"
                  value={draft.target}
                  onChange={(e) => set({ target: e.target.value })}
                />
              )}
            </Field>
            <Field label="Şu an">
              {(id) => (
                <TextInput
                  id={id}
                  inputMode="numeric"
                  value={draft.current}
                  onChange={(e) => set({ current: e.target.value })}
                />
              )}
            </Field>
            <Field label="Birim">
              {(id) => (
                <TextInput
                  id={id}
                  value={draft.unit}
                  placeholder="kitap, km…"
                  onChange={(e) => set({ unit: e.target.value })}
                />
              )}
            </Field>
          </div>
        )}
        <DatePicker
          label="Ne zamana kadar?"
          quick={[30, 90, 365]}
          allowEmpty
          value={draft.date}
          onChange={(date) => set({ date })}
        />
        {notes(2)}
      </>
    );

  if (kind === 'habit')
    return (
      <>
        {titleField}
        <Chips
          label="Haftada kaç gün?"
          value={draft.unit === 'gün' && draft.target ? draft.target : ''}
          onChange={(target) => set({ target, unit: 'gün' })}
          options={[
            { value: '', label: 'Hedef koyma' },
            ...[7, 5, 4, 3, 2, 1].map((n) => ({
              value: String(n),
              label: n === 7 ? 'Her gün' : `${n} gün`,
            })),
          ]}
        />
        {notes(2)}
      </>
    );

  if (kind === 'account')
    return (
      <>
        {titleField}
        {category}
        <Field
          label="Başlangıç bakiyesi"
          hint="Hesaba bağladığın gelir, gider ve transferler bunun üzerine işlenir."
        >
          {(id) => (
            <MoneyInput
              id={id}
              value={draft.balance}
              onChange={(balance) => set({ balance })}
            />
          )}
        </Field>
        <label className="check-line">
          <Tick
            checked={draft.negative}
            label="Bakiye eksi"
            onChange={(negative) => set({ negative })}
          />
          Bakiye eksi (kart borcu, ek hesap)
        </label>
        {notes(2)}
      </>
    );

  if (kind === 'vehicle')
    return (
      <>
        {titleField}
        <Field label="Kilometre">
          {(id) => (
            <TextInput
              id={id}
              inputMode="numeric"
              value={draft.mileage}
              onChange={(e) => set({ mileage: e.target.value })}
            />
          )}
        </Field>
        <Chips
          label="Sıradaki işlem"
          options={withCurrent(plain(categoryOptions.vehicle!), draft.category)}
          value={draft.category}
          onChange={(value) => set({ category: value })}
        />
        <DatePicker
          label="İşlem tarihi"
          quick={[30, 180]}
          allowEmpty
          value={draft.date}
          onChange={(date) => set({ date })}
        />
        {notes(2, 'Plaka, model, not')}
      </>
    );

  if (kind === 'inventory')
    return (
      <>
        {titleField}
        {category}
        <Field label="Fiyatı">
          {(id) => (
            <MoneyInput
              id={id}
              value={draft.amount}
              onChange={(amount) => set({ amount })}
            />
          )}
        </Field>
        <DatePicker
          label="Satın alma tarihi"
          quick={[0]}
          allowEmpty
          value={draft.date}
          onChange={(date) => set({ date })}
        />
        <DatePicker
          label="Garanti bitişi"
          quick={[365, 730]}
          allowEmpty
          value={draft.endDate}
          onChange={(endDate) => set({ endDate })}
        />
        <Field label="Fatura veya garanti belgesi bağlantısı">
          {(id) => (
            <TextInput
              id={id}
              type="url"
              inputMode="url"
              placeholder="https://"
              value={draft.url}
              onChange={(e) => set({ url: e.target.value })}
            />
          )}
        </Field>
        {/^https?:\/\//i.test(draft.url) && (
          <a
            className="link-button"
            href={draft.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            Belgeyi aç <ExternalLink size={16} />
          </a>
        )}
        {notes(2)}
      </>
    );

  return (
    <>
      {notes(8)}
      {titleField}
      {category}
    </>
  );
}

/** En çok kullandığın gider kategorileri başta. */
function rankCategories(state: State): string[] {
  const used = new Map<string, number>();
  for (const item of state.items)
    if (item.kind === 'expense' && item.category)
      used.set(item.category, (used.get(item.category) || 0) + 1);
  const known = [
    ...new Set([...spending, ...[...used.keys()].filter((c) => c.length < 30)]),
  ];
  return known
    .map((name, n) => ({ name, n, count: used.get(name) || 0 }))
    .sort((a, b) => b.count - a.count || a.n - b.n)
    .map((c) => c.name);
}

function Subtasks({
  draft,
  set,
}: {
  draft: Draft;
  set: (changes: Partial<Draft>) => void;
}) {
  const [text, setText] = useState('');
  const add = () => {
    if (!text.trim()) return;
    set({
      subtasks: [
        ...draft.subtasks,
        { id: crypto.randomUUID(), title: text.trim(), done: false },
      ],
    });
    setText('');
  };
  return (
    <div className="field">
      <span className="field-label">Adımlar</span>
      {draft.subtasks.length > 0 && (
        <ul className="steps">
          {draft.subtasks.map((step) => (
            <li key={step.id}>
              <Tick
                checked={step.done}
                label={step.title}
                onChange={(done) =>
                  set({
                    subtasks: draft.subtasks.map((s) =>
                      s.id === step.id ? { ...s, done } : s,
                    ),
                  })
                }
              />
              <input
                className="input bare"
                aria-label="Adım"
                value={step.title}
                maxLength={200}
                onChange={(e) =>
                  set({
                    subtasks: draft.subtasks.map((s) =>
                      s.id === step.id ? { ...s, title: e.target.value } : s,
                    ),
                  })
                }
              />
              <button
                type="button"
                className="icon-button"
                aria-label={`${step.title} adımını sil`}
                onClick={() =>
                  set({
                    subtasks: draft.subtasks.filter((s) => s.id !== step.id),
                  })
                }
              >
                <X size={18} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="inline-add">
        <TextInput
          aria-label="Yeni adım"
          placeholder="Adım ekle"
          value={text}
          maxLength={200}
          enterKeyHint="done"
          onChange={(e) => setText(e.target.value)}
          onBlur={add}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add();
            }
          }}
        />
        <button
          type="button"
          className="button quiet"
          aria-label="Adımı ekle"
          onClick={add}
        >
          <Plus size={18} />
        </button>
      </div>
    </div>
  );
}

/** Tek gideri ürünlere bölmek için satırlar; toplamı aşamaz. */
function Lines({
  draft,
  set,
}: {
  draft: Draft;
  set: (changes: Partial<Draft>) => void;
}) {
  const total = parseAmountInput(draft.amount) || 0;
  const used = draft.lines.reduce(
    (sum, l) => sum + (parseAmountInput(l.amount) || 0),
    0,
  );
  const update = (id: string, changes: Partial<Draft['lines'][number]>) =>
    set({
      lines: draft.lines.map((l) => (l.id === id ? { ...l, ...changes } : l)),
    });
  if (!draft.lines.length)
    return (
      <button
        type="button"
        className="link-button"
        onClick={() =>
          set({ lines: [{ id: crypto.randomUUID(), title: '', amount: '' }] })
        }
      >
        Ürünlere böl
      </button>
    );
  return (
    <div className="field">
      <span className="field-label">Ürünler</span>
      <ul className="steps lines">
        {draft.lines.map((line) => (
          <li key={line.id}>
            <input
              className="input bare"
              aria-label="Ürün"
              placeholder="Ürün"
              value={line.title}
              onChange={(e) => update(line.id, { title: e.target.value })}
            />
            <MoneyInput
              aria-label={`${line.title || 'Ürün'} tutarı`}
              value={line.amount}
              onChange={(amount) => update(line.id, { amount })}
            />
            <button
              type="button"
              className="icon-button"
              aria-label={`${line.title || 'Ürün'} satırını sil`}
              onClick={() =>
                set({ lines: draft.lines.filter((l) => l.id !== line.id) })
              }
            >
              <X size={18} />
            </button>
          </li>
        ))}
      </ul>
      <div className="lines-foot">
        <button
          type="button"
          className="link-button"
          onClick={() =>
            set({
              lines: [
                ...draft.lines,
                { id: crypto.randomUUID(), title: '', amount: '' },
              ],
            })
          }
        >
          Ürün ekle
        </button>
        {total > 0 && (
          <span className={used > total ? 'late' : undefined}>
            {used > total
              ? `${money(used - total)} fazla`
              : `${money(total - used)} açıkta`}
          </span>
        )}
      </div>
    </div>
  );
}
