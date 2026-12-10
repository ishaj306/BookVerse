'use client';

import { useEffect, useId, useRef } from 'react';

/**
 * A modal on the native <dialog>: the browser traps focus, closes on Escape and
 * makes the rest of the page inert, so there is no focus-trap code to get
 * wrong. `variant="sheet"` rises from the bottom edge on phones.
 *
 * `onClose` fires for every way of closing (Escape, the × button, a click on
 * the backdrop, or `open` turning false), so a parent only has to flip its state.
 *
 * Mark the control that should have focus on arrival with `data-autofocus`
 * (React's own `autoFocus` runs before the dialog is open, so it does nothing here).
 * Without one, focus lands on the first control in the content.
 */
export default function Modal({ open, onClose, title, children, variant = 'dialog', bare = false }) {
  const ref = useRef(null);
  const titleId = useId();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      el.showModal();
      el.querySelector('[data-autofocus]')?.focus();
    }
    if (!open && el.open) el.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className={`modal ${variant === 'sheet' ? 'modal-sheet' : ''}`}
      aria-labelledby={title ? titleId : undefined}
      onClose={() => onClose?.()}
      onClick={(event) => {
        // A click on the ::backdrop lands on the dialog element itself.
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
    >
      {open && (
        <div className={bare ? undefined : 'modal-body'}>
          {title && <h2 id={titleId} className="modal-title">{title}</h2>}
          {children}
          {/* Last in the DOM so the first thing a keyboard or screen-reader user reaches is the content; it is placed top-right by CSS. */}
          <button type="button" className="modal-close" onClick={() => ref.current?.close()} aria-label="Close">×</button>
        </div>
      )}
    </dialog>
  );
}
