import { test } from 'node:test';
import assert from 'node:assert/strict';
import { type State, emptyState } from '../lib/core/types';
import { CloudProxyAssistantProvider } from '../lib/assistant/providers';

function makeState(overrides: Partial<State> = {}): State {
  return {
    ...emptyState(),
    ...overrides,
    settings: {
      ...emptyState().settings,
      aiProvider: 'cloud_proxy',
      ...overrides.settings,
    },
  };
}

void test('CloudProxyAssistantProvider throws error when user is not authenticated', async () => {
  const provider = new CloudProxyAssistantProvider();
  const state = makeState();

  await assert.rejects(
    provider.interpret('Banka hesabım 5000 TL', state, {}),
    /oturum açın/i,
  );
});

void test('CloudProxyAssistantProvider successfully parses plan when server returns 200', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  // Mock global fetch to simulate /api/assistant/chat response
  globalThis.fetch = async (url, init) => {
    const urlStr =
      typeof url === 'string'
        ? url
        : url instanceof URL
          ? url.href
          : url.url;
    if (urlStr.includes('/api/assistant/chat')) {
      return new Response(
        JSON.stringify({
          success: true,
          plan: {
            reply: '100 TL market harcaması kaydedildi.',
            operations: [
              {
                type: 'create',
                item: {
                  kind: 'expense',
                  title: 'Market',
                  amount: 10000,
                  category: 'Market',
                },
              },
            ],
            context: {},
            recognized: true,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    return originalFetch(url, init);
  };

  // Mock currentUser with getIdToken
  const { auth } = await import('../lib/storage/firebase');
  const mockUser = {
    getIdToken: async () => 'mock-id-token-12345',
  };
  Object.defineProperty(auth, 'currentUser', {
    value: mockUser,
    configurable: true,
  });

  const provider = new CloudProxyAssistantProvider();
  const state = makeState();
  const plan = await provider.interpret('100 TL market harcaması', state, {});

  assert.equal(plan.reply, '100 TL market harcaması kaydedildi.');
  assert.equal(plan.operations.length, 1);
  assert.equal(plan.recognized, true);
});

void test('CloudProxyAssistantProvider handles server 502 error properly', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  globalThis.fetch = async () => {
    return new Response(
      JSON.stringify({
        error: 'Tüm sunucu tarafı AI sağlayıcıları başarısız oldu.',
      }),
      { status: 502, headers: { 'Content-Type': 'application/json' } },
    );
  };

  const { auth } = await import('../lib/storage/firebase');
  Object.defineProperty(auth, 'currentUser', {
    value: { getIdToken: async () => 'mock-id-token' },
    configurable: true,
  });

  const provider = new CloudProxyAssistantProvider();
  const state = makeState();

  await assert.rejects(
    provider.interpret('Test', state, {}),
    /Tüm sunucu tarafı AI sağlayıcıları başarısız oldu/i,
  );
});

void test('sunucuya anahtar adresi değil, tanınan sağlayıcı adı gider', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
  let sent: { preferredChain?: unknown } = {};
  // eslint-disable-next-line typescript/require-await
  globalThis.fetch = async (_url, init) => {
    sent = JSON.parse(String(init?.body as string)) as typeof sent;
    return new Response('', { status: 404 });
  };
  const { auth } = await import('../lib/storage/firebase');
  Object.defineProperty(auth, 'currentUser', {
    value: { getIdToken: () => Promise.resolve('jeton') },
    configurable: true,
  });
  const entry = (id: string, endpoint: string) => ({
    id,
    name: id,
    endpoint,
    model: 'm',
    apiKey: '',
    enabled: true,
  });
  await assert.rejects(
    new CloudProxyAssistantProvider().interpret(
      'Test',
      makeState({
        settings: {
          ...emptyState().settings,
          customApiChain: [
            entry('api-1', 'https://api.groq.com/openai/v1'),
            entry('api-2', 'https://kotu.example/groq.com'),
            entry('api-3', 'https://generativelanguage.googleapis.com/v1beta'),
          ],
        },
      }),
      {},
    ),
    /henüz kurulmamış/,
  );
  assert.deepEqual(sent.preferredChain, [
    { provider: 'groq', model: 'm' },
    { provider: 'gemini', model: 'm' },
  ]);
});
