'use client';
import { useState } from 'react';
import { ExternalLink, Plus } from 'lucide-react';
import { Sheet } from '@/components/ui/sheet';
import { Chips, MoneyInput, TextInput } from '@/components/ui/fields';
import { askConfirm } from '@/components/ui/confirm';
import { notify } from '@/components/ui/toast';
import type { Item, Operation, State } from '@/lib/core/types';
import { addDays, addMonths, money, today } from '@/lib/core/date';
import {
  amountToInput,
  number,
  parseAmountInput,
  parseQuantity,
} from '@/lib/core/amount';
import { shoppingTotal } from '@/lib/core/selectors';
import { dueLabel, relativeDay } from '@/lib/core/insights';
import {
  addProducts,
  aisleOf,
  finishShopping,
  inCart,
  missingStock,
  parseQuickProducts,
} from '@/lib/core/shopping';
import {
  Empty,
  ItemRow,
  LinkButton,
  Rows,
  Section,
  Split,
  stockStatus,
  type ViewProps,
} from './records';
import { Groups } from './finance';
import { cx } from '@/lib/utils';

export function House({ tab, ...props }: ViewProps & { tab: string }) {
  switch (tab) {
    case 'stock':
      return <Stock props={props} />;
    case 'maintenance':
      return <Chores props={props} />;
    case 'inventory':
      return <Inventory props={props} />;
    case 'vehicles':
      return <Vehicles props={props} />;
    default:
      return <Shopping props={props} />;
  }
}
const byAisle = (items: Item[]) => {
  const groups = new Map<string, Item[]>();
  for (const item of items) {
    const name = aisleOf(item);
    groups.set(name, [...(groups.get(name) || []), item]);
  }
  return [...groups].sort(
    ([a], [b]) =>
      Number(a === 'Diğer') - Number(b === 'Diğer') || a.localeCompare(b, 'tr'),
  );
};

function Shopping({ props }: { props: ViewProps }) {
  const { state, act } = props;
  const [text, setText] = useState('');
  const [finishing, setFinishing] = useState(false);
  const all = state.items.filter((i) => i.kind === 'shopping');
  const open = all.filter((i) => !i.done);
  const cart = all.filter(inCart);
  const bought = all
    .filter((i) => i.done && !inCart(i))
    .sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || ''));
  const missing = missingStock(state);
  const lastTrip = lastPurchases(state);
  const total = shoppingTotal(state.items);
  const cartTotal = cart.reduce(
    (s, i) => s + Math.round((i.price || 0) * (i.quantity ?? 1)),
    0,
  );
  const add = (event: React.SyntheticEvent) => {
    event.preventDefault();
    const products = parseQuickProducts(text);
    if (!products.length) return;
    const operations = addProducts(state, products);
    if (!operations.length)
      notify(
        products.length === 1
          ? `${products[0].title} zaten listede`
          : 'Hepsi zaten listede',
      );
    if (
      act(
        operations,
        products.length === 1
          ? `${products[0].title} listeye eklendi`
          : `${operations.length} ürün listeye eklendi`,
        // Peş peşe yazarken her ürün için bildirim çıkmasın; liste yeterli.
        products.length === 1,
      )
    )
      setText('');
  };
  return (
    <>
      <Split
        aside={
          <>
            {cart.length > 0 && (
              <section className="cart">
                <div className="section-head">
                  <h2>Sepette {cart.length} ürün</h2>
                  {cartTotal > 0 && (
                    <span className="amount">{money(cartTotal)}</span>
                  )}
                </div>
                <Rows items={cart} props={props} />
                <button
                  className="button wide"
                  onClick={() => setFinishing(true)}
                >
                  Alışverişi bitir
                </button>
              </section>
            )}
            {bought.length > 0 && (
              <div className="panel">
                <details className="done-block">
                  <summary>Daha önce alınan {bought.length} ürün</summary>
                  <Rows items={bought.slice(0, 60)} props={props} />
                  <LinkButton
                    onClick={() => {
                      void askConfirm({
                        title: 'Alınan ürünler silinsin mi?',
                        body: 'Yalnızca alışveriş geçmişi silinir. Giderlerin ve stokların kalır.',
                        action: 'Sil',
                        danger: true,
                      }).then((yes) => {
                        if (yes)
                          act(
                            bought
                              .slice(0, 100)
                              .map(
                                (i): Operation => ({
                                  type: 'delete',
                                  id: i.id,
                                }),
                              ),
                            'Alınan ürünler silindi',
                          );
                      });
                    }}
                  >
                    Geçmişi temizle
                  </LinkButton>
                </details>
              </div>
            )}
          </>
        }
      >
        <form className="quick-add" onSubmit={add}>
          <TextInput
            aria-label="Listeye ürün ekle"
            placeholder="2 litre süt, ekmek, yumurta"
            value={text}
            maxLength={1000}
            enterKeyHint="done"
            autoCapitalize="none"
            onChange={(e) => setText(e.target.value)}
          />
          <button className="button" type="submit" aria-label="Listeye ekle">
            <Plus size={20} />
          </button>
        </form>
        {(missing.length > 0 || (!open.length && lastTrip.length > 0)) && (
          <div className="suggest">
            {missing.length > 0 && (
              <button
                className="button quiet"
                onClick={() =>
                  act(missing, `${missing.length} eksik ürün listeye eklendi`)
                }
              >
                Evde eksilenleri ekle ({missing.length})
              </button>
            )}
            {!open.length && lastTrip.length > 0 && (
              <button
                className="button quiet"
                onClick={() =>
                  act(
                    addProducts(
                      state,
                      lastTrip.map((i) => ({
                        title: i.title,
                        quantity: i.quantity ?? 1,
                        unit: i.unit || 'adet',
                      })),
                    ),
                    `Geçen alışveriş listeye eklendi`,
                  )
                }
              >
                Geçen alışverişi tekrarla ({lastTrip.length})
              </button>
            )}
          </div>
        )}
        {!open.length && !cart.length && (
          <Empty>
            Liste boş. Yukarıya yaz ya da “süt ve ekmek lazım” diye söyle.
          </Empty>
        )}
        {open.length < 8 ? (
          <Rows items={byAisle(open).flatMap(([, i]) => i)} props={props} />
        ) : (
          <div className="aisles">
            {byAisle(open).map(([name, items]) => (
              <section className="day-group" key={name}>
                <h3>{name}</h3>
                <Rows items={items} props={props} />
              </section>
            ))}
          </div>
        )}
        {total > 0 && (
          <p className="total">
            Kalanlar tahminen <b>{money(total)}</b>
            {open.some((i) => !i.price) && ', fiyatı olmayanlar hariç'}
          </p>
        )}
      </Split>
      <FinishSheet
        key={cart.map((i) => i.id).join()}
        open={finishing && cart.length > 0}
        onClose={() => setFinishing(false)}
        cart={cart}
        estimate={cartTotal}
        props={props}
      />
    </>
  );
}
/** En son kapatılan alışverişteki ürünler. */
function lastPurchases(state: State): Item[] {
  const done = state.items.filter(
    (i) => i.kind === 'shopping' && i.done && i.completedAt && !inCart(i),
  );
  const latest = done
    .map((i) => today(new Date(i.completedAt!)))
    .sort()
    .at(-1);
  return done.filter((i) => today(new Date(i.completedAt!)) === latest);
}
function FinishSheet({
  open,
  onClose,
  cart,
  estimate,
  props,
}: {
  open: boolean;
  onClose: () => void;
  cart: Item[];
  estimate: number;
  props: ViewProps;
}) {
  const { state, act } = props;
  const [amount, setAmount] = useState(estimate ? amountToInput(estimate) : '');
  const [account, setAccount] = useState('');
  const accounts = state.items.filter((i) => i.kind === 'account');
  const total = parseAmountInput(amount);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Alışverişi bitir"
      footer={
        <button
          className="button wide"
          onClick={() => {
            if (
              act(
                finishShopping(state, cart, total, account),
                total
                  ? `Alışveriş bitti, ${money(total)} gider yazıldı`
                  : 'Alışveriş bitti',
              )
            )
              onClose();
          }}
        >
          {total ? 'Gideri yaz ve bitir' : 'Gider yazmadan bitir'}
        </button>
      }
    >
      <div className="form">
        <MoneyInput
          big
          aria-label="Kasada ödenen tutar"
          value={amount}
          onChange={setAmount}
        />
        <p className="hint">
          Kasada ödediğin toplam. {cart.length} ürün alındı sayılır, evdeki
          stokları güncellenir.
        </p>
        {accounts.length > 0 && (
          <Chips
            label="Hangi hesaptan?"
            value={account}
            onChange={setAccount}
            options={[
              { value: '', label: 'Hesap seçme' },
              ...accounts.map((a) => ({ value: a.id, label: a.title })),
            ]}
          />
        )}
      </div>
    </Sheet>
  );
}

const states = [
  ['available', 'Var'],
  ['low', 'Azalıyor'],
  ['out', 'Bitti'],
] as const;
function Stock({ props }: { props: ViewProps }) {
  const { state, act, edit } = props;
  const stock = state.items.filter((i) => i.kind === 'stock');
  const missing = missingStock(state);
  if (!stock.length)
    return (
      <Empty action="Ürün ekle" onAction={() => edit({ kind: 'stock' })}>
        Evde hep bulunması gerekenleri ekle. “Kahve bitti” dediğinde alışveriş
        listesine de yazılır.
      </Empty>
    );
  const groups = new Map<string, Item[]>();
  for (const item of stock) {
    const name = item.category || 'Diğer';
    groups.set(name, [...(groups.get(name) || []), item]);
  }
  const change = (item: Item, status: string) => {
    const next: Operation[] = [
      {
        type: 'update',
        id: item.id,
        changes: {
          status,
          ...(status === 'out'
            ? { quantity: 0 }
            : item.quantity
              ? {}
              : { quantity: 1 }),
        },
      },
    ];
    const listed = state.items.some(
      (i) =>
        i.kind === 'shopping' &&
        !i.done &&
        i.title.toLocaleLowerCase('tr-TR') ===
          item.title.toLocaleLowerCase('tr-TR'),
    );
    const add = status === 'out' && !listed;
    if (add)
      next.push(
        ...addProducts(state, [
          { title: item.title, quantity: 1, unit: item.unit || 'adet' },
        ]),
      );
    act(
      next,
      add
        ? `${item.title} bitti, alışverişe eklendi`
        : `${item.title}: ${states.find(([id]) => id === status)?.[1].toLocaleLowerCase('tr-TR')}`,
    );
  };
  return (
    <>
      {missing.length > 0 && (
        <div className="suggest">
          <button
            className="button quiet"
            onClick={() =>
              act(missing, `${missing.length} eksik ürün listeye eklendi`)
            }
          >
            Eksikleri alışverişe ekle ({missing.length})
          </button>
        </div>
      )}
      <div className="aisles">
        {[...groups].map(([name, items]) => (
          <section className="day-group" key={name}>
            <h3>{name}</h3>
            <ul className="rows">
              {items.map((item) => {
                const status = stockStatus(item);
                return (
                  <li className="row stock-row" key={item.id}>
                    <button className="row-main" onClick={() => edit({ item })}>
                      <span className="row-title">{item.title}</span>
                      <span className="row-meta">
                        {number(item.quantity ?? 0)} {item.unit || 'adet'}
                      </span>
                    </button>
                    <fieldset
                      className="tri"
                      aria-label={`${item.title} durumu`}
                    >
                      {states.map(([id, label]) => (
                        <button
                          key={id}
                          className={id}
                          aria-pressed={status === id}
                          onClick={() => status !== id && change(item, id)}
                        >
                          {label}
                        </button>
                      ))}
                    </fieldset>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}

const choreCategories = ['Ev', 'Temizlik', 'Bakım', 'Tamirat'];
function Chores({ props }: { props: ViewProps }) {
  const { state, edit } = props;
  const chores = state.items
    .filter(
      (i) => i.kind === 'task' && choreCategories.includes(i.category || ''),
    )
    .sort((a, b) => (a.date || '9').localeCompare(b.date || '9'));
  const open = chores.filter((i) => !i.done);
  const costs = state.items.filter(
    (i) =>
      i.kind === 'expense' &&
      ['Ev', 'Faturalar'].includes(i.category || '') &&
      i.date?.startsWith(today().slice(0, 7)),
  );
  return (
    <div className="columns">
      <div className="panel">
        {open.length ? (
          <Groups items={open} props={props} />
        ) : (
          <Empty
            action="Ev işi ekle"
            onAction={() =>
              edit({ kind: 'task', defaults: { category: 'Ev' } })
            }
          >
            Temizlik, bakım ve tamirat işlerin burada görünür. Tekrar seçersen
            sıradaki tarih kendiliğinden gelir.
          </Empty>
        )}
      </div>
      {costs.length > 0 && (
        <Section title="Bu ayki ev giderleri">
          <Rows items={costs} props={props} />
          <p className="total">
            Toplam{' '}
            <b>{money(costs.reduce((s, i) => s + (i.amount || 0), 0))}</b>
          </p>
        </Section>
      )}
    </div>
  );
}

function Inventory({ props }: { props: ViewProps }) {
  const { state, edit } = props;
  const base = today();
  const items = state.items
    .filter((i) => i.kind === 'inventory')
    .sort((a, b) => (a.endDate || '9').localeCompare(b.endDate || '9'));
  if (!items.length)
    return (
      <Empty action="Eşya ekle" onAction={() => edit({ kind: 'inventory' })}>
        Buzdolabının garantisi ne zaman bitiyor, faturası nerede? Garanti bitişi
        takvimde de görünür.
      </Empty>
    );
  const value = items.reduce((s, i) => s + (i.amount || 0), 0);
  return (
    <Split>
      <ul className="rows">
        {items.map((item) => {
          const over = !!item.endDate && item.endDate < base;
          return (
            <li className="row" key={item.id}>
              <button className="row-main" onClick={() => edit({ item })}>
                <span className="row-title">{item.title}</span>
                <span className="row-meta">
                  {item.endDate ? (
                    <span className={cx(over && 'late')}>
                      {over
                        ? `Garantisi bitti (${relativeDay(item.endDate)})`
                        : `Garanti bitişi ${relativeDay(item.endDate)}${item.endDate <= addDays(base, 60) ? `, ${dueLabel(item.endDate)}` : ''}`}
                    </span>
                  ) : (
                    item.category || 'Garanti bilgisi yok'
                  )}
                </span>
              </button>
              {!!item.amount && (
                <span className="amount">{money(item.amount)}</span>
              )}
              {item.url && (
                <a
                  className="icon-button"
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${item.title} belgesini aç`}
                >
                  <ExternalLink size={20} />
                </a>
              )}
            </li>
          );
        })}
      </ul>
      {value > 0 && (
        <p className="total">
          Kayıtlı eşyaların toplamı <b>{money(value)}</b>
        </p>
      )}
    </Split>
  );
}

function Vehicles({ props }: { props: ViewProps }) {
  const { state, edit } = props;
  const vehicles = state.items.filter((i) => i.kind === 'vehicle');
  if (!vehicles.length)
    return (
      <Empty action="Araç ekle" onAction={() => edit({ kind: 'vehicle' })}>
        Yakıt, bakım, muayene ve sigortayı araca bağla; toplam masrafını ve
        yaklaşan işlemleri birlikte gör.
      </Empty>
    );
  return vehicles.map((item) => (
    <Vehicle key={item.id} item={item} props={props} />
  ));
}
function Vehicle({ item, props }: { item: Item; props: ViewProps }) {
  const { state, edit, act } = props;
  const [distance, setDistance] = useState('');
  const base = today();
  const costs = state.items
    .filter((i) => i.kind === 'expense' && i.vehicleId === item.id)
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const plans = state.items
    .filter(
      (i) =>
        i.vehicleId === item.id &&
        !i.done &&
        ['task', 'event', 'bill'].includes(i.kind),
    )
    .sort((a, b) => (a.date || '9').localeCompare(b.date || '9'));
  const total = (list: Item[]) => list.reduce((s, i) => s + (i.amount || 0), 0);
  const month = costs.filter((i) => i.date?.startsWith(base.slice(0, 7)));
  const year = costs.filter((i) => (i.date || '') >= addMonths(base, -12));
  return (
    <section className="panel vehicle">
      <div className="section-head">
        <h2>{item.title}</h2>
        <LinkButton onClick={() => edit({ item })}>Düzenle</LinkButton>
      </div>
      {item.notes && <p className="hint">{item.notes}</p>}
      <dl className="figures">
        <div className="lead">
          <dt>Kilometre</dt>
          <dd>{number(item.mileage)}</dd>
        </div>
        <div>
          <dt>Bu ay</dt>
          <dd>{money(total(month))}</dd>
        </div>
        <div>
          <dt>Son 12 ay</dt>
          <dd>{money(total(year))}</dd>
        </div>
        {item.date && (
          <div>
            <dt>{item.category || 'Sıradaki işlem'}</dt>
            <dd className={cx(item.date < base && 'late')}>
              {relativeDay(item.date)}
            </dd>
          </div>
        )}
      </dl>
      <form
        className="inline-add"
        onSubmit={(event) => {
          event.preventDefault();
          const mileage = parseQuantity(distance);
          if (
            mileage &&
            act(
              [{ type: 'update', id: item.id, changes: { mileage } }],
              `${item.title}: ${number(mileage)} km`,
            )
          )
            setDistance('');
        }}
      >
        <TextInput
          aria-label="Yeni kilometre"
          inputMode="numeric"
          placeholder="Yeni kilometre"
          value={distance}
          onChange={(e) => setDistance(e.target.value)}
        />
        <button className="button quiet" type="submit">
          Güncelle
        </button>
      </form>
      <div className="suggest">
        <button
          className="button quiet"
          onClick={() =>
            edit({
              kind: 'expense',
              defaults: { category: 'Yakıt', vehicleId: item.id },
            })
          }
        >
          Yakıt veya masraf ekle
        </button>
        <button
          className="button quiet"
          onClick={() =>
            edit({
              kind: 'task',
              defaults: {
                title: `${item.title} bakımı`,
                category: 'Ulaşım',
                vehicleId: item.id,
              },
            })
          }
        >
          Bakım veya muayene planla
        </button>
      </div>
      <div className="columns">
        {plans.length > 0 && (
          <Section title="Yaklaşan işlemler">
            <Rows items={plans} props={props} />
          </Section>
        )}
        {costs.length > 0 && (
          <Section title="Masraflar">
            <ul className="rows">
              {costs.slice(0, 12).map((cost) => (
                <ItemRow key={cost.id} item={cost} props={props} />
              ))}
            </ul>
          </Section>
        )}
      </div>
    </section>
  );
}
