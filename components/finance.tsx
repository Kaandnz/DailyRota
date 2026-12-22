'use client';
import { useMemo, useState } from 'react';
import { ArrowLeftRight, Search } from 'lucide-react';
import { Chips, MoneyInput, TextInput } from '@/components/ui/fields';
import type { Item, State } from '@/lib/core/types';
import {
  addDays,
  addMonths,
  money,
  monthStart,
  normalize,
  today,
} from '@/lib/core/date';
import { amountToInput, parseAmountInput } from '@/lib/core/amount';
import { finance, monthlySubscriptions } from '@/lib/core/selectors';
import { accountBalance } from '@/lib/core/engine';
import {
  cumulativeSpending,
  dailyAllowance,
  isOutgoing,
  monthTotals,
  occurrences,
  relativeDay,
  spendingNotes,
} from '@/lib/core/insights';
import { MonthBars, SpendingChart } from './charts';
import { BudgetBar } from './home';
import {
  Empty,
  ItemRow,
  LinkButton,
  Meter,
  MonthNav,
  Rows,
  Section,
  Split,
  groupByDue,
  type ViewProps,
} from './records';
import { cx } from '@/lib/utils';

const lastDay = (month: string) => addDays(addMonths(monthStart(month), 1), -1);
const sum = (items: Item[]) => items.reduce((s, i) => s + (i.amount || 0), 0);

export function Finance({ tab, ...props }: ViewProps & { tab: string }) {
  const [month, setMonth] = useState(() => monthStart(today()));
  const current = month.slice(0, 7) === today().slice(0, 7);
  const base = current ? today() : lastDay(month);
  switch (tab) {
    case 'transactions':
      return <Transactions props={props} month={month} setMonth={setMonth} />;
    case 'payments':
      return <Payments props={props} />;
    case 'accounts':
      return <Accounts props={props} />;
    case 'budgets':
      return <Budgets props={props} base={today()} />;
    case 'debts':
      return <Debts props={props} />;
    default:
      return (
        <Overview
          props={props}
          month={month}
          setMonth={setMonth}
          base={base}
          current={current}
        />
      );
  }
}

function Overview({
  props,
  month,
  setMonth,
  base,
  current,
}: {
  props: ViewProps;
  month: string;
  setMonth: (month: string) => void;
  base: string;
  current: boolean;
}) {
  const { state, navigate, edit } = props;
  const f = finance(state, base);
  const budget = state.settings.monthlyBudget;
  const allowance = current ? dailyAllowance(state, base) : undefined;
  const notes = current ? spendingNotes(state, base) : [];
  const before = addMonths(month, -1);
  const totals = monthTotals(state, month);
  const empty = totals.every((t) => !t.expense && !t.income);
  const net = f.income - f.expense;
  return (
    <>
      <div className="panel month-panel">
        <MonthNav month={month} onChange={setMonth} />
        <dl className="figures">
          <div className="lead">
            <dt>Gider</dt>
            <dd>{money(f.expense)}</dd>
          </div>
          <div>
            <dt>Gelir</dt>
            <dd>{money(f.income)}</dd>
          </div>
          <div>
            <dt>Fark</dt>
            <dd className={cx(net < 0 && 'late')}>{money(net)}</dd>
          </div>
          {current && (
            <div>
              <dt>Bu hafta</dt>
              <dd>{money(f.weekly)}</dd>
            </div>
          )}
        </dl>
      </div>
      {empty ? (
        <Empty action="Gider ekle" onAction={() => edit({ kind: 'expense' })}>
          Gelir ve giderlerini ekledikçe ayın burada şekillenir. “Markete 350
          lira verdim” diye söylemen de yeterli.
        </Empty>
      ) : (
        <div className="columns overview">
          <div className="panel">
            <SpendingChart
              now={cumulativeSpending(state, base)}
              before={cumulativeSpending(state, lastDay(before))}
              budget={budget}
              daysInMonth={Number(lastDay(month).slice(-2))}
              month={month}
            />
            {budget > 0 && current && (
              <BudgetBar
                spent={f.expense}
                reserved={allowance?.reserved || 0}
                budget={budget}
                free={budget - f.expense - (allowance?.reserved || 0)}
              />
            )}
            {!budget && (
              <LinkButton onClick={() => navigate('finance', 'budgets')}>
                Aylık bütçe belirle
              </LinkButton>
            )}
            {notes.length > 0 && (
              <ul className="notes-list">
                {notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <CategoryShare byCategory={f.byCategory} />
            <Section title="Son altı ay">
              <MonthBars totals={totals} month={month} onPick={setMonth} />
            </Section>
          </div>
        </div>
      )}
    </>
  );
}

/** Giderin kategorilere dağılımı; masaüstünde hareketlerin yanında da durur. */
function CategoryShare({ byCategory }: { byCategory: Record<string, number> }) {
  const categories = Object.entries(byCategory).sort((a, b) => b[1] - a[1]);
  const top = categories[0]?.[1] || 1;
  const total = categories.reduce((s, [, amount]) => s + amount, 0);
  return (
    <Section title="Nereye gitti?">
      {categories.length ? (
        <ul className="category-list">
          {categories.map(([name, amount]) => (
            <li key={name}>
              <span>{name}</span>
              <span className="category-bar" aria-hidden="true">
                <i style={{ width: `${(amount / top) * 100}%` }} />
              </span>
              <span className="amount">{money(amount)}</span>
              <span className="percent">
                %{Math.round((amount / total) * 100)}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="hint">Bu ay gider yok.</p>
      )}
    </Section>
  );
}

function Transactions({
  props,
  month,
  setMonth,
}: {
  props: ViewProps;
  month: string;
  setMonth: (month: string) => void;
}) {
  const { state } = props;
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [limit, setLimit] = useState(60);
  const search = normalize(query.trim());
  const list = useMemo(
    () =>
      state.items
        .filter(
          (i) =>
            ['income', 'expense', 'transfer'].includes(i.kind) &&
            (search || i.date?.startsWith(month.slice(0, 7))) &&
            (filter === 'all' || i.kind === filter) &&
            normalize(
              [
                i.title,
                i.category,
                i.notes,
                ...(i.purchaseLines || []).map((l) => l.title),
              ].join(' '),
            ).includes(search),
        )
        .sort(
          (a, b) =>
            (b.date || '').localeCompare(a.date || '') ||
            b.createdAt.localeCompare(a.createdAt),
        ),
    [state.items, search, month, filter],
  );
  const days = new Map<string, Item[]>();
  for (const item of list.slice(0, limit))
    days.set(item.date || '', [...(days.get(item.date || '') || []), item]);
  const f = finance(
    state,
    month.slice(0, 7) === today().slice(0, 7) ? today() : lastDay(month),
  );
  return (
    <Split
      aside={
        <div className="desk-only">
          <dl className="panel figures">
            <div className="lead">
              <dt>Gider</dt>
              <dd>{money(f.expense)}</dd>
            </div>
            <div>
              <dt>Gelir</dt>
              <dd>{money(f.income)}</dd>
            </div>
            <div>
              <dt>Fark</dt>
              <dd className={cx(f.income < f.expense && 'late')}>
                {money(f.income - f.expense)}
              </dd>
            </div>
          </dl>
          <CategoryShare byCategory={f.byCategory} />
        </div>
      }
    >
      {!search && <MonthNav month={month} onChange={setMonth} />}
      <div className="filters">
        <SearchInput
          label="Bütün aylarda ara"
          value={query}
          onChange={setQuery}
        />
        <Chips
          label="Hareket türü"
          showLabel={false}
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: 'Hepsi' },
            { value: 'expense', label: 'Gider' },
            { value: 'income', label: 'Gelir' },
            { value: 'transfer', label: 'Transfer' },
          ]}
        />
      </div>
      {[...days].map(([day, items]) => {
        const spent = sum(items.filter((i) => i.kind === 'expense'));
        return (
          <section className="day-group" key={day}>
            <h3>
              {relativeDay(day)}
              {spent > 0 && <span>{money(spent)}</span>}
            </h3>
            <Rows items={items} props={props} showDate={false} />
          </section>
        );
      })}
      {!list.length && (
        <Empty
          action={search ? undefined : 'Gider ekle'}
          onAction={() => props.edit({ kind: 'expense' })}
        >
          {search
            ? `“${query}” için hareket bulunamadı.`
            : 'Bu ay hareket yok.'}
        </Empty>
      )}
      {list.length > limit && (
        <button
          className="button quiet wide"
          onClick={() => setLimit(limit + 100)}
        >
          {list.length - limit} hareket daha
        </button>
      )}
    </Split>
  );
}
export function SearchInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="search-input">
      <Search size={18} aria-hidden="true" />
      <TextInput
        type="search"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

function Payments({ props }: { props: ViewProps }) {
  const { state, edit } = props;
  const all = state.items
    .filter((i) => ['bill', 'subscription'].includes(i.kind))
    .sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const open = all.filter((i) => !i.done);
  const done = all.filter((i) => i.done);
  const end = lastDay(today());
  const rest = state.items
    .filter(isOutgoing)
    .flatMap((i) => occurrences(i, '0000-01-01', end))
    .reduce((s, e) => s + (e.item.amount || 0), 0);
  if (!all.length)
    return (
      <Empty action="Fatura ekle" onAction={() => edit({ kind: 'bill' })}>
        Faturalarını, taksitlerini ve aboneliklerini ekle; günü gelince ana
        ekranda görünür, ödediğinde gider olarak yazılır.
      </Empty>
    );
  return (
    <Split
      aside={
        done.length > 0 && (
          <div className="panel">
            <details className="done-block">
              <summary>{done.length} tamamlanan ödeme</summary>
              <Rows items={done} props={props} />
            </details>
          </div>
        )
      }
    >
      <dl className="figures">
        <div className="lead">
          <dt>Ay sonuna kadar ödenecek</dt>
          <dd>{money(rest)}</dd>
        </div>
        <div>
          <dt>Aboneliklerin aylığı</dt>
          <dd>{money(monthlySubscriptions(state.items))}</dd>
        </div>
      </dl>
      <Groups items={open} props={props} />
      <LinkButton onClick={() => edit({ kind: 'subscription' })}>
        Abonelik ekle
      </LinkButton>
    </Split>
  );
}
export function Groups({ items, props }: { items: Item[]; props: ViewProps }) {
  return groupByDue(items).map(([title, list]) => (
    <section
      className={cx('day-group', title === 'Gecikenler' && 'late-group')}
      key={title}
    >
      <h3>{title}</h3>
      <Rows
        items={list}
        props={props}
        showDate={!['Bugün', 'Yarın', 'Tarihsiz'].includes(title)}
      />
    </section>
  ));
}

function Accounts({ props }: { props: ViewProps }) {
  const { state, edit } = props;
  const accounts = state.items
    .filter((i) => i.kind === 'account')
    .map((item) => ({ item, balance: accountBalance(state, item.id) }));
  if (!accounts.length)
    return (
      <Empty action="Hesap ekle" onAction={() => edit({ kind: 'account' })}>
        Banka, nakit ve kart hesaplarını ekle. Gelir ve giderleri hesaba
        bağladıkça bakiyeler kendiliğinden güncellenir.
      </Empty>
    );
  return (
    <Split>
      <dl className="figures">
        <div className="lead">
          <dt>Toplam</dt>
          <dd>{money(accounts.reduce((s, a) => s + a.balance, 0))}</dd>
        </div>
      </dl>
      <ul className="rows">
        {accounts.map(({ item, balance }) => (
          <li className="row" key={item.id}>
            <button className="row-main" onClick={() => edit({ item })}>
              <span className="row-title">{item.title}</span>
              <span className="row-meta">{item.category || 'Hesap'}</span>
            </button>
            <span className={cx('amount', balance < 0 && 'late')}>
              {money(balance)}
            </span>
          </li>
        ))}
      </ul>
      {accounts.length > 1 && (
        <button
          className="button quiet"
          onClick={() => edit({ kind: 'transfer' })}
        >
          <ArrowLeftRight size={18} />
          Hesaplar arası aktar
        </button>
      )}
      <p className="hint">
        Hesap seçmeden eklediğin hareketler bakiyelere girmez. Transferler gelir
        veya gider sayılmaz.
      </p>
    </Split>
  );
}

function Budgets({ props, base }: { props: ViewProps; base: string }) {
  const { state, edit } = props;
  const f = finance(state, base);
  const limits = state.items.filter((i) => i.kind === 'budget');
  return (
    <div className="columns">
      <Section title="Aylık bütçe">
        <BudgetForm
          key={state.settings.monthlyBudget}
          state={state}
          act={props.act}
        />
      </Section>
      <Section title="Kategori sınırları">
        {limits.length ? (
          <ul className="rows">
            {limits.map((item) => {
              const name = item.category || item.title;
              const used = f.byCategory[name] || 0;
              const left = (item.amount || 0) - used;
              return (
                <li className="row goal-row" key={item.id}>
                  <button className="row-main" onClick={() => edit({ item })}>
                    <span className="row-title split">
                      {name}
                      <span className="amount">
                        {money(used)} / {money(item.amount)}
                      </span>
                    </span>
                    <Meter value={used / (item.amount || 1)} label={name} />
                    <span className={cx('row-meta', left < 0 && 'late')}>
                      {left < 0
                        ? `${money(-left)} aşıldı`
                        : `${money(left)} kaldı`}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="hint">
            Market veya eğlence gibi bir kategoriye aylık sınır koyabilirsin.
          </p>
        )}
        <LinkButton onClick={() => edit({ kind: 'budget' })}>
          Kategori sınırı ekle
        </LinkButton>
      </Section>
    </div>
  );
}
function BudgetForm({ state, act }: { state: State; act: ViewProps['act'] }) {
  const saved = state.settings.monthlyBudget;
  const [value, setValue] = useState(saved ? amountToInput(saved) : '');
  const average = Math.round(
    monthTotals(state, addMonths(monthStart(today()), -1), 3).reduce(
      (s, t) => s + t.expense,
      0,
    ) / 3,
  );
  const amount = parseAmountInput(value) || 0;
  return (
    <form
      className="form"
      onSubmit={(event) => {
        event.preventDefault();
        act(
          [{ type: 'settings', changes: { monthlyBudget: amount } }],
          amount
            ? `Aylık bütçe ${money(amount)} oldu`
            : 'Aylık bütçe kaldırıldı',
        );
      }}
    >
      <MoneyInput
        big
        aria-label="Aylık bütçe"
        value={value}
        onChange={setValue}
      />
      <p className="hint">
        {average > 0 ? `Son üç ayda ortalama ${money(average)} harcadın. ` : ''}
        Bekleyen ödemeler düşülür, kalan tutar günlere bölünüp ana ekranda
        gösterilir.
      </p>
      {amount !== saved && (
        <button className="button" type="submit">
          Bütçeyi kaydet
        </button>
      )}
    </form>
  );
}

function Debts({ props }: { props: ViewProps }) {
  const { state, edit } = props;
  const debts = state.items
    .filter((i) => i.kind === 'debt')
    .sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const open = debts.filter((i) => !i.done);
  const owed = open.filter((i) => i.status === 'receivable');
  const owe = open.filter((i) => i.status !== 'receivable');
  const done = debts.filter((i) => i.done);
  if (!debts.length)
    return (
      <Empty action="Kayıt ekle" onAction={() => edit({ kind: 'debt' })}>
        Kime ne kadar borcun var, kim sana borçlu? “Ahmet’e 500 lira borç
        verdim” demen yeterli.
      </Empty>
    );
  return (
    <>
      <dl className="panel figures">
        <div>
          <dt>Alacağın</dt>
          <dd>{money(sum(owed))}</dd>
        </div>
        <div>
          <dt>Borcun</dt>
          <dd>{money(sum(owe))}</dd>
        </div>
      </dl>
      <div className="columns">
        {owed.length > 0 && (
          <Section title="Sana borçlu olanlar">
            <ul className="rows">
              {owed.map((item) => (
                <ItemRow key={item.id} item={item} props={props} />
              ))}
            </ul>
          </Section>
        )}
        {owe.length > 0 && (
          <Section title="Borçlu oldukların">
            <Rows items={owe} props={props} />
          </Section>
        )}
      </div>
      {done.length > 0 && (
        <details className="done-block">
          <summary>{done.length} kapanan borç</summary>
          <Rows items={done} props={props} />
        </details>
      )}
    </>
  );
}
