/**
 * Rota AI Model Yapılandırması
 *
 * Modeli değiştirmek için aşağıdaki değeri güncellemen veya
 * .env.local dosyasına NEXT_PUBLIC_GEMINI_MODEL=... eklemen yeterlidir.
 *
 * Örnek modeller:
 * - 'gemini-3.7-flash'
 * - 'gemini-3.5-flash'
 * - 'gemini-2.5-flash'
 * - 'gemini-1.5-pro'
 */
export const FIXED_GEMINI_MODEL =
  (typeof process !== 'undefined' && process.env?.NEXT_PUBLIC_GEMINI_MODEL) ||
  'gemini-3.5-flash';

export function formatGeminiModel(model: string = FIXED_GEMINI_MODEL): string {
  return model
    .replace(/^gemini-/i, 'Gemini ')
    .replace(/-/g, ' ')
    .replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

/** Sıradaki kaydın sunucudaki sağlayıcı adı; tanınmayan adresler gönderilmez. */
export function cloudProviderOf(endpoint: string): string | undefined {
  let host: string;
  try {
    host = new URL(endpoint).hostname;
  } catch {
    return undefined;
  }
  return (
    [
      ['groq.com', 'groq'],
      ['openai.com', 'openai'],
      ['deepseek.com', 'deepseek'],
      ['x.ai', 'xai'],
      ['openrouter.ai', 'openrouter'],
      ['googleapis.com', 'gemini'],
    ] as const
  ).find(([domain]) => host === domain || host.endsWith(`.${domain}`))?.[1];
}

export interface CustomApiPreset {
  id: string;
  name: string;
  endpoint: string;
  model: string;
  description: string;
}

export const CUSTOM_API_PRESETS: CustomApiPreset[] = [
  {
    id: 'gemini-api',
    name: 'Google Gemini (API Key)',
    endpoint: 'https://generativelanguage.googleapis.com/v1beta',
    model: 'gemini-2.5-flash',
    description: 'Google AI Studio doğrudan API anahtarı (Tarayıcı & CORS destekli).',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    endpoint: 'https://openrouter.ai/api/v1',
    model: 'meta-llama/llama-3.3-70b-instruct:free',
    description: 'Yüzlerce açık kaynak ve ticari model tek anahtarda (CORS destekli).',
  },
  {
    id: 'groq',
    name: 'Groq',
    endpoint: 'https://api.groq.com/openai/v1',
    model: 'llama-3.3-70b-versatile',
    description: 'Hızlı yanıt süresi ve cömert ücretsiz kota.',
  },
  {
    id: 'openai',
    name: 'OpenAI',
    endpoint: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    description: 'Resmi OpenAI gpt-4o-mini modeli.',
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    endpoint: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    description: 'Ekonomik ve yetenekli DeepSeek-V3.',
  },
  {
    id: 'xai',
    name: 'xAI (Grok)',
    endpoint: 'https://api.x.ai/v1',
    model: 'grok-2-latest',
    description: 'Elon Musk xAI resmi Grok modeli (grok-2).',
  },
];
