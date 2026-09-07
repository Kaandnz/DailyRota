'use client';
import { useState } from 'react';
import {
  Plus,
  ChevronLeft,
  ChevronRight,
  Download,
  Target,
  Flame,
  Pencil,
  Trash2,
  Check,
} from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import {
  SectionTabs,
  Panel,
  Records,
  AddButton,
  Meter,
  Blank,
  type ViewProps,
} from './view-shared';
import { Choice } from './record-form';
import {
  today,
  addMonths,
  addDays,
  weekStart,
  dateLabel,
  money,
  normalize,
} from '@/lib/core/date';
import { calendarItems } from '@/lib/core/selectors';
import { downloadCalendar } from '@/lib/core/calendar';
import type { Item } from '@/lib/core/types';
export function PlanView(
  props: ViewProps & { tab: string; onTab: (s: string) => void },
) {
  const { state, tab, onTab, edit } = props;
  const [filter, setFilter] = useState('open');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(today());
  const [month, setMonth] = useState(today().slice(0, 7) + '-01');
  const tasks = state.items
    .filter(
      (i) =>
        ['task', 'event'].includes(i.kind) &&
        (filter === 'all' || (filter === 'done' ? i.done : !i.done)) &&
        normalize(i.title).includes(normalize(query)),
    )
    .sort(
      (a, b) =>
        (a.date || '').localeCompare(b.date || '') ||
        (a.time || '99').localeCompare(b.time || '99'),
    );
  return (
    <SectionTabs
      tabs={[
        ['tasks', 'Görevler'],
        ['calendar', 'Takvim'],
        ['goals', 'Hedefler'],
        ['habits', 'Alışkanlıklar'],
        ['notes', 'Notlar'],
      ]}
      value={tab}
      onChange={onTab}
    >
      {(id) => (
        <>
          {id === 'tasks' && (
            <>
              <div className="view-toolbar">
                <p className="subtle">
                  Gününü küçük, yapılabilir adımlara böl.
                </p>
                <div className="toolbar-actions">
                  <AddButton kind="event" edit={edit} label="Randevu" />
                  <AddButton kind="task" edit={edit} />
                </div>
              </div>
              <Panel title="Yapılacakların">
                <div className="list-filters">
                  <Input
                    placeholder="Görevlerde ara…"
                    aria-label="Görevlerde ara"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                  <Choice
                    label="Görev durumu"
                    value={filter}
                    onChange={setFilter}
                    options={[
                      { value: 'open', label: 'Açık görevler' },
                      { value: 'done', label: 'Tamamlananlar' },
                      { value: 'all', label: 'Tümü' },
                    ]}
                  />
                </div>
                <Records
                  items={tasks}
                  props={props}
                  kind="task"
                  empty="Bu görünümde bir görevin yok"
                />
              </Panel>
            </>
          )}
          {id === 'calendar' && (
            <>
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
                    onClick={() => downloadCalendar(state)}
                  >
                    <Download size={16} />
                    Takvime aktar
                  </button>
                  <button
                    className="primary-button"
                    onClick={() =>
                      edit({ kind: 'event', defaults: { date: selected } })
                    }
                  >
                    <Plus size={16} />
                    Randevu ekle
                  </button>
                </div>
              </div>
              <div className="calendar-layout">
                <section className="panel calendar-panel">
                  <div className="calendar-grid weekdays">
                    {['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'].map(
                      (d) => (
                        <span key={d}>{d}</span>
                      ),
                    )}
                  </div>
                  <div className="calendar-grid">
                    {Array.from({ length: 42 }, (_, n) =>
                      addDays(weekStart(month), n),
                    ).map((day) => {
                      const entries = calendarItems(state, day);
                      return (
                        <button
                          key={day}
                          className={
                            'calendar-day ' +
                            (day === selected ? 'selected ' : '') +
                            (day === today() ? 'today ' : '') +
                            (!day.startsWith(month.slice(0, 7))
                              ? 'other-month'
                              : '')
                          }
                          aria-label={`${day}, ${entries.length} kayıt`}
                          aria-pressed={day === selected}
                          onClick={() => setSelected(day)}
                        >
                          <b>{Number(day.slice(-2))}</b>
                          <div className="calendar-dots">
                            {entries.slice(0, 3).map((i) => (
                              <span
                                key={i.id}
                                className={
                                  ['bill', 'subscription'].includes(i.kind)
                                    ? 'blue-dot'
                                    : i.kind === 'goal'
                                      ? 'green-dot'
                                      : 'orange-dot'
                                }
                              />
                            ))}
                          </div>
                          <small>{entries[0]?.title}</small>
                        </button>
                      );
                    })}
                  </div>
                  <div className="calendar-legend">
                    <span>
                      <i className="orange-dot" />
                      Plan
                    </span>
                    <span>
                      <i className="blue-dot" />
                      Ödeme
                    </span>
                    <span>
                      <i className="green-dot" />
                      Hedef
                    </span>
                  </div>
                </section>
                <Panel title={`${dateLabel(selected)} · ${selected}`}>
                  <Records
                    items={calendarItems(state, selected)}
                    props={props}
                    kind="event"
                    empty="Bu tarihte açık bir plan yok"
                  />
                </Panel>
              </div>
              <p className="helper-text">
                Görevler, faturalar, abonelikler, hedefler, araç tarihleri ve
                garanti bitişleri birlikte görünür. Takvim dosyasını telefonunun
                takvimine aktararak uygulama kapalıyken de hatırlatma
                alabilirsin.
              </p>
            </>
          )}
          {id === 'goals' && (
            <>
              <div className="view-toolbar">
                <h2>Kendine verdiğin sözler</h2>
                <AddButton kind="goal" edit={edit} />
              </div>
              <div className="card-grid">
                {state.items
                  .filter((i) => i.kind === 'goal')
                  .map((g) => (
                    <GoalCard key={g.id} item={g} props={props} />
                  ))}
              </div>
              {!state.items.some((i) => i.kind === 'goal') && (
                <Blank
                  title="Bir hedefle başla"
                  description="Finansal veya kişisel bir hedef belirle, adım adım ilerle."
                  add="Hedef ekle"
                  onAdd={() => edit({ kind: 'goal' })}
                  icon={Target}
                />
              )}
            </>
          )}
          {id === 'habits' && (
            <>
              <div className="view-toolbar">
                <div>
                  <h2>Küçük şeyler birikir</h2>
                  <p className="subtle">
                    Her gün bir işaret, kendine ayırdığın bir an.
                  </p>
                </div>
                <AddButton kind="habit" edit={edit} />
              </div>
              <div className="habit-grid">
                {state.items
                  .filter((i) => i.kind === 'habit')
                  .map((h) => {
                    let streak = 0;
                    let day = h.completedDates?.includes(today())
                      ? today()
                      : addDays(today(), -1);
                    while (h.completedDates?.includes(day) && streak < 5000) {
                      streak++;
                      day = addDays(day, -1);
                    }
                    return (
                      <div className="panel habit-card" key={h.id}>
                        <div className="spread">
                          <h3>{h.title}</h3>
                          <button
                            className="icon-button"
                            aria-label={`${h.title} düzenle`}
                            onClick={() => edit({ item: h })}
                          >
                            <Pencil size={16} />
                          </button>
                        </div>
                        <div className="habit-week">
                          {Array.from({ length: 7 }, (_, n) =>
                            addDays(today(), n - 6),
                          ).map((d) => (
                            <div key={d}>
                              <span>
                                {new Intl.DateTimeFormat('tr-TR', {
                                  weekday: 'narrow',
                                }).format(new Date(d + 'T12:00:00Z'))}
                              </span>
                              <span
                                className={
                                  'habit-day ' +
                                  (h.completedDates?.includes(d)
                                    ? 'checked'
                                    : '')
                                }
                              >
                                {h.completedDates?.includes(d) ? (
                                  <Check size={15} />
                                ) : (
                                  Number(d.slice(-2))
                                )}
                              </span>
                            </div>
                          ))}
                        </div>
                        <div className="spread">
                          <span className="streak">
                            <Flame size={16} />
                            {streak} günlük seri
                          </span>
                          <button
                            className={
                              h.completedDates?.includes(today())
                                ? 'secondary-button'
                                : 'primary-button'
                            }
                            disabled={props.busy}
                            onClick={() =>
                              void props.act(
                                [{ type: 'complete', id: h.id }],
                                `${h.title} güncellendi.`,
                              )
                            }
                          >
                            {h.completedDates?.includes(today())
                              ? 'Bugün tamamlandı'
                              : 'Bugünü tamamla'}
                          </button>
                        </div>
                        <button
                          className="text-button danger-text"
                          onClick={() =>
                            void props.act(
                              [{ type: 'delete', id: h.id }],
                              `${h.title} silinecek.`,
                            )
                          }
                        >
                          Alışkanlığı sil
                        </button>
                      </div>
                    );
                  })}
              </div>
              {!state.items.some((i) => i.kind === 'habit') && (
                <Blank
                  title="İyi bir rutin oluştur"
                  description="Su, yürüyüş, spor, kitap veya kendi rutinini ekle."
                  add="Alışkanlık ekle"
                  onAdd={() => edit({ kind: 'habit' })}
                />
              )}
            </>
          )}
          {id === 'notes' && (
            <>
              <div className="view-toolbar">
                <h2>Aklında kalmasın</h2>
                <AddButton kind="note" edit={edit} />
              </div>
              <div className="notes-grid">
                {state.items
                  .filter((i) => i.kind === 'note')
                  .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
                  .map((n) => (
                    <article className="panel note-card" key={n.id}>
                      <div className="spread">
                        <span className="eyebrow">
                          {n.category || 'KİŞİSEL NOT'}
                        </span>
                        <button
                          className="icon-button"
                          aria-label={`${n.title} düzenle`}
                          onClick={() => edit({ item: n })}
                        >
                          <Pencil size={16} />
                        </button>
                      </div>
                      <h3>{n.title}</h3>
                      <p>{n.notes}</p>
                      <div className="spread">
                        <small>{dateLabel(n.date)}</small>
                        <button
                          className="icon-button danger-hover"
                          aria-label={`${n.title} sil`}
                          onClick={() =>
                            void props.act(
                              [{ type: 'delete', id: n.id }],
                              `${n.title} silinecek.`,
                            )
                          }
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </article>
                  ))}
              </div>
              {!state.items.some((i) => i.kind === 'note') && (
                <Blank
                  title="Bir düşünceyi yakala"
                  description="Yazarak veya “Not al…” diyerek bir not bırak."
                  add="Not ekle"
                  onAdd={() => edit({ kind: 'note' })}
                />
              )}
            </>
          )}
        </>
      )}
    </SectionTabs>
  );
}
function GoalCard({ item: g, props }: { item: Item; props: ViewProps }) {
  const [value, setValue] = useState('');
  const pct = Math.round(((g.current || 0) / (g.target || 1)) * 100);
  return (
    <div className="panel goal-card">
      <div className="spread">
        <span className="icon-tile green">
          <Target size={20} />
        </span>
        <button
          className="icon-button"
          aria-label={`${g.title} düzenle`}
          onClick={() => props.edit({ item: g })}
        >
          <Pencil size={16} />
        </button>
      </div>
      <h3>{g.title}</h3>
      <p>{dateLabel(g.date)} hedefi</p>
      <div className="spread goal-numbers">
        <strong>
          {g.unit === 'TL'
            ? money(g.current)
            : `${g.current || 0} ${g.unit || ''}`}
        </strong>
        <span>%{pct}</span>
      </div>
      <Meter label={g.title} value={pct} />
      <small>
        Hedef:{' '}
        {g.unit === 'TL' ? money(g.target) : `${g.target} ${g.unit || ''}`}
      </small>
      <form
        className="contribute-form"
        onSubmit={(e) => {
          e.preventDefault();
          void props.act(
            [
              {
                type: 'contribute',
                id: g.id,
                amount: Math.round(Number(value) * (g.unit === 'TL' ? 100 : 1)),
              },
            ],
            `${g.title} hedefine ${value} ${g.unit || ''} eklenecek.`,
          );
          setValue('');
        }}
      >
        <Input
          aria-label={`${g.title} ilerleme miktarı`}
          placeholder={`Miktar (${g.unit || 'adet'})`}
          type="number"
          required
          min={g.unit === 'TL' ? 0.01 : 1}
          step={g.unit === 'TL' ? 0.01 : 1}
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        <button
          className="primary-button"
          disabled={props.busy}
          aria-label={`${g.title} ilerleme ekle`}
        >
          <Plus size={17} />
        </button>
      </form>
      <p className="helper-text">İlerleme hesabın bakiyesini değiştirmez.</p>
      <button
        className="text-button danger-text"
        onClick={() =>
          void props.act(
            [{ type: 'delete', id: g.id }],
            `${g.title} silinecek.`,
          )
        }
      >
        Hedefi sil
      </button>
    </div>
  );
}
