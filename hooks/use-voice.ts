'use client';
import { useEffect, useRef, useState } from 'react';
import type { Settings } from '@/lib/core/types';
import {
  recognize,
  pcm16Wav,
  sendWhisper,
  type Recognition,
} from '@/lib/voice/speech';
export function useVoice(
  settings: Settings,
  onText: (text: string) => void,
  onError: (text: string) => void,
  sessionKey = '',
) {
  const [listening, setListening] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [transcript, setTranscript] = useState('');
  const lifecycle = useRef({
    generation: 0,
    active: false,
    processing: false,
    stop: () => {},
    cancel: () => {},
  });
  const callbacks = useRef({ onText, onError });
  useEffect(() => {
    callbacks.current = { onText, onError };
  }, [onText, onError]);
  useEffect(() => {
    const current = lifecycle.current;
    queueMicrotask(() => {
      setListening(false);
      setProcessing(false);
      setTranscript('');
    });
    return () => {
      current.generation++;
      current.cancel();
      current.active = false;
      current.processing = false;
    };
  }, [sessionKey]);
  const stop = () => lifecycle.current.stop();
  const start = async () => {
    const current = lifecycle.current;
    if (current.active) {
      stop();
      return;
    }
    if (current.processing) return;
    if (!window.isSecureContext) {
      onError(
        'Mikrofon için HTTPS bağlantısı gerekli. Metinle devam edebilirsin.',
      );
      return;
    }
    const generation = ++current.generation;
    const valid = () => generation === current.generation;
    const fail = (message: string) => {
      if (valid()) callbacks.current.onError(message);
    };
    current.active = true;
    setTranscript('');
    const finish = () => {
      if (valid()) {
        current.active = false;
        setListening(false);
      }
    };
    if (settings.sttProvider === 'whisper') {
      let stream: MediaStream | undefined;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const controller = new AbortController();
      const cancelRequest = () => {
        controller.abort();
        stream?.getTracks().forEach((t) => t.stop());
        if (timer) clearTimeout(timer);
      };
      current.cancel = cancelRequest;
      current.stop = () => {
        current.generation++;
        cancelRequest();
        current.active = false;
        setListening(false);
      };
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (!valid()) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const media = new MediaRecorder(stream);
        const chunks: BlobPart[] = [];
        media.ondataavailable = (e) => chunks.push(e.data);
        current.stop = () => {
          if (media.state === 'recording') media.stop();
        };
        const cancelStream = current.cancel;
        current.cancel = () => {
          media.onstop = null;
          if (media.state === 'recording') media.stop();
          cancelStream();
        };
        media.onerror = () => {
          current.cancel();
          finish();
          fail('Ses kaydı durdu. Tekrar deneyebilirsin.');
        };
        media.onstop = async () => {
          stream?.getTracks().forEach((t) => t.stop());
          if (timer) clearTimeout(timer);
          finish();
          if (!valid()) return;
          current.processing = true;
          setProcessing(true);
          try {
            const bytes = await new Blob(chunks, {
              type: media.mimeType,
            }).arrayBuffer();
            const ac = new AudioContext();
            let decoded: AudioBuffer;
            try {
              decoded = await ac.decodeAudioData(bytes);
            } finally {
              await ac.close();
            }
            if (!valid()) return;
            if (decoded.duration <= 0 || decoded.duration > 65)
              throw new Error('Ses kaydı en fazla 60 saniye olabilir.');
            const offline = new OfflineAudioContext(
              1,
              Math.ceil(decoded.duration * 16000),
              16000,
            );
            const source = offline.createBufferSource();
            source.buffer = decoded;
            source.connect(offline.destination);
            source.start();
            const rendered = await offline.startRendering();
            if (!valid()) return;
            const text = await sendWhisper(
              pcm16Wav(rendered.getChannelData(0)),
              settings.sttEndpoint,
              AbortSignal.any([controller.signal, AbortSignal.timeout(60000)]),
            );
            if (valid()) {
              setTranscript(text);
              callbacks.current.onText(text);
            }
          } catch (e) {
            if (!controller.signal.aborted)
              fail(e instanceof Error ? e.message : 'Ses işlenemedi.');
          } finally {
            if (valid()) {
              current.processing = false;
              setProcessing(false);
            }
          }
        };
        media.start();
        setListening(true);
        timer = setTimeout(() => current.stop(), 60000);
      } catch {
        cancelRequest();
        finish();
        fail('Mikrofon açılamadı. Tarayıcı izinlerini kontrol et.');
      }
      return;
    }
    const browser = window as unknown as {
      SpeechRecognition?: new () => Recognition;
      webkitSpeechRecognition?: new () => Recognition;
    };
    const Constructor =
      browser.SpeechRecognition || browser.webkitSpeechRecognition;
    if (!Constructor) {
      finish();
      fail(
        'Bu tarayıcı Türkçe ses tanımayı desteklemiyor. Komutunu yazabilir veya Profil’den yerel Whisper seçebilirsin.',
      );
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const recognition = recognize(
        new Constructor(),
        (text) => {
          if (valid()) setTranscript(text);
        },
        (text) => {
          if (valid()) callbacks.current.onText(text);
        },
        fail,
        () => {
          if (timer) clearTimeout(timer);
          finish();
        },
      );
      current.stop = recognition.stop;
      current.cancel = () => {
        if (timer) clearTimeout(timer);
        recognition.cancel();
      };
      setListening(true);
      timer = setTimeout(recognition.stop, 60000);
    } catch {
      finish();
      fail('Mikrofon başlatılamadı.');
    }
  };
  const cancel = () => {
    const current = lifecycle.current;
    current.generation++;
    current.cancel();
    current.active = false;
    current.processing = false;
    setListening(false);
    setProcessing(false);
    setTranscript('');
  };
  return { listening, processing, transcript, start, stop, cancel };
}
