import type { CustomApiEntry } from '../core/types';

const STORAGE_KEY = 'rota_local_api_keys';

/**
 * Safely reads environment variables in browser / Vite / Node environments.
 */
export function getEnv(name: string): string {
  try {
    if (typeof process !== 'undefined' && process?.env && process.env[name]) {
      return String(process.env[name]);
    }
  } catch {
    // process.env error
  }
  try {
    // @ts-expect-error Vite env access
    if (typeof import.meta !== 'undefined' && import.meta?.env?.[name]) {
      // @ts-expect-error Vite env access
      return String(import.meta.env[name]);
    }
  } catch {
    // import.meta error
  }
  return '';
}

/**
 * Determines the relevant .env variable name for a provider entry.
 */
export function getEnvVarNameForEntry(entry: {
  id?: string;
  name?: string;
  endpoint?: string;
}): string {
  const id = (entry.id || '').toLowerCase();
  const name = (entry.name || '').toLowerCase();
  const ep = (entry.endpoint || '').toLowerCase();

  if (
    id.includes('gemini') ||
    name.includes('gemini') ||
    ep.includes('generativelanguage.googleapis.com') ||
    ep.includes('googleapis.com')
  ) {
    return 'NEXT_PUBLIC_GEMINI_API_KEY';
  }
  if (
    id.includes('openrouter') ||
    name.includes('openrouter') ||
    ep.includes('openrouter.ai')
  ) {
    return 'NEXT_PUBLIC_OPENROUTER_API_KEY';
  }
  if (id.includes('groq') || name.includes('groq') || ep.includes('groq.com')) {
    return 'NEXT_PUBLIC_GROQ_API_KEY';
  }
  if (
    id.includes('xai') ||
    id.includes('grok') ||
    name.includes('xai') ||
    name.includes('grok') ||
    ep.includes('api.x.ai') ||
    ep.includes('x.ai')
  ) {
    return 'NEXT_PUBLIC_XAI_API_KEY';
  }
  if (
    id.includes('deepseek') ||
    name.includes('deepseek') ||
    ep.includes('deepseek.com')
  ) {
    return 'NEXT_PUBLIC_DEEPSEEK_API_KEY';
  }
  if (
    id.includes('openai') ||
    name.includes('openai') ||
    ep.includes('openai.com')
  ) {
    return 'NEXT_PUBLIC_OPENAI_API_KEY';
  }
  return 'NEXT_PUBLIC_AI_API_KEY';
}

/**
 * Resolves the effective API key for a provider:
 * 1. .env (NEXT_PUBLIC_... or without prefix)
 * 2. Generic fallback (.env NEXT_PUBLIC_AI_API_KEY)
 * 3. Local storage (backward compatibility)
 * 4. entry.apiKey (fallback)
 */
export function getEffectiveApiKey(entry: {
  id?: string;
  name?: string;
  endpoint?: string;
  apiKey?: string;
}): string {
  const envVar = getEnvVarNameForEntry(entry);
  const val = getEnv(envVar) || getEnv(envVar.replace(/^NEXT_PUBLIC_/, ''));
  if (val && val.trim()) {
    return val.trim();
  }

  const generic = getEnv('NEXT_PUBLIC_AI_API_KEY') || getEnv('AI_API_KEY');
  if (generic && generic.trim()) {
    return generic.trim();
  }

  if (entry.id) {
    const localKeys = getLocalApiKeys();
    if (localKeys[entry.id]?.trim()) {
      return localKeys[entry.id].trim();
    }
  }

  if (entry.apiKey?.trim()) {
    return entry.apiKey.trim();
  }

  return '';
}

/**
 * Returns a masked version of an API key for safe display (e.g. AIza••••1234).
 */
export function maskApiKey(key: string): string {
  if (!key) return '';
  const trimmed = key.trim();
  if (trimmed.length <= 8) return '••••••••';
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

/**
 * Reads API keys from browser localStorage.
 */
export function getLocalApiKeys(): Record<string, string> {
  if (typeof window === 'undefined' || !window.localStorage) {
    return {};
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

/**
 * Saves or removes an API key in localStorage.
 */
export function setLocalApiKey(id: string, key: string): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const keys = getLocalApiKeys();
    if (key && key.trim()) {
      keys[id] = key.trim();
    } else {
      delete keys[id];
    }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(keys));
  } catch {
    // quota or disabled
  }
}

/**
 * Removes an API key from localStorage.
 */
export function removeLocalApiKey(id: string): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const keys = getLocalApiKeys();
    delete keys[id];
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(keys));
  } catch {
    // quota or disabled
  }
}

/**
 * Populates API keys from .env into an in-memory chain copy.
 */
export function populateLocalKeys(chain: CustomApiEntry[]): CustomApiEntry[] {
  return chain.map((entry) => ({
    ...entry,
    apiKey: getEffectiveApiKey(entry),
  }));
}

/**
 * Strips all API keys from chain before saving to DB/Firestore.
 */
export function sanitizeChainForStorage(
  chain: CustomApiEntry[],
): CustomApiEntry[] {
  return chain.map((entry) => ({
    ...entry,
    apiKey: '',
  }));
}
