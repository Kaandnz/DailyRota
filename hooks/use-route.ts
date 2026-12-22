'use client';
import { useCallback, useEffect, useState } from 'react';
import { takeGuard } from './use-back';

export type Page = 'home' | 'finance' | 'plan' | 'house' | 'profile';
export const pageTabs: Record<Page, [id: string, label: string][]> = {
  home: [],
  finance: [
    ['overview', 'Özet'],
    ['transactions', 'Hareketler'],
    ['payments', 'Ödemeler'],
    ['accounts', 'Hesaplar'],
    ['budgets', 'Bütçe'],
    ['debts', 'Borçlar'],
  ],
  plan: [
    ['tasks', 'Ajanda'],
    ['calendar', 'Takvim'],
    ['habits', 'Alışkanlıklar'],
    ['goals', 'Hedefler'],
    ['notes', 'Notlar'],
  ],
  house: [
    ['shopping', 'Alışveriş'],
    ['stock', 'Stok'],
    ['maintenance', 'Ev işleri'],
    ['inventory', 'Eşyalar'],
    ['vehicles', 'Araç'],
  ],
  profile: [
    ['settings', 'Genel'],
    ['assistant', 'Asistan'],
    ['history', 'Geçmiş'],
    ['data', 'Veriler'],
  ],
};
export interface Route {
  page: Page;
  tab: string;
}
export function readRoute(hash: string): Route {
  const [page, tab] = hash.replace(/^#\/?/, '').split(/[/?]/);
  if (!Object.hasOwn(pageTabs, page)) return { page: 'home', tab: '' };
  const tabs = pageTabs[page as Page];
  return {
    page: page as Page,
    tab: tabs.some(([id]) => id === tab) ? tab : tabs[0]?.[0] || '',
  };
}
export function useRoute() {
  const [route, setRoute] = useState<Route>({ page: 'home', tab: '' });
  useEffect(() => {
    const sync = () => setRoute(readRoute(window.location.hash));
    sync();
    window.addEventListener('popstate', sync);
    window.addEventListener('hashchange', sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener('hashchange', sync);
    };
  }, []);
  /** Geri tuşu her bölümden önce Bugün'e döner, oradan uygulamadan çıkar. */
  const navigate = useCallback((page: Page, tab?: string) => {
    const next = readRoute(`#/${page}/${tab || ''}`);
    const current = readRoute(window.location.hash);
    const url = next.page === 'home' ? '#/home' : `#/${next.page}/${next.tab}`;
    if (next.page !== current.page) window.scrollTo(0, 0);
    if (takeGuard()) window.history.replaceState(null, '', url);
    else if (current.page === 'home' && next.page !== 'home')
      window.history.pushState(null, '', url);
    else window.history.replaceState(null, '', url);
    setRoute(next);
  }, []);
  return { ...route, navigate };
}
