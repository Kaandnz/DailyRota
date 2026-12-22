export interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult:
    | ((event: {
        results: { isFinal: boolean; 0: { transcript: string } }[];
        resultIndex: number;
      }) => void)
    | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
export function speechError(code: string) {
  return code === 'not-allowed' || code === 'service-not-allowed'
    ? 'Mikrofon izni verilmedi. Komutunu yazarak devam edebilirsin.'
    : code === 'no-speech'
      ? 'Söylediğini duyamadım. Biraz daha yakından tekrar dene ya da yaz.'
      : 'Ses tanıma bağlantısı kurulamadı. Komutunu yazarak devam edebilirsin.';
}
/** Deliver once, after recognition ends; interim or canceled speech never executes. */
export function recognize(
  recognition: Recognition,
  onTranscript: (text: string) => void,
  onText: (text: string) => void,
  onError: (text: string) => void,
  onEnd: () => void,
) {
  let active = true;
  let failed = false;
  const finals = new Map<number, string>();
  recognition.lang = 'tr-TR';
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.onresult = (e) => {
    if (!active) return;
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      if (e.results[i].isFinal) finals.set(i, e.results[i][0].transcript);
      else interim += e.results[i][0].transcript;
    }
    onTranscript(
      [...finals.values()].join(' ') + (interim ? ' ' + interim : ''),
    );
  };
  recognition.onerror = (e) => {
    if (!active) return;
    failed = true;
    onError(speechError(e.error));
  };
  recognition.onend = () => {
    if (!active) return;
    active = false;
    onEnd();
    const text = [...finals.values()].join(' ').trim();
    if (failed) return;
    // Kimi tarayıcı anlamadığında hata vermeden biter; sessiz kalma.
    if (text) onText(text);
    else onError(speechError('no-speech'));
  };
  recognition.start();
  return {
    stop: () => recognition.stop(),
    cancel: () => {
      active = false;
      recognition.onend = null;
      recognition.onerror = null;
      recognition.onresult = null;
      recognition.abort();
    },
  };
}
export function pcm16Wav(
  samples: Float32Array,
  sampleRate = 16000,
): ArrayBuffer {
  const wav = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(wav);
  const write = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++)
      view.setUint8(offset + i, text.charCodeAt(i));
  };
  write(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  write(8, 'WAVE');
  write(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((n, i) =>
    view.setInt16(
      44 + i * 2,
      Math.max(-1, Math.min(1, n)) * (n < 0 ? 32768 : 32767),
      true,
    ),
  );
  return wav;
}
export async function sendWhisper(
  wav: ArrayBuffer,
  endpoint: string,
  signal: AbortSignal,
): Promise<string> {
  const url = new URL(endpoint);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !local)
    throw new Error('Uzak ses sunucusu HTTPS kullanmalı.');
  if (url.username || url.password)
    throw new Error('Ses sunucusu adresine parola ekleme.');
  const data = new FormData();
  data.append('file', new Blob([wav], { type: 'audio/wav' }), 'command.wav');
  data.append('language', 'tr');
  data.append('response_format', 'json');
  const response = await fetch(url, { method: 'POST', body: data, signal });
  if (!response.ok) throw new Error('Whisper sunucusu sesi işleyemedi.');
  const value = (await response.json()) as { text?: unknown };
  if (typeof value.text !== 'string' || !value.text.trim())
    throw new Error('Ses metne çevrilemedi.');
  if (value.text.length > 3000)
    throw new Error('Komut çok uzun. Daha kısa konuşmayı deneyebilirsin.');
  return value.text.trim();
}
