'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import Modal from './Modal';

const FeedbackContext = createContext(null);
let nextToastId = 1;

/**
 * Toasts and an in-app confirm. Replaces `window.confirm`, which looks like a
 * browser warning, can't be styled, and is skipped by some in-app browsers.
 *
 *   const toast = useToast();
 *   toast('Logged 20 pages', { action: { label: 'Undo', onClick: undo } });
 *
 *   const confirm = useConfirm();
 *   if (await confirm({ title: 'Remove this book?', confirmLabel: 'Remove', tone: 'danger' })) { ... }
 */
export function FeedbackProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const [asking, setAsking] = useState(null);
  const [typed, setTyped] = useState('');
  const timers = useRef(new Map());
  const settle = useRef(null);

  const dismiss = useCallback((id) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setToasts((list) => list.filter((t) => t.id !== id));
  }, []);

  const arm = useCallback((id, ms) => {
    clearTimeout(timers.current.get(id));
    timers.current.set(id, setTimeout(() => dismiss(id), ms));
  }, [dismiss]);

  const toast = useCallback((message, { tone = 'default', action, duration } = {}) => {
    const id = nextToastId++;
    setToasts((list) => [...list.slice(-2), { id, message, tone, action }]);
    arm(id, duration ?? (action ? 8000 : tone === 'error' ? 6500 : 4000));
    return id;
  }, [arm]);

  const confirm = useCallback((options) => new Promise((resolve) => {
    settle.current = resolve;
    setTyped('');
    setAsking(options);
  }), []);

  function answer(value) {
    const resolve = settle.current;
    settle.current = null;
    setAsking(null);
    resolve?.(value);
  }

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach((t) => clearTimeout(t));
  }, []);

  const value = useMemo(() => ({ toast, dismiss, confirm }), [toast, dismiss, confirm]);
  const danger = asking?.tone === 'danger';
  const blocked = Boolean(asking?.requireText) && typed.trim().toLowerCase() !== asking.requireText.toLowerCase();

  return (
    <FeedbackContext.Provider value={value}>
      {children}

      <div className="toasts">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`toast ${t.tone === 'error' ? 'toast-error' : ''}`}
            role={t.tone === 'error' ? 'alert' : 'status'}
            onMouseEnter={() => clearTimeout(timers.current.get(t.id))}
            onMouseLeave={() => arm(t.id, 2500)}
          >
            <span className="toast-text">{t.message}</span>
            {t.action && (
              <button type="button" className="toast-btn" onClick={() => { dismiss(t.id); t.action.onClick(); }}>{t.action.label}</button>
            )}
          </div>
        ))}
      </div>

      <Modal open={Boolean(asking)} onClose={() => settle.current && answer(false)} title={asking?.title}>
        {asking?.body && <p className="muted" style={{ lineHeight: 1.6 }}>{asking.body}</p>}
        {asking?.requireText && (
          <div className="field">
            <label htmlFor="confirm-text">Type <strong>{asking.requireText}</strong> to confirm</label>
            <input id="confirm-text" className="input" autoComplete="off" data-autofocus="" value={typed} onChange={(e) => setTyped(e.target.value)} />
          </div>
        )}
        <div className="modal-actions">
          {/* A destructive question starts on "Cancel", so a stray Enter is harmless. A typed confirmation starts in its text box. */}
          <button type="button" className="btn btn-ghost" data-autofocus={danger && !asking?.requireText ? '' : undefined} onClick={() => answer(false)}>{asking?.cancelLabel || 'Cancel'}</button>
          <button type="button" className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} data-autofocus={!danger && !asking?.requireText ? '' : undefined} disabled={blocked} onClick={() => answer(true)}>
            {asking?.confirmLabel || 'Confirm'}
          </button>
        </div>
      </Modal>
    </FeedbackContext.Provider>
  );
}

function useFeedback() {
  const ctx = useContext(FeedbackContext);
  if (!ctx) throw new Error('useToast and useConfirm must be used inside <FeedbackProvider>');
  return ctx;
}

export const useToast = () => useFeedback().toast;
export const useConfirm = () => useFeedback().confirm;
