'use client';
import { useEffect, useRef, useState } from 'react';
import {
  CalendarArrowDown,
  Download,
  FileSpreadsheet,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import { Chips, Field, TextInput, Toggle } from '@/components/ui/fields';
import { askConfirm } from '@/components/ui/confirm';
import { notify } from '@/components/ui/toast';
import type { Rota } from '@/hooks/use-rota';
import {
  useInstall,
  useTheme,
  useTone,
  type Theme,
  type Tone,
} from '@/hooks/use-device';
import { canNotify, setDailyDigest } from '@/hooks/use-reminders';
import type { Settings } from '@/lib/core/types';
import { download, downloadCalendar } from '@/lib/core/calendar';
import { exportCsv } from '@/lib/core/csv';
import { today } from '@/lib/core/date';
import { relativeDay } from '@/lib/core/insights';
import { validateImport } from '@/lib/core/validation';
import { LEGACY_KEY, legacyState } from '@/lib/storage/legacy';
import { AccountPanel } from './account';
import { AssistantSettings } from './assistant-settings';
import { Empty, Section } from './records';

export function Profile({ tab, rota }: { tab: string; rota: Rota }) {
  switch (tab) {
    case 'assistant':
      return <AssistantSettings rota={rota} />;
    case 'history':
      return <History rota={rota} />;
    case 'data':
      return <Data rota={rota} />;
    default:
      return <General rota={rota} />;
  }
}

function General({ rota }: { rota: Rota }) {
  const { state, act } = rota;
  const { settings } = state;
  const [theme, setTheme] = useTheme();
  const [tone, setTone] = useTone();
  const [name, setName] = useState(settings.name);
  const change = (changes: Partial<Settings>, summary: string) =>
    act([{ type: 'settings', changes }], summary, true);
  const saveName = () => {
    if (name.trim() !== settings.name)
      act(
        [{ type: 'settings', changes: { name: name.trim() } }],
        name.trim() ? `Adın ${name.trim()} olarak kaydedildi` : 'Adın silindi',
      );
  };
  const setNotifications = async (enabled: boolean) => {
    if (!enabled) {
      await setDailyDigest(false);
      change({ notifications: false }, 'Bildirimler kapatıldı');
      return;
    }
    if (!canNotify()) {
      notify(
        'Bu tarayıcı bildirim göstermiyor. iPhone’da önce uygulamayı ana ekrana ekle.',
        { type: 'error' },
      );
      return;
    }
    if ((await Notification.requestPermission()) !== 'granted') {
      notify(
        'Bildirim izni kapalı. Tarayıcının site ayarlarından açabilirsin.',
        { type: 'error' },
      );
      return;
    }
    change({ notifications: true }, 'Bildirimler açıldı');
    const digest = await setDailyDigest(true);
    notify(
      digest
        ? 'Bildirimler açık. Uygulama kapalıyken de günlük özet gelebilir.'
        : 'Bildirimler açık. Hatırlatmalar Rota açıkken gelir.',
    );
  };
  return (
    <div className="columns settings">
      <div>
        <Section title="Hesap">
          <AccountPanel key={rota.user.id} rota={rota} />
        </Section>
        <InstallSection />
      </div>
      <div>
        <Section title="Tercihler">
          <Field label="Adın">
            {(id) => (
              <TextInput
                id={id}
                value={name}
                maxLength={80}
                autoComplete="given-name"
                enterKeyHint="done"
                onChange={(e) => setName(e.target.value)}
                onBlur={saveName}
                onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              />
            )}
          </Field>
          <Chips
            label="Görünüm"
            value={theme}
            onChange={(value) => setTheme(value as Theme)}
            options={[
              { value: 'system', label: 'Cihaza uy' },
              { value: 'light', label: 'Açık' },
              { value: 'dark', label: 'Koyu' },
            ]}
          />
          <Chips
            label="Renk"
            value={tone}
            onChange={(value) => setTone(value as Tone)}
            options={[
              { value: 'cam', label: 'Çam' },
              { value: 'erik', label: 'Erik' },
              { value: 'grafit', label: 'Grafit' },
            ]}
          />
          <Toggle
            label="Günün özeti"
            description="Ana ekranın başında işlerini ve ödemelerini tek cümlede gösterir."
            checked={settings.morningBriefing}
            onChange={(morningBriefing) =>
              change({ morningBriefing }, 'Günün özeti değiştirildi')
            }
          />
          <Toggle
            label="Bildirimler"
            description="Hatırlatma saati gelen iş ve ödemeler için."
            checked={settings.notifications}
            onChange={(value) => void setNotifications(value)}
          />
          <div className="setting">
            <div>
              <b>Telefon takvimi</b>
              <p>
                Uygulama kapalıyken kesin hatırlatma için planlarını telefonunun
                takvimine aktar.
              </p>
            </div>
            <button
              className="button small quiet"
              onClick={() => downloadCalendar(state)}
            >
              <CalendarArrowDown size={18} />
              Aktar
            </button>
          </div>
        </Section>
      </div>
    </div>
  );
}

function InstallSection() {
  const [state, install] = useInstall();
  if (state === 'installed') return null;
  return (
    <Section title="Uygulama olarak kullan">
      <p className="hint">
        Rota ana ekrandan açılır, tam ekran çalışır ve internet olmadan da
        kayıtlarını gösterir.
      </p>
      {state === 'ready' ? (
        <button className="button" onClick={() => void install()}>
          Ana ekrana ekle
        </button>
      ) : state === 'ios' ? (
        <ol className="how-to">
          <li>Safari’de alttaki Paylaş düğmesine dokun.</li>
          <li>“Ana Ekrana Ekle”yi seç.</li>
          <li>Sağ üstten Ekle’ye dokun.</li>
        </ol>
      ) : (
        <p>
          Tarayıcının menüsünden “Uygulamayı yükle” veya “Ana ekrana ekle”yi
          seç.
        </p>
      )}
    </Section>
  );
}

function History({ rota }: { rota: Rota }) {
  const { history } = rota.state;
  const next = history.find((h) => !h.undone)?.id;
  const [source, setSource] = useState('all');
  const list = history.filter((h) => source === 'all' || h.source === source);
  const days = new Map<string, typeof list>();
  for (const entry of list) {
    const day = today(new Date(entry.at));
    days.set(day, [...(days.get(day) || []), entry]);
  }
  if (!history.length)
    return (
      <Empty>Yaptığın son 100 işlem burada görünür, geri alınabilir.</Empty>
    );
  return (
    <>
      <div className="filters">
        <Chips
          label="Kaynak"
          showLabel={false}
          value={source}
          onChange={setSource}
          options={[
            { value: 'all', label: 'Hepsi' },
            { value: 'assistant', label: 'Asistan' },
            { value: 'manual', label: 'Elle' },
          ]}
        />
      </div>
      <p className="hint">
        İşlemler sondan başa doğru geri alınır. Son 100 işlem saklanır.
      </p>
      {[...days].map(([day, entries]) => (
        <section className="day-group" key={day}>
          <h3>{relativeDay(day)}</h3>
          <ul className="rows">
            {entries.map((entry) => (
              <li className="row history-row" key={entry.id}>
                <time>
                  {new Intl.DateTimeFormat('tr-TR', {
                    hour: '2-digit',
                    minute: '2-digit',
                    timeZone: 'Europe/Istanbul',
                  }).format(new Date(entry.at))}
                </time>
                <span className="row-main">
                  <span
                    className={entry.undone ? 'row-title undone' : 'row-title'}
                  >
                    {entry.summary}
                  </span>
                  {entry.source === 'assistant' && (
                    <span className="row-meta">Asistan</span>
                  )}
                </span>
                {entry.undone ? (
                  <span className="row-meta">Geri alındı</span>
                ) : (
                  entry.id === next && (
                    <button
                      className="button small quiet"
                      onClick={() => rota.undo(entry.id)}
                    >
                      <RotateCcw size={16} />
                      Geri al
                    </button>
                  )
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

function Data({ rota }: { rota: Rota }) {
  const { state, replaceAll } = rota;
  const input = useRef<HTMLInputElement>(null);
  const [legacy, setLegacy] = useState(false);
  useEffect(() => {
    queueMicrotask(() => {
      try {
        setLegacy(!!localStorage.getItem(LEGACY_KEY));
      } catch {
        /* Depolama kapalı. */
      }
    });
  }, []);
  const load = async (raw: unknown) => {
    validateImport(raw);
    const yes =
      !state.items.length ||
      (await askConfirm({
        title: 'Yedek yüklensin mi?',
        body: `Şu anki ${state.items.length} kaydın yerine yedekteki ${raw.items.length} kayıt gelir.`,
        action: 'Yükle',
        danger: true,
      }));
    if (yes)
      replaceAll(
        { type: 'import', state: raw },
        `${raw.items.length} kayıt yüklendi`,
      );
  };
  const fail = (error: unknown) =>
    notify(error instanceof Error ? error.message : 'Yedek okunamadı.', {
      type: 'error',
    });
  const readFile = async (file?: File) => {
    if (!file) return;
    try {
      if (file.size > 4000000)
        throw new Error('Yedek dosyası en fazla 4 MB olabilir.');
      let raw: unknown;
      try {
        raw = JSON.parse(await file.text());
      } catch {
        throw new Error('Bu dosya bir Rota yedeği değil.');
      }
      await load(raw);
    } catch (error) {
      fail(error);
    }
  };
  return (
    <div className="settings">
      <Section title="Yedek">
        <div className="setting">
          <div>
            <b>Yedek indir</b>
            <p>
              {state.items.length} kaydın ve ayarların tek dosyada. İşlem
              geçmişi dahil değildir.
            </p>
          </div>
          <button
            className="button small quiet"
            onClick={() => {
              download(
                JSON.stringify({ ...state, history: [] }, null, 2),
                `rota-yedek-${today()}.json`,
              );
            }}
          >
            <Download size={18} />
            İndir
          </button>
        </div>
        <div className="setting">
          <div>
            <b>Yedekten yükle</b>
            <p>Kayıtlarının yerine dosyadakiler gelir.</p>
          </div>
          <button
            className="button small quiet"
            onClick={() => input.current?.click()}
          >
            <Upload size={18} />
            Dosya seç
          </button>
          <input
            ref={input}
            hidden
            type="file"
            accept="application/json,.json"
            aria-label="Yedek dosyası"
            onChange={(event) => {
              void readFile(event.target.files?.[0]);
              event.target.value = '';
            }}
          />
        </div>
        {legacy && (
          <div className="setting">
            <div>
              <b>Eski sürümden kalan kayıtlar</b>
              <p>
                Bu tarayıcıda uygulamanın ilk sürümünden kayıtlar bulundu. Kendi
                kayıtlarınla değiştirebilir ya da ham dosyayı indirebilirsin.
              </p>
            </div>
            <div className="button-pair">
              <button
                className="button small quiet"
                onClick={() => {
                  try {
                    void load(legacyState()).catch(fail);
                  } catch (error) {
                    fail(error);
                  }
                }}
              >
                Yükle
              </button>
              <button
                className="button small quiet"
                onClick={() =>
                  download(
                    localStorage.getItem(LEGACY_KEY) || '{}',
                    'rota-eski-surum.json',
                  )
                }
              >
                İndir
              </button>
            </div>
          </div>
        )}
      </Section>
      <Section title="Başka yerde kullan">
        <div className="setting">
          <div>
            <b>Tablo olarak indir</b>
            <p>Gelir, gider ve transferler; Excel ve Google E-Tablolar açar.</p>
          </div>
          <button
            className="button small quiet"
            onClick={() =>
              download(
                exportCsv(state),
                `rota-hareketler-${today()}.csv`,
                'text/csv;charset=utf-8',
              )
            }
          >
            <FileSpreadsheet size={18} />
            CSV indir
          </button>
        </div>
        <div className="setting">
          <div>
            <b>Takvim dosyası</b>
            <p>İşler, randevular ve ödemeler; tekrarlar ve hatırlatmalarla.</p>
          </div>
          <button
            className="button small quiet"
            onClick={() => downloadCalendar(state)}
          >
            <CalendarArrowDown size={18} />
            ICS indir
          </button>
        </div>
      </Section>
      <Section title="Sil">
        <div className="setting">
          <div>
            <b>Bütün kayıtları sil</b>
            <p>
              Ayarların ve işlem geçmişin de silinir
              {rota.user.anonymous ? '.' : ', hesabındaki kopya da boşalır.'}
            </p>
          </div>
          <button
            className="button small quiet danger-text"
            disabled={!state.items.length && !state.history.length}
            onClick={() => void clearAll(rota)}
          >
            <Trash2 size={18} />
            Sil
          </button>
        </div>
      </Section>
    </div>
  );
}
export async function clearAll(rota: Rota) {
  const yes = await askConfirm({
    title: rota.state.demo
      ? 'Örnekler silinsin mi?'
      : 'Bütün kayıtların silinsin mi?',
    body: rota.state.demo
      ? 'Örneklerin arasına eklediğin kayıtlar da silinir ve boş bir alanla başlarsın.'
      : rota.state.items.length
        ? `${rota.state.items.length} kayıt silinecek. Önce yedek indirmeni öneririz.`
        : 'Ayarların ve işlem geçmişin silinecek.',
    action: rota.state.demo ? 'Örnekleri sil' : 'Hepsini sil',
    danger: true,
  });
  if (yes) rota.replaceAll({ type: 'reset' }, 'Kayıtlar silindi');
}
