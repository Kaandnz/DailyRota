'use client';
import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Mic, RotateCcw, Square, VolumeX } from 'lucide-react';
import { Sheet } from '@/components/ui/sheet';
import { MoneyInput } from '@/components/ui/fields';
import type { Rota } from '@/hooks/use-rota';
import type { useVoice } from '@/hooks/use-voice';
import {
  linesTotal,
  previewLines,
  purchaseOperation,
} from '@/lib/assistant/describe';
import { amountToInput, parseAmountInput } from '@/lib/core/amount';
import { money } from '@/lib/core/date';
import { cx } from '@/lib/utils';

type Voice = ReturnType<typeof useVoice>;

export function AssistantSheet({
  open,
  onClose,
  rota,
  voice,
}: {
  open: boolean;
  onClose: () => void;
  rota: Rota;
  voice: Voice;
}) {
  const { messages, pending, busy, state } = rota;
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [messages, pending, busy, open, voice.transcript]);
  const suggestions = suggest(rota);
  return (
    <Sheet
      open={open}
      onClose={() => {
        voice.cancel();
        window.speechSynthesis?.cancel();
        onClose();
      }}
      title="Rota’ya söyle"
      className="assistant"
      footer={<CommandBar rota={rota} voice={voice} />}
    >
      <div className="thread" role="log" aria-live="polite">
        {!messages.some((m) => m.from === 'you') &&
          !pending &&
          !voice.listening && (
            <div className="suggest column">
              <p>
                Yapmak istediğini konuşur gibi söyle ya da yaz. Birden fazla
                şeyi tek cümlede sayabilirsin.
              </p>
              {suggestions.map((text) => (
                <button
                  key={text}
                  className="suggestion"
                  onClick={() => void rota.ask(text)}
                >
                  {text}
                </button>
              ))}
            </div>
          )}
        {messages.map((message) => (
          <div key={message.id} className={cx('message', message.from)}>
            <p>{message.text}</p>
            {message.activityId &&
              state.history.find((h) => !h.undone)?.id ===
                message.activityId && (
                <button
                  className="link-button"
                  onClick={() => {
                    if (rota.undo(message.activityId))
                      rota.post('rota', 'Geri alındı.');
                  }}
                >
                  <RotateCcw size={15} />
                  Geri al
                </button>
              )}
          </div>
        ))}
        {pending && <Preview rota={rota} />}
        {voice.listening && (
          <div className="message you live">
            <p>{voice.transcript || 'Dinliyorum…'}</p>
          </div>
        )}
        {(busy || voice.processing) && (
          <p className="thinking">
            {voice.processing ? 'Ses yazıya çevriliyor' : 'Bakıyorum'}
          </p>
        )}
        {state.settings.voiceReply && messages.at(-1)?.from === 'rota' && (
          <button
            className="link-button"
            onClick={() => window.speechSynthesis?.cancel()}
          >
            <VolumeX size={16} />
            Okumayı durdur
          </button>
        )}
        <div ref={end} />
      </div>
    </Sheet>
  );
}

function suggest(rota: Rota): string[] {
  const { items } = rota.state;
  const has = (kind: string) => items.some((i) => i.kind === kind && !i.done);
  return [
    'Bugün neler var?',
    rota.state.settings.monthlyBudget
      ? 'Bütçemde ne kadar kaldı?'
      : 'Aylık bütçem 30.000 TL',
    has('shopping')
      ? 'Alışveriş listemi göster'
      : 'Süt, ekmek ve yumurta lazım',
    has('bill') || has('subscription')
      ? 'Bu hafta hangi ödemeler var?'
      : 'Elektrik faturası 1.350 TL, ayın 15’inde',
    'Yarın saat 3’te dişçi randevum var',
  ];
}

/** Kaydetmeden önce ne yapılacağını gösterir; ürün tutarları düzeltilebilir. */
function Preview({ rota }: { rota: Rota }) {
  const { pending, state, confirm, cancelPending, correctLine } = rota;
  if (!pending) return null;
  const purchase = purchaseOperation(pending.operations);
  const total = purchase?.item.amount || 0;
  const used = linesTotal(purchase);
  const over = used > total;
  return (
    <section className="preview" aria-label="Onay bekleyen işlemler">
      <h3>
        {pending.operations.length > 1
          ? 'Bunlar kaydedilecek'
          : 'Bu kaydedilecek'}
      </h3>
      <ul>
        {previewLines(pending.operations, state).map((line, index) => (
          <li key={index}>
            <b>{line.title}</b>
            <span>{line.detail}</span>
          </li>
        ))}
      </ul>
      {purchase?.item.purchaseLines?.length ? (
        <div className="preview-lines">
          <h4>Ürün tutarları</h4>
          {purchase.item.purchaseLines.map((line, index) => (
            <LineAmount
              key={line.title}
              title={line.title}
              amount={line.amount}
              onChange={(amount) => correctLine(index, amount)}
            />
          ))}
          <p className={over ? 'late' : undefined}>
            {over
              ? `Ürünler toplamı ${money(used - total)} aşıyor.`
              : total > used
                ? `${money(total - used)} belirtilmedi, Diğer sayılır.`
                : 'Ürünler toplamı tutuyor.'}
          </p>
        </div>
      ) : null}
      <div className="preview-actions">
        <button className="button quiet" onClick={cancelPending}>
          Vazgeç
        </button>
        <button className="button grow" disabled={over} onClick={confirm}>
          Kaydet
        </button>
      </div>
    </section>
  );
}
function LineAmount({
  title,
  amount,
  onChange,
}: {
  title: string;
  amount: number;
  onChange: (amount: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <label className="line-amount">
      <span>{title}</span>
      <MoneyInput
        aria-label={`${title} tutarı`}
        value={draft ?? amountToInput(amount)}
        onChange={(text) => {
          setDraft(text);
          const next = parseAmountInput(text);
          if (next) onChange(next);
        }}
        onBlur={() => setDraft(null)}
      />
    </label>
  );
}

export function CommandBar({
  rota,
  voice,
  onSend,
}: {
  rota: Rota;
  voice: Voice;
  onSend?: () => void;
}) {
  const [text, setText] = useState('');
  const send = (event: React.SyntheticEvent) => {
    event.preventDefault();
    if (!text.trim() || rota.busy) return;
    onSend?.();
    void rota.ask(text);
    setText('');
  };
  return (
    <form className="command" onSubmit={send}>
      <input
        value={text}
        maxLength={3000}
        aria-label="Rota’ya yaz"
        placeholder={
          rota.pending ? '“Tamam” de ya da düzelt' : 'Yaz ya da mikrofona dokun'
        }
        enterKeyHint="send"
        onChange={(e) => {
          // Yazmaya başlayan konuşmaktan vazgeçmiştir; mikrofon açık kalmasın.
          if (voice.listening) voice.cancel();
          setText(e.target.value);
        }}
      />
      {text.trim() ? (
        <button type="submit" aria-label="Gönder" disabled={rota.busy}>
          <ArrowUp size={22} />
        </button>
      ) : (
        <button
          type="button"
          className={cx('mic', voice.listening && 'listening')}
          aria-label={voice.listening ? 'Dinlemeyi bitir' : 'Konuş'}
          disabled={voice.processing || rota.busy}
          onClick={() => {
            onSend?.();
            window.speechSynthesis?.cancel();
            void voice.start();
          }}
        >
          {voice.listening ? (
            <Square size={18} fill="currentColor" />
          ) : (
            <Mic size={22} />
          )}
        </button>
      )}
    </form>
  );
}
