'use client';
import {
  useId,
  useLayoutEffect,
  useRef,
  type ComponentProps,
  type ReactNode,
} from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { Switch as SwitchPrimitive } from '@base-ui/react/switch';
import { formatAmountInput } from '@/lib/core/amount';
import { addDays, today } from '@/lib/core/date';
import { relativeDay } from '@/lib/core/insights';
import { cx } from '@/lib/utils';

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: (id: string) => ReactNode;
}) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children(id)}
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}
export function TextInput({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cx('input', className)} {...props} />;
}

/** Yazarken binlik ayıran tutar alanı; değer "1.250,50" biçiminde metindir. */
export function MoneyInput({
  value,
  onChange,
  big = false,
  className,
  ...props
}: Omit<ComponentProps<'input'>, 'value' | 'onChange'> & {
  value: string;
  onChange: (value: string) => void;
  big?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const fromEnd = useRef<number | null>(null);
  useLayoutEffect(() => {
    // Nokta eklenince imleç yer değiştirmesin.
    if (fromEnd.current === null || !input.current) return;
    const at = Math.max(0, input.current.value.length - fromEnd.current);
    input.current.setSelectionRange(at, at);
    fromEnd.current = null;
  }, [value]);
  return (
    <span className={cx('money-input', big && 'big', className)}>
      <span aria-hidden="true">₺</span>
      <input
        ref={input}
        inputMode="decimal"
        autoComplete="off"
        placeholder="0"
        value={value}
        onChange={(event) => {
          const { value: raw, selectionStart } = event.target;
          fromEnd.current = raw.length - (selectionStart ?? raw.length);
          onChange(formatAmountInput(raw, value));
        }}
        {...props}
      />
    </span>
  );
}

export interface Option {
  value: string;
  label: string;
}
export function SelectInput({
  options,
  value,
  onChange,
  className,
  ...props
}: Omit<ComponentProps<'select'>, 'onChange'> & {
  options: Option[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <span className={cx('select', className)}>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        {...props}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown size={18} aria-hidden="true" />
    </span>
  );
}

/** Birkaç seçenekten biri; dokunması menü açmaktan hızlı olan yerlerde. */
export function Chips({
  label,
  options,
  value,
  onChange,
  showLabel = true,
  scroll = false,
}: {
  label: string;
  options: Option[];
  value: string;
  onChange: (value: string) => void;
  showLabel?: boolean;
  scroll?: boolean;
}) {
  const name = useId();
  return (
    <fieldset className="chips">
      <legend className={showLabel ? undefined : 'sr-only'}>{label}</legend>
      <div className={scroll ? 'chip-scroll' : 'chip-list'}>
        {options.map((o) => (
          <label key={o.value} className="chip">
            <input
              type="radio"
              name={name}
              value={o.value}
              checked={o.value === value}
              onChange={() => onChange(o.value)}
            />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Sık seçilen günler tek dokunuş, kalanı takvimden. */
export function DatePicker({
  label,
  value,
  onChange,
  quick = [0, 1],
  allowEmpty = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  quick?: number[];
  allowEmpty?: boolean;
}) {
  const name = useId();
  const base = today();
  const days = quick.map((n) => addDays(base, n));
  const other = !!value && !days.includes(value);
  return (
    <fieldset className="chips">
      <legend>{label}</legend>
      <div className="chip-list">
        {days.map((day) => (
          <label key={day} className="chip">
            <input
              type="radio"
              name={name}
              checked={value === day}
              onChange={() => onChange(day)}
            />
            <span>{relativeDay(day)}</span>
          </label>
        ))}
        <label className={cx('chip date-chip', other && 'active')}>
          <span>{other ? relativeDay(value) : 'Gün seç'}</span>
          <input
            type="date"
            aria-label={`${label}: gün seç`}
            value={value}
            onClick={(event) => {
              try {
                event.currentTarget.showPicker();
              } catch {
                /* Eski tarayıcıda alanın kendi takvimi açılır. */
              }
            }}
            onChange={(event) =>
              (event.target.value || allowEmpty) && onChange(event.target.value)
            }
          />
        </label>
        {allowEmpty && (
          <label className="chip">
            <input
              type="radio"
              name={name}
              checked={!value}
              onChange={() => onChange('')}
            />
            <span>Tarihsiz</span>
          </label>
        )}
      </div>
    </fieldset>
  );
}

export function Toggle({
  label,
  description,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="setting">
      <div>
        <b id={id}>{label}</b>
        {description && <p>{description}</p>}
      </div>
      <SwitchPrimitive.Root
        className="switch"
        aria-labelledby={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
      >
        <SwitchPrimitive.Thumb className="switch-thumb" />
      </SwitchPrimitive.Root>
    </div>
  );
}

export function Tick({
  checked,
  onChange,
  label,
  square = false,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  square?: boolean;
}) {
  return (
    <span className={cx('tick', square && 'square')}>
      <input
        type="checkbox"
        aria-label={label}
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span aria-hidden="true">
        <Check size={15} strokeWidth={3.2} />
      </span>
    </span>
  );
}
