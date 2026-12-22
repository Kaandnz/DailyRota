'use client';
import { useState, type ReactNode } from 'react';
import { Search } from 'lucide-react';
import type { Item, State } from '@/lib/core/types';
import { addDays, money, today } from '@/lib/core/date';
import { finance } from '@/lib/core/selectors';
import {
  calendarMap,
  dailyAllowance,
  dayRoute,
  daySentence,
  dueLabel,
  habitStreak,
  isOutgoing,
  isPayment,
  longDate,
  relativeDay,
  weekdayName,
  type Occurrence,
} from '@/lib/core/insights';
import { inCart } from '@/lib/core/shopping';
import { Tick } from '@/components/ui/fields';
import {
  Empty,
  ItemRow,
  LinkButton,
  Meter,
  Rows,
  Section,
  measure,
  payItem,
  repeatText,
  toggleHabit,
  toggleItem,
  type ViewProps,
} from './records';
import { cx } from '@/lib/utils';

const clock = (now: Date) =>
  new Intl.DateTimeFormat('tr-TR', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'Europe/Istanbul',
  }).format(now);

export function Home({
  now,
  avatar,
  onSearch,
  start,
  ...props
}: ViewProps & {
  now: Date;
  avatar: ReactNode;
  onSearch: () => void;
  /** Boş alanda gösterilen ilk adımlar. */
  start?: ReactNode;
}) {
  const { state } = props;
  const base = today(now);
  const [picked, setPicked] = useState(base);
  const day = picked < base ? base : picked;
  const allowance = dailyAllowance(state, base);
  const month = finance(state, base);
  const sentence = state.settings.morningBriefing
    ? daySentence(state, base)
    : '';
  return (
    <>
      <header className="hero">
        <div className="hero-top">
          <div>
            <h1>{longDate(base)}</h1>
            <p>
              {weekdayName(base)}
              {state.settings.name ? `, merhaba ${state.settings.name}` : ''}
            </p>
          </div>
          <div className="hero-tools">
            <button
              className="icon-button"
              aria-label="Kayıtlarda ara"
              onClick={onSearch}
            >
              <Search size={22} />
            </button>
            {avatar}
          </div>
        </div>
        <div className="hero-body">
          {sentence ? <p className="hero-sentence">{sentence}</p> : <span />}
          <button
            className="hero-money"
            onClick={() =>
              props.navigate('finance', allowance ? 'overview' : 'budgets')
            }
          >
            {allowance ? (
              <>
                <strong className={cx(allowance.left < 0 && 'late')}>
                  {money(roundLira(allowance.left))}
                </strong>
                <span>
                  {allowance.left < 0
                    ? 'bugünkü payın aşıldı'
                    : 'bugün harcayabilirsin'}
                  <small>
                    Günlük pay {money(roundLira(allowance.perDay))}
                    {allowance.reserved
                      ? `, ${money(allowance.reserved)} ödemelere ayrıldı`
                      : ''}
                  </small>
                </span>
              </>
            ) : (
              <>
                <strong>{money(month.expense)}</strong>
                <span>
                  bu ay harcandı
                  <small>Günlük payını görmek için bütçe belirle</small>
                </span>
              </>
            )}
          </button>
        </div>
        <Week state={state} base={base} day={day} onPick={setPicked} />
      </header>
      <div className="home">
        <div className="home-route">
          {start}
          <Route key={day} day={day} now={now} props={props} />
          <Habits props={props} base={base} />
        </div>
        <div className="home-money">
          <MonthMoney props={props} base={base} />
          <Payments props={props} base={base} />
        </div>
        <div className="home-rest">
          <ShoppingPeek props={props} />
          <Goals props={props} />
        </div>
      </div>
    </>
  );
}
const roundLira = (kurus: number) => Math.trunc(kurus / 100) * 100;

function Week({
  state,
  base,
  day,
  onPick,
}: {
  state: State;
  base: string;
  day: string;
  onPick: (day: string) => void;
}) {
  const days = Array.from({ length: 7 }, (_, n) => addDays(base, n));
  const map = calendarMap(state, base, days[6]);
  return (
    <fieldset className="week" aria-label="Önümüzdeki 7 gün">
      {days.map((d) => {
        const entries = map.get(d) || [];
        return (
          <button
            key={d}
            aria-pressed={d === day}
            aria-label={`${weekdayName(d)} ${longDate(d)}, ${entries.length} kayıt`}
            onClick={() => onPick(d)}
          >
            <span>{weekdayName(d, 'short')}</span>
            <b>{Number(d.slice(-2))}</b>
            <i data-count={Math.min(3, entries.length)} />
            <span className="week-titles">
              {entries.slice(0, 2).map((e, n) => (
                <span key={n}>{e.item.title}</span>
              ))}
              {entries.length > 2 && <span>+{entries.length - 2}</span>}
            </span>
          </button>
        );
      })}
    </fieldset>
  );
}

function Route({
  day,
  now,
  props,
}: {
  day: string;
  now: Date;
  props: ViewProps;
}) {
  const { state, edit } = props;
  const base = today(now);
  const route = dayRoute(state, day, base);
  const [allLate, setAllLate] = useState(false);
  const time = clock(now);
  const isToday = day === base;
  const passed = isToday
    ? route.timed.filter((e) => (e.item.time || '') < time)
    : [];
  const ahead = route.timed.filter((e) => !passed.includes(e));
  const nothing =
    !route.timed.length && !route.untimed.length && !route.done.length;
  const following = addDays(day, 1);
  const tomorrow = dayRoute(state, following, base);
  const peek = [...tomorrow.timed, ...tomorrow.untimed];
  const late = allLate ? route.overdue : route.overdue.slice(0, 3);
  return (
    <section className="route" aria-label="Günün rotası">
      <div className="section-head">
        <h2>
          {isToday
            ? 'Bugünün rotası'
            : `${relativeDay(day, base)}, ${longDate(day)}`}
        </h2>
        <LinkButton
          onClick={() => edit({ kind: 'task', defaults: { date: day } })}
        >
          Ekle
        </LinkButton>
      </div>
      {late.length > 0 && (
        <div className="late-block">
          <h3>Önceki günlerden kalanlar</h3>
          <ul className="rows">
            {late.map((item) => (
              <ItemRow
                key={item.id}
                item={item}
                props={props}
                showDate={false}
                end={
                  !isPayment(item) && (
                    <button
                      className="button small quiet"
                      onClick={() =>
                        props.act(
                          [
                            {
                              type: 'update',
                              id: item.id,
                              changes: { date: base },
                            },
                          ],
                          `${item.title} bugüne alındı`,
                        )
                      }
                    >
                      Bugüne al
                    </button>
                  )
                }
              />
            ))}
          </ul>
          {route.overdue.length > 3 && (
            <LinkButton onClick={() => setAllLate(!allLate)}>
              {allLate
                ? 'Daha az göster'
                : `${route.overdue.length} kaydın hepsi`}
            </LinkButton>
          )}
        </div>
      )}
      {nothing ? (
        <Empty
          action="Bir şey ekle"
          onAction={() => edit({ defaults: { date: day } })}
        >
          {isToday ? 'Bugün için' : 'Bu gün için'} kayıt yok.
        </Empty>
      ) : (
        <ol className="stops">
          {passed.map((e) => (
            <Stop key={e.item.id} entry={e} props={props} state="passed" />
          ))}
          {isToday && (
            <li className="stop now" aria-label={`Şu an ${time}`}>
              <time>{time}</time>
              <span className="stop-mark" />
              <span className="now-line">Şimdi</span>
            </li>
          )}
          {ahead.map((e) => (
            <Stop key={e.item.id} entry={e} props={props} state="ahead" />
          ))}
          {route.untimed.map((e) => (
            <Stop key={e.item.id} entry={e} props={props} state="ahead" />
          ))}
        </ol>
      )}
      {route.done.length > 0 && (
        <details className="done-block" open={!ahead.length}>
          <summary>{route.done.length} iş tamamlandı</summary>
          <Rows items={route.done} props={props} showDate={false} />
        </details>
      )}
      {peek.length > 0 && (
        <div className="next-day">
          <h3>{relativeDay(following, base)}</h3>
          <ul>
            {peek.slice(0, 4).map((e) => (
              <li key={e.item.id}>
                <time>{e.item.time || ''}</time>
                <span>{e.item.title}</span>
                {!!e.item.amount && <span>{money(e.item.amount)}</span>}
              </li>
            ))}
          </ul>
          {peek.length > 4 && <p>ve {peek.length - 4} kayıt daha</p>}
        </div>
      )}
    </section>
  );
}

function Stop({
  entry,
  props,
  state,
}: {
  entry: Occurrence;
  props: ViewProps;
  state: 'passed' | 'ahead';
}) {
  const { item, projected } = entry;
  const payment = isPayment(item);
  const meta = [
    payment
      ? item.status === 'receivable'
        ? 'Alacak'
        : 'Ödeme'
      : item.category !== 'Diğer' && item.category,
    repeatText(item),
    item.subtasks?.length
      ? `${item.subtasks.filter((s) => s.done).length}/${item.subtasks.length} adım`
      : '',
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <li className={cx('stop', state, payment && 'payment')}>
      <time>{item.time || ''}</time>
      {payment || projected ? (
        <span className="stop-mark" />
      ) : (
        <Tick
          checked={false}
          label={`${item.title}: tamamla`}
          onChange={() => toggleItem(item, props.act)}
        />
      )}
      <button className="row-main" onClick={() => props.edit({ item })}>
        <span className="row-title">
          {item.title}
          {item.priority === 'high' && <span className="flag">Önemli</span>}
        </span>
        {meta && <span className="row-meta">{meta}</span>}
      </button>
      {!!item.amount && <span className="amount">{money(item.amount)}</span>}
      {payment && !projected && (
        <button
          className="button small"
          onClick={() => payItem(item, props.act)}
        >
          {item.status === 'receivable' ? 'Tahsil et' : 'Öde'}
        </button>
      )}
    </li>
  );
}

function MonthMoney({ props, base }: { props: ViewProps; base: string }) {
  const { state, navigate, edit } = props;
  const f = finance(state, base);
  const budget = state.settings.monthlyBudget;
  const allowance = dailyAllowance(state, base);
  const recent = state.items
    .filter(
      (i) => ['expense', 'income'].includes(i.kind) && (i.date || '') <= base,
    )
    .sort(
      (a, b) =>
        (b.date || '').localeCompare(a.date || '') ||
        b.createdAt.localeCompare(a.createdAt),
    )
    .slice(0, 3);
  if (!budget && !recent.length) return null;
  const free = budget - f.expense - (allowance?.reserved || 0);
  return (
    <Section
      title="Bu ay"
      action={
        <LinkButton onClick={() => navigate('finance')}>Finans</LinkButton>
      }
    >
      {budget > 0 && (
        <BudgetBar
          spent={f.expense}
          reserved={allowance?.reserved || 0}
          budget={budget}
          free={free}
        />
      )}
      <Rows items={recent} props={props} />
      <LinkButton onClick={() => edit({ kind: 'expense' })}>
        Gider ekle
      </LinkButton>
    </Section>
  );
}
export function BudgetBar({
  spent,
  reserved,
  budget,
  free,
}: {
  spent: number;
  reserved: number;
  budget: number;
  free: number;
}) {
  const total = Math.max(budget, spent + reserved);
  const width = (value: number) => ({ width: `${(value / total) * 100}%` });
  return (
    <div className="budget-bar">
      <div className="budget-track" aria-hidden="true">
        <span className="spent" style={width(spent)} />
        <span className="reserved" style={width(reserved)} />
      </div>
      <dl>
        <div>
          <dt>
            <i className="key spent" />
            Harcanan
          </dt>
          <dd>{money(spent)}</dd>
        </div>
        <div>
          <dt>
            <i className="key reserved" />
            Bekleyen
          </dt>
          <dd>{money(reserved)}</dd>
        </div>
        <div>
          <dt>
            <i className="key" />
            {free < 0 ? 'Bütçe aşımı' : 'Kalan'}
          </dt>
          <dd className={cx(free < 0 && 'late')}>{money(Math.abs(free))}</dd>
        </div>
      </dl>
    </div>
  );
}

function Payments({ props, base }: { props: ViewProps; base: string }) {
  const { state, navigate } = props;
  const payments = state.items
    .filter(
      (i) =>
        isOutgoing(i) &&
        !i.done &&
        i.date &&
        i.date > base &&
        i.date <= addDays(base, 14),
    )
    .sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  if (!payments.length) return null;
  const total = payments.reduce((sum, i) => sum + (i.amount || 0), 0);
  return (
    <Section
      title="Yaklaşan ödemeler"
      action={
        <LinkButton onClick={() => navigate('finance', 'payments')}>
          {payments.length > 4 ? `Hepsi (${payments.length})` : 'Ödemeler'}
        </LinkButton>
      }
    >
      <ul className="rows">
        {payments.slice(0, 4).map((item) => (
          <li className="row" key={item.id}>
            <button className="row-main" onClick={() => props.edit({ item })}>
              <span className="row-title">{item.title}</span>
              <span className="row-meta">
                {relativeDay(item.date, base)}, {dueLabel(item.date!, base)}
              </span>
            </button>
            <span className="amount">{money(item.amount)}</span>
          </li>
        ))}
      </ul>
      {payments.length > 1 && (
        <p className="total">
          14 günde toplam <b>{money(total)}</b>
        </p>
      )}
    </Section>
  );
}

function ShoppingPeek({ props }: { props: ViewProps }) {
  const { state, navigate, act } = props;
  const open = state.items.filter((i) => i.kind === 'shopping' && !i.done);
  const cart = state.items.filter(inCart);
  if (!open.length && !cart.length) return null;
  return (
    <Section
      title="Alışveriş"
      action={
        <LinkButton onClick={() => navigate('house', 'shopping')}>
          Listeyi aç
        </LinkButton>
      }
    >
      <ul className="pills">
        {open.slice(0, 8).map((item) => (
          <li key={item.id}>
            <label>
              <Tick
                square
                checked={false}
                label={`${item.title}: alındı`}
                // Ürün bu listeden kalkar; geri alınabilsin diye bildirim gösterilir.
                onChange={() =>
                  act(
                    [{ type: 'complete', id: item.id }],
                    `${item.title} sepete kondu`,
                  )
                }
              />
              <span>{item.title}</span>
            </label>
          </li>
        ))}
      </ul>
      {(open.length > 8 || cart.length > 0) && (
        <p className="total">
          {[
            open.length > 8 && `${open.length - 8} ürün daha`,
            cart.length > 0 && `${cart.length} ürün sepette`,
          ]
            .filter(Boolean)
            .join(', ')}
        </p>
      )}
    </Section>
  );
}

function Habits({ props, base }: { props: ViewProps; base: string }) {
  const habits = props.state.items.filter((i) => i.kind === 'habit');
  if (!habits.length) return null;
  return (
    <Section
      title="Alışkanlıklar"
      action={
        <LinkButton onClick={() => props.navigate('plan', 'habits')}>
          Hepsi
        </LinkButton>
      }
    >
      <ul className="rows">
        {habits.map((item) => {
          const streak = habitStreak(item, base);
          return (
            <li className="row" key={item.id}>
              <Tick
                checked={!!item.completedDates?.includes(base)}
                label={`${item.title}: bugün yapıldı`}
                onChange={() => toggleHabit(item, base, props.act)}
              />
              <button className="row-main" onClick={() => props.edit({ item })}>
                <span className="row-title">{item.title}</span>
              </button>
              {streak > 1 && <span className="row-meta">{streak} gündür</span>}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

function Goals({ props }: { props: ViewProps }) {
  const goals = props.state.items.filter(
    (i) => i.kind === 'goal' && (i.current || 0) < (i.target || 0),
  );
  if (!goals.length) return null;
  return (
    <Section
      title="Hedefler"
      action={
        <LinkButton onClick={() => props.navigate('plan', 'goals')}>
          Hepsi
        </LinkButton>
      }
    >
      <ul className="rows">
        {goals.slice(0, 3).map((item: Item) => (
          <li className="row goal-row" key={item.id}>
            <button
              className="row-main"
              onClick={() => props.navigate('plan', 'goals')}
            >
              <span className="row-title">{item.title}</span>
              <Meter
                tone="go"
                value={(item.current || 0) / (item.target || 1)}
                label={item.title}
              />
              <span className="row-meta">
                {measure(item, item.current)} / {measure(item, item.target)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Section>
  );
}
