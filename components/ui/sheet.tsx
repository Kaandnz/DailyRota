'use client';
import { useRef, type ReactNode } from 'react';
import { Drawer } from '@base-ui/react/drawer';
import { X } from 'lucide-react';
import { useBack } from '@/hooks/use-back';
import { cx } from '@/lib/utils';

/** Telefonda alttan açılan, geniş ekranda ortalanan panel. */
export function Sheet({
  open,
  onClose,
  title,
  description,
  hideTitle = false,
  children,
  footer,
  className,
  focusFirst = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  hideTitle?: boolean;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
  /** Yeni kayıtta ilk alan hazır olsun, klavye kendiliğinden açılsın. */
  focusFirst?: boolean;
}) {
  useBack(open, onClose);
  const popup = useRef<HTMLDivElement>(null);
  return (
    <Drawer.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Drawer.VirtualKeyboardProvider>
        <Drawer.Portal>
          <Drawer.Backdrop className="sheet-backdrop" />
          <Drawer.Viewport className="sheet-viewport">
            <Drawer.Popup
              ref={popup}
              className={cx('sheet', className)}
              initialFocus={() =>
                (focusFirst &&
                  popup.current?.querySelector<HTMLElement>(
                    '.sheet-body input:not([type=radio]), .sheet-body textarea',
                  )) ||
                popup.current
              }
            >
              <header className="sheet-head">
                <Drawer.Title
                  className={cx('sheet-title', hideTitle && 'sr-only')}
                >
                  {title}
                </Drawer.Title>
                <Drawer.Close className="icon-button" aria-label="Kapat">
                  <X size={22} />
                </Drawer.Close>
              </header>
              {description && (
                <Drawer.Description className="sheet-description">
                  {description}
                </Drawer.Description>
              )}
              <Drawer.Content className="sheet-body">{children}</Drawer.Content>
              {footer && <footer className="sheet-foot">{footer}</footer>}
            </Drawer.Popup>
          </Drawer.Viewport>
        </Drawer.Portal>
      </Drawer.VirtualKeyboardProvider>
    </Drawer.Root>
  );
}
