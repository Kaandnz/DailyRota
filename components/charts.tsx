'use client';
import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { money } from '@/lib/core/date';
import { monthName, type MonthTotals } from '@/lib/core/insights';

const short = (kurus: number) =>
  new Intl.NumberFormat('tr-TR', {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(Math.round(kurus / 100));

/** Ay içinde biriken gider; varsa bütçe çizgisi ve geçen ay gölge olarak. */
export function SpendingChart({
  now,
  before,
  budget,
  daysInMonth,
  month,
}: {
  now: number[];
  before: number[];
  budget: number;
  daysInMonth: number;
  month: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  // Çizim gerçek genişlikte yapılır; telefonda yazılar küçülmesin.
  const box = useRef<HTMLElement>(null);
  const [width, setWidth] = useState(340);
  useLayoutEffect(() => {
    if (!box.current) return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.max(240, Math.round(entry.contentRect.width))),
    );
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);
  const height = width < 480 ? 190 : 240;
  const pad = { left: 6, right: 6, top: 18, bottom: 26 };
  const top = Math.max(budget, now.at(-1) || 0, before.at(-1) || 0, 1) * 1.08;
  const x = (day: number) =>
    pad.left +
    ((day - 1) / Math.max(1, daysInMonth - 1)) * (width - pad.left - pad.right);
  const y = (value: number) =>
    height - pad.bottom - (value / top) * (height - pad.top - pad.bottom);
  const path = (values: number[]) =>
    values
      .slice(0, daysInMonth)
      .map(
        (v, n) => `${n ? 'L' : 'M'}${x(n + 1).toFixed(1)} ${y(v).toFixed(1)}`,
      )
      .join('');
  const last = now.length;
  const move = (event: PointerEvent<SVGSVGElement>) => {
    const area = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientX - area.left) / area.width;
    const day =
      Math.round(
        ((ratio * width - pad.left) / (width - pad.left - pad.right)) *
          (daysInMonth - 1),
      ) + 1;
    setHover(Math.min(daysInMonth, Math.max(1, day)));
  };
  const day = hover ?? last;
  const shown = now[Math.min(day, last) - 1] ?? 0;
  const past = before.length ? before[Math.min(day, before.length) - 1] : 0;
  return (
    <figure className="chart" ref={box}>
      <figcaption>
        <b>
          {day} {monthName(month).split(' ')[0]}
        </b>
        {day <= last && (
          <span>
            <i className="key line-now" />
            Bu ay {money(shown)}
          </span>
        )}
        {past > 0 && (
          <span>
            <i className="key line-before" />
            Önceki ay {money(past)}
          </span>
        )}
      </figcaption>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        // eslint-disable-next-line jsx-a11y/prefer-tag-over-role -- satır içi SVG
        role="img"
        aria-label={`Ay başından beri toplam gider ${money(now.at(-1) || 0)}${budget ? `, bütçe ${money(budget)}` : ''}`}
        onPointerMove={move}
        onPointerDown={move}
        onPointerLeave={() => setHover(null)}
      >
        <line
          className="axis"
          x1={pad.left}
          x2={width - pad.right}
          y1={height - pad.bottom}
          y2={height - pad.bottom}
        />
        {[1, 8, 15, 22, daysInMonth].map((d) => (
          <text
            key={d}
            x={x(d)}
            y={height - 6}
            textAnchor={
              d === 1 ? 'start' : d === daysInMonth ? 'end' : 'middle'
            }
          >
            {d}
          </text>
        ))}
        {budget > 0 && (
          <>
            <line
              className="budget-line"
              x1={pad.left}
              x2={width - pad.right}
              y1={y(budget)}
              y2={y(budget)}
            />
            <text x={pad.left} y={y(budget) - 6}>
              Bütçe {money(budget)}
            </text>
          </>
        )}
        {(before.at(-1) || 0) > 0 && (
          <path className="line-before" d={path(before)} />
        )}
        <path className="line-now" d={path(now)} />
        {hover && (
          <line
            className="crosshair"
            x1={x(day)}
            x2={x(day)}
            y1={pad.top}
            y2={height - pad.bottom}
          />
        )}
        {day <= last && (
          <circle className="dot" cx={x(day)} cy={y(shown)} r={5} />
        )}
      </svg>
    </figure>
  );
}

/** Son altı ayın gider ve geliri yan yana; aya dokununca o ay açılır. */
export function MonthBars({
  totals,
  month,
  onPick,
}: {
  totals: MonthTotals[];
  month: string;
  onPick: (month: string) => void;
}) {
  const top = Math.max(1, ...totals.flatMap((t) => [t.expense, t.income]));
  const share = (value: number) => ({ height: `${(value / top) * 100}%` });
  return (
    <div className="bars">
      <p className="legend">
        <span>
          <i className="key bar-expense" />
          Gider
        </span>
        <span>
          <i className="key bar-income" />
          Gelir
        </span>
      </p>
      <div className="bars-plot">
        {totals.map((t) => (
          <button
            key={t.month}
            aria-pressed={t.month === month.slice(0, 7)}
            aria-label={`${monthName(t.month)}: gider ${money(t.expense)}, gelir ${money(t.income)}`}
            onClick={() => onPick(t.month + '-01')}
          >
            <span className="bars-value">
              {t.expense ? short(t.expense) : ''}
            </span>
            <span className="bars-track">
              <i className="bar-expense" style={share(t.expense)} />
              <i className="bar-income" style={share(t.income)} />
            </span>
            <span className="bars-label">{monthName(t.month).slice(0, 3)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
