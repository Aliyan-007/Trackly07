import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Plus } from './Icons';

export type ActionMenuItem = {
  id: string;
  label: string;
  icon: ReactNode;
  onSelect: () => void;
};

/** A compact, keyboard-accessible menu for pages with both AI and add actions. */
export function ActionMenu({
  actions,
  label = 'Open actions',
}: {
  actions: readonly ActionMenuItem[];
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const focusRequestRef = useRef<number | null>(null);
  const menuId = useId();

  const close = (restoreFocus = false) => {
    if (!open) return;
    focusRequestRef.current = null;
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close(true);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (!open || focusRequestRef.current === null) return;
    const index = focusRequestRef.current;
    focusRequestRef.current = null;
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') || [],
    );
    if (items.length) items[(index + items.length) % items.length]?.focus();
  }, [open]);

  const focusItem = (index: number) => {
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') || [],
    );
    if (items.length) {
      items[(index + items.length) % items.length]?.focus();
      return;
    }
    // Focus after the menu has rendered, without a timer-dependent focus race.
    focusRequestRef.current = index;
    setOpen(true);
  };

  const toggle = () => {
    if (open) close();
    else {
      focusRequestRef.current = null;
      setOpen(true);
    }
  };

  return (
    <div className="action-menu" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="btn btn-primary btn-add action-menu-trigger"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={toggle}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
          event.preventDefault();
          if (event.key === 'ArrowDown') focusItem(0);
          else focusItem(-1);
        }}
      >
        <Plus size={19} aria-hidden="true" />
      </button>
      {open && (
        <div
          ref={menuRef}
          id={menuId}
          className="action-menu-popover"
          role="menu"
          aria-label={label}
          aria-orientation="vertical"
          onKeyDown={(event) => {
            if (event.key === 'Home' || event.key === 'End') {
              event.preventDefault();
              const items =
                menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]');
              if (items?.length) items[event.key === 'Home' ? 0 : items.length - 1]?.focus();
              return;
            }
            if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
            event.preventDefault();
            const items = Array.from(
              menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') || [],
            );
            if (!items.length) return;
            const current = items.indexOf(document.activeElement as HTMLButtonElement);
            const next =
              event.key === 'ArrowDown'
                ? (current + 1) % items.length
                : current <= 0
                  ? items.length - 1
                  : current - 1;
            items[next]?.focus();
          }}
        >
          {actions.map((action) => (
            <button
              type="button"
              role="menuitem"
              className="action-menu-item"
              key={action.id}
              onClick={() => {
                close();
                action.onSelect();
              }}
            >
              <span className="action-menu-icon" aria-hidden="true">
                {action.icon}
              </span>
              {action.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
