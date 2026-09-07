'use client';
import { useEffect, useRef, useState } from 'react';
import type { Settings } from '@/lib/core/types';
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult:
    | ((e: {
        results: { isFinal: boolean; 0: { transcript: string } }[];
        resultIndex: number;
      }) => void)
    | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
export function useVoice(
  settings: Settings,
  onText: (text: string) => void,
  onError: (text: string) => void,
) {
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const recognizer = useRef<Recognition | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useRef(true);
  const input = useRef(onText);
  useEffect(() => {
    input.current = onText;
  }, [onText]);
  const errors = useRef(onError);
  useEffect(() => {
    errors.current = onError;
  }, [onError]);
  const stop = () => {
    recognizer.current?.stop();
    if (recorder.current?.state === 'recording') recorder.current.stop();
  };
  const start = async () => {
    if (listening) {
      stop();
      return;
    }
    if (!window.isSecureContext) {
      onError(
        'Mikrofon için güvenli HTTPS bağlantısı gerekli. Metinle devam edebilirsin.',
      );
      return;
    }
    setTranscript('');
    if (settings.sttProvider === 'whisper') {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
        });
        const media = new MediaRecorder(stream);
        recorder.current = media;
        const chunks: BlobPart[] = [];
        media.ondataavailable = (e) => chunks.push(e.data);
        media.onstop = async () => {
          stream.getTracks().forEach((t) => t.stop());
          if (timer.current) clearTimeout(timer.current);
          setListening(false);
          if (!mounted.current) return;
          try {
            const bytes = await new Blob(chunks, {
              type: media.mimeType,
            }).arrayBuffer();
            const AudioContextConstructor = window.AudioContext;
            const ac = new AudioContextConstructor();
            let decoded: AudioBuffer;
            try {
              decoded = await ac.decodeAudioData(bytes);
            } finally {
              await ac.close();
            }
            const length = Math.ceil(decoded.duration * 16000);
            const offline = new OfflineAudioContext(1, length, 16000);
            const source = offline.createBufferSource();
            source.buffer = decoded;
            source.connect(offline.destination);
            source.start();
            const rendered = await offline.startRendering();
            const samples = rendered.getChannelData(0);
            const wav = new ArrayBuffer(44 + samples.length * 2);
            const view = new DataView(wav);
            const write = (o: number, s: string) => {
              for (let i = 0; i < s.length; i++)
                view.setUint8(o + i, s.charCodeAt(i));
            };
            write(0, 'RIFF');
            view.setUint32(4, 36 + samples.length * 2, true);
            write(8, 'WAVE');
            write(12, 'fmt ');
            view.setUint32(16, 16, true);
            view.setUint16(20, 1, true);
            view.setUint16(22, 1, true);
            view.setUint32(24, 16000, true);
            view.setUint32(28, 32000, true);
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
            const data = new FormData();
            data.append(
              'file',
              new Blob([wav], { type: 'audio/wav' }),
              'command.wav',
            );
            data.append('language', 'tr');
            data.append('response_format', 'json');
            const r = await fetch(settings.sttEndpoint, {
              method: 'POST',
              body: data,
              signal: AbortSignal.timeout(60000),
            });
            if (!r.ok) throw new Error('Whisper sunucusu sesi işleyemedi.');
            const result = (await r.json()) as { text?: string };
            if (!result.text) throw new Error('Ses metne çevrilemedi.');
            input.current(result.text);
          } catch (e) {
            errors.current(e instanceof Error ? e.message : 'Ses işlenemedi.');
          }
        };
        media.start();
        setListening(true);
        timer.current = setTimeout(
          () => media.state === 'recording' && media.stop(),
          60000,
        );
      } catch {
        onError('Mikrofon açılamadı. Tarayıcı izinlerini kontrol et.');
      }
      return;
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => Recognition;
      webkitSpeechRecognition?: new () => Recognition;
    };
    const Constructor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Constructor) {
      onError(
        'Bu tarayıcı Türkçe ses tanımayı desteklemiyor. Komutunu yazabilir veya Profil’den yerel Whisper seçebilirsin.',
      );
      return;
    }
    const r = new Constructor();
    recognizer.current = r;
    r.lang = 'tr-TR';
    r.continuous = false;
    r.interimResults = true;
    r.onresult = (e) => {
      let final = '';
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) final += e.results[i][0].transcript;
        else interim += e.results[i][0].transcript;
      }
      setTranscript(final || interim);
      if (final) input.current(final);
    };
    r.onerror = (e) => {
      onError(
        e.error === 'not-allowed'
          ? 'Mikrofon izni verilmedi. Komutunu yazarak devam edebilirsin.'
          : e.error === 'no-speech'
            ? 'Ses duyamadım. Tekrar deneyebilirsin.'
            : 'Ses tanıma bağlantısı kurulamadı. Komutunu yazarak devam edebilirsin.',
      );
      setListening(false);
    };
    r.onend = () => {
      setListening(false);
      if (timer.current) clearTimeout(timer.current);
    };
    try {
      r.start();
      setListening(true);
      timer.current = setTimeout(() => r.stop(), 60000);
    } catch {
      onError('Mikrofon başlatılamadı.');
    }
  };
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      recognizer.current?.abort();
      if (recorder.current) {
        recorder.current.onstop = null;
        recorder.current.stream.getTracks().forEach((t) => t.stop());
      }
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);
  return { listening, transcript, start, stop };
}
