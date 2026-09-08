'use client';
import {
  Sparkles,
  ArrowUpRight,
  TrendingDown,
  CheckCheck,
  CalendarDays,
  ShoppingBasket,
  Wallet,
  Target,
} from 'lucide-react';
import {
  Stat,
  Panel,
  Row,
  Meter,
  Blank,
  PanelLink,
  type ViewProps,
} from './view-shared';
import {
  finance,
  upcoming,
  agenda,
  briefing,
  shoppingTotal,
} from '@/lib/core/selectors';
import { money, today } from '@/lib/core/date';
export function Dashboard(props: ViewProps) {
  const { state, navigate, edit, ask } = props;
  const f = finance(state);
  const plans = agenda(state);
  const payments = upcoming(state);
  const shopping = state.items.filter((i) => i.kind === 'shopping' && !i.done);
  const recentExpenses = state.items
    .filter((i) => i.kind === 'expense')
    .sort(
      (a, b) =>
        (b.date || '').localeCompare(a.date || '') ||
        b.createdAt.localeCompare(a.createdAt),
    )
    .slice(0, 5);
  const goals = state.items.filter((i) => i.kind === 'goal');
  const cats = Object.entries(f.byCategory).sort((a, b) => b[1] - a[1]);
  const colors = [
    '#df7952',
    '#66958b',
    '#6e91b8',
    '#a48ab9',
    '#d1aa65',
    '#8293a6',
  ];
  const segments = cats
    .map(([_c, a], i) => {
      const start =
        (cats.slice(0, i).reduce((sum, entry) => sum + entry[1], 0) /
          f.expense) *
        100;
      return `${colors[i % colors.length]} ${start}% ${start + (a / f.expense) * 100}%`;
    })
    .join(',');
  return (
    <>
      <div className="metrics">
        <Stat
          label="Bugünkü planın"
          value={`${plans.length} plan`}
          caption={
            plans.length
              ? 'Görevlerin ve randevuların'
              : 'Yeni bir gün, temiz bir sayfa'
          }
          icon={CheckCheck}
          onClick={() => navigate('plan')}
        />
        <Stat
          label="Kalan aylık bütçe"
          value={
            state.settings.monthlyBudget ? money(f.remaining) : 'Belirlenmedi'
          }
          caption={
            state.settings.monthlyBudget
              ? `${money(f.expense)} harcandı`
              : 'İlk bütçeni belirle'
          }
          tone="green"
          onClick={() => navigate('finance')}
        />
        <Stat
          label="Yaklaşan ödemeler"
          value={money(payments.reduce((s, i) => s + (i.amount || 0), 0))}
          caption={`${payments.length} ödeme · 7 gün içinde ve gecikenler`}
          tone="blue"
          icon={CalendarDays}
          onClick={() => navigate('finance', 'payments')}
        />
        <Stat
          label="Alışveriş listen"
          value={`${shopping.length} ürün`}
          caption={
            shopping.length
              ? `Tahmini ${money(shoppingTotal(shopping))}`
              : 'Evde eksik bir şey var mı?'
          }
          tone="purple"
          icon={ShoppingBasket}
          onClick={() => navigate('house')}
        />
      </div>
      {state.settings.morningBriefing && state.items.length > 0 && (
        <div className="briefing-strip">
          <Sparkles size={19} />
          <p>{briefing(state)}</p>
          <button
            className="icon-button"
            onClick={() => ask('Bugün neler var?')}
            aria-label="Günlük özeti dinle"
          >
            <ArrowUpRight size={18} />
          </button>
        </div>
      )}
      <div className="dashboard-grid">
        <Panel
          title="Günün akışı"
          action={
            <PanelLink onClick={() => navigate('plan')}>Planına git</PanelLink>
          }
        >
          {plans.length ? (
            <>
              <div className="today-strip">
                <span className="status-dot" />
                {new Intl.DateTimeFormat('tr-TR', {
                  weekday: 'long',
                  day: 'numeric',
                  month: 'long',
                  timeZone: 'Europe/Istanbul',
                }).format(new Date())}
                <span>{plans.length} açık plan</span>
              </div>
              {plans.slice(0, 5).map((i) => (
                <Row key={i.id} item={i} props={props} compact />
              ))}
            </>
          ) : (
            <Blank
              title="Bugün için alanın var"
              description="İlk görevini veya randevunu ekle. Rota seninle birlikte şekillensin."
              add="Plan ekle"
              onAdd={() => edit({ kind: 'task' })}
            />
          )}
        </Panel>
        <Panel
          title="Yaklaşan ödemeler"
          action={
            <PanelLink onClick={() => navigate('finance', 'payments')}>
              Tümü
            </PanelLink>
          }
        >
          {payments.length ? (
            payments
              .slice(0, 4)
              .map((i) => <Row key={i.id} item={i} props={props} compact />)
          ) : (
            <Blank
              title="Ödemelerin kontrol altında olsun"
              description="Faturalarını ve aboneliklerini tek bir yerde takip et."
              add="Fatura ekle"
              onAdd={() => edit({ kind: 'bill' })}
              icon={Wallet}
            />
          )}
        </Panel>
        <Panel
          title="Aylık harcamaların"
          action={
            <PanelLink onClick={() => navigate('finance')}>
              Finansına git
            </PanelLink>
          }
        >
          {f.expense ? (
            <div className="spend-breakdown">
              <figure
                className="donut"
                aria-label={`Bu ay toplam ${money(f.expense)} harcama`}
                style={{ background: `conic-gradient(${segments})` }}
              >
                <div>
                  <span>Toplam gider</span>
                  <strong>{money(f.expense)}</strong>
                  <small>Bu ay</small>
                </div>
              </figure>
              <div className="chart-legend">
                {cats.slice(0, 5).map(([c, a], i) => (
                  <div key={c}>
                    <span>
                      <i style={{ background: colors[i % colors.length] }} />
                      {c}
                    </span>
                    <b>{money(a)}</b>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <Blank
              title="Paranın hikâyesi burada başlar"
              description="İlk gelir veya giderini eklediğinde bütçenin resmini göreceksin."
              add="Gider ekle"
              onAdd={() => edit({ kind: 'expense' })}
              icon={TrendingDown}
            />
          )}
        </Panel>
        <Panel
          title="Alışveriş listem"
          action={
            <PanelLink onClick={() => navigate('house')}>Listeye git</PanelLink>
          }
        >
          {shopping.length ? (
            <>
              {shopping.slice(0, 4).map((i) => (
                <Row key={i.id} item={i} props={props} compact />
              ))}
              <div className="panel-foot">
                <span>Tahmini toplam</span>
                <b>{money(shoppingTotal(shopping))}</b>
              </div>
            </>
          ) : (
            <Blank
              title="Unutmadan listeye ekle"
              description="Bir ürün ekle veya “Süt almam lazım.” de."
              add="Ürün ekle"
              onAdd={() => edit({ kind: 'shopping' })}
              icon={ShoppingBasket}
            />
          )}
        </Panel>
        <Panel
          title="Hedeflerine bir adım daha"
          action={
            <PanelLink onClick={() => navigate('plan', 'goals')}>
              Hedeflerin
            </PanelLink>
          }
        >
          {goals.length ? (
            <div className="goal-preview">
              {goals.slice(0, 2).map((g) => (
                <button key={g.id} onClick={() => edit({ item: g })}>
                  <div>
                    <span className="icon-tile green">
                      <Target size={17} />
                    </span>
                    <b>{g.title}</b>
                    <span>
                      %{Math.round(((g.current || 0) / (g.target || 1)) * 100)}
                    </span>
                  </div>
                  <Meter
                    value={((g.current || 0) / (g.target || 1)) * 100}
                    label={g.title}
                  />
                  <small>
                    {g.unit === 'TL' ? money(g.current) : g.current || 0} /{' '}
                    {g.unit === 'TL'
                      ? money(g.target)
                      : `${g.target} ${g.unit || ''}`}
                  </small>
                </button>
              ))}
            </div>
          ) : (
            <Blank
              title="Kendin için bir hedef belirle"
              description="Bir birikim, daha çok kitap veya yeni bir alışkanlık."
              add="Hedef ekle"
              onAdd={() => edit({ kind: 'goal' })}
              icon={Target}
            />
          )}
        </Panel>
        <Panel
          title="Son harcamaların"
          action={
            <PanelLink onClick={() => navigate('finance', 'transactions')}>
              Tüm hareketler
            </PanelLink>
          }
        >
          {recentExpenses.length ? (
            recentExpenses.map((i) => (
              <Row key={i.id} item={i} props={props} compact />
            ))
          ) : (
            <Blank
              title="Henüz harcama yok"
              description="Eklediğin son harcamalar burada görünecek."
              add="Gider ekle"
              onAdd={() => edit({ kind: 'expense' })}
              icon={Wallet}
            />
          )}
        </Panel>
        <section className="panel soft-panel">
          <div className="panel-heading">
            <h2>
              <Sparkles size={19} />
              Küçük adımlar, iyi günler
            </h2>
          </div>
          <p className="tip">
            Bir görev, bir alışveriş ürünü, bir hedef. Her şeyi tek seferde
            düzenlemene gerek yok.
          </p>
          <button
            className="text-button"
            onClick={() => ask('Bugün ne yapayım?')}
          >
            Günümü birlikte planlayalım <ArrowUpRight size={16} />
          </button>
          <div className="mini-habits">
            {state.items
              .filter((i) => i.kind === 'habit')
              .slice(0, 3)
              .map((h) => (
                <button
                  key={h.id}
                  className={h.completedDates?.includes(today()) ? 'done' : ''}
                  onClick={() =>
                    void props.act(
                      [{ type: 'complete', id: h.id }],
                      `${h.title} güncellendi.`,
                    )
                  }
                >
                  <CheckCheck size={16} />
                  {h.title}
                </button>
              ))}
          </div>
        </section>
      </div>
    </>
  );
}
