import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from '../shared/Icons';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Android Back and Escape must close only the topmost dialog. This also prevents
// an edit dialog and its confirmation from closing together.
const dialogStack: HTMLDivElement[] = [];

export function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);

  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const panel = panelRef.current;
    if (!panel) return;
    dialogStack.push(panel);

    const initial =
      panel.querySelector<HTMLElement>('[data-modal-initial-focus]') ||
      panel.querySelector<HTMLElement>('input:not([type="hidden"]), textarea, select') ||
      panel.querySelector<HTMLElement>('button');
    initial?.focus();

    const isTopmost = () => dialogStack[dialogStack.length - 1] === panel;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isTopmost()) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        closeRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (element) => !element.hasAttribute('disabled'),
      );
      if (!focusable.length) {
        event.preventDefault();
        panel.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    const onNativeBack = () => {
      if (isTopmost()) closeRef.current();
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('trackly:close-dialog', onNativeBack);
    return () => {
      const index = dialogStack.lastIndexOf(panel);
      if (index >= 0) dialogStack.splice(index, 1);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('trackly:close-dialog', onNativeBack);
      previousFocus?.focus();
    };
  }, []);

  return (
    <div
      className="modal-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        className="card modal-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-label={title ? undefined : 'Dialog'}
        tabIndex={-1}
      >
        <div className="modal-header">
          {title && (
            <h2 className="serif" id={titleId}>
              {title}
            </h2>
          )}
          <button type="button" className="modal-close" onClick={onClose} aria-label="Close dialog">
            <X size={20} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}
