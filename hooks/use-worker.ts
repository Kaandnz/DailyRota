'use client';
import { useEffect } from 'react';
import { notify } from '@/components/ui/toast';

/** Çevrimdışı açılış ve güncelleme; yeni sürüm kullanıcı isteyince geçer. */
export function useWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !navigator.serviceWorker)
      return;
    let reloading = false;
    const updating = !!navigator.serviceWorker.controller;
    const changed = () => {
      if (!updating || reloading) return;
      reloading = true;
      window.location.reload();
    };
    const offer = (worker: ServiceWorker | null) => {
      if (!worker || !navigator.serviceWorker.controller) return;
      notify('Rota’nın yeni sürümü hazır', {
        timeout: 0,
        action: {
          label: 'Yenile',
          run: () => worker.postMessage('guncelle'),
        },
      });
    };
    let registration: ServiceWorkerRegistration | undefined;
    const check = () => {
      if (document.visibilityState === 'visible')
        void registration?.update().catch(() => {
          /* Çevrimdışı; sonra yeniden bakılır. */
        });
    };
    navigator.serviceWorker.addEventListener('controllerchange', changed);
    document.addEventListener('visibilitychange', check);
    void navigator.serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .then((found) => {
        registration = found;
        offer(found.waiting);
        found.addEventListener('updatefound', () => {
          const worker = found.installing;
          worker?.addEventListener('statechange', () => {
            if (worker.state === 'installed') offer(worker);
          });
        });
      })
      .catch(() => {
        /* Service worker olmadan da uygulama çalışır. */
      });
    return () => {
      navigator.serviceWorker.removeEventListener('controllerchange', changed);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
}
