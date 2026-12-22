'use client';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { Context, Operation, Plan, State } from '@/lib/core/types';
import { needsConfirmation } from '@/lib/core/engine';
import { ActionError, type ActionRequest } from '@/lib/core/actions';
import { isQuestion } from '@/lib/assistant/answers';
import { parseCommand } from '@/lib/assistant/parser';
import {
  correctPurchase,
  doneText,
  linesTotal,
  purchaseOperation,
  summaryOf,
} from '@/lib/assistant/describe';
import { money, normalize, parseAmount } from '@/lib/core/date';
import { RotaStore, initialSnapshot } from '@/lib/storage/store';
import { registerRotaTools, type ModelContext } from '@/lib/assistant/webmcp';
import { notify } from '@/components/ui/toast';

export interface Pending {
  title: string;
  operations: Operation[];
  version: number;
  source: 'manual' | 'assistant';
}
export interface Message {
  id: string;
  from: 'you' | 'rota';
  text: string;
  /** Bu yanıtla kaydedilen işlem; yanındaki "Geri al" bunu hedefler. */
  activityId?: string;
}

let store: RotaStore | undefined;
const getStore = () =>
  (store ??= new RotaStore(() => import('@/lib/storage/firebase')));
const subscribe = (listener: () => void) => getStore().subscribe(listener);
const snapshot = () => getStore().getSnapshot();
const serverSnapshot = () => initialSnapshot;

const messageOf = (error: unknown) =>
  error instanceof Error
    ? error.message
    : 'İşlem tamamlanamadı. Tekrar deneyebilirsin.';

/** Seçili sağlayıcı yanıt veremezse komut yerleşik motorla yorumlanır. */
async function interpret(
  text: string,
  state: State,
  context: Context,
): Promise<{ plan: Plan; preview: boolean; note?: string }> {
  const provider = state.settings.aiProvider;
  const rules = () => parseCommand(text, state, context);
  if (provider === 'rules') return { plan: rules(), preview: false };
  // Kayıtlardan yanıtlanabilen soru modele gitmez: yanıt kesin ve anında.
  if (isQuestion(normalize(text))) {
    const plan = rules();
    if (plan.recognized && !plan.operations.length)
      return { plan, preview: false };
  }
  try {
    const providers = await import('@/lib/assistant/providers');
    const instance =
      provider === 'gemini'
        ? new providers.GeminiProvider()
        : provider === 'ollama'
          ? new providers.OllamaProvider()
          : provider === 'cloud_proxy'
            ? new providers.CloudProxyAssistantProvider()
            : new providers.ChainAssistantProvider();
    return {
      plan: await instance.interpret(text, state, context),
      preview: true,
    };
  } catch (error) {
    const plan = rules();
    if (!plan.recognized) throw error;
    return {
      plan,
      preview: false,
      note: `Seçtiğin model yanıt vermedi, yerleşik motor yorumladı. (${messageOf(error)})`,
    };
  }
}

export function useRota() {
  const view = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  const [busy, setBusy] = useState(false);
  const [pending, setPendingState] = useState<Pending | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const pendingRef = useRef<Pending | null>(null);
  const context = useRef<Context>({});
  const working = useRef(false);

  const setPending = useCallback((next: Pending | null) => {
    pendingRef.current = next;
    setPendingState(next);
  }, []);
  const say = useCallback((text: string) => {
    if (!getStore().state.settings.voiceReply || !('speechSynthesis' in window))
      return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'tr-TR';
    window.speechSynthesis.speak(utterance);
  }, []);
  const post = useCallback(
    (from: Message['from'], text: string, activityId?: string) =>
      setMessages((list) =>
        [...list, { id: crypto.randomUUID(), from, text, activityId }].slice(
          -40,
        ),
      ),
    [],
  );
  const answer = useCallback(
    (text: string, activityId?: string) => {
      post('rota', text, activityId);
      say(text);
    },
    [post, say],
  );

  useEffect(() => {
    void getStore().start();
  }, []);
  const uid = view.user.id;
  useEffect(() => {
    // Hesap değişince önceki alanın konuşması ve taslağı kalmasın.
    return () => {
      context.current = {};
      setPending(null);
      setMessages([]);
    };
  }, [uid, setPending]);

  const undo = useCallback((activityId?: string) => {
    try {
      getStore().run({ type: 'undo', activityId });
      notify('Geri alındı');
      return true;
    } catch (error) {
      notify(messageOf(error), { type: 'error' });
      return false;
    }
  }, []);
  const remember = useCallback((state: State) => {
    const newest = state.history.find((h) => !h.undone);
    const item = state.items.find((i) => i.id === newest?.patches[0]?.id);
    if (item)
      context.current = {
        ...context.current,
        lastId: item.id,
        ...(['stock', 'shopping'].includes(item.kind)
          ? { lastProduct: item.title }
          : {}),
      };
    return newest?.id;
  }, []);

  /** Elle yapılan işlem: anında uygulanır, bildirimdeki "Geri al" ile döner. */
  const act = useCallback(
    (operations: Operation[], summary: string, silent = false): boolean => {
      if (!operations.length) return true;
      try {
        const before = getStore().state.history[0]?.id;
        const next = getStore().run({
          operations,
          summary,
          source: 'manual',
          confirmed: true,
        });
        const id = remember(next);
        if (!silent && id !== before) notify(summary, { undo: () => undo(id) });
        return true;
      } catch (error) {
        notify(messageOf(error), { type: 'error' });
        return false;
      }
    },
    [remember, undo],
  );
  /** Yedek yükleme, sıfırlama ve örnek veri; önceki hâl bildirimden dönebilir. */
  const replaceAll = useCallback(
    (input: Omit<ActionRequest, 'version'>, title: string): boolean => {
      const previous = getStore().state;
      try {
        getStore().run({ ...input, confirmed: true });
        setPending(null);
        notify(
          title,
          previous.items.length
            ? {
                undo: () => {
                  getStore().restore(previous);
                  notify('Önceki kayıtların geri geldi');
                },
              }
            : {},
        );
        return true;
      } catch (error) {
        notify(messageOf(error), { type: 'error' });
        return false;
      }
    },
    [setPending],
  );

  const stage = useCallback(
    (plan: Plan) =>
      setPending({
        title: plan.reply,
        operations: plan.operations,
        version: getStore().state.version,
        source: 'assistant',
      }),
    [setPending],
  );
  const apply = useCallback(
    (plan: Pick<Plan, 'operations' | 'reply'>, version?: number) => {
      const next = getStore().run(
        {
          operations: plan.operations,
          summary: summaryOf(plan.operations, getStore().state, plan.reply),
          source: 'assistant',
          confirmed: version !== undefined,
        },
        version,
      );
      return remember(next);
    },
    [remember],
  );
  const confirm = useCallback(() => {
    const draft = pendingRef.current;
    if (!draft) return false;
    try {
      const id = apply(
        { operations: draft.operations, reply: draft.title },
        draft.version,
      );
      setPending(null);
      answer('Kaydedildi.', id);
      return true;
    } catch (error) {
      if (error instanceof ActionError && error.status === 409) {
        setPending({ ...draft, version: getStore().state.version });
        answer(
          'Kayıtların bu arada değişti. Önizlemeyi kontrol edip yeniden onayla.',
        );
      } else answer(messageOf(error));
      return false;
    }
  }, [answer, apply, setPending]);
  const cancelPending = useCallback(() => setPending(null), [setPending]);
  const correctLine = useCallback(
    (index: number, amount: number) => {
      const draft = pendingRef.current;
      if (!draft || amount <= 0) return;
      const operations = correctPurchase(draft.operations, index, amount);
      setPending({ ...draft, operations });
    },
    [setPending],
  );
  /** "Deterjan 90 TL" gibi bir düzeltme bekleyen taslağa mı ait? */
  const correctBySpeech = useCallback(
    (text: string): boolean => {
      const draft = pendingRef.current;
      const expense = purchaseOperation(draft?.operations);
      if (!draft || !expense) return false;
      const match = text.match(
        /(.*?)\s*(?:(\d+(?:[.,]\d+)?)\s*(?:TL|lira|₺)?\s*(?:değil|degil)[,\s]+)?(\d+(?:[.,]\d+)?)\s*(?:TL|lira|₺)?(?:\s*(?:olsun|yap|güncelle))?$/i,
      );
      const name = normalize(match?.[1].trim() || '');
      const amount = match && parseAmount(`${match[3]} TL`);
      const lines = expense.item.purchaseLines || [];
      const index = lines.findIndex(
        (l) =>
          normalize(l.title).includes(name) ||
          name.includes(normalize(l.title)),
      );
      if (!name || !amount || index < 0) return false;
      const operations = correctPurchase(draft.operations, index, amount);
      const total = linesTotal(purchaseOperation(operations));
      if (total > (expense.item.amount || 0)) {
        answer(
          `Ürünlerin toplamı ${money(total)}, harcama ise ${money(expense.item.amount)}. Tutarı kontrol et.`,
        );
        return true;
      }
      setPending({ ...draft, operations });
      answer(`${lines[index].title} ${money(amount)} oldu.`);
      return true;
    },
    [answer, setPending],
  );

  const ask = useCallback(
    async (input: string) => {
      const text = input.trim();
      if (!text || working.current || !getStore().getSnapshot().ready) return;
      post('you', text);
      const plain = normalize(text).replace(/[.!?]/g, '');
      if (pendingRef.current) {
        if (
          ['tamam', 'onayla', 'onayliyorum', 'evet', 'kaydet'].includes(plain)
        ) {
          confirm();
          return;
        }
        if (['iptal', 'vazgec', 'hayir'].includes(plain)) {
          setPending(null);
          answer('Vazgeçildi, hiçbir şey kaydedilmedi.');
          return;
        }
        if (correctBySpeech(text)) return;
        setPending(null);
      }
      if (['geri al', 'son islemi geri al'].includes(plain)) {
        try {
          getStore().run({ type: 'undo' });
          answer('Son işlem geri alındı.');
        } catch (error) {
          answer(messageOf(error));
        }
        return;
      }
      working.current = true;
      setBusy(true);
      const state = getStore().state;
      const owner = getStore().user.id;
      try {
        const { plan, preview, note } = await interpret(
          text,
          state,
          context.current,
        );
        if (owner !== getStore().user.id) return;
        if (note) post('rota', note);
        context.current = plan.context;
        if (!plan.operations.length) {
          answer(plan.reply);
          return;
        }
        if (
          preview ||
          plan.draftDetails ||
          needsConfirmation(plan.operations, getStore().state)
        ) {
          stage(plan);
          say('Önizlemeyi kontrol edip onayla.');
          return;
        }
        const id = apply(plan);
        answer(doneText(plan.reply), id);
      } catch (error) {
        answer(messageOf(error));
      } finally {
        working.current = false;
        setBusy(false);
      }
    },
    [answer, apply, confirm, correctBySpeech, post, say, setPending, stage],
  );

  useEffect(() => {
    const registry = (document as Document & { modelContext?: ModelContext })
      .modelContext;
    if (!registry?.registerTool) return;
    const lifecycle = new AbortController();
    void registerRotaTools(
      registry,
      () => getStore().state,
      (plan) => {
        if (working.current || pendingRef.current)
          throw new Error('Önce devam eden işlemi tamamla.');
        if (plan.operations.length) stage(plan);
        else post('rota', plan.reply);
      },
      lifecycle.signal,
    ).catch(() => {
      /* İsteğe bağlı tarayıcı özelliği; ekrandaki denetimler yeterli. */
    });
    return () => lifecycle.abort();
  }, [post, stage]);

  const account = useCallback(
    async (
      email: string,
      password: string,
      mode: 'login' | 'register',
      keep: boolean,
    ) => {
      setBusy(true);
      try {
        await getStore().account(email, password, mode, keep);
      } finally {
        setBusy(false);
      }
    },
    [],
  );
  const logout = useCallback(async (force = false) => {
    setBusy(true);
    try {
      return await getStore().logout(force);
    } finally {
      setBusy(false);
    }
  }, []);
  const retrySync = useCallback(() => {
    void getStore().flush();
  }, []);
  const clearMessages = useCallback(() => setMessages([]), []);

  return {
    ...view,
    busy,
    pending,
    messages,
    act,
    undo,
    replaceAll,
    ask,
    post,
    confirm,
    cancelPending,
    correctLine,
    account,
    logout,
    retrySync,
    clearMessages,
  };
}
export type Rota = ReturnType<typeof useRota>;
