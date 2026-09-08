'use client';
import { useState } from 'react';
import {
  Plus,
  ShoppingBasket,
  Package,
  Car,
  ArrowUpRight,
  Trash2,
  ShieldCheck,
  Pencil,
} from 'lucide-react';
import { Input } from '@/components/ui/input';
import {
  SectionTabs,
  Panel,
  Records,
  Stat,
  AddButton,
  Blank,
  type ViewProps,
} from './view-shared';
import { Choice } from './record-form';
import { today, money, dateLabel, normalize } from '@/lib/core/date';
import { shoppingTotal } from '@/lib/core/selectors';
export function HouseView(
  props: ViewProps & { tab: string; onTab: (s: string) => void },
) {
  const { state, edit, tab, onTab, ask } = props;
  const [filter, setFilter] = useState('open');
  const [query, setQuery] = useState('');
  const shopping = state.items.filter(
    (i) =>
      i.kind === 'shopping' &&
      (filter === 'all' || (filter === 'done' ? i.done : !i.done)) &&
      normalize(i.title + ' ' + i.category).includes(normalize(query)),
  );
  const stock = state.items.filter((i) => i.kind === 'stock');
  return (
    <SectionTabs
      tabs={[
        ['shopping', 'Alışveriş'],
        ['stock', 'Stoklar'],
        ['maintenance', 'Ev işleri'],
        ['inventory', 'Envanter'],
        ['vehicles', 'Araç'],
      ]}
      value={tab}
      onChange={onTab}
    >
      {(id) => (
        <>
          {id === 'shopping' && (
            <>
              <div className="view-toolbar">
                <div>
                  <h2>Evde eksik kalmasın</h2>
                  <p className="subtle">
                    Tahmini toplam <b>{money(shoppingTotal(state.items))}</b> ·
                    Fiyatı olmayanlar hariç
                  </p>
                </div>
                <AddButton kind="shopping" edit={edit} />
              </div>
              <Panel title="Alışveriş listem">
                <div className="list-filters">
                  <Input
                    aria-label="Ürün veya kategori ara"
                    placeholder="Ürün veya kategori ara…"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                  <Choice
                    label="Alışveriş durumu"
                    value={filter}
                    onChange={setFilter}
                    options={[
                      { value: 'open', label: 'Alınacaklar' },
                      { value: 'done', label: 'Alınanlar' },
                      { value: 'all', label: 'Tümü' },
                    ]}
                  />
                </div>
                <Records
                  items={shopping}
                  props={props}
                  kind="shopping"
                  empty="Bu görünümde bir ürün yok"
                />
              </Panel>
              <div className="quick-suggestions">
                <button
                  onClick={() =>
                    ask('Geçen sefer aldığım ürünleri tekrar ekle')
                  }
                >
                  Geçen alışverişimi tekrarla <ArrowUpRight size={15} />
                </button>
                <button
                  onClick={() =>
                    ask(
                      'Evde bitmek üzere olan ürünleri alışveriş listesine ekle',
                    )
                  }
                >
                  Eksik stokları listeye ekle <ArrowUpRight size={15} />
                </button>
              </div>
            </>
          )}
          {id === 'stock' && (
            <>
              <div className="view-toolbar">
                <h2>Evinin küçük deposu</h2>
                <AddButton kind="stock" edit={edit} />
              </div>
              <div className="metrics three">
                <Stat
                  label="Toplam stok"
                  value={`${stock.length} ürün`}
                  icon={Package}
                  tone="blue"
                />
                <Stat
                  label="Azalanlar"
                  value={`${stock.filter((i) => i.status === 'low').length} ürün`}
                  icon={Package}
                />
                <Stat
                  label="Bitenler"
                  value={`${stock.filter((i) => i.status === 'out' || i.quantity === 0).length} ürün`}
                  icon={ShoppingBasket}
                  tone="purple"
                />
              </div>
              <div className="card-grid">
                {stock.map((i) => (
                  <div className="panel stock-card" key={i.id}>
                    <div className="spread">
                      <span
                        className={
                          'icon-tile ' +
                          (i.status === 'available' ? 'green' : 'orange')
                        }
                      >
                        <Package size={20} />
                      </span>
                      <span
                        className={
                          'pill ' +
                          (i.status === 'available' ? 'green' : 'orange')
                        }
                      >
                        {i.status === 'out' || i.quantity === 0
                          ? 'Bitti'
                          : i.status === 'low'
                            ? 'Azalıyor'
                            : 'Yeterli'}
                      </span>
                    </div>
                    <h3>{i.title}</h3>
                    <p>
                      {i.quantity ?? 0} {i.unit || 'adet'} ·{' '}
                      {i.category || 'Ev'}
                    </p>
                    <div className="stock-actions">
                      <button
                        className="secondary-button"
                        disabled={props.busy}
                        onClick={() => ask(`${i.title} bitti`)}
                      >
                        Bitti, listeye ekle
                      </button>
                      <button
                        className="icon-button"
                        aria-label={`${i.title} düzenle`}
                        onClick={() => edit({ item: i })}
                      >
                        <Pencil size={17} />
                      </button>
                      <button
                        className="icon-button danger-hover"
                        aria-label={`${i.title} sil`}
                        onClick={() =>
                          void props.act(
                            [{ type: 'delete', id: i.id }],
                            `${i.title} silinecek.`,
                          )
                        }
                      >
                        <Trash2 size={17} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              {!stock.length && (
                <Blank
                  title="Evde neler var?"
                  description="Mutfak, temizlik ve banyo ürünlerini kaydet. Azalanları alışverişe ekle."
                  add="Stok ekle"
                  onAdd={() => edit({ kind: 'stock' })}
                  icon={Package}
                />
              )}
            </>
          )}
          {id === 'maintenance' && (
            <>
              <div className="view-toolbar">
                <h2>Evin de bir planı var</h2>
                <button
                  className="primary-button"
                  onClick={() =>
                    edit({ kind: 'task', defaults: { category: 'Ev' } })
                  }
                >
                  <Plus size={17} />
                  Ev işi ekle
                </button>
              </div>
              <Panel title="Temizlik, bakım ve tamirat">
                <Records
                  items={state.items.filter(
                    (i) =>
                      i.kind === 'task' &&
                      ['Ev', 'Temizlik', 'Bakım', 'Tamirat'].includes(
                        i.category || '',
                      ),
                  )}
                  props={props}
                  kind="task"
                />
              </Panel>
              <Panel title="Bu ay ev giderlerin">
                <Records
                  items={state.items.filter(
                    (i) =>
                      i.kind === 'expense' &&
                      ['Ev', 'Faturalar'].includes(i.category || '') &&
                      i.date?.startsWith(today().slice(0, 7)),
                  )}
                  props={props}
                  kind="expense"
                />
              </Panel>
            </>
          )}
          {id === 'inventory' && (
            <>
              <div className="view-toolbar">
                <h2>Sahip oldukların, kayıt altında</h2>
                <AddButton kind="inventory" edit={edit} />
              </div>
              <div className="card-grid">
                {state.items
                  .filter((i) => i.kind === 'inventory')
                  .map((i) => (
                    <article className="panel inventory-card" key={i.id}>
                      <div className="spread">
                        <span className="icon-tile blue">
                          <ShieldCheck size={20} />
                        </span>
                        <button
                          className="icon-button"
                          aria-label={`${i.title} düzenle`}
                          onClick={() => edit({ item: i })}
                        >
                          <Pencil size={17} />
                        </button>
                      </div>
                      <span className="subtle">{i.category}</span>
                      <h3>{i.title}</h3>
                      <p>{i.notes}</p>
                      <dl>
                        <div>
                          <dt>Satın alma</dt>
                          <dd>{dateLabel(i.date)}</dd>
                        </div>
                        <div>
                          <dt>Değer</dt>
                          <dd>{i.amount ? money(i.amount) : 'Belirtilmedi'}</dd>
                        </div>
                        <div>
                          <dt>Garanti bitişi</dt>
                          <dd
                            className={
                              i.endDate && i.endDate < today()
                                ? 'danger-text'
                                : ''
                            }
                          >
                            {i.endDate ? dateLabel(i.endDate) : 'Belirtilmedi'}
                          </dd>
                        </div>
                      </dl>
                      <div className="spread">
                        {i.url ? (
                          <a
                            className="text-button"
                            href={i.url}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            Garanti / belge <ArrowUpRight size={16} />
                          </a>
                        ) : (
                          <button
                            className="text-button"
                            onClick={() => edit({ item: i })}
                          >
                            Belge bağlantısı ekle
                          </button>
                        )}
                        <button
                          className="icon-button danger-hover"
                          aria-label={`${i.title} sil`}
                          onClick={() =>
                            void props.act(
                              [{ type: 'delete', id: i.id }],
                              `${i.title} silinecek.`,
                            )
                          }
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </article>
                  ))}
              </div>
              {!state.items.some((i) => i.kind === 'inventory') && (
                <Blank
                  title="Önemli ürünlerini kaydet"
                  description="Elektronik, mobilya ve beyaz eşyalarının garanti bilgilerini bir arada tut."
                  add="Envanter ekle"
                  onAdd={() => edit({ kind: 'inventory' })}
                  icon={ShieldCheck}
                />
              )}
            </>
          )}
          {id === 'vehicles' && (
            <>
              <div className="view-toolbar">
                <h2>Yol arkadaşın</h2>
                <AddButton kind="vehicle" edit={edit} />
              </div>
              {state.items
                .filter((i) => i.kind === 'vehicle')
                .map((v) => {
                  const expenses = state.items.filter(
                    (i) => i.kind === 'expense' && i.vehicleId === v.id,
                  );
                  return (
                    <div key={v.id} className="vehicle-section">
                      <div className="panel vehicle-card">
                        <div className="vehicle-heading">
                          <span className="vehicle-icon">
                            <Car size={40} />
                          </span>
                          <div>
                            <span className="eyebrow">ARACIN</span>
                            <h2>{v.title}</h2>
                            <p>{v.notes}</p>
                          </div>
                          <button
                            className="secondary-button"
                            onClick={() => edit({ item: v })}
                          >
                            Düzenle
                          </button>
                        </div>
                        <div className="vehicle-stats">
                          <div>
                            <span>Güncel kilometre</span>
                            <strong>
                              {new Intl.NumberFormat('tr-TR').format(
                                v.mileage || 0,
                              )}{' '}
                              <small>km</small>
                            </strong>
                          </div>
                          <div>
                            <span>Toplam araç gideri</span>
                            <strong>
                              {money(
                                expenses.reduce(
                                  (s, i) => s + (i.amount || 0),
                                  0,
                                ),
                              )}
                            </strong>
                          </div>
                          <div>
                            <span>{v.category || 'Sonraki işlem'}</span>
                            <strong>{dateLabel(v.date)}</strong>
                          </div>
                        </div>
                        <div className="toolbar-actions">
                          <button
                            className="primary-button"
                            onClick={() =>
                              edit({
                                kind: 'expense',
                                defaults: {
                                  category: 'Yakıt',
                                  vehicleId: v.id,
                                },
                              })
                            }
                          >
                            <Plus size={16} />
                            Yakıt / gider
                          </button>
                          <button
                            className="secondary-button"
                            onClick={() =>
                              edit({
                                kind: 'event',
                                defaults: {
                                  title: `${v.title} bakımı`,
                                  category: 'Ulaşım',
                                  vehicleId: v.id,
                                },
                              })
                            }
                          >
                            Bakım planla
                          </button>
                          <button
                            className="text-button danger-text"
                            onClick={() =>
                              void props.act(
                                [{ type: 'delete', id: v.id }],
                                `${v.title} silinecek.`,
                              )
                            }
                          >
                            Aracı sil
                          </button>
                        </div>
                      </div>
                      <Panel
                        title="Bakım, muayene ve yaklaşan araç işleri"
                        action={
                          <button
                            className="text-button"
                            onClick={() =>
                              edit({
                                kind: 'task',
                                defaults: {
                                  vehicleId: v.id,
                                  category: 'Ulaşım',
                                  title: `${v.title} muayenesi`,
                                },
                              })
                            }
                          >
                            İşlem planla
                          </button>
                        }
                      >
                        <Records
                          items={state.items.filter(
                            (i) =>
                              i.vehicleId === v.id &&
                              ['task', 'event', 'bill'].includes(i.kind),
                          )}
                          props={props}
                          kind="task"
                        />
                      </Panel>
                      <Panel title="Yakıt, bakım, sigorta ve diğer giderler">
                        <Records
                          items={expenses}
                          props={props}
                          kind="expense"
                        />
                      </Panel>
                    </div>
                  );
                })}
              {!state.items.some((i) => i.kind === 'vehicle') && (
                <Blank
                  title="Aracını ekle"
                  description="Yakıt, bakım, muayene, sigorta, vergi ve kilometreyi takip et."
                  add="Araç ekle"
                  onAdd={() => edit({ kind: 'vehicle' })}
                  icon={Car}
                />
              )}
            </>
          )}
        </>
      )}
    </SectionTabs>
  );
}
