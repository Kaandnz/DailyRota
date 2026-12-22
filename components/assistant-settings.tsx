'use client';
import { useState } from 'react';
import { ArrowDown, ArrowUp, X } from 'lucide-react';
import { Field, SelectInput, TextInput, Toggle } from '@/components/ui/fields';
import type { Rota } from '@/hooks/use-rota';
import type { CustomApiEntry, Settings } from '@/lib/core/types';
import {
  CUSTOM_API_PRESETS,
  FIXED_GEMINI_MODEL,
  formatGeminiModel,
} from '@/lib/assistant/config';
import {
  getEffectiveApiKey,
  getEnvVarNameForEntry,
  maskApiKey,
  sanitizeChainForStorage,
} from '@/lib/assistant/local-keys';
import { Section } from './records';

const providers: [Settings['aiProvider'], string, string][] = [
  [
    'rules',
    'Yerleşik motor',
    'Ücretsiz, internetsiz çalışır, kayıtların cihazdan çıkmaz. Günlük Türkçe komutları kurallarla anlar.',
  ],
  [
    'gemini',
    'Google Gemini',
    `${formatGeminiModel(FIXED_GEMINI_MODEL)}, ücretsiz kotayla. Serbest cümleleri daha iyi anlar; ilgili kayıtların Google’a gönderilir, notların gönderilmez.`,
  ],
  [
    'cloud_proxy',
    'Bulut kasası',
    'Anahtarlar sunucuda durur, tarayıcıya inmez. Hesapla giriş yapmak gerekir.',
  ],
  [
    'custom_chain',
    'Kendi sıran',
    'Groq, OpenRouter, OpenAI gibi modelleri sırayla dener; biri yanıt vermezse sonrakine geçer.',
  ],
  [
    'ollama',
    'Kendi bilgisayarım',
    'Bilgisayarında çalışan Ollama modeli. Kayıtların ağından çıkmaz.',
  ],
];

export function AssistantSettings({ rota }: { rota: Rota }) {
  const { state, act } = rota;
  const { settings } = state;
  const change = (changes: Partial<Settings>, summary = 'Asistan ayarı') =>
    act([{ type: 'settings', changes }], summary, true);
  return (
    <div className="columns settings">
      <div>
        <Section title="Komutları kim yorumlasın?">
          <div className="radio-list">
            {providers.map(([id, label, text]) => (
              <label key={id}>
                <input
                  type="radio"
                  name="saglayici"
                  checked={settings.aiProvider === id}
                  onChange={() =>
                    change(
                      {
                        aiProvider: id,
                        ...(id === 'gemini'
                          ? { model: FIXED_GEMINI_MODEL }
                          : id === 'ollama' &&
                              settings.model.startsWith('gemini')
                            ? { model: 'qwen3:8b' }
                            : {}),
                      },
                      `Asistan: ${label}`,
                    )
                  }
                />
                <span>
                  <b>{label}</b>
                  <small>{text}</small>
                </span>
              </label>
            ))}
          </div>
          <p className="hint">
            Seçtiğin model yanıt vermezse komutunu yerleşik motor yorumlar.
            Modelin önerdiği hiçbir işlem sen onaylamadan kaydedilmez.
          </p>
        </Section>
        {settings.aiProvider === 'ollama' && (
          <Section title="Ollama">
            <div className="form">
              <TextSetting
                label="Adres"
                value={settings.endpoint}
                onSave={(endpoint) => change({ endpoint })}
              />
              <TextSetting
                label="Model"
                value={settings.model}
                onSave={(model) => change({ model })}
              />
            </div>
          </Section>
        )}
        {settings.aiProvider === 'custom_chain' && (
          <Chain
            chain={settings.customApiChain || []}
            onChange={(chain) =>
              change(
                { customApiChain: sanitizeChainForStorage(chain) },
                'Model sırası değişti',
              )
            }
          />
        )}
      </div>
      <div>
        <Section title="Ses">
          <Toggle
            label="Yanıtları sesli oku"
            description="Asistanın cevabını telefonun Türkçe sesiyle okur."
            checked={settings.voiceReply}
            onChange={(voiceReply) => change({ voiceReply }, 'Sesli yanıt')}
          />
          <Field
            label="Konuşmayı yazıya çeviren"
            hint={
              settings.sttProvider === 'browser'
                ? 'Chrome, Edge ve Safari’de çalışır. Tarayıcı sesi kendi hizmetine gönderebilir.'
                : 'Kendi whisper.cpp sunucun. Uzak sunucu HTTPS kullanmalı.'
            }
          >
            {(id) => (
              <SelectInput
                id={id}
                value={settings.sttProvider}
                onChange={(value) =>
                  change(
                    { sttProvider: value as Settings['sttProvider'] },
                    'Ses tanıma',
                  )
                }
                options={[
                  { value: 'browser', label: 'Tarayıcı' },
                  { value: 'whisper', label: 'Kendi Whisper sunucum' },
                ]}
              />
            )}
          </Field>
          {settings.sttProvider === 'whisper' && (
            <TextSetting
              label="Whisper adresi"
              value={settings.sttEndpoint}
              onSave={(sttEndpoint) => change({ sttEndpoint })}
            />
          )}
        </Section>
        <Section title="Neler söyleyebilirsin?">
          <Examples onPick={rota.ask} />
        </Section>
      </div>
    </div>
  );
}

const examples: [string, string[]][] = [
  [
    'Para',
    [
      'Markete 350 lira harcadım',
      'Elektrik faturası 1.350 TL geldi, ayın 15’inde ödeyeceğim',
      'Ahmet’e 500 lira borç verdim',
      'Bu ay markete ne kadar harcadım?',
    ],
  ],
  [
    'Plan',
    [
      'Yarın saat 3’te dişçi randevum var',
      'Her pazar saat 11’de evi temizlemeyi hatırlat',
      'Bu hafta yapmam gerekenler ne?',
      'Bugün spor yaptım',
    ],
  ],
  [
    'Ev',
    [
      'Süt, yumurta ve ekmek almam lazım',
      'Deterjan bitti',
      'Not al, salon perdesi 220’ye 180',
    ],
  ],
];
export function Examples({ onPick }: { onPick: (text: string) => unknown }) {
  return (
    <div className="examples">
      {examples.map(([title, list]) => (
        <div key={title}>
          <h3>{title}</h3>
          {list.map((text) => (
            <button key={text} onClick={() => void onPick(text)}>
              {text}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}

/** Alandan çıkınca kaydeder; geçersiz değerde eskisine döner. */
function TextSetting({
  label,
  value,
  onSave,
}: {
  label: string;
  value: string;
  onSave: (value: string) => boolean;
}) {
  const [text, setText] = useState(value);
  return (
    <Field label={label}>
      {(id) => (
        <TextInput
          id={id}
          value={text}
          autoCapitalize="none"
          spellCheck={false}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => {
            if (text.trim() !== value && !onSave(text.trim())) setText(value);
          }}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
      )}
    </Field>
  );
}

function Chain({
  chain,
  onChange,
}: {
  chain: CustomApiEntry[];
  onChange: (chain: CustomApiEntry[]) => boolean;
}) {
  const [results, setResults] = useState<
    Record<string, { ok: boolean; message: string } | 'testing'>
  >({});
  const update = (id: string, changes: Partial<CustomApiEntry>) =>
    onChange(chain.map((e) => (e.id === id ? { ...e, ...changes } : e)));
  const move = (index: number, step: number) => {
    const copy = [...chain];
    const [entry] = copy.splice(index, 1);
    copy.splice(index + step, 0, entry);
    onChange(copy);
  };
  const add = (name: string, endpoint: string, model: string) =>
    onChange([
      ...chain,
      {
        id: `api-${crypto.randomUUID().slice(0, 8)}`,
        name,
        endpoint,
        model,
        apiKey: '',
        enabled: true,
      },
    ]);
  const test = async (entry: CustomApiEntry) => {
    setResults((r) => ({ ...r, [entry.id]: 'testing' }));
    let result: { ok: boolean; message: string };
    try {
      const { testCustomApiConnection } =
        await import('@/lib/assistant/providers');
      result = await testCustomApiConnection(entry);
    } catch (e) {
      result = {
        ok: false,
        message: e instanceof Error ? e.message : 'Bağlantı kurulamadı.',
      };
    }
    setResults((r) => ({ ...r, [entry.id]: result }));
  };
  return (
    <Section title="Deneme sırası">
      <p className="hint">
        Anahtarlar buraya yazılmaz; geliştirme bilgisayarındaki .env.local
        dosyasından okunur. Anahtar yoksa aynı sıra bulut kasasında denenir.
      </p>
      <ol className="chain">
        {chain.map((entry, index) => {
          const key = getEffectiveApiKey(entry);
          const result = results[entry.id];
          return (
            <li key={entry.id}>
              <div className="chain-head">
                <b>
                  {index + 1}. {entry.name}
                </b>
                <button
                  className="icon-button"
                  disabled={!index}
                  aria-label={`${entry.name} yukarı`}
                  onClick={() => move(index, -1)}
                >
                  <ArrowUp size={18} />
                </button>
                <button
                  className="icon-button"
                  disabled={index === chain.length - 1}
                  aria-label={`${entry.name} aşağı`}
                  onClick={() => move(index, 1)}
                >
                  <ArrowDown size={18} />
                </button>
                <button
                  className="icon-button"
                  aria-label={`${entry.name} sil`}
                  onClick={() =>
                    onChange(chain.filter((e) => e.id !== entry.id))
                  }
                >
                  <X size={18} />
                </button>
              </div>
              <TextSetting
                label="Model"
                value={entry.model}
                onSave={(model) => update(entry.id, { model })}
              />
              <TextSetting
                label="Adres"
                value={entry.endpoint}
                onSave={(endpoint) => update(entry.id, { endpoint })}
              />
              <Toggle
                label="Sırada kullan"
                description={
                  key
                    ? `Anahtar bulundu: ${maskApiKey(key)}`
                    : `Anahtar yok (${getEnvVarNameForEntry(entry)})`
                }
                checked={entry.enabled !== false}
                onChange={(enabled) => update(entry.id, { enabled })}
              />
              <button
                className="link-button"
                disabled={result === 'testing'}
                onClick={() => void test(entry)}
              >
                {result === 'testing' ? 'Deneniyor…' : 'Bağlantıyı dene'}
              </button>
              {result && result !== 'testing' && (
                <output className={result.ok ? 'hint' : 'hint late'}>
                  {result.message}
                </output>
              )}
            </li>
          );
        })}
      </ol>
      <div className="suggest">
        {CUSTOM_API_PRESETS.map((p) => (
          <button
            key={p.id}
            className="button small quiet"
            onClick={() => add(p.name, p.endpoint, p.model)}
          >
            {p.name}
          </button>
        ))}
        <button
          className="button small quiet"
          onClick={() =>
            add('Özel sağlayıcı', 'https://api.openai.com/v1', 'gpt-4o-mini')
          }
        >
          Başka adres
        </button>
      </div>
    </Section>
  );
}
