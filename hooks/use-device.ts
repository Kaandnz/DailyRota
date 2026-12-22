'use client';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

/** Cihaza özel görünüm tercihi; hesaba yazılmaz. */
export type Theme = 'system' | 'light' | 'dark';
export const THEME_KEY = 'rota-tema';
/** Uygulamanın ana rengi; değerler `app/styles/base.css` içindedir. */
export type Tone = 'cam' | 'erik' | 'grafit';
export const TONE_KEY = 'rota-renk';
// Tarayıcı çubuğu üst alanla aynı renkte olsun: [açık, koyu].
const bars: Record<Tone, [string, string]> = {
  cam: ['#0f4332', '#124534'],
  erik: ['#4b1c40', '#4f2044'],
  grafit: ['#20252b', '#262c33'],
};
const themeListeners = new Set<() => void>();
const readTheme = (): Theme => {
  try {
    const value = localStorage.getItem(THEME_KEY);
    return value === 'light' || value === 'dark' ? value : 'system';
  } catch {
    return 'system';
  }
};
/** Sayfa çizilmeden önce çalışır; koyu temada beyaz parlamayı önler. */
export const themeScript = `(function(){try{var b=${JSON.stringify(bars)};var t=localStorage.getItem('${THEME_KEY}');var c=localStorage.getItem('${TONE_KEY}');if(!b[c])c='cam';var d=t==='dark'||(t!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches);var r=document.documentElement;r.dataset.theme=d?'dark':'light';r.dataset.renk=c;var m=document.querySelector('meta[name=theme-color]');if(m)m.content=b[c][d?1:0]}catch(e){}addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__rotaInstall=e;dispatchEvent(new Event('rota-install'))})})()`;
const readTone = (): Tone => {
  try {
    const value = localStorage.getItem(TONE_KEY);
    return value === 'erik' || value === 'grafit' ? value : 'cam';
  } catch {
    return 'cam';
  }
};
function applyTheme() {
  const theme = readTheme();
  const tone = readTone();
  const dark =
    theme === 'dark' ||
    (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.dataset.renk = tone;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', bars[tone][dark ? 1 : 0]);
}
const subscribeTheme = (listener: () => void) => {
  themeListeners.add(listener);
  return () => {
    themeListeners.delete(listener);
  };
};
export function useTheme(): [Theme, (theme: Theme) => void] {
  const theme = useSyncExternalStore<Theme>(
    subscribeTheme,
    readTheme,
    () => 'system',
  );
  useEffect(() => {
    applyTheme();
    const media = matchMedia('(prefers-color-scheme: dark)');
    media.addEventListener('change', applyTheme);
    return () => media.removeEventListener('change', applyTheme);
  }, []);
  const change = useCallback((next: Theme) => {
    try {
      if (next === 'system') localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, next);
    } catch {
      /* Depolama kapalıysa tercih bu oturumla sınırlı kalır. */
    }
    applyTheme();
    for (const listener of themeListeners) listener();
  }, []);
  return [theme, change];
}

export function useTone(): [Tone, (tone: Tone) => void] {
  const tone = useSyncExternalStore<Tone>(
    subscribeTheme,
    readTone,
    () => 'cam',
  );
  const change = useCallback((next: Tone) => {
    try {
      localStorage.setItem(TONE_KEY, next);
    } catch {
      /* Depolama kapalıysa tercih bu oturumla sınırlı kalır. */
    }
    applyTheme();
    for (const listener of themeListeners) listener();
  }, []);
  return [tone, change];
}

interface InstallEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}
type InstallWindow = Window & { __rotaInstall?: InstallEvent };
export type InstallState =
  /** Zaten ana ekrandan açılmış. */
  | 'installed'
  /** Tarayıcı kurulum penceresini açabiliyor. */
  | 'ready'
  /** iPhone/iPad: yalnızca Paylaş menüsünden eklenir. */
  | 'ios'
  | 'manual';
export function useInstall(): [InstallState, () => Promise<boolean>] {
  const [state, setState] = useState<InstallState>('manual');
  useEffect(() => {
    const read = () => {
      const standalone =
        matchMedia('(display-mode: standalone)').matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true;
      const ios =
        /iphone|ipad|ipod/i.test(navigator.userAgent) ||
        (navigator.userAgent.includes('Mac') && navigator.maxTouchPoints > 1);
      setState(
        standalone
          ? 'installed'
          : (window as InstallWindow).__rotaInstall
            ? 'ready'
            : ios
              ? 'ios'
              : 'manual',
      );
    };
    read();
    window.addEventListener('rota-install', read);
    window.addEventListener('appinstalled', read);
    return () => {
      window.removeEventListener('rota-install', read);
      window.removeEventListener('appinstalled', read);
    };
  }, []);
  const install = useCallback(async () => {
    const holder = window as InstallWindow;
    const event = holder.__rotaInstall;
    if (!event) return false;
    await event.prompt();
    const { outcome } = await event.userChoice;
    holder.__rotaInstall = undefined;
    setState(outcome === 'accepted' ? 'installed' : 'manual');
    return outcome === 'accepted';
  }, []);
  return [state, install];
}

/** Dakikada bir ve uygulamaya dönünce tazelenen saat. */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const timer = setInterval(tick, 30000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);
  return now;
}
