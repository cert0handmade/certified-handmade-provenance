import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface ModalShellProps {
  open: boolean;
  testId?: string;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  /** Tailwind z-index utility for the overlay, e.g. `z-50`. */
  zIndexClassName?: string;
  /** Overlay backdrop classes (colour + blur). */
  backdropClassName?: string;
  /** Accessible label for the click-outside dismiss target. */
  backdropLabel: string;
  onBackdropClick: () => void;
  /** Classes for the dialog card (width, max width, surface, padding). */
  cardClassName?: string;
  children: ReactNode;
}

/**
 * Viewport-anchored modal shell.
 *
 * Two properties are load-bearing for phone / tablet portrait layouts:
 *
 * 1. Rendered through a portal into `document.body`, so no page-level
 *    `transform`, `filter` or `z-index` stacking context can (a) re-anchor
 *    `position: fixed` to the page column or (b) paint the site header above
 *    the dialog.
 * 2. The overlay itself scrolls (`overflow-y-auto` + `min-h-full` centering),
 *    so a dialog taller than a short portrait viewport stays fully reachable
 *    instead of being clipped above and below the screen.
 */
export function ModalShell({
  open,
  testId,
  ariaLabel,
  ariaLabelledBy,
  zIndexClassName = 'z-50',
  backdropClassName = 'bg-slate-950/80 backdrop-blur-md',
  backdropLabel,
  onBackdropClick,
  cardClassName = '',
  children,
}: ModalShellProps) {
  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      data-testid={testId}
      className={`fixed inset-0 ${zIndexClassName} overflow-y-auto overscroll-contain ${backdropClassName}`}
    >
      <button
        type="button"
        tabIndex={-1}
        aria-label={backdropLabel}
        onClick={onBackdropClick}
        className="fixed inset-0 cursor-default"
      />
      <div className="relative z-10 flex min-h-full items-center justify-center p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-[max(0.75rem,env(safe-area-inset-top))] sm:p-4">
        <div className={cardClassName}>{children}</div>
      </div>
    </div>,
    document.body,
  );
}
