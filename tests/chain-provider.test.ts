import { test } from 'node:test';
import assert from 'node:assert/strict';
import { type State, emptyState } from '../lib/core/types';
import { validateSettings } from '../lib/core/validation';
import {
  ChainAssistantProvider,
  testCustomApiConnection,
} from '../lib/assistant/providers';

function toUrlString(url: string | URL | Request): string {
  if (typeof url === 'string') return url;
  if (url instanceof URL) return url.href;
  return url.url;
}

function makeState(overrides: Partial<State> = {}): State {
  return {
    ...emptyState(),
    ...overrides,
    settings: {
      ...emptyState().settings,
      ...overrides.settings,
    },
  };
}

void test('ChainAssistantProvider throws error when chain has no active providers', async () => {
  const provider = new ChainAssistantProvider();
  const state = makeState({
    settings: {
      ...emptyState().settings,
      aiProvider: 'custom_chain',
      customApiChain: [],
    },
  });

  await assert.rejects(
    provider.interpret('Banka hesabım 5000 TL', state, {}),
    /etkin bir sağlayıcı bulunamadı/i,
  );
});

void test('ChainAssistantProvider successfully calls first priority provider and returns validated plan', async (t) => {
  const provider = new ChainAssistantProvider();
  const state = makeState({
    settings: {
      ...emptyState().settings,
      aiProvider: 'custom_chain',
      customApiChain: [
        {
          id: 'groq-1',
          name: 'Groq',
          endpoint: 'https://api.groq.com/openai/v1',
          model: 'llama-3.3-70b-versatile',
          apiKey: 'gsk_test123',
          enabled: true,
        },
        {
          id: 'openrouter-1',
          name: 'OpenRouter',
          endpoint: 'https://openrouter.ai/api/v1',
          model: 'meta-llama/llama-3.3-70b-instruct:free',
          apiKey: 'sk-or-test456',
          enabled: true,
        },
      ],
    },
  });

  const mockResponse = {
    reply: 'Yapı Kredi hesabı 51.000 TL olarak kaydedildi.',
    operations: [
      {
        type: 'create',
        item: {
          kind: 'account',
          title: 'Yapı Kredi',
          balance: 5100000,
          category: 'Banka',
        },
      },
    ],
    draftDetails: {
      kind: 'financial_setup',
      status: 'ready',
    },
  };

  let calledUrl = '';
  let authHeader = '';

  t.mock.method(globalThis, 'fetch', async (url: string | URL | Request, init?: RequestInit) => {
    calledUrl = toUrlString(url);
    authHeader = (init?.headers as Record<string, string>)?.['Authorization'] || '';
    return new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify(mockResponse),
            },
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  });

  const plan = await provider.interpret(
    'Yapı kredide 51000 tl var',
    state,
    {},
  );

  assert.equal(calledUrl, 'https://api.groq.com/openai/v1/chat/completions');
  assert.equal(authHeader, 'Bearer gsk_test123');
  assert.equal(plan.reply, mockResponse.reply);
  assert.equal(plan.operations.length, 1);
  assert.equal(plan.draftDetails?.kind, 'financial_setup');
});

void test('ChainAssistantProvider automatically falls back to 2nd provider when 1st provider hits rate limit (429)', async (t) => {
  const provider = new ChainAssistantProvider();
  const state = makeState({
    settings: {
      ...emptyState().settings,
      aiProvider: 'custom_chain',
      customApiChain: [
        {
          id: 'groq-1',
          name: 'Groq',
          endpoint: 'https://api.groq.com/openai/v1',
          model: 'llama-3.3-70b-versatile',
          apiKey: 'gsk_test123',
          enabled: true,
        },
        {
          id: 'openrouter-1',
          name: 'OpenRouter',
          endpoint: 'https://openrouter.ai/api/v1',
          model: 'meta-llama/llama-3.3-70b-instruct:free',
          apiKey: 'sk-or-test456',
          enabled: true,
        },
      ],
    },
  });

  const calls: string[] = [];

  t.mock.method(globalThis, 'fetch', async (url: string | URL | Request, init?: RequestInit) => {
    const urlStr = toUrlString(url);
    calls.push(urlStr);
    const auth = (init?.headers as Record<string, string>)?.['Authorization'] || '';

    // First call to Groq fails with 429
    if (auth.includes('gsk_test123')) {
      return new Response(
        JSON.stringify({
          error: {
            message: 'Rate limit exceeded (429)',
          },
        }),
        { status: 429, headers: { 'Content-Type': 'application/json' } },
      );
    }

    // Second call to OpenRouter succeeds
    return new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                reply: 'Akbank kart borcu 13.000 TL kaydedildi.',
                operations: [
                  {
                    type: 'create',
                    item: {
                      kind: 'debt',
                      title: 'Akbank Kredi Kartı',
                      amount: 1300000,
                      status: 'payable',
                    },
                  },
                ],
              }),
            },
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  });

  const plan = await provider.interpret(
    'Akbank kredi kartına 13000 tl borçluyum',
    state,
    {},
  );

  assert.equal(calls.length, 2);
  assert.equal(calls[0], 'https://api.groq.com/openai/v1/chat/completions');
  assert.equal(calls[1], 'https://openrouter.ai/api/v1/chat/completions');
  assert.ok(plan.reply.includes('13.000 TL'));
  assert.equal(plan.operations.length, 1);
});

void test('ChainAssistantProvider respects custom ordering: moving provider changes call priority', async (t) => {
  const provider = new ChainAssistantProvider();
  // OpenRouter is placed at index 0 (1st priority)
  const state = makeState({
    settings: {
      ...emptyState().settings,
      aiProvider: 'custom_chain',
      customApiChain: [
        {
          id: 'openrouter-1',
          name: 'OpenRouter',
          endpoint: 'https://openrouter.ai/api/v1',
          model: 'meta-llama/llama-3.3-70b-instruct:free',
          apiKey: 'sk-or-test456',
          enabled: true,
        },
        {
          id: 'groq-1',
          name: 'Groq',
          endpoint: 'https://api.groq.com/openai/v1',
          model: 'llama-3.3-70b-versatile',
          apiKey: 'gsk_test123',
          enabled: true,
        },
      ],
    },
  });

  let firstCalled = '';

  t.mock.method(globalThis, 'fetch', async (url: string | URL | Request, init?: RequestInit) => {
    const auth = (init?.headers as Record<string, string>)?.['Authorization'] || '';
    if (!firstCalled) {
      firstCalled = auth;
    }
    return new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                reply: 'Tamamlandı',
                operations: [],
              }),
            },
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  });

  await provider.interpret('Test', state, {});
  assert.equal(firstCalled, 'Bearer sk-or-test456');
});

void test('ChainAssistantProvider handles markdown JSON fences from models', async (t) => {
  const provider = new ChainAssistantProvider();
  const state = makeState({
    settings: {
      ...emptyState().settings,
      aiProvider: 'custom_chain',
      customApiChain: [
        {
          id: 'openai-1',
          name: 'OpenAI',
          endpoint: 'https://api.openai.com/v1',
          model: 'gpt-4o-mini',
          apiKey: 'sk-test',
          enabled: true,
        },
      ],
    },
  });

  const markdownContent = '```json\n{\n  "reply": "Market harcaması kaydedildi.",\n  "operations": []\n}\n```';

  t.mock.method(globalThis, 'fetch', async () => {
    return new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: markdownContent,
            },
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  });

  const plan = await provider.interpret('500 TL market harcaması', state, {});
  assert.equal(plan.reply, 'Market harcaması kaydedildi.');
});

void test('ChainAssistantProvider gives informative aggregate error when all providers fail', async (t) => {
  const provider = new ChainAssistantProvider();
  const state = makeState({
    settings: {
      ...emptyState().settings,
      aiProvider: 'custom_chain',
      customApiChain: [
        {
          id: 'p1',
          name: 'Firma 1',
          endpoint: 'https://api.firma1.com/v1',
          model: 'm1',
          apiKey: 'k1',
          enabled: true,
        },
        {
          id: 'p2',
          name: 'Firma 2',
          endpoint: 'https://api.firma2.com/v1',
          model: 'm2',
          apiKey: 'k2',
          enabled: true,
        },
      ],
    },
  });

  t.mock.method(globalThis, 'fetch', async (url: string | URL | Request) => {
    const urlStr = toUrlString(url);
    if (urlStr.includes('firma1')) {
      return new Response(JSON.stringify({ error: { message: 'Quota exceeded' } }), { status: 429 });
    }
    return new Response(JSON.stringify({ error: { message: 'Invalid API key' } }), { status: 401 });
  });

  await assert.rejects(
    provider.interpret('Test', state, {}),
    /Zincirdeki tüm API sağlayıcıları başarısız oldu[\s\S]*Firma 1[\s\S]*Firma 2/i,
  );
});

void test('Settings validation accepts custom_chain and validates customApiChain structure', () => {
  const validSettings = {
    ...emptyState().settings,
    aiProvider: 'custom_chain' as const,
    customApiChain: [
      {
        id: 'api-1',
        name: 'Groq',
        endpoint: 'https://api.groq.com/openai/v1',
        model: 'llama-3.3-70b-versatile',
        apiKey: 'gsk_123',
        enabled: true,
      },
    ],
  };

  assert.doesNotThrow(() => validateSettings(validSettings));

  // Invalid URL should throw
  const invalidUrlSettings = {
    ...validSettings,
    customApiChain: [
      {
        ...validSettings.customApiChain[0],
        endpoint: 'not-a-valid-url',
      },
    ],
  };
  assert.throws(() => validateSettings(invalidUrlSettings), /API sağlayıcı adresi geçersiz/i);

  // Exceeding 20 entries should throw
  const tooManySettings = {
    ...validSettings,
    customApiChain: Array.from({ length: 25 }, (_, i) => ({
      id: `api-${i}`,
      name: `P-${i}`,
      endpoint: 'https://api.example.com/v1',
      model: 'test',
      apiKey: 'k',
      enabled: true,
    })),
  };
  assert.throws(() => validateSettings(tooManySettings), /API zinciri geçersiz/i);
});

void test('testCustomApiConnection verifies single API connection', async (t) => {
  const entry = {
    id: 'groq-1',
    name: 'Groq',
    endpoint: 'https://api.groq.com/openai/v1',
    model: 'llama-3.3-70b-versatile',
    apiKey: 'gsk_valid',
    enabled: true,
  };

  // 1. Success case
  t.mock.method(globalThis, 'fetch', async () => {
    return new Response(JSON.stringify({ choices: [] }), { status: 200 });
  });

  const resOk = await testCustomApiConnection(entry);
  assert.equal(resOk.ok, true);

  // 2. Failure case (401)
  t.mock.method(globalThis, 'fetch', async () => {
    return new Response(JSON.stringify({ error: { message: 'Invalid token' } }), { status: 401 });
  });

  const resErr = await testCustomApiConnection(entry);
  assert.equal(resErr.ok, false);
  assert.ok(resErr.message.includes('401'));

  // 3. Missing key
  const resNoKey = await testCustomApiConnection({ ...entry, apiKey: '' });
  assert.equal(resNoKey.ok, false);
});
