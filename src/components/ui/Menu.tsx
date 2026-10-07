import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, MoreHorizontal, type LucideIcon } from 'lucide-react';
import IconButton from './IconButton';
import { cn } from '../../lib/cn';

export interface MenuItem {
  label: string;
  icon?: LucideIcon;
  onSelect?: () => void;
  /** Renders a link opening in a new tab instead of a button. */
  href?: string;
  danger?: boolean;
  disabled?: boolean;
  /** Picker menus: marks the current choice. */
  checked?: boolean;
  /** CSS colour for a leading dot (category pickers). */
  swatch?: string;
}

export type MenuEntry = MenuItem | 'divider';

export interface MenuTriggerProps {
  onClick: (e: React.MouseEvent) => void;
  'aria-haspopup': 'menu';
  'aria-expanded': boolean;
}

interface MenuProps {
  items: MenuEntry[];
  /** Custom trigger; spread the props onto a button. Defaults to a ghost "⋯" icon button. */
  trigger?: (props: MenuTriggerProps & { open: boolean }) => React.ReactNode;
  label?: string;
  align?: 'start' | 'end';
  width?: number;
  className?: string;
}

const GAP = 6;
const EDGE = 8;

/**
 * Portalled to <body> with fixed positioning, so scroll containers and overflow-hidden cards never
 * clip it, and it flips above the trigger near the bottom of the viewport. z-[60] sits above Modal.
 */
export default function Menu({ items, trigger, label = 'Další akce', align = 'end', width = 224, className }: MenuProps) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const anchorRef = useRef<HTMLSpanElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const close = useCallback((restoreFocus = false) => {
    setOpen(false);
    setPos(null);
    if (restoreFocus) anchorRef.current?.querySelector<HTMLElement>('button, a')?.focus();
  }, []);

  useLayoutEffect(() => {
    if (!open || !anchorRef.current || !menuRef.current) return;
    const rect = anchorRef.current.getBoundingClientRect();
    const height = menuRef.current.offsetHeight;
    let top = rect.bottom + GAP;
    if (top + height > window.innerHeight - EDGE && rect.top - GAP - height > EDGE) {
      top = rect.top - GAP - height;
    }
    const rawLeft = align === 'end' ? rect.right - width : rect.left;
    const left = Math.min(Math.max(EDGE, rawLeft), window.innerWidth - width - EDGE);
    setPos({ top, left });
  }, [open, align, width]);

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])')?.focus({ preventScroll: true });

    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (menuRef.current?.contains(target) || anchorRef.current?.contains(target)) return;
      close();
    };
    // Capture on window so Escape closes only the menu — Modal listens for Escape on document.
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close(true);
        return;
      }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const nodes: HTMLElement[] = menuRef.current
        ? Array.from(menuRef.current.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])'))
        : [];
      if (nodes.length === 0) return;
      e.preventDefault();
      const index = nodes.indexOf(document.activeElement as HTMLElement);
      const next = e.key === 'ArrowDown' ? (index + 1) % nodes.length : (index - 1 + nodes.length) % nodes.length;
      nodes[next].focus();
    };
    const onScroll = (e: Event) => {
      if (menuRef.current?.contains(e.target as Node)) return;
      close();
    };
    const onResize = () => close();

    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, [open, close]);

  const triggerProps: MenuTriggerProps = {
    onClick: (e) => {
      // Menus often sit inside clickable rows — the row must not also react.
      e.stopPropagation();
      setOpen((v) => !v);
    },
    'aria-haspopup': 'menu',
    'aria-expanded': open,
  };

  const itemClass = (item: MenuItem) =>
    cn(
      'w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm font-medium text-left transition-colors outline-none',
      'disabled:opacity-50 disabled:pointer-events-none',
      item.danger
        ? 'text-[var(--status-revision-fg)] hover:bg-[var(--status-revision-bg)] focus-visible:bg-[var(--status-revision-bg)]'
        : 'text-secondary hover:bg-hover hover:text-primary focus-visible:bg-hover focus-visible:text-primary'
    );

  const renderContent = (item: MenuItem) => (
    <>
      {item.swatch && <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: item.swatch }} />}
      {item.icon && <item.icon className="w-4 h-4 shrink-0" />}
      <span className="flex-1 min-w-0 truncate">{item.label}</span>
      {item.checked && <Check className="w-4 h-4 shrink-0 text-primary" />}
    </>
  );

  return (
    <>
      <span ref={anchorRef} className={cn('inline-flex', className)}>
        {trigger ? (
          trigger({ ...triggerProps, open })
        ) : (
          <IconButton icon={MoreHorizontal} label={label} variant="ghost" {...triggerProps} />
        )}
      </span>
      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            // Portals still bubble React events to their React parents (e.g. a clickable row).
            onClick={(e) => e.stopPropagation()}
            className="fixed z-[60] bg-surface border border-subtle-border rounded-[var(--radius-field)] shadow-[var(--shadow-pop)] py-1.5 anim-pop max-h-[70dvh] overflow-y-auto custom-scrollbar"
            style={{ width, top: pos?.top ?? 0, left: pos?.left ?? 0, visibility: pos ? 'visible' : 'hidden' }}
          >
            {items.map((entry, index) => {
              if (entry === 'divider') return <div key={`d${index}`} className="my-1 border-t border-subtle-border" />;
              if (entry.href) {
                return (
                  <a
                    key={`${index}:${entry.label}`}
                    role="menuitem"
                    href={entry.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => close()}
                    className={itemClass(entry)}
                  >
                    {renderContent(entry)}
                  </a>
                );
              }
              return (
                <button
                  key={`${index}:${entry.label}`}
                  type="button"
                  role="menuitem"
                  disabled={entry.disabled}
                  onClick={() => {
                    close();
                    entry.onSelect?.();
                  }}
                  className={itemClass(entry)}
                >
                  {renderContent(entry)}
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </>
  );
}
