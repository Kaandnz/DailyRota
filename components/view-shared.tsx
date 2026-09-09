'use client';
import {
  Check,
  Plus,
  Pencil,
  Trash2,
  ArrowUpRight,
  Wallet,
  CalendarDays,
  ShoppingBasket,
  Package,
  FileText,
  Repeat2,
  CheckCheck,
  ChevronRight,
  Car,
  Target,
} from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { Progress } from '@/components/ui/progress';
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
  EmptyMedia,
} from '@/components/ui/empty';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import {
  type Item,
  type Kind,
  type State,
  type Operation,
  labels,
} from '@/lib/core/types';
import { dateLabel, money, today } from '@/lib/core/date';
import type { Editor } from './record-form';
export type Page = 'home' | 'finance' | 'plan' | 'house' | 'profile';
export interface ViewProps {
  state: State;
  busy: boolean;
  act: (
    ops: Operation[],
    summary?: string,
    source?: 'manual' | 'assistant',
    forcePreview?: boolean,
  ) => Promise<boolean>;
  edit: (value: Editor) => void;
  navigate: (page: Page, tab?: string) => void;
  ask: (text: string) => void;
}
export function Blank({
  title,
  description,
  add,
  onAdd,
  icon: Icon = CalendarDays,
}: {
  title: string;
  description?: string;
  add?: string;
  onAdd?: () => void;
  icon?: typeof CalendarDays;
}) {
  return (
    <Empty className="empty-state">
      <EmptyHeader>
        <EmptyMedia>
          <Icon />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      {add && onAdd && (
        <button className="secondary-button" onClick={onAdd}>
          <Plus size={16} />
          {add}
        </button>
      )}
    </Empty>
  );
}
export function Panel({
  title,
  children,
  action,
  className = '',
}: {
  title: string;
  children: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={'panel ' + className}>
      <div className="panel-heading">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
export function AddButton({
  kind,
  edit,
  label,
}: {
  kind: Kind;
  edit: ViewProps['edit'];
  label?: string;
}) {
  return (
    <button className="primary-button" onClick={() => edit({ kind })}>
      <Plus size={17} />
      {label || `${labels[kind]} ekle`}
    </button>
  );
}
export function SectionTabs({
  tabs,
  value,
  onChange,
  children,
}: {
  tabs: [string, string][];
  value: string;
  onChange: (v: string) => void;
  children: (id: string) => React.ReactNode;
}) {
  return (
    <Tabs value={value} onValueChange={(v) => onChange(String(v))}>
      <TabsList className="section-tabs" variant="line">
        {tabs.map(([id, label]) => (
          <TabsTrigger key={id} value={id}>
            {label}
          </TabsTrigger>
        ))}
      </TabsList>
      {tabs.map(([id]) => (
        <TabsContent key={id} value={id}>
          {children(id)}
        </TabsContent>
      ))}
    </Tabs>
  );
}
export function Stat({
  label,
  value,
  caption,
  tone = 'orange',
  icon: Icon = Wallet,
  onClick,
}: {
  label: string;
  value: string;
  caption?: string;
  tone?: string;
  icon?: typeof Wallet;
  onClick?: () => void;
}) {
  const content = (
    <>
      <div className="metric-label">
        {label}
        <span className={'icon-tile ' + tone}>
          <Icon size={18} />
        </span>
      </div>
      <strong>{value}</strong>
      <span>{caption}</span>
    </>
  );
  return onClick ? (
    <button className="metric-card metric-button" onClick={onClick}>
      {content}
    </button>
  ) : (
    <div className="metric-card">{content}</div>
  );
}
export function Row({
  item,
  props,
  compact = false,
}: {
  item: Item;
  props: ViewProps;
  compact?: boolean;
}) {
  const { act, edit, busy } = props;
  const task = ['task', 'event', 'shopping'].includes(item.kind);
  const payment = ['bill', 'subscription', 'debt'].includes(item.kind);
  const habit = item.kind === 'habit';
  const checked = habit ? item.completedDates?.includes(today()) : item.done;
  const Icon =
    item.kind === 'shopping'
      ? ShoppingBasket
      : item.kind === 'stock'
        ? Package
        : [
              'expense',
              'income',
              'transfer',
              'account',
              'budget',
              ...(payment ? [item.kind] : []),
            ].includes(item.kind)
          ? Wallet
          : item.kind === 'note'
            ? FileText
            : item.kind === 'vehicle'
              ? Car
              : item.kind === 'goal'
                ? Target
                : CalendarDays;
  return (
    <div
      className={
        'record-row ' +
        (checked ? 'completed ' : '') +
        (compact ? 'compact' : '')
      }
    >
      {task || habit ? (
        <Checkbox
          className="record-check"
          checked={!!checked}
          disabled={busy}
          aria-label={`${item.title} ${checked ? 'tamamlanmadı olarak işaretle' : 'tamamla'}`}
          onCheckedChange={() =>
            void act(
              [{ type: 'complete', id: item.id }],
              `${item.title} güncellendi.`,
            )
          }
        />
      ) : (
        <span
          className={
            'row-icon ' +
            (item.kind === 'income'
              ? 'green'
              : item.kind === 'expense'
                ? 'orange'
                : payment
                  ? 'blue'
                  : 'neutral')
          }
        >
          <Icon size={18} />
        </span>
      )}
      <button className="row-main" onClick={() => edit({ item })}>
        <b>{item.title}</b>
        <span>
          {item.kind === 'shopping'
            ? `${item.quantity ?? 1} ${item.unit || 'adet'}${item.category ? ' · ' + item.category : ''}`
            : item.kind === 'stock'
              ? `${item.quantity ?? 0} ${item.unit || 'adet'} · ${{ available: 'Yeterli', low: 'Azalıyor', out: 'Bitti' }[item.status || 'available']}`
              : item.kind === 'debt'
                ? `${item.status === 'receivable' ? 'Alacak' : 'Borç'} · ${dateLabel(item.date)}`
                : item.kind === 'habit'
                  ? `${item.completedDates?.length || 0} gün tamamlandı`
                  : item.kind === 'note'
                    ? (item.notes || 'Notunu düzenle').slice(0, 90)
                    : `${item.category || labels[item.kind]}${item.purchaseLines?.length ? ` · ${item.purchaseLines.length} kalem` : ''}${item.date ? ' · ' + dateLabel(item.date) : ''}${item.time ? ' · ' + item.time : ''}${item.repeat && item.repeat !== 'none' ? ' · Tekrarlı' : ''}`}
        </span>
      </button>
      <div className="row-end">
        {(item.amount || item.price) && (
          <b className={item.kind === 'income' ? 'positive' : ''}>
            {item.kind === 'income' ? '+' : item.kind === 'expense' ? '−' : ''}
            {money(
              item.kind === 'shopping'
                ? (item.price || 0) * (item.quantity || 1)
                : item.amount,
            )}
          </b>
        )}
        {item.priority === 'high' && !checked && (
          <span className="pill orange">Önemli</span>
        )}
        {payment && !item.done && (
          <button
            disabled={busy}
            className="small-button"
            onClick={() =>
              void act(
                [{ type: 'pay', id: item.id }],
                `${item.title}: ${money(item.amount)} ${item.status === 'receivable' ? 'tahsil edilecek' : 'ödendi olarak kaydedilecek'}.`,
              )
            }
          >
            {item.status === 'receivable' ? 'Tahsil et' : 'Öde'}
          </button>
        )}
        {payment && item.done && <span className="pill green">Tamamlandı</span>}
        {!compact && (
          <div className="row-actions">
            <button
              className="icon-button"
              aria-label={`${item.title} düzenle`}
              onClick={() => edit({ item })}
            >
              <Pencil size={15} />
            </button>
            <button
              className="icon-button danger-hover"
              disabled={busy}
              aria-label={`${item.title} sil`}
              onClick={() =>
                void act(
                  [{ type: 'delete', id: item.id }],
                  `${item.title} silinecek.`,
                )
              }
            >
              <Trash2 size={15} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
export function Records({
  items,
  props,
  kind,
  empty = 'Henüz bir kayıt yok',
}: {
  items: Item[];
  props: ViewProps;
  kind: Kind;
  empty?: string;
}) {
  return items.length ? (
    <div className="record-list">
      {items.map((i) => (
        <div key={i.id}>
          <Row item={i} props={props} />
          {i.purchaseLines?.length ? (
            <div className="purchase-lines-list">
              {i.purchaseLines.map((pl, idx) => (
                <div key={pl.id || idx} className="purchase-line-item">
                  <span>
                    {pl.title}
                    {pl.quantity ? ` (${pl.quantity} ${pl.unit || 'adet'})` : ''}
                    <span className="opacity-75"> · {pl.category || 'Diğer'}</span>
                  </span>
                  <b>{money(pl.amount)}</b>
                </div>
              ))}
            </div>
          ) : null}
          {i.subtasks?.length ? (
            <div className="subtasks">
              {i.subtasks.map((s) => (
                <label key={s.id}>
                  <Checkbox
                    checked={s.done}
                    disabled={props.busy}
                    aria-label={s.title}
                    onCheckedChange={(done) =>
                      void props.act(
                        [
                          {
                            type: 'update',
                            id: i.id,
                            changes: {
                              subtasks: i.subtasks?.map((t) =>
                                t.id === s.id ? { ...t, done: !!done } : t,
                              ),
                            },
                          },
                        ],
                        `${s.title} güncellendi.`,
                      )
                    }
                  />
                  <span className={s.done ? 'strike' : ''}>{s.title}</span>
                </label>
              ))}
            </div>
          ) : null}
        </div>
      ))}
    </div>
  ) : (
    <Blank
      title={empty}
      description="İlk kaydını ekle veya Rota asistana söyle."
      add={`${labels[kind]} ekle`}
      onAdd={() => props.edit({ kind })}
    />
  );
}
export function Meter({ value, label }: { value: number; label: string }) {
  return (
    <Progress
      className="rota-progress"
      value={Math.min(100, Math.max(0, value || 0))}
      aria-label={label}
    />
  );
}
export function PanelLink({
  children,
  onClick,
}: {
  children: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button className="text-button" onClick={onClick}>
      {children}
      <ArrowUpRight size={16} />
    </button>
  );
}
export {
  Check,
  Plus,
  Wallet,
  CalendarDays,
  ShoppingBasket,
  Repeat2,
  CheckCheck,
  ChevronRight,
  Target,
};
