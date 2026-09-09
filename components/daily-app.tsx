'use client';
import { useState, useEffect, useRef } from 'react';
import {
  House,
  Wallet,
  CalendarDays,
  LayoutGrid,
  UserRound,
  Mic,
  ArrowUpRight,
  Plus,
  Sparkles,
  ChevronRight,
  Bell,
  CircleHelp,
  Compass,
  RotateCcw,
  X,
  LoaderCircle,
  RefreshCw,
  VolumeX,
  Check,
  FileText,
  Target,
  ArrowRight,
  Square,
} from 'lucide-react';
import {
  Sidebar,
  SidebarProvider,
  SidebarContent,
  SidebarHeader,
  SidebarFooter,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
} from '@/components/ui/sidebar';
import { Toaster } from '@/components/ui/toast';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
} from '@/components/ui/alert-dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { useRota } from '@/hooks/use-rota';
import { useVoice } from '@/hooks/use-voice';
import { RecordForm, type Editor } from './record-form';
import { Dashboard } from './dashboard';
import { FinanceView } from './finance-view';
import { PlanView } from './plan-view';
import { HouseView } from './house-view';
import { AccountPanel } from './account-panel';
import { ProfileView } from './profile-view';
import { type Page, type ViewProps } from './view-shared';
import { labels, type Operation } from '@/lib/core/types';
import { needsConfirmation } from '@/lib/core/engine';
import { money } from '@/lib/core/date';
const nav = [
  { id: 'home' as Page, label: 'Ana Sayfa', icon: LayoutGrid },
  { id: 'finance' as Page, label: 'Finans', icon: Wallet },
  { id: 'plan' as Page, label: 'Plan', icon: CalendarDays },
  { id: 'house' as Page, label: 'Ev', icon: House },
  { id: 'profile' as Page, label: 'Profil', icon: UserRound },
];
const defaults: Record<Page, string> = {
  home: 'overview',
  finance: 'overview',
  plan: 'tasks',
  house: 'shopping',
  profile: 'settings',
};
const headings: Record<Page, [string, string, string]> = {
  home: [
    'BUGÜNE BİR BAKIŞ',
    'Hayatına biraz yer aç',
    'Planların, paran ve aklındakiler. Hepsi burada.',
  ],
  finance: [
    'PARANA BİR BAKIŞ',
    'Bugünün hesabı, yarının rahatlığı',
    'Gelirlerin, giderlerin ve hedeflerin bir arada.',
  ],
  plan: [
    'GÜNÜNÜN ROTASI',
    'Aklından çıkar, planına ekle',
    'Yapılacaklar, kendine ayırdığın zaman ve küçük adımlar.',
  ],
  house: [
    'EVİNİN DÜZENİ',
    'Evin için küçük bir yardımcı',
    'Alışveriş, stoklar ve evinin ihtiyacı olan her şey.',
  ],
  profile: [
    'TAM SANA GÖRE',
    'Senin alanın, senin tercihlerin',
    'Rota’yı günlük hayatına göre düzenle.',
  ],
};
export default function DailyApp() {
  return (
    <Toaster>
      <App />
    </Toaster>
  );
}
function App() {
  const rota = useRota();
  const { state, busy, loading, error, pending, reply } = rota;
  const [page, setPage] = useState<Page>('home');
  const [tab, setTab] = useState('overview');
  const [editor, setEditor] = useState<Editor>(null);
  const [draft, setDraft] = useState('');
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [online, setOnline] = useState(true);
  const delivered = useRef(new Set<string>());
  const voice = useVoice(
    state.settings,
    (t) => void rota.ask(t),
    rota.setReply,
    rota.user.id,
  );
  const navigate = (p: Page, t = defaults[p]) => {
    setPage(p);
    setTab(t);
    window.location.hash = `/${p}/${t}`;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  useEffect(() => {
    const sync = () => {
      const [p, t] = window.location.hash.replace(/^#\/?/, '').split('/');
      if (nav.some((n) => n.id === p)) {
        setPage(p as Page);
        setTab(t || defaults[p as Page]);
      }
    };
    sync();
    window.addEventListener('hashchange', sync);
    const status = () => setOnline(navigator.onLine);
    status();
    window.addEventListener('online', status);
    window.addEventListener('offline', status);
    return () => {
      window.removeEventListener('hashchange', sync);
      window.removeEventListener('online', status);
      window.removeEventListener('offline', status);
    };
  }, []);
  useEffect(() => {
    if (!state.settings.notifications) return;
    const check = () => {
      if (!('Notification' in window) || Notification.permission !== 'granted')
        return;
      const now = Date.now();
      for (const item of state.items) {
        if (item.done || !item.date || item.reminder === undefined) continue;
        const target =
          new Date(`${item.date}T${item.time || '09:00'}:00+03:00`).getTime() -
          item.reminder * 60000;
        const key = `${item.id}-${item.date}-${item.time}-${item.reminder}`;
        if (
          now >= target &&
          now < target + 60000 &&
          !delivered.current.has(key)
        ) {
          delivered.current.add(key);
          try {
            const n = new Notification(item.title, {
              body: `Rota hatırlatması · ${item.time || 'Bugün'}`,
              tag: key,
              icon: '/favicon.svg',
            });
            n.onclick = () => {
              window.focus();
              n.close();
            };
          } catch {
            /* In-app agenda remains available on browsers requiring service-worker notifications. */
          }
        }
      }
    };
    check();
    const id = setInterval(check, 30000);
    return () => clearInterval(id);
  }, [state]);
  useEffect(() => {
    queueMicrotask(() => {
      setEditor(null);
      setDraft('');
      setAssistantOpen(false);
    });
  }, [rota.user.id]);
  const views: ViewProps = {
    state,
    busy,
    act: rota.act,
    edit: setEditor,
    navigate,
    ask: (t) => void rota.ask(t),
  };
  const send = (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!draft.trim()) return;
    const text = draft;
    setDraft('');
    void rota.ask(text);
  };
  const save = async (ops: Operation[], summary: string) => {
    if (needsConfirmation(ops, state)) {
      await rota.act(ops, summary);
      setEditor(null);
      return false;
    }
    return rota.act(ops, summary);
  };
  const command = (compact = false) => (
    <div className={compact ? 'assistant-compact' : 'assistant-banner'}>
      <div className="assistant-copy">
        <span className="label-with-icon">
          <Sparkles size={17} />
          ROTA ASİSTAN{state.settings.aiProvider === 'gemini' ? ' · GEMINI' : state.settings.aiProvider === 'ollama' ? ' · OLLAMA' : state.settings.aiProvider === 'custom_chain' ? ' · ÖZEL ZİNCİR' : ''}
        </span>
        <h2>
          {voice.processing
            ? 'Sesini metne çeviriyorum…'
            : voice.listening
              ? 'Seni dinliyorum…'
              : 'Bugün aklında ne var?'}
        </h2>
        <p>
          {voice.listening
            ? voice.transcript || 'Konuşman bittiğinde komutunu işleyeceğim.'
            : '“Yarın süt almamı hatırlat.” diye başlayabilirsin.'}
        </p>
      </div>
      <button
        disabled={busy || loading || !!error || voice.processing}
        className={'voice-orb ' + (voice.listening ? 'listening' : '')}
        onClick={() => void voice.start()}
        aria-label={voice.listening ? 'Dinlemeyi durdur' : 'Sesli komut ver'}
      >
        {voice.listening ? <Square size={23} /> : <Mic size={28} />}
      </button>
      <form className="command-bar" onSubmit={send}>
        <input
          value={draft}
          maxLength={3000}
          onChange={(e) => setDraft(e.target.value)}
          aria-label="Asistana yaz"
          placeholder="Bir şey ekle, bir soru sor veya gününü planla…"
          disabled={loading || !!error}
        />
        <button
          type="submit"
          disabled={busy || !draft.trim() || loading || !!error}
          aria-label="Komutu gönder"
        >
          {busy ? (
            <LoaderCircle size={20} className="spin" />
          ) : (
            <ArrowUpRight size={22} />
          )}
        </button>
      </form>
      {(reply || busy) && (
        <div className="assistant-result" aria-live="polite">
          <div className="result-head">
            <span>
              <Sparkles size={14} />
              {busy
                ? (state.settings.aiProvider === 'gemini' ? 'Gemini düşünüyor…' : state.settings.aiProvider === 'custom_chain' ? 'Model düşünüyor…' : 'Rota düşünüyor…')
                : (state.settings.aiProvider === 'gemini' ? 'Rota · Gemini' : state.settings.aiProvider === 'ollama' ? 'Rota · Ollama' : state.settings.aiProvider === 'custom_chain' ? 'Rota · Özel Zincir' : 'Rota')}
            </span>
            <div>
              {state.settings.voiceReply && (
                <button
                  className="icon-button"
                  onClick={() => window.speechSynthesis?.cancel()}
                  aria-label="Sesli yanıtı durdur"
                >
                  <VolumeX size={16} />
                </button>
              )}
              <button
                className="icon-button"
                onClick={() => rota.setReply('')}
                aria-label="Asistan yanıtını kapat"
              >
                <X size={16} />
              </button>
            </div>
          </div>
          {rota.lastCommand && (
            <p className="last-command">{rota.lastCommand}</p>
          )}
          <p className="assistant-answer">{reply}</p>
          {state.history.some((h) => !h.undone) && (
            <button
              className="text-button"
              disabled={busy}
              onClick={() => void rota.ask('Geri al')}
            >
              <RotateCcw size={14} />
              Son işlemi geri al
            </button>
          )}
        </div>
      )}
    </div>
  );
  const name = state.settings.name || rota.user.name.split(' ')[0] || '';
  const initial = (name || 'Sen').charAt(0).toLocaleUpperCase('tr-TR');
  return (
    <SidebarProvider
      style={{ '--sidebar-width': '230px' } as React.CSSProperties}
    >
      <a className="skip-link" href="#main-content">
        İçeriğe geç
      </a>
      <Sidebar className="rota-sidebar" collapsible="none">
        <SidebarHeader>
          <button
            className="brand"
            onClick={() => navigate('home')}
            aria-label="Rota ana sayfa"
          >
            <span className="brand-mark">
              <Compass size={26} />
            </span>
            rota<span className="brand-dot">.</span>
          </button>
          <p className="sidebar-caption">KİŞİSEL ALANIN</p>
        </SidebarHeader>
        <SidebarContent>
          <SidebarMenu>
            {nav.map((n) => (
              <SidebarMenuItem key={n.id}>
                <SidebarMenuButton
                  isActive={page === n.id}
                  onClick={() => navigate(n.id)}
                >
                  <n.icon size={20} />
                  <span>{n.label}</span>
                  {page === n.id && <span className="nav-dot" />}
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
          <div className="sidebar-shortcuts">
            <span className="sidebar-caption">BİR ADIM UZAKTA</span>
            <button onClick={() => navigate('plan', 'goals')}>
              <Target size={17} />
              Hedeflerim
            </button>
            <button onClick={() => navigate('plan', 'notes')}>
              <FileText size={17} />
              Notlarım
            </button>
            <button onClick={() => navigate('profile', 'history')}>
              <RotateCcw size={17} />
              İşlem geçmişi
            </button>
          </div>
        </SidebarContent>
        <SidebarFooter>
          <div className="sidebar-note">
            <Sparkles size={18} />
            <b>Bir cümleyle başla.</b>
            <p>Aklındakini söyle, gerisini birlikte düzenleyelim.</p>
            <button
              onClick={() => {
                setAssistantOpen(true);
              }}
            >
              Asistana sor <ArrowUpRight size={14} />
            </button>
          </div>
          <button
            className="sidebar-person"
            onClick={() => navigate('profile')}
          >
            <span className="avatar">{initial}</span>
            <div>
              <b>{name || 'Senin alanın'}</b>
              <small>
                {rota.user.anonymous ? 'Misafir alanı' : 'Kişisel hesap'}
              </small>
            </div>
            <ChevronRight size={16} />
          </button>
        </SidebarFooter>
      </Sidebar>
      <div className="app-main">
        <header className="topbar">
          <div className="breadcrumb">
            Kişisel alanın
            <ChevronRight size={14} />
            <span>{nav.find((n) => n.id === page)?.label}</span>
          </div>
          <div className="topbar-right">
            <span className="today-date">
              {new Intl.DateTimeFormat('tr-TR', {
                day: 'numeric',
                month: 'long',
                year: 'numeric',
                timeZone: 'Europe/Istanbul',
              }).format(new Date())}
            </span>
            <button
              className="icon-button"
              aria-label="Hatırlatmalar ve yaklaşan ödemeler"
              onClick={() => navigate('finance', 'payments')}
            >
              <Bell size={20} />
            </button>
            <button
              className="avatar small"
              aria-label="Profilini aç"
              onClick={() => navigate('profile')}
            >
              {initial}
            </button>
          </div>
        </header>
        <main className="workspace" id="main-content">
          <div className="page-heading">
            <div>
              <span className="eyebrow">{headings[page][0]}</span>
              <h1>
                {page === 'home' && name
                  ? `İyi ki geldin, ${name}`
                  : headings[page][1]}
                <span className="accent">.</span>
              </h1>
              <p>{headings[page][2]}</p>
            </div>
            <button
              disabled={loading || busy || !!error}
              className="primary-button"
              onClick={() => setEditor({})}
            >
              <Plus size={18} />
              Hızlı ekle
            </button>
          </div>
          {!online && (
            <output className="notice warning">
              Şu an çevrimdışısın. Kayıtları görmek ve değişiklikleri kaydetmek
              için bağlantını kontrol et.
            </output>
          )}
          {error && (
            <div className="notice warning" role="alert">
              <p>{error}</p>
              <button
                className="secondary-button"
                onClick={() => void rota.refresh()}
              >
                <RefreshCw size={16} />
                Tekrar dene
              </button>
            </div>
          )}
          {!loading && error && <AccountPanel rota={rota} />}
          {!loading && !error && rota.user.anonymous && (
            <div className="notice">
              <p>
                Misafir alanındasın. Başka cihazdan erişmek ve tarayıcı
                temizlendiğinde kayıtlarını kaybetmemek için hesabını oluştur.
              </p>
              <button
                className="text-button"
                onClick={() => navigate('profile', 'settings')}
              >
                Hesabımı kaydet
              </button>
            </div>
          )}
          {state.demo && (
            <div className="demo-banner">
              <span>
                <Sparkles size={15} />
                Örnek verilerle keşfediyorsun.
              </span>
              <button
                onClick={() =>
                  rota.setPending({
                    title:
                      'Örnekler dahil tüm kayıtlar silinecek ve boş bir alana geçilecek. Eklediğin kişisel kayıtları korumak istiyorsan önce yedek al.',
                    payload: { type: 'reset' },
                    version: state.version,
                    source: 'manual',
                  })
                }
              >
                Kendi alanımı aç <ArrowRight size={15} />
              </button>
            </div>
          )}
          {page === 'home' && command()}
          {loading ? (
            <div className="loading-grid" aria-label="Kayıtların yükleniyor">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <Skeleton key={n} className="h-36 rounded-xl" />
              ))}
            </div>
          ) : !error ? (
            <>
              {!state.items.length && page === 'home' && (
                <div className="welcome-strip">
                  <span>
                    İlk kaydını ekleyebilir veya örnek bir güne göz atabilirsin.
                  </span>
                  <button
                    disabled={busy}
                    onClick={() => void rota.run({ type: 'demo' })}
                  >
                    Örneklerle keşfet <ArrowUpRight size={15} />
                  </button>
                </div>
              )}
              {page === 'home' ? (
                <Dashboard {...views} />
              ) : page === 'finance' ? (
                <FinanceView
                  {...views}
                  tab={tab}
                  onTab={(v) => navigate(page, v)}
                />
              ) : page === 'plan' ? (
                <PlanView
                  {...views}
                  tab={tab}
                  onTab={(v) => navigate(page, v)}
                />
              ) : page === 'house' ? (
                <HouseView
                  {...views}
                  tab={tab}
                  onTab={(v) => navigate(page, v)}
                />
              ) : (
                <ProfileView
                  key={
                    rota.user.id +
                    '-' +
                    state.settings.aiProvider +
                    '-' +
                    state.settings.sttProvider
                  }
                  rota={rota}
                  tab={tab}
                  onTab={(v) => navigate(page, v)}
                />
              )}
            </>
          ) : null}
          <footer className="workspace-footer">
            <span>
              <span className="status-dot" />
              {loading
                ? 'Yükleniyor…'
                : busy
                  ? 'Kaydediliyor…'
                  : error
                    ? 'Bağlantını kontrol et'
                    : 'Sana ait, senin kontrolünde.'}
            </span>
            <button
              className="icon-button"
              aria-label="Asistan kullanım yardımı"
              onClick={() => navigate('profile', 'assistant')}
            >
              <CircleHelp size={16} />
            </button>
          </footer>
        </main>
      </div>
      <button
        className={'floating-mic ' + (voice.listening ? 'listening' : '')}
        disabled={busy || loading || !!error || voice.processing}
        aria-label="Rota sesli asistanını aç"
        onClick={() => {
          setAssistantOpen(true);
          void voice.start();
        }}
      >
        <Mic size={24} />
        <span>Rota’ya söyle</span>
      </button>
      <nav className="mobile-nav" aria-label="Ana navigasyon">
        {nav.map((n) => (
          <button
            key={n.id}
            className={page === n.id ? 'active' : ''}
            aria-current={page === n.id ? 'page' : undefined}
            onClick={() => navigate(n.id)}
          >
            <n.icon size={21} />
            <span>{n.label}</span>
          </button>
        ))}
      </nav>
      {editor && (
        <RecordForm
          key={editor.item?.id || editor.kind || 'new'}
          editor={editor}
          state={state}
          busy={busy}
          onClose={() => setEditor(null)}
          onSave={save}
        />
      )}
      <Dialog
        open={assistantOpen}
        onOpenChange={(open) => {
          setAssistantOpen(open);
          if (!open) voice.cancel();
        }}
      >
        <DialogContent className="assistant-dialog">
          <DialogHeader className="sr-only">
            <DialogTitle>Rota asistan</DialogTitle>
            <DialogDescription>
              Yazarak veya konuşarak günlük hayatını düzenle.
            </DialogDescription>
          </DialogHeader>
          {command(true)}
          <div className="quick-suggestions">
            {[
              'Bugün neler var?',
              'Kaç para kaldı?',
              'Alışveriş listemi göster',
            ].map((t) => (
              <button key={t} disabled={busy} onClick={() => void rota.ask(t)}>
                {t}
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
      <AlertDialog
        open={!!pending}
        onOpenChange={(open) => !open && rota.setPending(null)}
      >
        <AlertDialogContent className="confirmation-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pending?.payload?.type === 'reset'
                ? 'Alanını sıfırla'
                : pending?.payload?.type === 'import'
                  ? 'Yedeği geri yükle'
                  : `İşlem önizlemesi${pending?.source === 'assistant' ? (state.settings.aiProvider === 'gemini' ? ' · Gemini' : state.settings.aiProvider === 'custom_chain' ? ' · Özel Model' : '') : ''}`}
            </AlertDialogTitle>
            <AlertDialogDescription>{pending?.title}</AlertDialogDescription>
          </AlertDialogHeader>
          {pending?.draftDetails?.kind === 'purchase' ? (
            <div
              className="purchase-preview-card"
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '0.75rem',
                margin: '0.75rem 0',
              }}
            >
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '120px 1fr',
                  gap: '0.5rem',
                  background: 'var(--muted)',
                  padding: '0.75rem',
                  borderRadius: '8px',
                  fontSize: '14px',
                }}
              >
                <span
                  style={{
                    fontWeight: 600,
                    color: 'var(--muted-foreground)',
                  }}
                >
                  Finans
                </span>
                <div>
                  <strong>
                    Bugüne tek alışveriş gideri:{' '}
                    {money(pending.draftDetails.totalAmount)}
                  </strong>
                </div>

                <span
                  style={{
                    fontWeight: 600,
                    color: 'var(--muted-foreground)',
                  }}
                >
                  Ürün detayları
                </span>
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.35rem',
                  }}
                >
                  {pending.draftDetails.lines?.map((line, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.5rem',
                      }}
                    >
                      <span>{line.title}</span>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.25rem',
                        }}
                      >
                        <input
                          type="number"
                          step="0.01"
                          style={{
                            width: '85px',
                            padding: '2px 6px',
                            border: '1px solid var(--border)',
                            borderRadius: '4px',
                            background: 'var(--card)',
                            color: 'var(--foreground)',
                            fontSize: '13px',
                          }}
                          value={line.amount / 100}
                          onChange={(e) => {
                            const val = Math.round(
                              Number(e.target.value) * 100,
                            );
                            if (!isNaN(val) && val >= 0) {
                              rota.updatePendingLine(line.title, val);
                            }
                          }}
                        />
                        <small>TL</small>
                      </div>
                    </div>
                  ))}
                </div>

                {pending.draftDetails.unallocatedAmount !== undefined &&
                  pending.draftDetails.unallocatedAmount > 0 && (
                    <>
                      <span
                        style={{
                          fontWeight: 600,
                          color: 'var(--muted-foreground)',
                        }}
                      >
                        Açıklanmayan
                      </span>
                      <div>
                        <strong>
                          {money(pending.draftDetails.unallocatedAmount)} —{' '}
                          {pending.draftDetails.unallocatedCategory || 'Diğer'}
                        </strong>
                      </div>
                    </>
                  )}

                <span
                  style={{
                    fontWeight: 600,
                    color: 'var(--muted-foreground)',
                  }}
                >
                  Alışveriş listesi
                </span>
                <div>
                  <span>
                    Eşleşen ürünler alındı işaretlenecek; bulunmayanlar alınmış
                    olarak eklenecek
                  </span>
                </div>

                <span
                  style={{
                    fontWeight: 600,
                    color: 'var(--muted-foreground)',
                  }}
                >
                  Ev stoğu
                </span>
                <div>
                  <span>
                    {pending.draftDetails.lines
                      ?.map((l) => l.title)
                      .join(' ve ')}{' '}
                    güncellenecek; miktar söylenmediyse{' '}
                    <strong>“Miktar bilinmiyor”</strong> görünecek
                  </span>
                </div>
              </div>
            </div>
          ) : (
            pending?.operations && (
              <ul className="operation-preview">
                {pending.operations.map((op, n) => {
                  const item =
                    'id' in op
                      ? state.items.find((i) => i.id === op.id)
                      : undefined;
                  return (
                    <li key={n}>
                      <Check size={16} />
                      <div>
                        {op.type === 'create'
                          ? `${labels[op.item.kind]} · ${op.item.title}${op.item.amount ? ' · ' + money(op.item.amount) : op.item.balance !== undefined ? ' · ' + money(op.item.balance) : ''}${op.item.date ? ' · ' + op.item.date : ''}${op.item.time ? ' ' + op.item.time : ''}`
                          : op.type === 'settings'
                            ? 'Tercihleri güncelle'
                            : `${item?.title || 'Kayıt'} → ${{ update: 'güncelle', delete: 'sil', complete: 'tamamla', pay: 'ödeme kaydet', contribute: 'ilerleme ekle' }[op.type]}`}
                        {op.type === 'update' && (
                          <small>
                            {Object.entries(op.changes)
                              .map(
                                ([k, v]) =>
                                  `${({ date: 'Tarih', time: 'Saat', quantity: 'Miktar', mileage: 'Kilometre', status: 'Durum', amount: 'Tutar', balance: 'Bakiye' } as Record<string, string>)[k] || k}: ${typeof v === 'object' ? 'Güncellenecek' : k === 'balance' || k === 'amount' ? money(v as number) : String(v)}`,
                              )
                              .join(' · ')}
                          </small>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )
          )}
          <AlertDialogFooter>
            <button
              className="secondary-button"
              disabled={busy}
              onClick={() => {
                rota.setPending(null);
                rota.setReply('İşlem iptal edildi.');
              }}
            >
              Vazgeç
            </button>
            {pending?.source === 'assistant' && (
              <button
                className="secondary-button"
                disabled={busy}
                aria-label="Sesle onay ver"
                onClick={() => void voice.start()}
              >
                <Mic size={18} />
                {voice.listening ? 'Dinliyorum…' : 'Sesle onayla'}
              </button>
            )}
            <button
              className="primary-button"
              disabled={busy}
              onClick={() => void rota.confirm()}
            >
              {busy ? 'Kaydediliyor…' : 'Onayla'}
            </button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SidebarProvider>
  );
}
