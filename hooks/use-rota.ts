'use client';
import {
  useState,
  useRef,
  useCallback,
  useEffect,
  useLayoutEffect,
} from 'react';
import {
  emptyState,
  type State,
  type Operation,
  type Context,
  type Plan,
} from '@/lib/core/types';
import { needsConfirmation } from '@/lib/core/engine';
import { applyOperations, undo, needsConfirmation } from '@/lib/core/engine';
import { demoState } from '@/lib/core/demo';
import { validateImport } from '@/lib/core/validation';
import { parseCommand } from '@/lib/assistant/parser';
import { normalize } from '@/lib/core/date';
import { OllamaProvider } from '@/lib/assistant/providers';
import { toast } from '@/components/ui/toast';

const STORAGE_KEY = 'dailyrota_local_state';

function readStoredState(): State {
  if (typeof window === 'undefined') return emptyState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return demoState();
}

function writeStoredState(state: State) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {}
}

export interface Pending {
  title: string;
  operations?: Operation[];
  payload?: Record<string, unknown>;
  version: number;
  source: 'manual' | 'assistant';
}
export function useRota() {
  const [state, setState] = useState<State>(emptyState);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [auth, setAuth] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [reply, setReply] = useState('');
  const [user, setUser] = useState({ name: '', email: '' });
  const [context, setContext] = useState<Context>({});
  const [lastCommand, setLastCommand] = useState('');
  const gate = useRef(false);
  const stateRef = useRef(state);
  useLayoutEffect(() => {
    stateRef.current = state;
  }, [state]);
  const refresh = useCallback(async () => {
    try {
      const r = await fetch('/api/state');
      const ct = r.headers.get('content-type') || '';
      if (!ct.includes('application/json')) throw new Error('NO_API');
      const data = (await r.json()) as {
        state: State;
        user: { name: string; email: string };
        error?: string;
        plan: Plan;
        version: number;
      };
      if (!r.ok) {
        setAuth(r.status === 401);
        throw new Error(data.error || 'Veriler alınamadı.');
      }
      setState(data.state);
      setUser(data.user);
      setError('');
      setAuth(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Bağlantı kurulamadı.');
      writeStoredState(data.state);
    } catch {
      const local = readStoredState();
      setState(local);
      setUser({ name: 'Misafir Kullanıcı', email: '' });
      setError('');
      setAuth(false);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    queueMicrotask(() => void refresh());
    const handle = () => void refresh();
    window.addEventListener('online', handle);
    return () => window.removeEventListener('online', handle);
  }, [refresh]);
  const run = useCallback(
    async (
      payload: Record<string, unknown>,
      version = stateRef.current.version,
    ) => {
      if (gate.current) return false;
      gate.current = true;
      setBusy(true);
      try {
        const r = await fetch('/api/action', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...payload, version }),
        });
        const data = (await r.json()) as {
          state: State;
          user: { name: string; email: string };
          error?: string;
          plan: Plan;
          version: number;
        };
        if (!r.ok) {
          if (r.status === 409) await refresh();
          throw new Error(data.error || 'İşlem kaydedilemedi.');
        let appliedState: State | null = null;
        try {
          const r = await fetch('/api/action', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...payload, version }),
          });
          const ct = r.headers.get('content-type') || '';
          if (ct.includes('application/json')) {
            const data = (await r.json()) as {
              state: State;
              user: { name: string; email: string };
              error?: string;
              plan: Plan;
              version: number;
            };
            if (!r.ok) {
              if (r.status === 409) await refresh();
              throw new Error(data.error || 'İşlem kaydedilemedi.');
            }
            appliedState = data.state;
          }
        } catch (netErr) {
          if (
            netErr instanceof Error &&
            !netErr.message.includes('fetch') &&
            netErr.message !== 'NO_API' &&
            !netErr.message.includes('JSON')
          ) {
            throw netErr;
          }
        }
        setState(data.state);

        if (!appliedState) {
          const current = stateRef.current;
          if (payload.type === 'undo') {
            appliedState = undo(current);
          } else if (payload.type === 'demo') {
            appliedState = demoState();
            appliedState.version = current.version + 1;
          } else if (payload.type === 'import') {
            const imported = (payload as { state: State }).state;
            validateImport(imported);
            appliedState = {
              ...emptyState(),
              items: imported.items,
              settings: imported.settings,
              version: current.version + 1,
              demo: false,
            };
          } else if (payload.type === 'reset') {
            appliedState = { ...emptyState(), version: current.version + 1 };
          } else {
            const ops = (payload.operations as Operation[]) || [];
            appliedState = applyOperations(
              current,
              ops,
              payload.source === 'assistant' ? 'assistant' : 'manual',
              typeof payload.summary === 'string'
                ? payload.summary
                : 'Kayıt güncellendi',
            );
          }
        }

        setState(appliedState);
        writeStoredState(appliedState);
        setError('');
        setPending(null);
        const newest = data.state.history?.find(
        const newest = appliedState.history?.find(
          (h: { undone?: boolean }) => !h.undone,
        );
        if (newest?.patches?.length) {
          const item = data.state.items.find(
          const item = appliedState.items.find(
            (i: { id: string }) => i.id === newest.patches[0].id,
          );
          if (item)
            setContext((c) => ({
              ...c,
              lastId: item.id,
              ...(['stock', 'shopping'].includes(item.kind)
                ? { lastProduct: item.title }
                : {}),
            }));
        }
        toast.add({
          title:
            payload.type === 'undo' ? 'Son işlem geri alındı.' : 'Kaydedildi.',
          type: 'success',
        });
        return true;
      } catch (e) {
        toast.add({
          title: e instanceof Error ? e.message : 'İşlem kaydedilemedi.',
          type: 'error',
        });
        return false;
      } finally {
        gate.current = false;
        setBusy(false);
      }
    },
    [refresh],
  );
  const act = useCallback(
    async (
      operations: Operation[],
      summary = 'Kayıt güncellendi',
      source: 'manual' | 'assistant' = 'manual',
      forcePreview = false,
    ) => {
      if (!operations.length) return true;
      if (needsConfirmation(operations) || forcePreview) {
        setPending({
          title: summary,
          operations,
          version: stateRef.current.version,
          source,
        });
        return false;
      }
      return run({ operations, summary, source });
    },
    [run],
  );
  const confirm = useCallback(async () => {
    if (!pending) return;
    const ok = await run(
      {
        ...pending.payload,
        operations: pending.operations,
        summary: pending.title,
        source: pending.source,
        confirmed: true,
      },
      pending.version,
    );
    if (ok && pending.source === 'assistant')
      setReply('İşlem tamamlandı. ' + pending.title);
  }, [pending, run]);
  const say = useCallback((text: string) => {
    if (!stateRef.current.settings.voiceReply || !('speechSynthesis' in window))
      return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'tr-TR';
    u.rate = 1;
    window.speechSynthesis.speak(u);
  }, []);
  const ask = useCallback(
    async (text: string) => {
      if (!text.trim() || gate.current) return;
      const normalized = normalize(text.trim()).replace(/[.!?]/g, '');
      setLastCommand(text);
      if (
        ['tamam', 'onayla', 'onayliyorum', 'evet'].includes(normalized) &&
        pending
      ) {
        await confirm();
        return;
      }
      if (['iptal', 'vazgec', 'hayir'].includes(normalized) && pending) {
        setPending(null);
        setReply('İşlem iptal edildi.');
        return;
      }
      if (['geri al', 'son islemi geri al'].includes(normalized)) {
        const ok = await run({ type: 'undo' });
        if (ok) {
          setReply('Son işlem geri alındı.');
          say('Son işlem geri alındı.');
        }
        return;
      }
      if (pending) {
        setReply('Önce bekleyen işlemi onayla veya iptal et.');
        return;
      }
      gate.current = true;
      setBusy(true);
      try {
        let plan: Plan;
        let model = false;
        if (stateRef.current.settings.aiProvider === 'ollama') {
          model = true;
          plan = await new OllamaProvider().interpret(
            text,
            stateRef.current,
            context,
          );
        } else {
          const r = await fetch('/api/assistant', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text, context }),
          });
          const data = (await r.json()) as {
            state: State;
            user: { name: string; email: string };
            error?: string;
            plan: Plan;
            version: number;
          };
          if (!r.ok) throw new Error(data.error || 'Asistan yanıt veremedi.');
          if (data.version !== stateRef.current.version) {
            await refresh();
            throw new Error('Veriler yenilendi. Komutunu tekrar gönder.');
          try {
            const r = await fetch('/api/assistant', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ text, context }),
            });
            const ct = r.headers.get('content-type') || '';
            if (!ct.includes('application/json')) throw new Error('NO_API');
            const data = (await r.json()) as {
              state: State;
              user: { name: string; email: string };
              error?: string;
              plan: Plan;
              version: number;
            };
            if (!r.ok) throw new Error(data.error || 'Asistan yanıt veremedi.');
            if (data.version !== stateRef.current.version) {
              await refresh();
              throw new Error('Veriler yenilendi. Komutunu tekrar gönder.');
            }
            plan = data.plan;
          } catch {
            plan = parseCommand(text, stateRef.current, context);
          }
          plan = data.plan;
        }
        setContext(plan.context);
        setReply(plan.reply);
        gate.current = false;
        setBusy(false);
        if (plan.operations.length) {
          const ok = await act(plan.operations, plan.reply, 'assistant', model);
          if (ok) {
            setReply(
              'Kaydedildi. ' +
                plan.reply
                  .replace(/kaydedilecek/g, 'kaydedildi')
                  .replace(/eklenecek/g, 'eklendi')
                  .replace(/tamamlanacak/g, 'tamamlandı'),
            );
            say('İşlem tamamlandı.');
          } else say(plan.reply);
        } else say(plan.reply);
      } catch (e) {
        setReply(e instanceof Error ? e.message : 'Asistana bağlanılamadı.');
      } finally {
        gate.current = false;
        setBusy(false);
      }
    },
    [act, context, pending, confirm, run, refresh, say],
  );
  return {
    state,
    loading,
    error,
    auth,
    busy,
    pending,
    setPending,
    reply,
    setReply,
    user,
    refresh,
    act,
    run,
    confirm,
    ask,
    lastCommand,
  };
}
export type Rota = ReturnType<typeof useRota>;
