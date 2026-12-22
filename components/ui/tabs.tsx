'use client';
import { useEffect, useRef, type ReactNode } from 'react';
import { Tabs } from '@base-ui/react/tabs';

export function PageTabs({
  tabs,
  value,
  onChange,
  children,
  label,
}: {
  tabs: [id: string, label: string][];
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
  label: string;
}) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const bar = list.current;
    const active = bar?.querySelector<HTMLElement>('[data-active]');
    if (bar && active)
      bar.scrollTo({
        left: active.offsetLeft - (bar.clientWidth - active.clientWidth) / 2,
      });
  }, [value]);
  return (
    <Tabs.Root value={value} onValueChange={(next) => onChange(String(next))}>
      <Tabs.List ref={list} className="tabs" aria-label={label}>
        {tabs.map(([id, text]) => (
          <Tabs.Tab key={id} value={id} className="tab">
            {text}
          </Tabs.Tab>
        ))}
      </Tabs.List>
      <Tabs.Panel key={value} value={value} className="tab-panel">
        {children}
      </Tabs.Panel>
    </Tabs.Root>
  );
}
