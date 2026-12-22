import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  recognize,
  pcm16Wav,
  sendWhisper,
  type Recognition,
} from '../lib/voice/speech';
import { OllamaProvider } from '../lib/assistant/providers';
import { emptyState } from '../lib/core/types';
function fake(): Recognition {
  return {
    lang: '',
    continuous: true,
    interimResults: false,
    onresult: null,
    onend: null,
    onerror: null,
    start() {},
    stop() {
      this.onend?.();
    },
    abort() {
      this.onend?.();
    },
  };
}
void test('Turkish recognition executes final speech once, never interim text', () => {
  const r = fake();
  const commands: string[] = [];
  const transcripts: string[] = [];
  recognize(
    r,
    (t) => transcripts.push(t),
    (t) => commands.push(t),
    () => {},
    () => {},
  );
  assert.equal(r.lang, 'tr-TR');
  assert.equal(r.continuous, false);
  r.onresult?.({
    resultIndex: 0,
    results: [{ isFinal: false, 0: { transcript: 'Süt' } }],
  });
  assert.equal(commands.length, 0);
  r.onresult?.({
    resultIndex: 0,
    results: [{ isFinal: true, 0: { transcript: 'Süt almam lazım' } }],
  });
  r.onresult?.({
    resultIndex: 0,
    results: [{ isFinal: true, 0: { transcript: 'Süt almam lazım' } }],
  });
  r.onend?.();
  r.onend?.();
  assert.deepEqual(commands, ['Süt almam lazım']);
  assert.ok(transcripts.length);
});
void test('permission failures and cancellation never execute captured commands', () => {
  for (const failure of ['permission', 'cancel']) {
    const r = fake();
    let executed = false;
    let error = '';
    const controller = recognize(
      r,
      () => {},
      () => {
        executed = true;
      },
      (message) => {
        error = message;
      },
      () => {},
    );
    r.onresult?.({
      resultIndex: 0,
      results: [{ isFinal: true, 0: { transcript: '500 TL gider' } }],
    });
    if (failure === 'permission') {
      r.onerror?.({ error: 'not-allowed' });
      assert.match(error, /izni/);
    } else controller.cancel();
    r.onend?.();
    assert.equal(executed, false);
  }
});
void test('Whisper PCM is mono 16kHz signed little endian WAV with clipping', () => {
  const data = pcm16Wav(new Float32Array([-2, -0.5, 0, 0.5, 2]));
  const view = new DataView(data);
  assert.equal(new TextDecoder().decode(data.slice(0, 4)), 'RIFF');
  assert.equal(view.getUint32(24, true), 16000);
  assert.equal(view.getUint16(22, true), 1);
  assert.equal(view.getUint32(40, true), 10);
  assert.equal(view.getInt16(44, true), -32768);
  assert.equal(view.getInt16(52, true), 32767);
});
void test('Whisper sends Turkish WAV and returns trimmed transcript', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    async (_url: RequestInfo | URL, options?: RequestInit) => {
      const form = options!.body as FormData;
      assert.equal(form.get('language'), 'tr');
      assert.equal(form.get('response_format'), 'json');
      assert.equal((form.get('file') as Blob).type, 'audio/wav');
      return new Response(JSON.stringify({ text: '  Süt ekle  ' }));
    },
  );
  assert.equal(
    await sendWhisper(
      pcm16Wav(new Float32Array([0])),
      'http://localhost:8080/inference',
      new AbortController().signal,
    ),
    'Süt ekle',
  );
});
void test('Whisper rejects insecure remote endpoints and invalid responses', async (t) => {
  await assert.rejects(
    sendWhisper(
      new ArrayBuffer(44),
      'http://example.com/inference',
      new AbortController().signal,
    ),
    /HTTPS/,
  );
  t.mock.method(
    globalThis,
    'fetch',
    async () => new Response(JSON.stringify({ text: 42 })),
  );
  await assert.rejects(
    sendWhisper(
      new ArrayBuffer(44),
      'https://example.com/inference',
      new AbortController().signal,
    ),
    /metne/,
  );
});
void test('Ollama proposes validated operations, preserves original state and removes invalid context', async (t) => {
  const s = emptyState();
  t.mock.method(
    globalThis,
    'fetch',
    async (_url: RequestInfo | URL, options?: RequestInit) => {
      const body = JSON.parse(options!.body as string);
      assert.equal(body.stream, false);
      assert.equal(body.format, 'json');
      return new Response(
        JSON.stringify({
          message: {
            content: JSON.stringify({
              reply: 'Süt eklenecek',
              operations: [
                { type: 'create', item: { kind: 'shopping', title: 'Süt' } },
              ],
              context: { lastId: 123, lastProduct: 'Süt' },
            }),
          },
        }),
      );
    },
  );
  const p = await new OllamaProvider().interpret('Süt ekle', s, {});
  assert.equal(p.operations.length, 1);
  assert.equal(p.context.lastId, undefined);
  assert.equal(s.items.length, 0);
});
void test('Ollama cannot pass negative amounts or arbitrary operations to confirmation', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response(
        JSON.stringify({
          message: {
            content: JSON.stringify({
              reply: 'Hatalı öneri',
              operations: [
                {
                  type: 'create',
                  item: { kind: 'expense', title: 'X', amount: -35000 },
                },
              ],
            }),
          },
        }),
      ),
  );
  await assert.rejects(
    new OllamaProvider().interpret('Gider ekle', emptyState(), {}),
  );
});
void test('a silent end tells the user instead of closing quietly', () => {
  const said: string[] = [];
  const recognition: Recognition = {
    lang: '',
    continuous: false,
    interimResults: false,
    onresult: null,
    onerror: null,
    onend: null,
    start: () => {},
    stop: () => {},
    abort: () => {},
  };
  recognize(
    recognition,
    () => {},
    () => said.push('komut'),
    (message) => said.push(message),
    () => said.push('bitti'),
  );
  recognition.onend?.();
  assert.equal(said[0], 'bitti');
  assert.match(said[1], /duyamadım/);
  assert.equal(said.length, 2);
});
