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
  ArrowUp,
  ArrowDown,
  Plus,
  CheckCircle2,
  AlertCircle,
  LoaderCircle,
  Layers,
  KeyRound,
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
import type { Settings, CustomApiEntry } from '@/lib/core/types';
import {
  FIXED_GEMINI_MODEL,
  formatGeminiModel,
  CUSTOM_API_PRESETS,
  type CustomApiPreset,
} from '@/lib/assistant/config';
import { testCustomApiConnection } from '@/lib/assistant/providers';
import {
  populateLocalKeys,
  sanitizeChainForStorage,
  getEffectiveApiKey,
  getEnvVarNameForEntry,
  maskApiKey,
} from '@/lib/assistant/local-keys';

function createApiEntryId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `api-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `api-${Date.now().toString(36)}`;
}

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
  const [settings, setSettings] = useState<Settings>(() => ({
    ...state.settings,
    customApiChain: populateLocalKeys(state.settings.customApiChain || []),
  }));

  const [testingId, setTestingId] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<
    Record<string, { ok: boolean; message: string }>
  >({});
  const set = <K extends keyof Settings>(key: K, value: Settings[K]) =>
    setSettings((s) => ({ ...s, [key]: value }));

  const chain: CustomApiEntry[] = settings.customApiChain || [];

  const moveEntry = (idx: number, dir: 'up' | 'down') => {
    const target = dir === 'up' ? idx - 1 : idx + 1;
    if (target < 0 || target >= chain.length) return;
    const copy = [...chain];
    const [item] = copy.splice(idx, 1);
    copy.splice(target, 0, item);
    set('customApiChain', copy);
  };

  const removeEntry = (idx: number) => {
    const copy = chain.filter((_, i) => i !== idx);
    set('customApiChain', copy);
  };

  const toggleEntry = (idx: number) => {
    const copy = [...chain];
    copy[idx] = {
      ...copy[idx],
      enabled: copy[idx].enabled === false ? true : false,
    };
    set('customApiChain', copy);
  };

  const updateEntry = (
    idx: number,
    field: keyof CustomApiEntry,
    val: string,
  ) => {
    const copy = [...chain];
    copy[idx] = { ...copy[idx], [field]: val };
    set('customApiChain', copy);
  };

  const addPreset = (preset: CustomApiPreset) => {
    const newEntry: CustomApiEntry = {
      id: createApiEntryId(),
      name: preset.name,
      endpoint: preset.endpoint,
      model: preset.model,
      apiKey: '',
      enabled: true,
    };
    set('customApiChain', [...chain, newEntry]);
  };

  const addEmpty = () => {
    const newEntry: CustomApiEntry = {
      id: createApiEntryId(),
      name: 'Özel Sağlayıcı',
      endpoint: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini',
      apiKey: '',
      enabled: true,
    };
    set('customApiChain', [...chain, newEntry]);
  };

  const handleTest = async (entry: CustomApiEntry) => {
    setTestingId(entry.id);
    let result: { ok: boolean; message: string };
    try {
      result = await testCustomApiConnection(entry);
      toast.add({
        title: `${entry.name}: ${result.message}`,
        type: result.ok ? 'info' : 'error',
      });
    } catch (e: unknown) {
      result = {
        ok: false,
        message: e instanceof Error ? e.message : 'Bağlantı hatası',
      };
    } finally {
      setTestingId(null);
    }
    setTestResults((prev) => ({ ...prev, [entry.id]: result }));
  };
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
                const cleanSettings: Settings = {
                  ...settings,
                  customApiChain: sanitizeChainForStorage(chain),
                };
                void act(
                  [{ type: 'settings', changes: cleanSettings }],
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
                              set('model', FIXED_GEMINI_MODEL);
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
                              value: 'cloud_proxy',
                              label:
                                'Bulut Kasası (Secret Manager) · Güvenli Sunucu Proxy',
                            },
                            {
                              value: 'gemini',
                              label:
                                'Gemini Developer API · Ücretsiz (Firebase AI Logic)',
                            },
                            {
                              value: 'custom_chain',
                              label:
                                'Özel API Zinciri · Öncelik & Fallback (Groq, OpenRouter, OpenAI vb.)',
                            },
                            {
                              value: 'ollama',
                              label: 'Kendi modelim · Ollama',
                            },
                          ]}
                        />
                      </label>
                      <p className="helper-text">
                        {settings.aiProvider === 'cloud_proxy'
                          ? 'API anahtarların Google Cloud Secret Manager kasasında korunur. Tarayıcıya hiçbir anahtar indirilmez; sorular Firebase Cloud Function üzerinden güvenle yanıtlanır.'
                          : settings.aiProvider === 'gemini'
                            ? 'Firebase AI Logic üzerinden Google Gemini Developer API (Spark ücretsiz kota) kullanılır. Kodda API anahtarı saklanmaz, App Check ile korunur.'
                            : settings.aiProvider === 'custom_chain'
                              ? 'Farklı firmaların (Groq, OpenRouter, OpenAI, DeepSeek vb.) API modellerini öncelik sırasına göre belirlersin. Yerel anahtar yoksa otomatik olarak bulut kasasına başvurur.'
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
                              {formatGeminiModel(FIXED_GEMINI_MODEL)} · Sabit Model (Spark Ücretsiz)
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
                      {settings.aiProvider === 'cloud_proxy' && (
                        <div
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '16px',
                            marginTop: '12px',
                          }}
                        >
                          <div className="notice">
                            <ShieldCheck size={20} />
                            <p>
                              <strong>Güvenli Sunucu Kasası Devrede:</strong> Tüm API anahtarları Google Cloud Secret Manager kasasında korunur. Tarayıcıya veya kod içerisine hiçbir anahtar indirilmez. Siteni ziyaret eden diğer kullanıcılar anahtarlarını asla göremez.
                            </p>
                          </div>

                          <div className="notice">
                            <KeyRound size={20} />
                            <p>
                              <strong>Desteklenen Sağlayıcılar:</strong> Firebase Function sunucusu üzerinde <code>GROQ_API_KEY</code>, <code>OPENAI_API_KEY</code>, <code>DEEPSEEK_API_KEY</code>, <code>XAI_API_KEY</code> gibi anahtarlar Secret Manager&apos;a eklendiğinde otomatik olarak sırayla devreye girer.
                            </p>
                          </div>
                        </div>
                      )}
                      {settings.aiProvider === 'custom_chain' && (
                        <div
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '16px',
                            marginTop: '12px',
                          }}
                        >
                          <div className="notice">
                            <Layers size={20} />
                            <p>
                              <strong>Nasıl çalışır?</strong> Komut veya soru gönderdiğinde sistem en üstteki (#1) modele gider. Eğer o firmanın kotası dolarsa veya yanıt vermezse otomatik olarak bir sonraki modele geçer. Sıralamayı ok butonlarıyla dilediğin gibi değiştirebilirsin.
                            </p>
                          </div>

                          <div
                            className="notice"
                            style={{
                              borderLeft: '3px solid #10b981',
                              background: 'rgba(16, 185, 129, 0.08)',
                            }}
                          >
                            <ShieldCheck size={20} color="#10b981" />
                            <p>
                              <strong>.env Dosyası Güvencesi:</strong> API anahtarları arayüzden yazılmaz ve veritabanına asla gönderilmez; doğrudan <code>.env.local</code> dosyasından okunur. Buradan modellerin öncelik sırasını (↑ / ↓), etkinliğini ve model adlarını dilediğin gibi yönetebilirsin.
                            </p>
                          </div>

                          <div>
                            <div
                              style={{
                                fontSize: '13px',
                                fontWeight: 600,
                                marginBottom: '8px',
                              }}
                            >
                              Hızlı Şablon Ekle:
                            </div>
                            <div
                              style={{
                                display: 'flex',
                                flexWrap: 'wrap',
                                gap: '8px',
                              }}
                            >
                              {CUSTOM_API_PRESETS.map((p) => (
                                <button
                                  key={p.id}
                                  type="button"
                                  className="secondary-button"
                                  onClick={() => addPreset(p)}
                                  style={{
                                    fontSize: '12px',
                                    padding: '6px 12px',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '5px',
                                  }}
                                >
                                  <Plus size={14} />
                                  {p.name}
                                </button>
                              ))}
                              <button
                                type="button"
                                className="secondary-button"
                                onClick={addEmpty}
                                style={{
                                  fontSize: '12px',
                                  padding: '6px 12px',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                }}
                              >
                                <Plus size={14} />
                                Özel Sağlayıcı
                              </button>
                            </div>
                          </div>

                          {chain.length === 0 ? (
                            <div
                              style={{
                                border: '1px dashed var(--border)',
                                borderRadius: '10px',
                                padding: '24px',
                                textAlign: 'center',
                                color: 'var(--muted-foreground)',
                                fontSize: '14px',
                              }}
                            >
                              Henüz eklenmiş bir API sağlayıcısı yok. Yukarıdaki hızlı şablon butonlarına (örn. <strong>Groq</strong> veya <strong>OpenRouter</strong>) tıklayarak başlayabilirsin.
                            </div>
                          ) : (
                            <div
                              style={{
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '14px',
                              }}
                            >
                              {chain.map((entry, idx) => {
                                const envVarName = getEnvVarNameForEntry(entry);
                                const effectiveKey = getEffectiveApiKey(entry);
                                const hasKey = effectiveKey.length > 0;
                                const maskedVal = maskApiKey(effectiveKey);
                                const testRes = testResults[entry.id];
                                return (
                                  <div
                                    key={entry.id}
                                    style={{
                                      border: '1px solid var(--border)',
                                      borderRadius: '10px',
                                      padding: '16px',
                                      background:
                                        entry.enabled === false
                                          ? 'rgba(120, 120, 120, 0.05)'
                                          : 'var(--card-bg, rgba(255, 255, 255, 0.02))',
                                      opacity: entry.enabled === false ? 0.6 : 1,
                                      display: 'flex',
                                      flexDirection: 'column',
                                      gap: '12px',
                                    }}
                                  >
                                    <div
                                      style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'space-between',
                                        flexWrap: 'wrap',
                                        gap: '8px',
                                        borderBottom:
                                          '1px solid var(--border)',
                                        paddingBottom: '10px',
                                      }}
                                    >
                                      <div
                                        style={{
                                          display: 'flex',
                                          alignItems: 'center',
                                          gap: '8px',
                                        }}
                                      >
                                        <span
                                          style={{
                                            background:
                                              idx === 0
                                                ? 'var(--primary, #3b82f6)'
                                                : 'var(--border, #444)',
                                            color:
                                              idx === 0
                                                ? '#fff'
                                                : 'var(--foreground)',
                                            fontSize: '11px',
                                            fontWeight: 700,
                                            padding: '3px 8px',
                                            borderRadius: '8px',
                                          }}
                                        >
                                          #{idx + 1}{' '}
                                          {idx === 0
                                            ? 'Öncelikli (1. Sıra)'
                                            : 'Yedek (Fallback)'}
                                        </span>
                                        <strong style={{ fontSize: '14px' }}>
                                          {entry.name || 'Sağlayıcı'}
                                        </strong>
                                        <span
                                          style={{
                                            fontSize: '12px',
                                            color: 'var(--muted-foreground)',
                                          }}
                                        >
                                          ({entry.model || 'model seçilmedi'})
                                        </span>
                                      </div>

                                      <div
                                        style={{
                                          display: 'flex',
                                          alignItems: 'center',
                                          gap: '4px',
                                        }}
                                      >
                                        <button
                                          type="button"
                                          title="Yukarı Taşı (Önceliği Artır)"
                                          disabled={idx === 0}
                                          onClick={() => moveEntry(idx, 'up')}
                                          className="secondary-button"
                                          style={{
                                            padding: '4px 8px',
                                            fontSize: '12px',
                                            opacity: idx === 0 ? 0.3 : 1,
                                          }}
                                        >
                                          <ArrowUp size={14} />
                                        </button>
                                        <button
                                          type="button"
                                          title="Aşağı Taşı (Önceliği Azalt)"
                                          disabled={idx === chain.length - 1}
                                          onClick={() => moveEntry(idx, 'down')}
                                          className="secondary-button"
                                          style={{
                                            padding: '4px 8px',
                                            fontSize: '12px',
                                            opacity:
                                              idx === chain.length - 1
                                                ? 0.3
                                                : 1,
                                          }}
                                        >
                                          <ArrowDown size={14} />
                                        </button>
                                        <label
                                          style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: '5px',
                                            fontSize: '12px',
                                            cursor: 'pointer',
                                            marginLeft: '8px',
                                            userSelect: 'none',
                                          }}
                                        >
                                          <input
                                            type="checkbox"
                                            checked={entry.enabled !== false}
                                            onChange={() => toggleEntry(idx)}
                                          />
                                          Etkin
                                        </label>
                                        <button
                                          type="button"
                                          title="Bu sağlayıcıyı kaldır"
                                          onClick={() => removeEntry(idx)}
                                          className="secondary-button"
                                          style={{
                                            padding: '4px 8px',
                                            marginLeft: '8px',
                                            color: 'var(--destructive, #ef4444)',
                                          }}
                                        >
                                          <Trash2 size={14} />
                                        </button>
                                      </div>
                                    </div>

                                    <div
                                      style={{
                                        display: 'grid',
                                        gridTemplateColumns:
                                          'repeat(auto-fit, minmax(200px, 1fr))',
                                        gap: '10px',
                                      }}
                                    >
                                      <label className="form-field">
                                        <span>Firma / Etiket</span>
                                        <Input
                                          value={entry.name}
                                          placeholder="Örn: Groq, OpenRouter"
                                          onChange={(e) =>
                                            updateEntry(
                                              idx,
                                              'name',
                                              e.target.value,
                                            )
                                          }
                                        />
                                      </label>
                                      <label className="form-field">
                                        <span>Model Adı</span>
                                        <Input
                                          value={entry.model}
                                          placeholder="Örn: llama-3.3-70b-versatile"
                                          onChange={(e) =>
                                            updateEntry(
                                              idx,
                                              'model',
                                              e.target.value,
                                            )
                                          }
                                        />
                                      </label>
                                    </div>

                                    <label className="form-field">
                                      <span>API Endpoint (Base URL)</span>
                                      <Input
                                        type="url"
                                        value={entry.endpoint}
                                        placeholder="https://api.groq.com/openai/v1"
                                        onChange={(e) =>
                                          updateEntry(
                                            idx,
                                            'endpoint',
                                            e.target.value,
                                          )
                                        }
                                      />
                                    </label>

                                    <div
                                      style={{
                                        display: 'flex',
                                        flexDirection: 'column',
                                        gap: '6px',
                                      }}
                                    >
                                      <span
                                        style={{
                                          fontSize: '12px',
                                          fontWeight: 600,
                                          color: 'var(--muted-foreground)',
                                        }}
                                      >
                                        API Anahtarı (.env.local)
                                      </span>
                                      <div
                                        style={{
                                          display: 'flex',
                                          alignItems: 'center',
                                          justifyContent: 'space-between',
                                          flexWrap: 'wrap',
                                          gap: '8px',
                                          padding: '10px 14px',
                                          borderRadius: '8px',
                                          background: hasKey
                                            ? 'rgba(34, 197, 94, 0.08)'
                                            : 'rgba(234, 179, 8, 0.08)',
                                          border: `1px solid ${
                                            hasKey
                                              ? 'rgba(34, 197, 94, 0.25)'
                                              : 'rgba(234, 179, 8, 0.25)'
                                          }`,
                                          fontSize: '13px',
                                        }}
                                      >
                                        <div
                                          style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: '8px',
                                          }}
                                        >
                                          <ShieldCheck
                                            size={16}
                                            color={
                                              hasKey ? '#22c55e' : '#eab308'
                                            }
                                          />
                                          <span>
                                            Değişken:{' '}
                                            <code
                                              style={{
                                                fontSize: '12px',
                                                padding: '2px 6px',
                                                borderRadius: '4px',
                                                background:
                                                  'rgba(128, 128, 128, 0.15)',
                                                fontWeight: 600,
                                              }}
                                            >
                                              {envVarName}
                                            </code>
                                          </span>
                                        </div>
                                        <div
                                          style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: '6px',
                                            fontWeight: 600,
                                            color:
                                              hasKey ? '#22c55e' : '#eab308',
                                            fontSize: '12px',
                                          }}
                                        >
                                          {hasKey ? (
                                            <>
                                              <CheckCircle2 size={15} />
                                              <span>
                                                .env dosyasında tanımlı ({maskedVal})
                                              </span>
                                            </>
                                          ) : (
                                            <>
                                              <AlertCircle size={15} />
                                              <span>
                                                .env.local dosyasına eklenmeli
                                              </span>
                                            </>
                                          )}
                                        </div>
                                      </div>
                                    </div>

                                    <div
                                      style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'space-between',
                                        flexWrap: 'wrap',
                                        gap: '8px',
                                        marginTop: '4px',
                                      }}
                                    >
                                      <button
                                        type="button"
                                        disabled={
                                          testingId === entry.id || !hasKey
                                        }
                                        onClick={() => void handleTest(entry)}
                                        className="secondary-button"
                                        title={
                                          hasKey
                                            ? 'Bağlantıyı Test Et'
                                            : `Önce .env.local dosyasına ${envVarName} ekleyin`
                                        }
                                        style={{
                                          display: 'inline-flex',
                                          alignItems: 'center',
                                          gap: '6px',
                                          fontSize: '12px',
                                          padding: '6px 14px',
                                        }}
                                      >
                                        {testingId === entry.id ? (
                                          <LoaderCircle
                                            size={14}
                                            className="spin"
                                          />
                                        ) : (
                                          <Sparkles size={14} />
                                        )}
                                        Bağlantıyı Test Et
                                      </button>

                                      {testRes && (
                                        <span
                                          style={{
                                            fontSize: '12px',
                                            color: testRes.ok
                                              ? '#22c55e'
                                              : '#ef4444',
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            gap: '5px',
                                          }}
                                        >
                                          {testRes.ok ? (
                                            <CheckCircle2 size={15} />
                                          ) : (
                                            <AlertCircle size={15} />
                                          )}
                                          {testRes.message}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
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
