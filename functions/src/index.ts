import * as admin from 'firebase-admin';
import { onRequest } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import { authenticateRequest } from './auth-guard';
import { runLlmFallbackChain, type LlmRequestPayload } from './llm-runner';

if (!admin.apps.length) {
  admin.initializeApp();
}

// Google Cloud Secret Manager anahtarları
const groqApiKey = defineSecret('GROQ_API_KEY');
const openaiApiKey = defineSecret('OPENAI_API_KEY');
const deepseekApiKey = defineSecret('DEEPSEEK_API_KEY');
const xaiApiKey = defineSecret('XAI_API_KEY');
const openrouterApiKey = defineSecret('OPENROUTER_API_KEY');
const geminiApiKey = defineSecret('GEMINI_API_KEY');

// Kişi başı dakikada en fazla 20 istek; sayaç sunucu örneği başınadır.
const recent = new Map<string, number[]>();
function tooMany(uid: string, now = Date.now()) {
  const list = (recent.get(uid) || []).filter((at) => now - at < 60000);
  list.push(now);
  recent.set(uid, list);
  if (recent.size > 5000) recent.clear();
  return list.length > 20;
}

export const assistantChat = onRequest(
  {
    region: 'europe-west1',
    secrets: [
      groqApiKey,
      openaiApiKey,
      deepseekApiKey,
      xaiApiKey,
      openrouterApiKey,
      geminiApiKey,
    ],
    maxInstances: 10,
  },
  async (req, res) => {
    if (req.method === 'OPTIONS') {
      res.status(204).send('');
      return;
    }

    if (req.method !== 'POST') {
      res.status(405).json({ error: 'Sadece POST istekleri kabul edilir.' });
      return;
    }

    // 1. Kullanıcı Kimlik Doğrulaması (Firebase Auth ID Token)
    const user = await authenticateRequest(req, res);
    if (!user) {
      return; // auth-guard zaten 401 cevabını verdi
    }

    if (tooMany(user.uid)) {
      res.status(429).json({ error: 'Çok hızlı gidiyorsun, bir dakika sonra tekrar dene.' });
      return;
    }

    // 2. Girdi Doğrulama
    const { text, systemPrompt, preferredChain } = req.body as Partial<LlmRequestPayload>;

    if (typeof text !== 'string' || text.trim().length === 0) {
      res.status(400).json({ error: 'Metin (text) alanı zorunludur.' });
      return;
    }

    if (text.length > 5000) {
      res.status(400).json({ error: 'Metin çok uzun (en fazla 5.000 karakter).' });
      return;
    }

    if (typeof systemPrompt !== 'string' || systemPrompt.trim().length === 0) {
      res.status(400).json({ error: 'Sistem istemi (systemPrompt) zorunludur.' });
      return;
    }

    if (systemPrompt.length > 60000) {
      res.status(413).json({ error: 'Kayıtların bu istek için çok büyük. Yerleşik motoru kullan.' });
      return;
    }

    // 3. Secret Manager Değerlerini Topla
    const secretValues: Record<string, string | undefined> = {
      GROQ_API_KEY: groqApiKey.value() || process.env.GROQ_API_KEY,
      OPENAI_API_KEY: openaiApiKey.value() || process.env.OPENAI_API_KEY,
      DEEPSEEK_API_KEY: deepseekApiKey.value() || process.env.DEEPSEEK_API_KEY,
      XAI_API_KEY: xaiApiKey.value() || process.env.XAI_API_KEY,
      OPENROUTER_API_KEY: openrouterApiKey.value() || process.env.OPENROUTER_API_KEY,
      GEMINI_API_KEY: geminiApiKey.value() || process.env.GEMINI_API_KEY,
    };

    // 4. Sunucu Taraflı LLM Fallback Zincirini Çalıştır
    try {
      const plan = await runLlmFallbackChain(
        {
          text: text.trim(),
          systemPrompt,
          preferredChain,
        },
        secretValues,
      );

      res.status(200).json({
        success: true,
        plan,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[assistantChat Error] User: ${user.uid}:`, msg);
      res.status(502).json({
        error: msg,
      });
    }
  },
);
