'use client';
import { useState, useEffect } from 'react';
import {
  Download,
  Upload,
  ShieldCheck,
  Sparkles,
  History,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { AccountPanel } from './account-panel';
import { legacyState } from '@/lib/storage/firebase';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import { Panel, SectionTabs, Blank } from './view-shared';
import { Choice } from './record-form';
import type { Rota } from '@/hooks/use-rota';
import { download, downloadCalendar } from '@/lib/core/calendar';
import { today } from '@/lib/core/date';
import { validateImport } from '@/lib/core/validation';
import { toast } from '@/components/ui/toast';
import type { Settings } from '@/lib/core/types';
export function ProfileView({
  rota,
  tab,
  onTab,
}: {
  rota: Rota;
  tab: string;
  onTab: (s: string) => void;
}) {
  const { state, act, busy, setPending, user } = rota;
  const [hasLegacy, setHasLegacy] = useState(false);
  useEffect(() => {
    queueMicrotask(() => {
      try {
        setHasLegacy(!!localStorage.getItem('dailyrota_local_state'));
      } catch {
        /* Storage disabled in this browser. */
      }
    });
  }, []);
  const [settings, setSettings] = useState<Settings>(state.settings);
  const set = <K extends keyof Settings>(key: K, value: Settings[K]) =>
    setSettings((s) => ({ ...s, [key]: value }));
  const importFile = async (file?: File) => {
    if (!file) return;
    try {
      if (file.size > 2000000)
        throw new Error('Yedek dosyası en fazla 2 MB olabilir.');
      const raw = JSON.parse(await file.text());
      validateImport(raw);
      setPending({
        title: `Bu alandaki ${state.items.length} kayıt, yedekteki ${raw.items.length} kayıt ile değiştirilecek. Önce mevcut verilerini indirmeni öneririz. Bu işlem geri alınamaz.`,
        payload: { type: 'import', state: raw },
        version: state.version,
        source: 'manual',
      });
    } catch (e) {
      toast.add({
        title: e instanceof Error ? e.message : 'Yedek okunamadı.',
        type: 'error',
      });
    }
  };
  return (
    <SectionTabs
      tabs={[
        ['settings', 'Tercihler'],
        ['assistant', 'Asistan & ses'],
        ['history', 'İşlem geçmişi'],
        ['data', 'Verilerim'],
      ]}
      value={tab}
      onChange={onTab}
    >
      {(id) => (
        <>
          {id === 'settings' && <AccountPanel rota={rota} />}
          {(id === 'settings' || id === 'assistant') && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void act(
                  [{ type: 'settings', changes: settings }],
                  'Tercihlerin kaydedildi.',
                );
              }}
            >
              {id === 'settings' && (
                <Panel title="Senin alanın">
                  <div className="settings-content">
                    <label className="form-field">
                      <span>Sana nasıl hitap edelim?</span>
                      <Input
                        value={settings.name}
                        maxLength={80}
                        placeholder="Adın"
                        onChange={(e) => set('name', e.target.value)}
                      />
                    </label>
                    <div className="setting-row">
                      <div>
                        <b>Günlük özet</b>
                        <p>
                          Ana ekranda planlarını ve yaklaşan ödemelerini göster.
                        </p>
                      </div>
                      <Switch
                        aria-label="Günlük özet"
                        checked={settings.morningBriefing}
                        onCheckedChange={(v) => set('morningBriefing', v)}
                      />
                    </div>
                    <div className="setting-row">
                      <div>
                        <b>Uygulama açıkken hatırlat</b>
                        <p>
                          Rota açıkken yaklaşan kayıtların için tarayıcı
                          bildirimi al.
                        </p>
                      </div>
                      <Switch
                        aria-label="Tarayıcı bildirimleri"
                        checked={settings.notifications}
                        onCheckedChange={async (v) => {
                          if (v) {
                            if (!('Notification' in window)) {
                              toast.add({
                                title:
                                  'Bu tarayıcı bildirimleri desteklemiyor.',
                                type: 'info',
                              });
                              return;
                            }
                            const permission =
                              await Notification.requestPermission();
                            if (permission !== 'granted') {
                              toast.add({
                                title: 'Bildirim izni verilmedi.',
                                type: 'info',
                              });
                              return;
                            }
                          }
                          set('notifications', v);
                        }}
                      />
                    </div>
                    <div className="notice">
                      <ShieldCheck size={20} />
                      <p>
                        Verilerin hesabına özel saklanır. Tarihler Türkiye
                        saatine göre yorumlanır.{' '}
                        {user.email && (
                          <span className="account-email">{user.email}</span>
                        )}
                      </p>
                    </div>
                    <div className="setting-row">
                      <div>
                        <b>Telefon takvimine hatırlatma ekle</b>
                        <p>
                          Uygulama kapalıyken hatırlatma için takvim dosyasını
                          içe aktar.
                        </p>
                      </div>
                      <button
                        className="secondary-button"
                        type="button"
                        onClick={() => downloadCalendar(state)}
                      >
                        <Download size={17} />
                        Aktar
                      </button>
                    </div>
                  </div>
                </Panel>
              )}
              {id === 'assistant' && (
                <>
                  <Panel title="Asistanın nasıl çalışsın?">
                    <div className="settings-content">
                      <label className="form-field">
                        <span>Komut yorumlama</span>
                        <Choice
                          label="AI sağlayıcısı"
                          value={settings.aiProvider}
                          onChange={(v) => {
                            const next = v as Settings['aiProvider'];
                            set('aiProvider', next);
                            if (next === 'gemini') {
                              set('model', 'gemini-3.7-flash');
                            } else if (
                              next === 'ollama' &&
                              settings.model?.toLowerCase().startsWith('gemini')
                            ) {
                              set('model', 'qwen3:8b');
                            }
                          }}
                          options={[
                            {
                              value: 'rules',
                              label: 'Rota komut motoru · ücretsiz',
                            },
                            {
                              value: 'gemini',
                              label:
                                'Gemini Developer API · Ücretsiz (Firebase AI Logic)',
                            },
                            {
                              value: 'ollama',
                              label: 'Kendi modelim · Ollama',
                            },
                          ]}
                        />
                      </label>
                      <p className="helper-text">
                        {settings.aiProvider === 'gemini'
                          ? 'Firebase AI Logic üzerinden Google Gemini Developer API (Spark ücretsiz kota) kullanılır. Kodda API anahtarı saklanmaz, App Check ile korunur.'
                          : settings.aiProvider === 'ollama'
                            ? 'Kendi bilgisayarındaki yerel Ollama sunucusu kullanılır.'
                            : 'Rota komut motoru Türkçe günlük işlemleri kurallarla anlar; genel amaçlı bir dil modeli değildir. API anahtarı veya harici servis gerektirmez.'}
                      </p>
                      {settings.aiProvider === 'gemini' && (
                        <>
                          <div className="form-field">
                            <span>Kullanılan model</span>
                            <div
                              className="status-badge active"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '8px',
                                padding: '10px 14px',
                                borderRadius: '8px',
                                fontSize: '13px',
                                fontWeight: 600,
                              }}
                            >
                              <Sparkles size={16} />
                              Gemini 3.7 Flash · Sabit Model (Spark Ücretsiz)
                            </div>
                          </div>
                          <div className="notice">
                            <Sparkles size={20} />
                            <p>
                              <strong>Firebase Spark planı güvencesi:</strong>{' '}
                              Ücretli kullanıma otomatik geçilmez. Firebase
                              konsolunda yapacağın ayarlar:
                              <br />
                              1. AI Logic → Get started → Gemini Developer API
                              kurulumunu tamamla.
                              <br />
                              2. App Check / reCAPTCHA Enterprise kaydını yapıp
                              dailyrota alan adlarını tanımla.
                              <br />
                              3. AI Logic için App Check korumasını etkin tut.
                              Özel notlar ve kimlik bilgileri Gemini’ye asla
                              gönderilmez.
                            </p>
                          </div>
                        </>
                      )}
                      {settings.aiProvider === 'ollama' && (
                        <>
                          <label className="form-field">
                            <span>Ollama sunucu adresi</span>
                            <Input
                              type="url"
                              required
                              value={settings.endpoint}
                              onChange={(e) => set('endpoint', e.target.value)}
                            />
                          </label>
                          <label className="form-field">
                            <span>Model adı</span>
                            <Input
                              value={settings.model}
                              required
                              onChange={(e) => set('model', e.target.value)}
                            />
                          </label>
                          <div className="notice">
                            <Sparkles size={20} />
                            <p>
                              Modeli kendi cihazında çalıştırmalısın. Bu
                              seçenekte komutun ve uygulama kayıtların seçtiğin
                              sunucuya gönderilir. Sunucunun tarayıcı erişimine
                              izin vermesi gerekir. Model önerileri uygulanmadan
                              önce her zaman önizlenir.
                            </p>
                          </div>
                        </>
                      )}
                    </div>
                  </Panel>
                  <Panel title="Sesli kullanım">
                    <div className="settings-content">
                      <label className="form-field">
                        <span>Ses tanıma</span>
                        <Choice
                          label="Ses tanıma sağlayıcısı"
                          value={settings.sttProvider}
                          onChange={(v) =>
                            set('sttProvider', v as Settings['sttProvider'])
                          }
                          options={[
                            {
                              value: 'browser',
                              label: 'Tarayıcı ses tanıma · Türkçe',
                            },
                            {
                              value: 'whisper',
                              label: 'Yerel Whisper sunucusu',
                            },
                          ]}
                        />
                      </label>
                      {settings.sttProvider === 'whisper' && (
                        <label className="form-field">
                          <span>Whisper.cpp inference adresi</span>
                          <Input
                            type="url"
                            value={settings.sttEndpoint}
                            required
                            onChange={(e) => set('sttEndpoint', e.target.value)}
                          />
                        </label>
                      )}
                      <p className="helper-text">
                        {settings.sttProvider === 'browser'
                          ? 'Ses tanıma tarayıcına bağlıdır; tarayıcı sesini kendi hizmetine gönderebilir. Çevrimdışı çalışacağı garanti edilmez. Mikrofon desteklenmiyorsa metinle devam edebilirsin.'
                          : 'Kayıt tek kanallı 16 kHz WAV olarak seçtiğin Whisper.cpp sunucusuna gönderilir. Sunucu, Türkçe model ve tarayıcı erişimi senin cihazında kurulmuş olmalı. Kayıt en fazla 60 saniyedir.'}
                      </p>
                      <div className="setting-row">
                        <div>
                          <b>Sesli yanıtlar</b>
                          <p>
                            Asistan cevaplarını Türkçe seslendir. Sessiz
                            kullanım için kapat.
                          </p>
                        </div>
                        <Switch
                          aria-label="Sesli yanıtlar"
                          checked={settings.voiceReply}
                          onCheckedChange={(v) => set('voiceReply', v)}
                        />
                      </div>
                    </div>
                  </Panel>
                  <Panel title="Bir cümleyle yapabileceklerin">
                    <div className="command-examples">
                      {[
                        'Bugün 420 lira yemek yedim.',
                        'Süt almam lazım.',
                        'Elektrik faturası 1.350 TL geldi, ayın 15’inde ödeyeceğim.',
                        'Yarın saat 3’te dişçi randevum var.',
                        'Her pazar saat 11’de evi temizlemeyi hatırlat.',
                        'Deterjan bitti.',
                        'Ahmet’e 500 lira borç verdim.',
                        'Bu ay markete ne kadar para harcadım?',
                        'Bugün neler var?',
                        'Geri al',
                      ].map((t) => (
                        <button
                          type="button"
                          key={t}
                          onClick={() => void rota.ask(t)}
                        >
                          {t}
                          <Sparkles size={14} />
                        </button>
                      ))}
                    </div>
                  </Panel>
                </>
              )}
              <div className="form-actions">
                <button className="primary-button" disabled={busy}>
                  Tercihleri kaydet
                </button>
              </div>
            </form>
          )}
          {id === 'history' && (
            <Panel
              title="İşlem geçmişin"
              action={
                <button
                  className="secondary-button"
                  disabled={busy || !state.history.some((h) => !h.undone)}
                  onClick={() => void rota.run({ type: 'undo' })}
                >
                  <RotateCcw size={16} />
                  Son işlemi geri al
                </button>
              }
            >
              {state.history.length ? (
                <div className="history-list">
                  {state.history.map((h) => (
                    <article key={h.id} className={h.undone ? 'undone' : ''}>
                      <span
                        className={
                          'row-icon ' +
                          (h.source === 'assistant' ? 'orange' : 'neutral')
                        }
                      >
                        {h.source === 'assistant' ? (
                          <Sparkles size={17} />
                        ) : (
                          <History size={17} />
                        )}
                      </span>
                      <div>
                        <p>{h.summary}</p>
                        <small>
                          {new Intl.DateTimeFormat('tr-TR', {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                            timeZone: 'Europe/Istanbul',
                          }).format(new Date(h.at))}{' '}
                          · {h.source === 'assistant' ? 'Asistan' : 'Sen'}
                          {h.undone ? ' · Geri alındı' : ''}
                        </small>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <Blank
                  title="Hikâyen burada birikecek"
                  description="Son 100 değişikliği görebilir ve sırayla geri alabilirsin."
                />
              )}
            </Panel>
          )}
          {id === 'data' && (
            <>
              {hasLegacy && (
                <Panel title="Eski tarayıcı kayıtların bulundu">
                  <div className="settings-content">
                    <p>
                      Önceki sürümün bu tarayıcıda sakladığı kayıtlar korunuyor.
                      İçe aktarma mevcut alanın yerine geçer; önce iki yedeği de
                      indirebilirsin.
                    </p>
                    <div className="button-row">
                      <button
                        className="secondary-button"
                        onClick={() => {
                          const raw = localStorage.getItem(
                            'dailyrota_local_state',
                          );
                          if (raw)
                            download(raw, 'rota-eski-tarayici-yedek.json');
                        }}
                      >
                        Eski yedeği indir
                      </button>
                      <button
                        className="primary-button"
                        disabled={busy}
                        onClick={() => {
                          try {
                            const old = legacyState();
                            if (old)
                              setPending({
                                title: `Mevcut ${state.items.length} kayıt, eski tarayıcı yedeğindeki ${old.items.length} kayıt ile değiştirilecek. Bu işlem geri alınamaz. Eski tarayıcı yedeği silinmeyecek.`,
                                payload: { type: 'import', state: old },
                                version: state.version,
                                source: 'manual',
                              });
                          } catch (e) {
                            toast.add({
                              title:
                                e instanceof Error
                                  ? e.message
                                  : 'Yedek okunamadı.',
                              type: 'error',
                            });
                          }
                        }}
                      >
                        Eski kayıtları içe aktar
                      </button>
                    </div>
                  </div>
                </Panel>
              )}
              <Panel title="Verilerin senin">
                <div className="settings-content">
                  <div className="data-action">
                    <span className="icon-tile green">
                      <Download size={21} />
                    </span>
                    <div>
                      <h3>Yedeğini indir</h3>
                      <p>
                        {state.items.length} kayıt ve tercihlerin JSON
                        dosyasında.
                      </p>
                    </div>
                    <button
                      className="secondary-button"
                      onClick={() =>
                        download(
                          JSON.stringify(
                            {
                              schemaVersion: 1,
                              items: state.items,
                              settings: state.settings,
                            },
                            null,
                            2,
                          ),
                          `rota-yedek-${today()}.json`,
                        )
                      }
                    >
                      İndir
                    </button>
                  </div>
                  <div className="data-action">
                    <span className="icon-tile blue">
                      <Upload size={21} />
                    </span>
                    <div>
                      <h3>Yedekten geri yükle</h3>
                      <p>
                        Mevcut kayıtların ve geçmişin seçtiğin yedekle
                        değiştirilir.
                      </p>
                    </div>
                    <label className="secondary-button file-picker">
                      Dosya seç
                      <input
                        type="file"
                        accept=".json,application/json"
                        onChange={(e) => {
                          void importFile(e.target.files?.[0]);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>
                  <div className="data-action">
                    <span className="icon-tile orange">
                      <Sparkles size={21} />
                    </span>
                    <div>
                      <h3>Örnek verilerle keşfet</h3>
                      <p>
                        Yalnızca boş alanda örnek plan, gider ve alışveriş
                        yükler.
                      </p>
                    </div>
                    <button
                      disabled={busy || !!state.items.length}
                      className="secondary-button"
                      onClick={() => void rota.run({ type: 'demo' })}
                    >
                      Örnekleri yükle
                    </button>
                  </div>
                  <div className="data-action">
                    <span className="icon-tile orange">
                      <Trash2 size={21} />
                    </span>
                    <div>
                      <h3>Alanımı sıfırla</h3>
                      <p>
                        Tüm kayıtlar ve tercihler silinir. Bu işlem geri
                        alınamaz.
                      </p>
                    </div>
                    <button
                      disabled={busy}
                      className="secondary-button danger-text"
                      onClick={() =>
                        setPending({
                          title:
                            'Tüm kayıtların, tercihlerin ve işlem geçmişin kalıcı olarak silinecek. Gerekliyse önce yedeğini indir.',
                          payload: { type: 'reset' },
                          version: state.version,
                          source: 'manual',
                        })
                      }
                    >
                      Sıfırla
                    </button>
                  </div>
                </div>
              </Panel>
              <p className="helper-text">
                Kayıtlar sunucuda kalıcı tutulur; bağlantı yokken değişiklik
                kaydedilemez. Yedek dosyan kişisel verilerini içerir, güvendiğin
                bir yerde sakla. Örnek veriler her zaman işaretlenir.
              </p>
            </>
          )}
        </>
      )}
    </SectionTabs>
  );
}
