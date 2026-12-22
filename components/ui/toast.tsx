'use client';
import type { ReactNode } from 'react';
import { Toast } from '@base-ui/react/toast';
import { X } from 'lucide-react';

const manager = Toast.createToastManager();

export function notify(
  title: string,
  {
    type,
    undo,
    action,
    description,
    timeout,
  }: {
    type?: 'error';
    undo?: () => void;
    action?: { label: string; run: () => void };
    description?: string;
    timeout?: number;
  } = {},
) {
  const button = undo ? { label: 'Geri al', run: undo } : action;
  const id = manager.add({
    title,
    description,
    type,
    priority: type === 'error' ? 'high' : 'low',
    timeout: timeout ?? (button || type === 'error' ? 7000 : 3000),
    actionProps: button && {
      children: button.label,
      onClick: () => {
        manager.close(id);
        button.run();
      },
    },
  });
  return id;
}

function List() {
  const { toasts } = Toast.useToastManager();
  return toasts.map((item) => (
    <Toast.Root
      key={item.id}
      toast={item}
      className="toast"
      swipeDirection={['down', 'left', 'right']}
    >
      <Toast.Content className="toast-content">
        <div className="toast-text">
          <Toast.Title className="toast-title" />
          <Toast.Description className="toast-description" />
        </div>
        <Toast.Action className="toast-action" />
        <Toast.Close className="toast-close" aria-label="Bildirimi kapat">
          <X size={18} />
        </Toast.Close>
      </Toast.Content>
    </Toast.Root>
  ));
}
export function Toaster({ children }: { children: ReactNode }) {
  return (
    <Toast.Provider toastManager={manager} limit={2}>
      {children}
      <Toast.Portal>
        <Toast.Viewport className="toast-viewport" aria-label="Bildirimler">
          <List />
        </Toast.Viewport>
      </Toast.Portal>
    </Toast.Provider>
  );
}
