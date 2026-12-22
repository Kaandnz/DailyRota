'use client';
import { useSyncExternalStore } from 'react';
import { AlertDialog } from '@base-ui/react/alert-dialog';
import { useBack } from '@/hooks/use-back';
import { cx } from '@/lib/utils';

interface Question {
  title: string;
  body: string;
  action: string;
  danger?: boolean;
}
interface Entry extends Question {
  answer: (yes: boolean) => void;
}
let current: Entry | null = null;
const listeners = new Set<() => void>();
const set = (next: Entry | null) => {
  current = next;
  for (const listener of listeners) listener();
};
/** Geri dönüşü zor işlemler için; yanıt `true` ise devam edilir. */
export function askConfirm(question: Question): Promise<boolean> {
  current?.answer(false);
  return new Promise((resolve) => {
    set({
      ...question,
      answer: (yes) => {
        set(null);
        resolve(yes);
      },
    });
  });
}
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
export function ConfirmHost() {
  const entry = useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
  useBack(!!entry, () => entry?.answer(false));
  return (
    <AlertDialog.Root
      open={!!entry}
      onOpenChange={(open) => !open && entry?.answer(false)}
    >
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="sheet-backdrop" />
        <AlertDialog.Popup className="confirm">
          <AlertDialog.Title className="sheet-title">
            {entry?.title}
          </AlertDialog.Title>
          <AlertDialog.Description className="confirm-body">
            {entry?.body}
          </AlertDialog.Description>
          <div className="confirm-actions">
            <AlertDialog.Close className="button quiet">
              Vazgeç
            </AlertDialog.Close>
            <button
              className={cx('button', entry?.danger && 'danger')}
              onClick={() => entry?.answer(true)}
            >
              {entry?.action}
            </button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
