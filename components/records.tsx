'use client';
import { type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { Tick } from '@/components/ui/fields';
import {
  labels,
  type Item,
  type Kind,
  type Operation,
  type State,
} from '@/lib/core/types';
import { addDays, addMonths, money, nextDate, today } from '@/lib/core/date';
import { number } from '@/lib/core/amount';
import {
  dueLabel,
  isPayment,
  monthName,
  relativeDay,
} from '@/lib/core/insights';
import type { Page } from '@/hooks/use-route';
import type { Rota } from '@/hooks/use-rota';
import { cx } from '@/lib/utils';

export type Editor = {
  kind?: Kind;
  item?: Item;
  defaults?: Partial<Item>;
};
export interface ViewProps {
  state: State;
  act: Rota['act'];
  edit: (editor: Editor) => void;
  navigate: (page: Page, tab?: string) => void;
}

/** Görev, randevu ve alışveriş ürününü bitir ya da yeniden aç. */
export function toggleItem(item: Item, act: ViewProps['act']) {
  const operations: Operation[] = [{ type: 'complete', id: item.id }];
  if (item.done && item.status === 'settled')
    operations.push({
      type: 'update',
      id: item.id,
      changes: { status: null },
    });
  const again =
    !item.done && item.date && item.repeat && item.repeat !== 'none'
      ? nextDate(
          item.date,
          item.repeat,
          item.anchorDay ?? Number(item.date.slice(-2)),
        )
      : undefined;
  act(
    operations,
    item.done
      ? `${item.title} yeniden açıldı`
      : item.kind === 'shopping'
        ? `${item.title} alındı`
        : `${item.title} tamamlandı${again ? `, sıradaki ${relativeDay(again).toLocaleLowerCase('tr-TR')}` : ''}`,
    item.kind === 'shopping',
  );
}
export function payItem(item: Item, act: ViewProps['act']) {
  act(
    [{ type: 'pay', id: item.id }],
    item.status === 'receivable'
      ? `${item.title}: ${money(item.amount)} tahsil edildi`
      : `${item.title} ödendi, ${money(item.amount)} gider yazıldı`,
  );
}
export function toggleHabit(item: Item, day: string, act: ViewProps['act']) {
  const days = item.completedDates || [];
  const done = days.includes(day);
  act(
    [
      {
        type: 'update',
        id: item.id,
        changes: {
          completedDates: done
            ? days.filter((d) => d !== day)
            : [...days, day].sort(),
        },
      },
    ],
    `${item.title}: ${relativeDay(day).toLocaleLowerCase('tr-TR')} ${done ? 'geri alındı' : 'yapıldı'}`,
    true,
  );
}

const repeats: Record<string, string> = {
  daily: 'her gün',
  weekly: 'her hafta',
  monthly: 'her ay',
  yearly: 'her yıl',
};
export const repeatText = (item: Item) =>
  item.repeat && item.repeat !== 'none' ? repeats[item.repeat] : '';
export const measure = (item: Item, value = 0) =>
  item.unit === 'TL'
    ? money(value)
    : `${number(value)}${item.unit ? ` ${item.unit}` : ''}`;
export const stockStatus = (item: Item) =>
  item.status === 'out' || item.quantity === 0
    ? 'out'
    : item.status === 'low'
      ? 'low'
      : 'available';

function metaOf(item: Item, state: State, showDate: boolean): string {
  const account = state.items.find((i) => i.id === item.accountId)?.title;
  const day = showDate && item.date ? relativeDay(item.date) : '';
  const own = item.category !== item.title ? item.category : '';
  const parts: (string | false | undefined)[] =
    item.kind === 'shopping'
      ? [
          `${number(item.quantity ?? 1)} ${item.unit || 'adet'}`,
          item.price
            ? money(Math.round(item.price * (item.quantity ?? 1)))
            : '',
          item.priority === 'high' && 'önemli',
        ]
      : item.kind === 'debt'
        ? [item.status === 'receivable' ? 'Alacağın' : 'Borcun', day]
        : ['bill', 'subscription'].includes(item.kind)
          ? [
              day,
              item.installmentCount
                ? `${item.paidCount || 0}/${item.installmentCount} taksit`
                : repeatText(item),
            ]
          : ['task', 'event'].includes(item.kind)
            ? [
                day,
                item.time,
                own !== 'Diğer' && own,
                repeatText(item),
                item.subtasks?.length
                  ? `${item.subtasks.filter((s) => s.done).length}/${item.subtasks.length} adım`
                  : '',
              ]
            : item.kind === 'transfer'
              ? [
                  day,
                  `${account || ''} → ${state.items.find((i) => i.id === item.toAccountId)?.title || ''}`,
                ]
              : [
                  day,
                  own,
                  item.purchaseLines?.length
                    ? `${item.purchaseLines.length} ürün`
                    : '',
                  account,
                ];
  return parts.filter(Boolean).join(' · ');
}

export function ItemRow({
  item,
  props,
  showDate = true,
  showKind = false,
  end,
}: {
  item: Item;
  props: ViewProps;
  showDate?: boolean;
  showKind?: boolean;
  end?: ReactNode;
}) {
  const { act, edit, state } = props;
  const tickable = ['task', 'event', 'shopping'].includes(item.kind);
  const payment = isPayment(item);
  const late =
    !item.done && !!item.date && item.date < today() && (payment || tickable);
  const meta = metaOf(item, state, showDate);
  return (
    <li className={cx('row', item.done && 'done')}>
      {tickable && (
        <Tick
          checked={!!item.done}
          square={item.kind === 'shopping'}
          label={`${item.title}: ${item.done ? 'geri koy' : item.kind === 'shopping' ? 'sepete at' : 'tamamla'}`}
          onChange={() => toggleItem(item, act)}
        />
      )}
      <button className="row-main" onClick={() => edit({ item })}>
        <span className="row-title">
          {item.title}
          {item.priority === 'high' && !item.done && tickable && (
            <span className="flag">Önemli</span>
          )}
        </span>
        {(meta || showKind) && (
          <span className="row-meta">
            {late && <span className="late">{dueLabel(item.date!)} · </span>}
            {showKind && `${labels[item.kind]}${meta ? ' · ' : ''}`}
            {meta}
          </span>
        )}
      </button>
      {end}
      {!!item.amount && (
        <span className={cx('amount', item.kind === 'income' && 'plus')}>
          {item.kind === 'income' ? '+' : ''}
          {money(item.amount)}
        </span>
      )}
      {payment && !item.done && (
        <button className="button small" onClick={() => payItem(item, act)}>
          {item.status === 'receivable' ? 'Tahsil et' : 'Öde'}
        </button>
      )}
    </li>
  );
}

export function Rows({
  items,
  props,
  showDate,
}: {
  items: Item[];
  props: ViewProps;
  showDate?: boolean;
}) {
  return (
    <ul className="rows">
      {items.map((item) => (
        <ItemRow key={item.id} item={item} props={props} showDate={showDate} />
      ))}
    </ul>
  );
}

export function Section({
  title,
  action,
  children,
  className,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cx('section', className)}>
      <div className="section-head">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
/** Masaüstünde liste solda, özeti sağda; telefonda alt alta. */
export function Split({
  children,
  aside,
}: {
  children: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <div className="split-view">
      <div className="panel">{children}</div>
      <aside>{aside}</aside>
    </div>
  );
}
export function LinkButton({
  children,
  onClick,
}: {
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <button className="link-button" onClick={onClick}>
      {children}
    </button>
  );
}
export function Empty({
  children,
  action,
  onAction,
}: {
  children: ReactNode;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <div className="empty">
      <p>{children}</p>
      {action && (
        <button className="button quiet" onClick={onAction}>
          <Plus size={18} />
          {action}
        </button>
      )}
    </div>
  );
}
export function Meter({
  value,
  label,
  tone,
}: {
  /** 0–1 arası; 1'i aşarsa dolu ve uyarı renginde görünür. */
  value: number;
  label: string;
  tone?: 'go';
}) {
  const percent = Math.round(Math.max(0, value || 0) * 100);
  return (
    <div
      className={cx('meter', value > 1 && tone !== 'go' && 'over', tone)}
      // eslint-disable-next-line jsx-a11y/prefer-tag-over-role -- meter her tarayıcıda biçimlenmiyor
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.min(100, percent)}
      aria-valuetext={`%${percent}`}
    >
      <span style={{ width: `${Math.min(100, percent)}%` }} />
    </div>
  );
}
export function MonthNav({
  month,
  onChange,
}: {
  month: string;
  onChange: (month: string) => void;
}) {
  return (
    <div className="month-nav">
      <button
        className="icon-button"
        aria-label="Önceki ay"
        onClick={() => onChange(addMonths(month, -1))}
      >
        <ChevronLeft size={22} />
      </button>
      <h2 aria-live="polite">{monthName(month)}</h2>
      <button
        className="icon-button"
        aria-label="Sonraki ay"
        onClick={() => onChange(addMonths(month, 1))}
      >
        <ChevronRight size={22} />
      </button>
      {month.slice(0, 7) !== today().slice(0, 7) && (
        <LinkButton onClick={() => onChange(today().slice(0, 7) + '-01')}>
          Bu ay
        </LinkButton>
      )}
    </div>
  );
}

/** Tarihe göre başlıklara ayır: Gecikenler, Bugün, Yarın, Bu hafta… */
export function groupByDue(items: Item[], base = today()): [string, Item[]][] {
  const week = addDays(base, 7);
  const groups: [string, (day: string) => boolean][] = [
    ['Gecikenler', (d) => d < base],
    ['Bugün', (d) => d === base],
    ['Yarın', (d) => d === addDays(base, 1)],
    ['Önümüzdeki 7 gün', (d) => d <= week],
    ['Bu ay', (d) => d.slice(0, 7) === base.slice(0, 7)],
    ['Daha sonra', () => true],
  ];
  const result = new Map<string, Item[]>();
  for (const item of items) {
    const name = item.date
      ? groups.find(([, test]) => test(item.date!))![0]
      : 'Tarihsiz';
    result.set(name, [...(result.get(name) || []), item]);
  }
  return [...groups.map(([name]) => name), 'Tarihsiz'].flatMap((name) => {
    const list = result.get(name);
    return list ? [[name, list] as [string, Item[]]] : [];
  });
}
