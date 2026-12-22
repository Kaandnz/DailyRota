export interface LlmChainEntry {
  provider: string;
  model?: string;
  endpoint?: string;
}

export interface LlmRequestPayload {
  text: string;
  systemPrompt: string;
  preferredChain?: LlmChainEntry[];
}

export interface LlmResponseResult {
  reply: string;
  operations: unknown[];
  context?: Record<string, unknown>;
  draftDetails?: Record<string, unknown>;
  recognized?: boolean;
  providerUsed: string;
  modelUsed: string;
}

/** İstemciden gelen model adı yalnızca ad olabilir; yol veya sorgu taşıyamaz. */
const safeModel = (model: unknown): string | undefined =>
  typeof model === 'string' && /^[\w.:/-]{1,100}$/.test(model) && !model.includes('..')
    ? model
    : undefined;

interface ResolvedProviderConfig {
  name: string;
  endpoint: string;
  model: string;
  apiKey: string;
  isGemini: boolean;
}

/** Adresler sabittir: istemcinin gönderdiği adrese sunucu anahtarı yollanmaz. */
function resolveProviderConfig(
  requested: LlmChainEntry,
  secrets: Record<string, string | undefined>,
): ResolvedProviderConfig | null {
  const p = String(requested?.provider || '').toLowerCase();
  const entry = { model: safeModel(requested?.model) };

  if (p === 'groq') {
    const key = secrets.GROQ_API_KEY || process.env.GROQ_API_KEY;
    if (!key) return null;
    return {
      name: 'Groq',
      endpoint: 'https://api.groq.com/openai/v1/chat/completions',
      model: entry.model || 'llama-3.3-70b-versatile',
      apiKey: key,
      isGemini: false,
    };
  }

  if (p === 'openai') {
    const key = secrets.OPENAI_API_KEY || process.env.OPENAI_API_KEY;
    if (!key) return null;
    return {
      name: 'OpenAI',
      endpoint: 'https://api.openai.com/v1/chat/completions',
      model: entry.model || 'gpt-4o-mini',
      apiKey: key,
      isGemini: false,
    };
  }

  if (p === 'deepseek') {
    const key = secrets.DEEPSEEK_API_KEY || process.env.DEEPSEEK_API_KEY;
    if (!key) return null;
    return {
      name: 'DeepSeek',
      endpoint: 'https://api.deepseek.com/v1/chat/completions',
      model: entry.model || 'deepseek-chat',
      apiKey: key,
      isGemini: false,
    };
  }

  if (p === 'xai' || p === 'grok') {
    const key = secrets.XAI_API_KEY || process.env.XAI_API_KEY;
    if (!key) return null;
    return {
      name: 'xAI (Grok)',
      endpoint: 'https://api.x.ai/v1/chat/completions',
      model: entry.model || 'grok-2-latest',
      apiKey: key,
      isGemini: false,
    };
  }

  if (p === 'openrouter') {
    const key = secrets.OPENROUTER_API_KEY || process.env.OPENROUTER_API_KEY;
    if (!key) return null;
    return {
      name: 'OpenRouter',
      endpoint: 'https://openrouter.ai/api/v1/chat/completions',
      model: entry.model || 'deepseek/deepseek-chat',
      apiKey: key,
      isGemini: false,
    };
  }

  if (p === 'gemini') {
    const key = secrets.GEMINI_API_KEY || process.env.GEMINI_API_KEY;
    if (!key) return null;
    return {
      name: 'Google Gemini',
      endpoint:
        'https://generativelanguage.googleapis.com/v1beta/models',
      model: entry.model || 'gemini-2.5-flash',
      apiKey: key,
      isGemini: true,
    };
  }

  return null;
}

export async function runLlmFallbackChain(
  payload: LlmRequestPayload,
  secrets: Record<string, string | undefined>,
): Promise<LlmResponseResult> {
  const defaultChain: LlmChainEntry[] = [
    { provider: 'groq', model: 'llama-3.3-70b-versatile' },
    { provider: 'deepseek', model: 'deepseek-chat' },
    { provider: 'openai', model: 'gpt-4o-mini' },
    { provider: 'xai', model: 'grok-2-latest' },
    { provider: 'openrouter', model: 'deepseek/deepseek-chat' },
    { provider: 'gemini', model: 'gemini-2.5-flash' },
  ];

  const targetChain =
    Array.isArray(payload.preferredChain) && payload.preferredChain.length > 0
      ? payload.preferredChain.slice(0, 10)
      : defaultChain;

  const resolvedList: ResolvedProviderConfig[] = [];
  for (const item of targetChain) {
    const resolved = resolveProviderConfig(item, secrets);
    if (resolved) {
      resolvedList.push(resolved);
    }
  }

  if (resolvedList.length === 0) {
    throw new Error(
      'Sunucu tarafında etkin hiçbir API anahtarı (Secret Manager / Environment) bulunamadı. Lütfen Firebase Functions üzerinde en az bir anahtar tanımlayın (GROQ_API_KEY, OPENAI_API_KEY vb.).',
    );
  }

  const failureLogs: string[] = [];

  for (const config of resolvedList) {
    try {
      const rawText = await callSingleProvider(config, payload);
      const parsed = parsePlanJson(rawText);
      return {
        reply: typeof parsed.reply === 'string' ? parsed.reply : 'İşlem anlaşıldı.',
        operations: Array.isArray(parsed.operations) ? parsed.operations : [],
        context:
          parsed.context && typeof parsed.context === 'object'
            ? (parsed.context as Record<string, unknown>)
            : {},
        draftDetails:
          parsed.draftDetails && typeof parsed.draftDetails === 'object'
            ? (parsed.draftDetails as Record<string, unknown>)
            : undefined,
        recognized: parsed.recognized !== false,
        providerUsed: config.name,
        modelUsed: config.model,
      };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[LlmRunner] ${config.name} (${config.model}) başarısız:`, msg);
      failureLogs.push(`${config.name}: ${msg}`);
    }
  }

  throw new Error(
    `Tüm sunucu tarafı AI sağlayıcıları başarısız oldu:\n${failureLogs.map((l) => `• ${l}`).join('\n')}`,
  );
}

async function callSingleProvider(
  config: ResolvedProviderConfig,
  payload: LlmRequestPayload,
): Promise<string> {
  if (config.isGemini) {
    const cleanModel = config.model.replace(/^models\//, '');
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${cleanModel}:generateContent?key=${config.apiKey.trim()}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(25000),
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: payload.text }] }],
        systemInstruction: { parts: [{ text: payload.systemPrompt }] },
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.1,
        },
      }),
    });

    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      throw new Error(`HTTP ${response.status}: ${errBody.slice(0, 150)}`);
    }

    const data = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    return data.candidates?.[0]?.content?.parts?.[0]?.text || '';
  }

  let endpoint = config.endpoint.trim();
  if (!endpoint.endsWith('/chat/completions')) {
    endpoint = `${endpoint.replace(/\/+$/, '')}/chat/completions`;
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey.trim()}`,
    },
    signal: AbortSignal.timeout(25000),
    body: JSON.stringify({
      model: config.model,
      messages: [
        { role: 'system', content: payload.systemPrompt },
        { role: 'user', content: payload.text },
      ],
      response_format: { type: 'json_object' },
      temperature: 0.1,
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`HTTP ${response.status}: ${errText.slice(0, 150)}`);
  }

  const json = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return json.choices?.[0]?.message?.content || '';
}

function parsePlanJson(raw: string): Record<string, unknown> {
  let cleaned = raw.trim();
  if (cleaned.startsWith('```json')) {
    cleaned = cleaned.replace(/^```json\s*/, '').replace(/\s*```$/, '');
  } else if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```\s*/, '').replace(/\s*```$/, '');
  }
  return JSON.parse(cleaned) as Record<string, unknown>;
}
