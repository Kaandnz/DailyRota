'use client';
import { useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ArrowLeftRight,
  Wallet,
  Plus,
  ChevronLeft,
  ChevronRight,
  TrendingUp,
} from 'lucide-react';
import { Input } from '@/components/ui/input';
import {
  SectionTabs,
  Stat,
  Panel,
  Records,
  Meter,
  AddButton,
  Row,
  Blank,
  type ViewProps,
} from './view-shared';
import { Choice } from './record-form';
import { finance, monthlySubscriptions } from '@/lib/core/selectors';
import { accountBalance } from '@/lib/core/engine';
import { today, money, addMonths, addDays, normalize } from '@/lib/core/date';
export function FinanceView(
  props: ViewProps & { tab: string; onTab: (s: string) => void },
) {
  const { state, edit, tab, onTab } = props;
  const [month, setMonth] = useState(today().slice(0, 7) + '-01');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const base =
    month.slice(0, 7) === today().slice(0, 7)
      ? today()
      : addDays(addMonths(month, 1), -1);
  const f = finance(state, base);
  const tx = state.items
    .filter(
      (i) =>
        ['income', 'expense', 'transfer'].includes(i.kind) &&
        i.date?.startsWith(month.slice(0, 7)),
    )
    .filter(
      (i) =>
        (filter === 'all' || i.kind === filter) &&
        normalize(i.title + ' ' + i.category).includes(normalize(query)),
    )
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const payments = state.items
    .filter((i) => ['bill', 'subscription'].includes(i.kind))
    .sort(
      (a, b) =>
        Number(!!a.done) - Number(!!b.done) ||
        (a.date || '').localeCompare(b.date || ''),
    );
  const accounts = state.items.filter((i) => i.kind === 'account');
  const budget = state.settings.monthlyBudget;
  const remainingDays =
    Number(addDays(addMonths(month, 1), -1).slice(-2)) - Number(base.slice(-2));
  const projected =
    Number(base.slice(-2)) > 0
      ? Math.round(
          (f.expense / Number(base.slice(-2))) *
            (Number(base.slice(-2)) + remainingDays),
        )
      : 0;
  return (
    <SectionTabs
      tabs={[
        ['overview', 'Genel bakış'],
        ['transactions', 'Hareketler'],
        ['payments', 'Ödemeler'],
        ['accounts', 'Hesaplar'],
        ['budgets', 'Bütçeler'],
        ['debts', 'Borç & alacak'],
      ]}
      value={tab}
      onChange={onTab}
    >
      {(id) => (
        <>
          {['overview', 'transactions', 'budgets'].includes(id) && (
            <div className="view-toolbar">
              <div className="month-nav">
                <button
                  aria-label="Önceki ay"
                  onClick={() => setMonth(addMonths(month, -1))}
                >
                  <ChevronLeft size={18} />
                </button>
                <b>
                  {new Intl.DateTimeFormat('tr-TR', {
                    month: 'long',
                    year: 'numeric',
                  }).format(new Date(month + 'T12:00:00Z'))}
                </b>
                <button
                  aria-label="Sonraki ay"
                  onClick={() => setMonth(addMonths(month, 1))}
                >
                  <ChevronRight size={18} />
                </button>
              </div>
              <div className="toolbar-actions">
                <button
                  className="secondary-button"
                  onClick={() => edit({ kind: 'income' })}
                >
                  <Plus size={16} />
                  Gelir
                </button>
                <AddButton kind="expense" edit={edit} />
              </div>
            </div>
          )}
          {id === 'overview' && (
            <>
              <div className="metrics">
                <Stat
                  label="Toplam gelir"
                  value={money(f.income)}
                  tone="green"
                  icon={ArrowDownLeft}
                  caption="Seçilen ay"
                />
                <Stat
                  label="Toplam gider"
                  value={money(f.expense)}
                  icon={ArrowUpRight}
                  caption={`Bugün ${money(finance(state).daily)}`}
                />
                <Stat
                  label="Net nakit akışı"
                  value={money(f.income - f.expense)}
                  tone="blue"
                  icon={TrendingUp}
                  caption="Gelir − gider"
                />
                <Stat
                  label="Haftalık gider"
                  value={money(finance(state).weekly)}
                  tone="purple"
                  caption="Bu haftanın başlangıcından bugüne"
                />
              </div>
              <div className="dashboard-grid">
                <Panel title="Bütçenin nabzı">
                  <div className="budget-overview">
                    <span className="subtle">Kalan aylık bütçe</span>
                    <strong>
                      {budget ? money(f.remaining) : 'Henüz belirlenmedi'}
                    </strong>
                    <Meter
                      value={budget ? (f.expense / budget) * 100 : 0}
                      label="Aylık bütçe kullanımı"
                    />
                    <div className="spread">
                      <span>{money(f.expense)} kullanıldı</span>
                      <b>{money(budget)} bütçe</b>
                    </div>
                    {budget > 0 && f.expense > 0 && (
                      <p
                        className={
                          projected > budget ? 'notice warning' : 'notice'
                        }
                      >
                        {month.slice(0, 7) === today().slice(0, 7)
                          ? `Bu hızla ay sonu giderin yaklaşık ${money(projected)} olabilir. `
                          : ''}
                        {f.remaining < 0
                          ? 'Bütçeni aştın; harcamalarını gözden geçirebilirsin.'
                          : `Bütçenin %${Math.round((f.expense / budget) * 100)} tutarını kullandın.`}
                      </p>
                    )}
                    <button
                      className="text-button"
                      onClick={() => onTab('budgets')}
                    >
                      Bütçeleri düzenle <ArrowUpRight size={16} />
                    </button>
                  </div>
                </Panel>
                <Panel title="Kategori dağılımı">
                  <div className="category-bars">
                    {Object.entries(f.byCategory)
                      .sort((a, b) => b[1] - a[1])
                      .map(([cat, n]) => (
                        <div key={cat}>
                          <div className="spread">
                            <span>{cat}</span>
                            <b>{money(n)}</b>
                          </div>
                          <Meter
                            value={(n / (f.expense || 1)) * 100}
                            label={cat}
                          />
                        </div>
                      ))}
                    {!f.expense && (
                      <Blank
                        title="Harcama kaydın yok"
                        description="Giderlerini ekledikçe dağılım burada görünecek."
                      />
                    )}
                  </div>
                </Panel>
                <Panel title="Son hareketler">
                  <Records
                    items={tx.slice(0, 6)}
                    props={props}
                    kind="expense"
                  />
                </Panel>
                <Panel title="Geçmiş aylarla karşılaştırma">
                  <div className="monthly-chart">
                    {[-5, -4, -3, -2, -1, 0].map((n) => {
                      const date = addMonths(month, n);
                      const expenses = state.items
                        .filter(
                          (i) =>
                            i.kind === 'expense' &&
                            i.date?.startsWith(date.slice(0, 7)),
                        )
                        .reduce((s, i) => s + (i.amount || 0), 0);
                      const max = Math.max(
                        1,
                        ...[-5, -4, -3, -2, -1, 0].map((m) =>
                          state.items
                            .filter(
                              (i) =>
                                i.kind === 'expense' &&
                                i.date?.startsWith(
                                  addMonths(month, m).slice(0, 7),
                                ),
                            )
                            .reduce((s, i) => s + (i.amount || 0), 0),
                        ),
                      );
                      return (
                        <div className="month-column" key={n}>
                          <span>{money(expenses)}</span>
                          <div className="month-track">
                            <div
                              style={{ height: `${(expenses / max) * 100}%` }}
                            />
                          </div>
                          <b>
                            {new Intl.DateTimeFormat('tr-TR', {
                              month: 'short',
                            }).format(new Date(date + 'T12:00:00Z'))}
                          </b>
                        </div>
                      );
                    })}
                  </div>
                </Panel>
              </div>
            </>
          )}
          {id === 'transactions' && (
            <Panel title={`${tx.length} hesap hareketi`}>
              <div className="list-filters">
                <Input
                  placeholder="Hareketlerde ara…"
                  aria-label="Hareketlerde ara"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                <Choice
                  label="Hareket türü"
                  value={filter}
                  onChange={setFilter}
                  options={[
                    { value: 'all', label: 'Tümü' },
                    { value: 'expense', label: 'Gider' },
                    { value: 'income', label: 'Gelir' },
                    { value: 'transfer', label: 'Transfer' },
                  ]}
                />
              </div>
              <Records
                items={tx}
                props={props}
                kind="expense"
                empty="Bu filtreye uyan hareket yok"
              />
            </Panel>
          )}
          {id === 'payments' && (
            <>
              <div className="view-toolbar">
                <p className="subtle">
                  Aylık abonelik maliyetin{' '}
                  <b>{money(monthlySubscriptions(state.items))}</b>
                </p>
                <div className="toolbar-actions">
                  <AddButton kind="subscription" edit={edit} />
                  <AddButton kind="bill" edit={edit} />
                </div>
              </div>
              <Panel title="Faturalar, abonelikler ve taksitler">
                <Records items={payments} props={props} kind="bill" />
              </Panel>
              <p className="helper-text">
                Bir ödeme tamamlandığında gider kaydı oluşturulur. Tekrarlayan
                ödemenin tarihi sonraki döneme geçer. Taksitli faturada tutar,
                her taksidin tutarıdır.
              </p>
            </>
          )}
          {id === 'accounts' && (
            <>
              <div className="view-toolbar">
                <h2>Paran nerede?</h2>
                <div className="toolbar-actions">
                  <button
                    className="secondary-button"
                    onClick={() => edit({ kind: 'transfer' })}
                  >
                    <ArrowLeftRight size={16} />
                    Transfer
                  </button>
                  <AddButton kind="account" edit={edit} />
                </div>
              </div>
              <div className="card-grid">
                {accounts.map((a) => (
                  <div className="panel account-card" key={a.id}>
                    <div className="spread">
                      <span className="icon-tile green">
                        <Wallet size={20} />
                      </span>
                      <span className="pill">{a.category || 'Hesap'}</span>
                    </div>
                    <h3>{a.title}</h3>
                    <strong>{money(accountBalance(state, a.id))}</strong>
                    <p>Başlangıç: {money(a.balance)}</p>
                    <button
                      className="text-button"
                      onClick={() => edit({ item: a })}
                    >
                      Hesabı düzenle <ArrowUpRight size={16} />
                    </button>
                    <button
                      className="text-button danger-text"
                      onClick={() =>
                        void props.act(
                          [{ type: 'delete', id: a.id }],
                          `${a.title} silinecek.`,
                        )
                      }
                    >
                      Hesabı sil
                    </button>
                  </div>
                ))}
              </div>
              {!accounts.length && (
                <Blank
                  title="Hesaplarını bir araya getir"
                  description="Nakit, banka veya kart hesabı ekle. Hesapsız kayıtlar hesap bakiyesine dahil edilmez."
                  add="Hesap ekle"
                  onAdd={() => edit({ kind: 'account' })}
                />
              )}
              <p className="helper-text">
                Transferler gelir veya gider sayılmaz. Kredi kartı limit
                yönetimi yerine bakiyeni takip eder; negatif bakiye borcu
                gösterir.
              </p>
            </>
          )}
          {id === 'budgets' && (
            <>
              <Panel title="Aylık toplam bütçe">
                <BudgetForm value={budget} props={props} />
              </Panel>
              <div className="view-toolbar">
                <h2>Kategori bütçeleri</h2>
                <AddButton kind="budget" edit={edit} />
              </div>
              <div className="card-grid">
                {state.items
                  .filter((i) => i.kind === 'budget')
                  .map((b) => (
                    <div className="panel budget-card" key={b.id}>
                      <div className="spread">
                        <h3>{b.category || b.title}</h3>
                        <button
                          className="text-button"
                          onClick={() => edit({ item: b })}
                        >
                          Düzenle
                        </button>
                      </div>
                      <strong>
                        {money(f.byCategory[b.category || 'Diğer'] || 0)}{' '}
                        <small>/ {money(b.amount)}</small>
                      </strong>
                      <Meter
                        value={
                          ((f.byCategory[b.category || 'Diğer'] || 0) /
                            (b.amount || 1)) *
                          100
                        }
                        label={b.title}
                      />
                      <p
                        className={
                          (b.amount || 0) -
                            (f.byCategory[b.category || 'Diğer'] || 0) <
                          0
                            ? 'danger-text'
                            : ''
                        }
                      >
                        {money(
                          (b.amount || 0) -
                            (f.byCategory[b.category || 'Diğer'] || 0),
                        )}{' '}
                        kaldı
                      </p>
                      <button
                        className="text-button danger-text"
                        onClick={() =>
                          void props.act(
                            [{ type: 'delete', id: b.id }],
                            `${b.title} silinecek.`,
                          )
                        }
                      >
                        Bütçeyi sil
                      </button>
                    </div>
                  ))}
              </div>
            </>
          )}
          {id === 'debts' && (
            <>
              <div className="view-toolbar">
                <h2>Borçların ve alacakların</h2>
                <AddButton kind="debt" edit={edit} />
              </div>
              <div className="metrics two">
                <Stat
                  label="Toplam alacağın"
                  value={money(
                    state.items
                      .filter(
                        (i) =>
                          i.kind === 'debt' &&
                          !i.done &&
                          i.status === 'receivable',
                      )
                      .reduce((s, i) => s + (i.amount || 0), 0),
                  )}
                  tone="green"
                />
                <Stat
                  label="Toplam borcun"
                  value={money(
                    state.items
                      .filter(
                        (i) =>
                          i.kind === 'debt' &&
                          !i.done &&
                          i.status === 'payable',
                      )
                      .reduce((s, i) => s + (i.amount || 0), 0),
                  )}
                />
              </div>
              <Panel title="Kişi bazında takip">
                <Records
                  items={state.items.filter((i) => i.kind === 'debt')}
                  props={props}
                  kind="debt"
                />
              </Panel>
              <p className="helper-text">
                Borç/alacak kaydı oluşturmak hesap bakiyeni değiştirmez.
                Tahsilat veya ödeme sırasında gelir/gider oluşur. Verdiğin ya da
                aldığın paranın ilk hareketini ayrıca ekleyebilirsin.
              </p>
            </>
          )}
        </>
      )}
    </SectionTabs>
  );
}
function BudgetForm({ value, props }: { value: number; props: ViewProps }) {
  const [amount, setAmount] = useState(String(value / 100));
  return (
    <form
      className="inline-form"
      onSubmit={(e) => {
        e.preventDefault();
        void props.act(
          [
            {
              type: 'settings',
              changes: { monthlyBudget: Math.round(Number(amount) * 100) },
            },
          ],
          'Aylık bütçe güncellendi.',
        );
      }}
    >
      <label>
        <span>Her ay için toplam harcama sınırı (TL)</span>
        <Input
          aria-label="Aylık bütçe TL"
          type="number"
          min="0"
          step="0.01"
          required
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
      </label>
      <button className="primary-button" disabled={props.busy}>
        Kaydet
      </button>
    </form>
  );
}
