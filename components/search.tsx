'use client';
import { useState } from 'react';
import { Sheet } from '@/components/ui/sheet';
import { labels } from '@/lib/core/types';
import { money } from '@/lib/core/date';
import { relativeDay } from '@/lib/core/insights';
import { searchItems } from '@/lib/core/search';
import { SearchInput } from './finance';
import type { ViewProps } from './records';
import { cx } from '@/lib/utils';

export function SearchSheet({
  open,
  onClose,
  props,
}: {
  open: boolean;
  onClose: () => void;
  props: ViewProps;
}) {
  const [query, setQuery] = useState('');
  const found = searchItems(props.state, query);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Ara"
      className="search-sheet"
      focusFirst
    >
      <SearchInput
        label="Ad, tutar, not veya kategori"
        value={query}
        onChange={setQuery}
      />
      <ul className="rows">
        {found.map((item) => (
          <li className={cx('row', item.done && 'done')} key={item.id}>
            <button className="row-main" onClick={() => props.edit({ item })}>
              <span className="row-title">{item.title}</span>
              <span className="row-meta">
                {[
                  labels[item.kind],
                  item.category !== item.title && item.category,
                  item.date && relativeDay(item.date),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </button>
            {!!item.amount && (
              <span className="amount">{money(item.amount)}</span>
            )}
          </li>
        ))}
      </ul>
      {query.trim() && !found.length && (
        <p className="hint">“{query.trim()}” için kayıt bulunamadı.</p>
      )}
    </Sheet>
  );
}
