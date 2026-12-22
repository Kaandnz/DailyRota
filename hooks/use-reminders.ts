'use client';
import { useEffect } from 'react';
import type { State } from '@/lib/core/types';
import { badgeCount, dueReminders } from '@/lib/core/reminders';

const KEY = 'rota-hatirlatilanlar';
const read = (): string[] => {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(value) ? value.map(String) : [];
  } catch {
    return [];
  }
};
const store = (keys: string[]) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(keys.slice(-300)));
  } catch {
    /* Depolama kapalıysa hatırlatma bu sekmede bir kez gösterilir. */
  }
};
type SyncRegistration = ServiceWorkerRegistration & {
  periodicSync?: {
    register(tag: string, options: { minInterval: number }): Promise<void>;
    unregister(tag: string): Promise<void>;
  };
};
export const canNotify = () => 'Notification' in window;

async function show(title: string, options: NotificationOptions, url: string) {
  // Android Chrome yalnızca service worker üzerinden bildirime izin verir.
  const registration = await navigator.serviceWorker?.getRegistration();
  if (registration) {
    await registration.showNotification(title, { ...options, data: { url } });
    return;
  }
  const notification = new Notification(title, options);
  notification.onclick = () => {
    window.focus();
    window.location.href = url;
    notification.close();
  };
}

/** Uygulama kapalıyken günde bir özet; destekleyen tarayıcılarda çalışır. */
export async function setDailyDigest(enabled: boolean): Promise<boolean> {
  try {
    const registration = (await navigator.serviceWorker?.getRegistration()) as
      | SyncRegistration
      | undefined;
    if (!registration?.periodicSync) return false;
    if (enabled)
      await registration.periodicSync.register('rota-gun', {
        minInterval: 6 * 3600000,
      });
    else await registration.periodicSync.unregister('rota-gun');
    return enabled;
  } catch {
    return false;
  }
}

export function useReminders(state: State, ready: boolean) {
  const enabled = state.settings.notifications;
  useEffect(() => {
    if (!ready || !enabled || !canNotify()) return;
    const check = () => {
      if (Notification.permission !== 'granted') return;
      const keys = read();
      const due = dueReminders(state, Date.now(), new Set(keys));
      if (!due.length) return;
      store([...keys, ...due.map((r) => r.key)]);
      for (const reminder of due)
        void show(
          reminder.title,
          {
            body: reminder.body,
            tag: reminder.key,
            icon: '/icons/icon-192.png',
            badge: '/icons/badge.png',
          },
          reminder.url,
        ).catch(() => {
          /* Bildirim gösterilemese de kayıt ana ekranda duruyor. */
        });
    };
    check();
    const timer = setInterval(check, 20000);
    return () => clearInterval(timer);
  }, [state, ready, enabled]);
  useEffect(() => {
    if (!ready || !('setAppBadge' in navigator)) return;
    const count = badgeCount(state);
    void (
      count ? navigator.setAppBadge(count) : navigator.clearAppBadge()
    ).catch(() => {
      /* Simge sayısı desteklenmiyor. */
    });
  }, [state, ready]);
}
