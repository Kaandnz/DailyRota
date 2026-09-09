'use client';
import { useState, useEffect, useRef, useCallback } from 'react';
import {
  emptyState,
  type State,
  type Operation,
  type Plan,
  type Context,
  type DraftDetails,
} from '@/lib/core/types';
import { needsConfirmation } from '@/lib/core/engine';
import { ActionError, type ActionRequest } from '@/lib/core/actions';
import { parseCommand } from '@/lib/assistant/parser';
import { normalize, parseAmount, money } from '@/lib/core/date';
import {
  OllamaProvider,
  GeminiProvider,
  ChainAssistantProvider,
  CloudProxyAssistantProvider,
} from '@/lib/assistant/providers';
import {
  loadFirebase,
  writeFirebase,
  watchFirebase,
  observeAccount,
  emailAccount,
  logoutFirebase,
  storageError,
  type RotaUser,
} from '@/lib/storage/firebase';
import { registerRotaTools, type ModelContext } from '@/lib/assistant/webmcp';
import { toast } from '@/components/ui/toast';

export interface Pending {
  title: string;
  operations?: Operation[];
  payload?: Omit<ActionRequest, 'version'>;
  version: number;
  source: 'manual' | 'assistant';
  draftDetails?: DraftDetails;
}
const emptyUser: RotaUser = { id: '', name: '', email: '', anonymous: true };
export function useRota() {
  const [state, setState] = useState<State>(emptyState);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [pending, setPendingState] = useState<Pending | null>(null);
  const pendingRef = useRef<Pending | null>(null);
  const setPending = useCallback((next: Pending | null) => {
    pendingRef.current = next;
    setPendingState(next);
  }, []);
  const [reply, setReply] = useState('');
  const [user, setUser] = useState<RotaUser>(emptyUser);
  const [context, setContext] = useState<Context>({});
  const [lastCommand, setLastCommand] = useState('');
  const gate = useRef(false);
  const stateRef = useRef(state);
  const userRef = useRef(user);
  const generation = useRef(0);
  const alive = useRef(true);
  const watcher = useRef<(() => void) | undefined>(undefined);
  const accept = useCallback((next: State) => {
    stateRef.current = next;
    setState(next);
  }, []);
  const clearSession = useCallback(() => {
    generation.current++;
    watcher.current?.();
    watcher.current = undefined;
    userRef.current = emptyUser;
    setUser(emptyUser);
    accept(emptyState());
    setPending(null);
    setContext({});
    setReply('');
    setLastCommand('');
  }, [accept, setPending]);
  const refresh = useCallback(async () => {
    const request = ++generation.current;
    try {
      const data = await loadFirebase();
      if (!alive.current || request !== generation.current) return;
      if (userRef.current.id && userRef.current.id !== data.user.id) {
        setPending(null);
        setContext({});
        setReply('');
        setLastCommand('');
      }
      userRef.current = data.user;
      setUser(data.user);
      accept(data.state);
      setError('');
      watcher.current?.();
      watcher.current = watchFirebase(
        data.user.id,
        (next) => {
          if (!alive.current || userRef.current.id !== data.user.id) return;
          if (next.version >= stateRef.current.version) accept(next);
          setError('');
        },
        (e) => {
          if (alive.current && userRef.current.id === data.user.id)
            setError(storageError(e));
        },
      );
    } catch (e) {
      if (alive.current && request === generation.current)
        setError(storageError(e));
    } finally {
      if (alive.current && request === generation.current) setLoading(false);
    }
  }, [accept, setPending]);
  useEffect(() => {
    alive.current = true;
    const unsubscribe = observeAccount((uid) => {
      if (uid !== userRef.current.id) {
        clearSession();
        setLoading(true);
        void refresh();
      }
    });
    const reconnect = () => void refresh();
    window.addEventListener('online', reconnect);
    const cancelWatcher = () => {
      generation.current++;
      watcher.current?.();
    };
    return () => {
      alive.current = false;
      cancelWatcher();
      unsubscribe();
      window.removeEventListener('online', reconnect);
    };
  }, [refresh, clearSession]);
  useEffect(() => {
    const registry = (document as Document & { modelContext?: ModelContext })
      .modelContext;
    if (!registry?.registerTool) return;
    const lifecycle = new AbortController();
    void registerRotaTools(
      registry,
      () => {
        if (!userRef.current.id)
          throw new Error('Önce kişisel alanına bağlan.');
        return stateRef.current;
      },
      (plan, version) => {
        if (gate.current || pendingRef.current)
          throw new Error('Önce devam eden işlemi tamamla.');
        setReply(plan.reply);
        if (plan.operations.length)
          setPending({
            title: plan.reply,
            operations: plan.operations,
            version,
            source: 'assistant',
          });
      },
      lifecycle.signal,
    ).catch(() => {
      /* Optional browser API; visible controls remain available. */
    });
    return () => lifecycle.abort();
  }, [setPending]);
  const account = useCallback(
    async (email: string, password: string, mode: 'login' | 'register') => {
      if (gate.current) return false;
      gate.current = true;
      setBusy(true);
      try {
        await emailAccount(email, password, mode);
        // Linking a guest preserves its UID, so the auth observer alone is insufficient.
        await refresh();
        return true;
      } catch (e) {
        throw new Error(storageError(e));
      } finally {
        gate.current = false;
        setBusy(false);
      }
    },
    [refresh],
  );
  const logout = useCallback(async () => {
    if (gate.current) return;
    gate.current = true;
    setBusy(true);
    try {
      await logoutFirebase();
    } catch (e) {
      toast.add({ title: storageError(e), type: 'error' });
    } finally {
      gate.current = false;
      setBusy(false);
    }
  }, []);
  const run = useCallback(
    async (
      payload: Omit<ActionRequest, 'version'>,
      version = stateRef.current.version,
    ) => {
      if (gate.current) return false;
      if (!userRef.current.id) {
        toast.add({ title: 'Kayıt alanına bağlanmayı bekle.', type: 'error' });
        return false;
      }
      gate.current = true;
      setBusy(true);
      const uid = userRef.current.id;
      try {
        const next = await writeFirebase({ ...payload, version }, uid);
        if (uid !== userRef.current.id) return false;
        if (next.version >= stateRef.current.version) accept(next);
        setError('');
        setPending(null);
        const newest = next.history.find((h) => !h.undone);
        const item = next.items.find((i) => i.id === newest?.patches[0]?.id);
        if (item)
          setContext((c) => ({
            ...c,
            lastId: item.id,
            ...(['stock', 'shopping'].includes(item.kind)
              ? { lastProduct: item.title }
              : {}),
          }));
        toast.add({
          title:
            payload.type === 'undo' ? 'Son işlem geri alındı.' : 'Kaydedildi.',
          type: 'success',
        });
        return true;
      } catch (e) {
        if (e instanceof ActionError && e.status === 409) {
          setPending(null);
          await refresh();
        }
        toast.add({ title: storageError(e), type: 'error' });
        return false;
      } finally {
        gate.current = false;
        setBusy(false);
      }
    },
    [accept, refresh, setPending],
  );
  const act = useCallback(
    async (
      operations: Operation[],
      summary = 'Kayıt güncellenecek',
      source: 'manual' | 'assistant' = 'manual',
      forcePreview = false,
      draftDetails?: DraftDetails,
    ) => {
      if (!operations.length) return true;
      if (gate.current || pending) return false;
      if (needsConfirmation(operations, stateRef.current) || forcePreview) {
        setPending({
          title: summary,
          operations,
          version: stateRef.current.version,
          source,
          draftDetails,
        });
        return false;
      }
      return run({ operations, summary, source });
    },
    [run, pending, setPending],
  );
  const updatePendingLine = useCallback(
    (lineTitle: string, newAmountKurus: number) => {
      const p = pendingRef.current;
      if (!p || !p.operations) return;
      const expenseOp = p.operations.find(
        (o) =>
          o.type === 'create' &&
          o.item.kind === 'expense' &&
          Array.isArray(o.item.purchaseLines),
      ) as Extract<Operation, { type: 'create' }> | undefined;
      if (!expenseOp || !expenseOp.item.purchaseLines) return;
      const line = expenseOp.item.purchaseLines.find(
        (l) =>
          normalize(l.title).includes(normalize(lineTitle)) ||
          normalize(lineTitle).includes(normalize(l.title)),
      );
      if (!line) return;
      line.amount = newAmountKurus;
      const linesTotal = expenseOp.item.purchaseLines.reduce(
        (sum, l) => sum + (l.amount || 0),
        0,
      );
      const totalAmount = expenseOp.item.amount || 0;
      const unallocated = Math.max(0, totalAmount - linesTotal);

      const shopOp = p.operations.find(
        (o) =>
          o.type === 'create' &&
          o.item.kind === 'shopping' &&
          normalize(o.item.title) === normalize(line.title),
      ) as Extract<Operation, { type: 'create' }> | undefined;
      if (shopOp) shopOp.item.price = newAmountKurus;

      const updatedDetails: DraftDetails = {
        ...(p.draftDetails || { kind: 'purchase', status: 'ready' }),
        lines: [...expenseOp.item.purchaseLines],
        unallocatedAmount: unallocated,
      };

      let updatedTitle = `Finans: Bugüne tek alışveriş gideri: ${money(totalAmount)}\n`;
      updatedTitle += `Ürün detayları: ${expenseOp.item.purchaseLines.map((l) => `${l.title} ${money(l.amount)}`).join(', ')}\n`;
      if (unallocated > 0) {
        updatedTitle += `Açıklanmayan bölüm: ${money(unallocated)} — Diğer\n`;
      }
      updatedTitle +=
        'Alışveriş listesi: Eşleşen ürünler alındı işaretlenecek; bulunmayanlar alınmış olarak eklenecek\n';
      updatedTitle +=
        'Ev stoğu: Alınan ürünler güncellenecek; miktar söylenmediyse “Miktar bilinmiyor” görünecek';

      setPending({
        ...p,
        title: updatedTitle,
        draftDetails: updatedDetails,
      });
      const replyMsg = `Taslak güncellendi: ${line.title} ${money(newAmountKurus)} olarak düzeltildi.${unallocated > 0 ? ` Açıklanmayan bölüm: ${money(unallocated)} — Diğer.` : ''}`;
      setReply(replyMsg);
    },
    [setPending],
  );
  const say = useCallback((text: string) => {
    if (!stateRef.current.settings.voiceReply || !('speechSynthesis' in window))
      return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'tr-TR';
    window.speechSynthesis.speak(utterance);
  }, []);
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
    if (ok && pending.source === 'assistant') {
      setReply('Onayladığın işlem tamamlandı.');
      say('İşlem tamamlandı.');
    }
  }, [pending, run, say]);
  const ask = useCallback(
    async (text: string) => {
      if (!text.trim() || gate.current || !userRef.current.id) return;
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
      if (pending) {
        const expenseOp = pending.operations?.find(
          (o) =>
            o.type === 'create' &&
            o.item.kind === 'expense' &&
            Array.isArray(o.item.purchaseLines),
        ) as Extract<Operation, { type: 'create' }> | undefined;

        if (expenseOp && expenseOp.item.purchaseLines) {
          const correctionMatch = text.match(
            /(.*?)\s*(?:(\d+(?:[.,]\d+)?)\s*(?:TL|lira|₺)?\s*(?:değil|degil)[,\s]+)?(\d+(?:[.,]\d+)?)\s*(?:TL|lira|₺)?(?:\s*(?:olsun|yap|güncelle))?$/i,
          );
          if (correctionMatch) {
            const rawTitle = correctionMatch[1].trim();
            const newAmountKurus = parseAmount(`${correctionMatch[3]} TL`);
            if (rawTitle && newAmountKurus && newAmountKurus > 0) {
              const line = expenseOp.item.purchaseLines.find(
                (l) =>
                  normalize(l.title).includes(normalize(rawTitle)) ||
                  normalize(rawTitle).includes(normalize(l.title)),
              );
              if (line) {
                line.amount = newAmountKurus;
                const newLinesTotal = expenseOp.item.purchaseLines.reduce(
                  (sum, l) => sum + (l.amount || 0),
                  0,
                );
                const expenseTotal = expenseOp.item.amount || 0;
                if (newLinesTotal > expenseTotal) {
                  setReply(
                    `Satırlar toplamı (${money(newLinesTotal)}) genel harcama tutarını (${money(expenseTotal)}) aşıyor. Lütfen tutarları kontrol et.`,
                  );
                  return;
                }
                const newUnallocated = expenseTotal - newLinesTotal;

                const shopOp = pending.operations?.find(
                  (o) =>
                    o.type === 'create' &&
                    o.item.kind === 'shopping' &&
                    normalize(o.item.title) === normalize(line.title),
                ) as Extract<Operation, { type: 'create' }> | undefined;
                if (shopOp) shopOp.item.price = newAmountKurus;

                const updatedDraftDetails: DraftDetails = {
                  ...(pending.draftDetails || {
                    kind: 'purchase',
                    status: 'ready',
                  }),
                  lines: [...expenseOp.item.purchaseLines],
                  unallocatedAmount: newUnallocated,
                };

                let updatedTitle = `Finans: Bugüne tek alışveriş gideri: ${money(expenseTotal)}\n`;
                updatedTitle += `Ürün detayları: ${expenseOp.item.purchaseLines.map((l) => `${l.title} ${money(l.amount)}`).join(', ')}\n`;
                if (newUnallocated > 0) {
                  updatedTitle += `Açıklanmayan bölüm: ${money(newUnallocated)} — Diğer\n`;
                }
                updatedTitle +=
                  'Alışveriş listesi: Eşleşen ürünler alındı işaretlenecek; bulunmayanlar alınmış olarak eklenecek\n';
                updatedTitle +=
                  'Ev stoğu: Alınan ürünler güncellenecek; miktar söylenmediyse “Miktar bilinmiyor” görünecek';

                setPending({
                  ...pending,
                  title: updatedTitle,
                  draftDetails: updatedDraftDetails,
                });
                const replyMsg = `Taslak güncellendi: ${line.title} ${money(newAmountKurus)} olarak düzeltildi.${newUnallocated > 0 ? ` Açıklanmayan bölüm: ${money(newUnallocated)} — Diğer.` : ''} Kaydetmek için “Tamam” diyebilirsin.`;
                setReply(replyMsg);
                say(replyMsg);
                return;
              }
            }
          }
        }
        setReply('Önce bekleyen işlemi onayla, düzelt veya iptal et.');
        return;
      }
      if (['geri al', 'son islemi geri al'].includes(normalized)) {
        if (await run({ type: 'undo' })) {
          setReply('Son işlem geri alındı.');
          say('Son işlem geri alındı.');
        }
        return;
      }
      gate.current = true;
      setBusy(true);
      const snapshot = stateRef.current;
      const uid = userRef.current.id;
      try {
        const isGemini = snapshot.settings.aiProvider === 'gemini';
        const isOllama = snapshot.settings.aiProvider === 'ollama';
        const isCustomChain = snapshot.settings.aiProvider === 'custom_chain';
        const isCloudProxy = snapshot.settings.aiProvider === 'cloud_proxy';
        let plan: Plan;
        if (isGemini) {
          plan = await new GeminiProvider().interpret(text, snapshot, context);
        } else if (isOllama) {
          plan = await new OllamaProvider().interpret(text, snapshot, context);
        } else if (isCustomChain) {
          plan = await new ChainAssistantProvider().interpret(
            text,
            snapshot,
            context,
          );
        } else if (isCloudProxy) {
          plan = await new CloudProxyAssistantProvider().interpret(
            text,
            snapshot,
            context,
          );
        } else {
          plan = parseCommand(text, snapshot, context);
        }
        if (
          uid !== userRef.current.id ||
          snapshot.version !== stateRef.current.version
        )
          throw new Error(
            'Kayıtların değişti. Komutunu güncel verilerle tekrar gönder.',
          );
        setContext(plan.context);
        setReply(plan.reply);
        gate.current = false;
        setBusy(false);
        if (plan.operations.length) {
          const forcePreview = isGemini || isOllama || !!plan.draftDetails;
          const ok = await act(
            plan.operations,
            plan.reply,
            'assistant',
            forcePreview,
            plan.draftDetails,
          );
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
        setReply(storageError(e));
      } finally {
        gate.current = false;
        setBusy(false);
      }
    },
    [act, context, pending, confirm, run, say, setPending],
  );
  return {
    state,
    loading,
    error,
    busy,
    pending,
    setPending,
    updatePendingLine,
    reply,
    setReply,
    user,
    refresh,
    act,
    run,
    confirm,
    ask,
    lastCommand,
    account,
    logout,
  };
}
export type Rota = ReturnType<typeof useRota>;
