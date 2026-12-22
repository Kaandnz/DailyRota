'use client';
import { useState } from 'react';
import { CalendarArrowDown, Check, Plus } from 'lucide-react';
import { Chips, MoneyInput, TextInput, Tick } from '@/components/ui/fields';
import type { Item } from '@/lib/core/types';
import {
  addDays,
  addMonths,
  money,
  monthStart,
  normalize,
  today,
  weekStart,
} from '@/lib/core/date';
import { downloadCalendar } from '@/lib/core/calendar';
import { parseAmountInput, parseQuantity } from '@/lib/core/amount';
import {
  calendarMap,
  completedDay,
  goalPace,
  habitStreak,
  isPayment,
  longDate,
  relativeDay,
  weekdayName,
} from '@/lib/core/insights';
import {
  Empty,
  ItemRow,
  LinkButton,
  Meter,
  MonthNav,
  Rows,
  Section,
  Split,
  measure,
  toggleHabit,
  type ViewProps,
} from './records';
import { Groups, SearchInput } from './finance';
import { cx } from '@/lib/utils';

export function Plan({ tab, ...props }: ViewProps & { tab: string }) {
  switch (tab) {
    case 'calendar':
      return <Calendar props={props} />;
    case 'habits':
      return <Habits props={props} />;
    case 'goals':
      return <Goals props={props} />;
    case 'notes':
      return <Notes props={props} />;
    default:
      return <Agenda props={props} />;
  }
}

function Agenda({ props }: { props: ViewProps }) {
  const { state, edit } = props;
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(30);
  const search = normalize(query.trim());
  const all = state.items.filter(
    (i) =>
      ['task', 'event'].includes(i.kind) &&
      normalize(`${i.title} ${i.category || ''} ${i.notes || ''}`).includes(
        search,
      ),
  );
  const open = all
    .filter((i) => !i.done)
    .sort(
      (a, b) =>
        (a.date || '9').localeCompare(b.date || '9') ||
        (a.time || '99').localeCompare(b.time || '99') ||
        Number(b.priority === 'high') - Number(a.priority === 'high'),
    );
  const done = all
    .filter((i) => i.done)
    .sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || ''));
  if (!all.length && !search)
    return (
      <Empty action="İş ekle" onAction={() => edit({ kind: 'task' })}>
        Yapılacak işlerin ve randevuların burada güne göre sıralanır.
      </Empty>
    );
  const habits = state.items.filter((i) => i.kind === 'habit');
  return (
    <Split
      aside={
        <>
          {habits.length > 0 && (
            <div className="desk-only">
              <Section title="Bugünün alışkanlıkları">
                <ul className="rows">
                  {habits.map((item) => (
                    <li className="row" key={item.id}>
                      <Tick
                        checked={!!item.completedDates?.includes(today())}
                        label={`${item.title}: bugün yapıldı`}
                        onChange={() => toggleHabit(item, today(), props.act)}
                      />
                      <button
                        className="row-main"
                        onClick={() => edit({ item })}
                      >
                        <span className="row-title">{item.title}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </Section>
            </div>
          )}
          {done.length > 0 && (
            <div className="panel">
              <details className="done-block">
                <summary>{done.length} tamamlanan</summary>
                <ul className="rows">
                  {done.slice(0, limit).map((item) => (
                    <ItemRow
                      key={item.id}
                      item={item}
                      props={props}
                      showDate={false}
                      end={
                        <span className="row-meta">
                          {relativeDay(completedDay(item))}
                        </span>
                      }
                    />
                  ))}
                </ul>
                {done.length > limit && (
                  <LinkButton onClick={() => setLimit(limit + 100)}>
                    {done.length - limit} kayıt daha
                  </LinkButton>
                )}
              </details>
            </div>
          )}
        </>
      }
    >
      {(all.length > 8 || search) && (
        <div className="filters">
          <SearchInput
            label="İşlerde ve randevularda ara"
            value={query}
            onChange={setQuery}
          />
        </div>
      )}
      {open.length ? (
        <Groups items={open} props={props} />
      ) : (
        <Empty action="İş ekle" onAction={() => edit({ kind: 'task' })}>
          {search ? `“${query}” için açık iş yok.` : 'Açık işin kalmadı.'}
        </Empty>
      )}
    </Split>
  );
}

function Calendar({ props }: { props: ViewProps }) {
  const { state, edit } = props;
  const base = today();
  const [month, setMonth] = useState(() => monthStart(base));
  const [selected, setSelected] = useState(base);
  const first = weekStart(month);
  const last = addDays(addMonths(month, 1), -1);
  const weeks = Math.ceil(
    (Date.parse(last + 'T12:00:00Z') - Date.parse(first + 'T12:00:00Z')) /
      86400000 /
      7 +
      0.01,
  );
  const days = Array.from({ length: weeks * 7 }, (_, n) => addDays(first, n));
  const map = calendarMap(state, first, days.at(-1)!);
  const change = (next: string) => {
    setMonth(next);
    setSelected(
      next.slice(0, 7) === base.slice(0, 7) ? base : monthStart(next),
    );
  };
  const entries = map.get(selected) || [];
  const done = state.items.filter(
    (i) =>
      ['task', 'event'].includes(i.kind) &&
      i.done &&
      completedDay(i) === selected,
  );
  return (
    <div className="columns calendar">
      <div className="panel">
        <MonthNav month={month} onChange={change} />
        <fieldset className="calendar-grid" aria-label="Takvim">
          {days.slice(0, 7).map((d) => (
            <span className="calendar-head" key={d} aria-hidden="true">
              {weekdayName(d, 'short')}
            </span>
          ))}
          {days.map((day) => {
            const list = map.get(day) || [];
            return (
              <button
                key={day}
                aria-pressed={day === selected}
                aria-current={day === base ? 'date' : undefined}
                aria-label={`${longDate(day)}, ${list.length} kayıt`}
                className={cx(
                  'calendar-day',
                  day.slice(0, 7) !== month.slice(0, 7) && 'outside',
                )}
                onClick={() => setSelected(day)}
              >
                <b>{Number(day.slice(-2))}</b>
                <span className="calendar-marks">
                  {list.slice(0, 4).map((e, n) => (
                    <i
                      key={n}
                      className={isPayment(e.item) ? 'payment' : undefined}
                    />
                  ))}
                </span>
                <span className="calendar-titles">
                  {list.slice(0, 2).map((e, n) => (
                    <span key={n}>{e.item.title}</span>
                  ))}
                  {list.length > 2 && <span>+{list.length - 2}</span>}
                </span>
              </button>
            );
          })}
        </fieldset>
        <p className="legend">
          <span>
            <i className="key plan-dot" />
            Plan
          </span>
          <span>
            <i className="key payment-dot" />
            Ödeme
          </span>
        </p>
      </div>
      <section className="panel day-panel" aria-live="polite">
        <div className="section-head">
          <h2>
            {relativeDay(selected) === longDate(selected)
              ? `${longDate(selected)}, ${weekdayName(selected)}`
              : `${relativeDay(selected)}, ${longDate(selected)}`}
          </h2>
          <LinkButton
            onClick={() =>
              edit({ kind: 'event', defaults: { date: selected } })
            }
          >
            Randevu ekle
          </LinkButton>
        </div>
        {entries.length ? (
          <ul className="rows">
            {entries.map((e, n) =>
              e.projected ? (
                <li className="row" key={`${e.item.id}-${n}`}>
                  <button
                    className="row-main"
                    onClick={() => edit({ item: e.item })}
                  >
                    <span className="row-title">{e.item.title}</span>
                    <span className="row-meta">
                      {[e.item.time, 'tekrarlanacak']
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </button>
                  {!!e.item.amount && (
                    <span className="amount">{money(e.item.amount)}</span>
                  )}
                </li>
              ) : (
                <ItemRow
                  key={`${e.item.id}-${n}`}
                  item={e.item}
                  props={props}
                  showDate={false}
                  showKind={['goal', 'vehicle', 'inventory'].includes(
                    e.item.kind,
                  )}
                />
              ),
            )}
          </ul>
        ) : (
          !done.length && <p className="hint">Bu gün boş.</p>
        )}
        {done.length > 0 && (
          <Rows items={done} props={props} showDate={false} />
        )}
        <button
          className="button quiet"
          onClick={() => downloadCalendar(state)}
        >
          <CalendarArrowDown size={18} />
          Telefon takvimine aktar
        </button>
      </section>
    </div>
  );
}

function Habits({ props }: { props: ViewProps }) {
  const { state, act, edit } = props;
  const base = today();
  const start = weekStart(base);
  const habits = state.items.filter((i) => i.kind === 'habit');
  if (!habits.length)
    return (
      <Empty action="Alışkanlık ekle" onAction={() => edit({ kind: 'habit' })}>
        Su, yürüyüş, kitap… Yaptığın günü işaretle, seri kendiliğinden sayılır.
      </Empty>
    );
  const days = Array.from({ length: 7 }, (_, n) => addDays(base, n - 6));
  return (
    <ul className="panel habits">
      {habits.map((item) => {
        const done = new Set(item.completedDates);
        const streak = habitStreak(item, base);
        const week = [...done].filter((d) => d >= start && d <= base).length;
        const goal = item.unit === 'gün' ? item.target : undefined;
        return (
          <li key={item.id}>
            <button className="row-main" onClick={() => edit({ item })}>
              <span className="row-title">{item.title}</span>
              <span className="row-meta">
                {[
                  streak > 1 && `${streak} gündür aralıksız`,
                  goal
                    ? `bu hafta ${week}/${goal}`
                    : week > 0 && `bu hafta ${week} gün`,
                ]
                  .filter(Boolean)
                  .join(' · ') || 'Henüz işaret yok'}
              </span>
            </button>
            <div className="habit-days">
              {days.map((day) => (
                <button
                  key={day}
                  aria-pressed={done.has(day)}
                  aria-label={`${item.title}, ${longDate(day)}`}
                  className={cx(day === base && 'is-today')}
                  onClick={() => toggleHabit(item, day, act)}
                >
                  <small>{weekdayName(day, 'short')}</small>
                  <span>
                    {done.has(day) ? (
                      <Check size={17} strokeWidth={3} />
                    ) : (
                      Number(day.slice(-2))
                    )}
                  </span>
                </button>
              ))}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function Goals({ props }: { props: ViewProps }) {
  const goals = props.state.items
    .filter((i) => i.kind === 'goal')
    .sort(
      (a, b) =>
        Number((a.current || 0) >= (a.target || 0)) -
        Number((b.current || 0) >= (b.target || 0)),
    );
  if (!goals.length)
    return (
      <Empty action="Hedef ekle" onAction={() => props.edit({ kind: 'goal' })}>
        Para biriktirmek veya 20 kitap okumak gibi ölçülebilir bir hedef koy;
        ayda ne kadar gerektiğini burada görürsün.
      </Empty>
    );
  return (
    <ul className="goals">
      {goals.map((item) => (
        <Goal key={item.id} item={item} props={props} />
      ))}
    </ul>
  );
}
function Goal({ item, props }: { item: Item; props: ViewProps }) {
  const [value, setValue] = useState('');
  const ratio = (item.current || 0) / (item.target || 1);
  const pace = goalPace(item);
  const cash = item.unit === 'TL';
  const add = (event: React.SyntheticEvent) => {
    event.preventDefault();
    const amount = cash ? parseAmountInput(value) : parseQuantity(value);
    if (!amount) return;
    if (
      props.act(
        [{ type: 'contribute', id: item.id, amount: Math.round(amount) }],
        `${item.title}: ${measure(item, Math.round(amount))} eklendi`,
      )
    )
      setValue('');
  };
  return (
    <li>
      <button className="row-main" onClick={() => props.edit({ item })}>
        <span className="row-title split">
          {item.title}
          <span className="amount">%{Math.floor(ratio * 100)}</span>
        </span>
        <Meter tone="go" value={ratio} label={item.title} />
        <span className="row-meta">
          {measure(item, item.current)} / {measure(item, item.target)}
          {ratio >= 1
            ? ' · tamamlandı'
            : pace
              ? pace.months > 1
                ? ` · ${relativeDay(item.date)} için ayda ${measure(item, pace.perMonth)}`
                : ` · ${relativeDay(item.date)} için ${measure(item, pace.left)} kaldı`
              : ''}
        </span>
      </button>
      {ratio < 1 && (
        <form className="inline-add" onSubmit={add}>
          {cash ? (
            <MoneyInput
              aria-label={`${item.title} için eklenecek tutar`}
              value={value}
              onChange={setValue}
            />
          ) : (
            <TextInput
              aria-label={`${item.title} için eklenecek miktar`}
              inputMode="numeric"
              placeholder={item.unit || 'adet'}
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
          )}
          <button className="button quiet" type="submit">
            <Plus size={18} />
            Ekle
          </button>
        </form>
      )}
    </li>
  );
}

/** Başlık notun ilk satırıysa ikinci kez yazma. */
const restOf = ({ title, notes = '' }: Item) =>
  notes.startsWith(title) ? notes.slice(title.length).trim() : notes.trim();

function Notes({ props }: { props: ViewProps }) {
  const { state, edit } = props;
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const search = normalize(query.trim());
  const notes = state.items
    .filter((i) => i.kind === 'note')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (!notes.length)
    return (
      <Empty action="Not ekle" onAction={() => edit({ kind: 'note' })}>
        “Not al, salon perdesi 220’ye 180” dersen buraya düşer.
      </Empty>
    );
  const categories = [
    ...new Set(notes.map((n) => n.category).filter((c) => c !== undefined)),
  ];
  const shown = notes.filter(
    (n) =>
      (!category || n.category === category) &&
      normalize(`${n.title} ${n.notes || ''}`).includes(search),
  );
  return (
    <>
      {notes.length > 4 && (
        <div className="filters">
          <SearchInput label="Notlarda ara" value={query} onChange={setQuery} />
          {categories.length > 1 && (
            <Chips
              label="Kategori"
              showLabel={false}
              value={category}
              onChange={setCategory}
              options={[
                { value: '', label: 'Hepsi' },
                ...categories.map((c) => ({ value: c, label: c })),
              ]}
            />
          )}
        </div>
      )}
      <ul className="notes">
        {shown.map((note) => (
          <li key={note.id}>
            <button onClick={() => edit({ item: note })}>
              <b>{note.title}</b>
              {restOf(note) && <p>{restOf(note)}</p>}
              <small>
                {relativeDay(today(new Date(note.createdAt)))}
                {note.category && note.category !== 'Diğer'
                  ? ` · ${note.category}`
                  : ''}
              </small>
            </button>
          </li>
        ))}
      </ul>
      {!shown.length && <Empty>Aramana uyan not yok.</Empty>}
    </>
  );
}
