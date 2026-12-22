'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CalendarDays,
  CloudOff,
  House as HouseIcon,
  Mic,
  Plus,
  Route as RouteIcon,
  Search,
  TriangleAlert,
  UserRound,
  Wallet,
  X,
} from 'lucide-react';
import { Toaster } from '@/components/ui/toast';
import { ConfirmHost } from '@/components/ui/confirm';
import { PageTabs } from '@/components/ui/tabs';
import { useRota, type Rota } from '@/hooks/use-rota';
import { useVoice } from '@/hooks/use-voice';
import { pageTabs, useRoute, type Page } from '@/hooks/use-route';
import { useInstall, useNow, useTheme } from '@/hooks/use-device';
import { useReminders } from '@/hooks/use-reminders';
import { useWorker } from '@/hooks/use-worker';
import type { Item, Kind } from '@/lib/core/types';
import { today } from '@/lib/core/date';
import { AssistantSheet, CommandBar } from './assistant';
import { syncText } from './account';
import { Finance } from './finance';
import { Home } from './home';
import { House } from './house';
import { Plan } from './plan';
import { Profile, clearAll } from './profile';
import { KindPicker, RecordSheet } from './record-sheet';
import { SearchSheet } from './search';
import type { Editor, ViewProps } from './records';
import { cx } from '@/lib/utils';

const nav: { id: Page; label: string; icon: typeof Mic }[] = [
  { id: 'home', label: 'Bugün', icon: RouteIcon },
  { id: 'finance', label: 'Finans', icon: Wallet },
  { id: 'plan', label: 'Plan', icon: CalendarDays },
  { id: 'house', label: 'Ev', icon: HouseIcon },
];

/** Her bölümün kendi "ekle" düğmesi. */
const adding: Record<string, [label: string, Editor]> = {
  'finance/overview': ['Gider', { kind: 'expense' }],
  'finance/transactions': ['Gider', { kind: 'expense' }],
  'finance/payments': ['Fatura', { kind: 'bill' }],
  'finance/accounts': ['Hesap', { kind: 'account' }],
  'finance/budgets': ['Sınır', { kind: 'budget' }],
  'finance/debts': ['Borç', { kind: 'debt' }],
  'plan/tasks': ['İş', { kind: 'task' }],
  'plan/calendar': ['Randevu', { kind: 'event' }],
  'plan/habits': ['Alışkanlık', { kind: 'habit' }],
  'plan/goals': ['Hedef', { kind: 'goal' }],
  'plan/notes': ['Not', { kind: 'note' }],
  'house/shopping': ['Ürün', { kind: 'shopping' }],
  'house/stock': ['Ürün', { kind: 'stock' }],
  'house/maintenance': [
    'Ev işi',
    { kind: 'task', defaults: { category: 'Ev' } },
  ],
  'house/inventory': ['Eşya', { kind: 'inventory' }],
  'house/vehicles': ['Araç', { kind: 'vehicle' }],
};

export default function App() {
  return (
    <Toaster>
      <Shell />
      <ConfirmHost />
    </Toaster>
  );
}

function Shell() {
  const rota = useRota();
  const { state, ready, user, act } = rota;
  const { page, tab, navigate } = useRoute();
  const now = useNow();
  useTheme();
  useWorker();
  useReminders(state, ready);
  const [editor, setEditor] = useState<
    (Editor & { kind: Kind; key: number }) | null
  >(null);
  const [editing, setEditing] = useState(false);
  const [picking, setPicking] = useState<Partial<Item> | null>(null);
  const [assistant, setAssistant] = useState(false);
  const [searching, setSearching] = useState(false);
  const { ask, post } = rota;
  const voice = useVoice(
    state.settings,
    (text) => void ask(text),
    (text) => post('rota', text),
    user.id,
  );

  // Asistan ekranı kapalıyken gelen taslak da görülüp onaylanabilsin.
  const [seen, setSeen] = useState(rota.pending);
  if (seen !== rota.pending) {
    setSeen(rota.pending);
    if (rota.pending) setAssistant(true);
  }

  const edit = useCallback((next: Editor) => {
    const kind = next.item?.kind || next.kind;
    setSearching(false);
    if (!kind) {
      setPicking(next.defaults || {});
      return;
    }
    setPicking(null);
    setEditor((old) => ({ ...next, kind, key: (old?.key || 0) + 1 }));
    setEditing(true);
  }, []);
  const props: ViewProps = { state, act, edit, navigate };

  const startVoice = useRef(voice.start);
  useEffect(() => {
    startVoice.current = voice.start;
  });
  useEffect(() => {
    if (!ready) return;
    // Ana ekran kısayolları ve başka uygulamadan paylaşılan metin.
    const query = new URLSearchParams(window.location.search);
    if (![...query.keys()].length) return;
    window.history.replaceState(null, '', '/' + window.location.hash);
    const shared = ['baslik', 'metin', 'baglanti']
      .map((key) => query.get(key))
      .filter(Boolean)
      .join('\n');
    queueMicrotask(() => {
      if (shared) edit({ kind: 'note', defaults: { notes: shared } });
      switch (query.get('ekle')) {
        case 'gider':
          edit({ kind: 'expense' });
          break;
        case 'is':
          edit({ kind: 'task' });
          break;
        case 'ses':
          setAssistant(true);
          void startVoice.current();
          break;
      }
    });
  }, [ready, edit]);
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      if (event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearching(true);
      }
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, []);

  const talk = () => {
    setAssistant(true);
    window.speechSynthesis?.cancel();
    if (!voice.listening) void voice.start();
  };
  const avatar = (
    <AvatarButton rota={rota} onClick={() => navigate('profile')} />
  );
  const add = adding[`${page}/${tab}`];
  const vehicle = state.items.find((i) => i.kind === 'vehicle');
  const [addLabel, addEditor]: [string, Editor] =
    page === 'house' && tab === 'vehicles' && vehicle
      ? [
          'Masraf',
          {
            kind: 'expense',
            defaults: { category: 'Yakıt', vehicleId: vehicle.id },
          },
        ]
      : add || ['Ekle', {}];

  return (
    <div className="app">
      <a
        className="skip-link"
        href="#icerik"
        onClick={(event) => {
          // Adres çubuğundaki # bölümleri gösterir; burada yalnızca odak taşınır.
          event.preventDefault();
          document.getElementById('icerik')?.focus();
        }}
      >
        İçeriğe geç
      </a>
      <aside className="side">
        <button className="brand" onClick={() => navigate('home')}>
          <Logo />
          Rota
        </button>
        <nav aria-label="Bölümler">
          {[
            ...nav,
            { id: 'profile' as Page, label: 'Profil', icon: UserRound },
          ].map((n) => (
            <button
              key={n.id}
              aria-current={page === n.id ? 'page' : undefined}
              onClick={() => navigate(n.id)}
            >
              <n.icon size={20} />
              {n.label}
            </button>
          ))}
        </nav>
        <button className="side-search" onClick={() => setSearching(true)}>
          <Search size={18} />
          Ara <kbd>Ctrl K</kbd>
        </button>
        <p className={cx('side-sync', rota.sync === 'error' && 'late')}>
          {syncText[rota.sync]}
        </p>
      </aside>
      <main id="icerik" tabIndex={-1}>
        <div className="topbar">
          <CommandBar
            rota={rota}
            voice={voice}
            onSend={() => setAssistant(true)}
          />
          <button className="button" onClick={() => edit(addEditor)}>
            <Plus size={20} />
            {addLabel === 'Ekle' ? 'Yeni kayıt' : `${addLabel} ekle`}
          </button>
          {avatar}
        </div>
        {!ready ? (
          <div className="opening">
            <Logo />
            <p>Kayıtların açılıyor</p>
          </div>
        ) : page === 'home' ? (
          <Home
            key={user.id}
            {...props}
            now={now}
            avatar={avatar}
            onSearch={() => setSearching(true)}
            start={<Start rota={rota} props={props} onTalk={talk} />}
          />
        ) : (
          <>
            <header className="hero compact">
              <div className="hero-top">
                <h1>{nav.find((n) => n.id === page)?.label || 'Profil'}</h1>
                <div className="hero-tools">
                  <button
                    className="icon-button"
                    aria-label="Kayıtlarda ara"
                    onClick={() => setSearching(true)}
                  >
                    <Search size={22} />
                  </button>
                  {avatar}
                </div>
              </div>
            </header>
            <PageTabs
              label="Bölüm sekmeleri"
              tabs={pageTabs[page]}
              value={tab}
              onChange={(next) => navigate(page, next)}
            >
              <div className="page" key={user.id + today(now)}>
                {page === 'finance' ? (
                  <Finance {...props} tab={tab} />
                ) : page === 'plan' ? (
                  <Plan {...props} tab={tab} />
                ) : page === 'house' ? (
                  <House {...props} tab={tab} />
                ) : (
                  <Profile
                    tab={tab}
                    rota={{
                      ...rota,
                      ask: async (text) => {
                        setAssistant(true);
                        await ask(text);
                      },
                    }}
                  />
                )}
              </div>
            </PageTabs>
          </>
        )}
      </main>
      {ready && page !== 'profile' && (
        <button className="add-button" onClick={() => edit(addEditor)}>
          <Plus size={20} />
          {addLabel}
        </button>
      )}
      <nav className="bottom" aria-label="Bölümler">
        {nav.slice(0, 2).map((n) => (
          <NavButton key={n.id} item={n} page={page} onClick={navigate} />
        ))}
        <button
          className="mic-button"
          aria-label="Rota’ya söyle"
          onClick={talk}
        >
          <Mic size={26} />
        </button>
        {nav.slice(2).map((n) => (
          <NavButton key={n.id} item={n} page={page} onClick={navigate} />
        ))}
      </nav>
      <AssistantSheet
        open={assistant}
        onClose={() => setAssistant(false)}
        rota={rota}
        voice={voice}
      />
      <SearchSheet
        open={searching}
        onClose={() => setSearching(false)}
        props={props}
      />
      <KindPicker
        open={!!picking}
        onClose={() => setPicking(null)}
        onPick={(kind) => edit({ kind, defaults: picking || undefined })}
      />
      {editor && (
        <RecordSheet
          key={editor.key}
          editor={editor}
          open={editing}
          onClose={() => setEditing(false)}
          props={props}
        />
      )}
    </div>
  );
}

function NavButton({
  item,
  page,
  onClick,
}: {
  item: (typeof nav)[number];
  page: Page;
  onClick: (page: Page) => void;
}) {
  return (
    <button
      aria-current={page === item.id ? 'page' : undefined}
      onClick={() => onClick(item.id)}
    >
      <item.icon size={23} />
      {item.label}
    </button>
  );
}
function AvatarButton({ rota, onClick }: { rota: Rota; onClick: () => void }) {
  const name = rota.state.settings.name || rota.user.email;
  const Icon =
    rota.sync === 'error'
      ? TriangleAlert
      : rota.sync === 'offline'
        ? CloudOff
        : null;
  return (
    <button
      className="avatar"
      aria-label={`Profil, ${syncText[rota.sync]}`}
      onClick={onClick}
    >
      {name ? (
        name.charAt(0).toLocaleUpperCase('tr-TR')
      ) : (
        <UserRound size={20} />
      )}
      {Icon && (
        <span className={cx('avatar-state', rota.sync)}>
          <Icon size={12} strokeWidth={2.5} />
        </span>
      )}
    </button>
  );
}
export function Logo() {
  return (
    <svg className="logo" viewBox="0 0 32 32" aria-hidden="true">
      <path d="M6 25.5 13 14l7.5 5L26 7" />
      <circle cx="6" cy="25.5" r="3" />
      <circle cx="13" cy="14" r="3" />
      <circle cx="20.5" cy="19" r="3" />
      <circle className="end" cx="26" cy="7" r="3.5" />
    </svg>
  );
}

const hidden = (key: string) => {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
};
/** Boş alanda ilk adımlar; sonrasında tek satırlık, kapatılabilir öneri. */
function Start({
  rota,
  props,
  onTalk,
}: {
  rota: Rota;
  props: ViewProps;
  onTalk: () => void;
}) {
  const { state, user } = rota;
  const [install, runInstall] = useInstall();
  const [closed, setClosed] = useState(() => ({
    install: hidden('rota-kurulum-gizli'),
    account: hidden('rota-hesap-gizli'),
  }));
  const close = (key: 'install' | 'account') => {
    try {
      localStorage.setItem(
        key === 'install' ? 'rota-kurulum-gizli' : 'rota-hesap-gizli',
        '1',
      );
    } catch {
      /* Bu oturumda gizli kalır. */
    }
    setClosed((c) => ({ ...c, [key]: true }));
  };
  if (state.demo)
    return (
      <div className="strip">
        <p>Örnek kayıtlara bakıyorsun.</p>
        <button className="button small" onClick={() => void clearAll(rota)}>
          Sil ve başla
        </button>
      </div>
    );
  if (!state.items.length)
    return (
      <section className="first">
        <h2>Buradan başla</h2>
        <ol>
          <li>
            <button onClick={onTalk}>
              <b>Bir cümle söyle</b>
              <span>“Yarın saat 3’te dişçi randevum var”</span>
            </button>
          </li>
          <li>
            <button onClick={() => props.navigate('finance', 'budgets')}>
              <b>Aylık bütçeni yaz</b>
              <span>Güne düşen harcama payını görürsün</span>
            </button>
          </li>
          <li>
            <button
              onClick={() =>
                rota.replaceAll({ type: 'demo' }, 'Örnek kayıtlar yüklendi')
              }
            >
              <b>Örnek kayıtlarla gez</b>
              <span>İstediğin an silip kendi alanına geçersin</span>
            </button>
          </li>
          {user.anonymous && (
            <li>
              <button onClick={() => props.navigate('profile')}>
                <b>Hesabına gir</b>
                <span>Kayıtların bu cihaza gelir</span>
              </button>
            </li>
          )}
        </ol>
      </section>
    );
  const nudge =
    install === 'ready' && !closed.install && state.items.length >= 3
      ? ('install' as const)
      : user.anonymous && !closed.account && state.items.length >= 10
        ? ('account' as const)
        : undefined;
  if (!nudge) return null;
  return (
    <div className="strip">
      <p>
        {nudge === 'install'
          ? 'Rota’yı ana ekranına ekle, internetsiz de açılsın.'
          : 'Kayıtların yalnızca bu cihazda duruyor.'}
      </p>
      <button
        className="button small"
        onClick={() =>
          nudge === 'install' ? void runInstall() : props.navigate('profile')
        }
      >
        {nudge === 'install' ? 'Ekle' : 'Hesap aç'}
      </button>
      <button
        className="icon-button"
        aria-label="Öneriyi kapat"
        onClick={() => close(nudge)}
      >
        <X size={18} />
      </button>
    </div>
  );
}
