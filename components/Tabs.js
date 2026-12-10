'use client';

import { useRef } from 'react';

/**
 * Underlined text options. The underline slides in on the active one.
 *
 * Two meanings, two roles, so a screen reader announces the right thing:
 *  - `variant="filter"` (default): buttons that narrow a list. Each one reports
 *    pressed / not pressed.
 *  - `variant="radio"`: exactly one value is chosen, like a reading status.
 *    It is a radio group, so the arrow keys move and choose.
 *
 * @param {{ id: string, label: string, count?: number }[]} items
 */
export default function Tabs({ items, value, onChange, label, variant = 'filter', disabled = false }) {
  const group = useRef(null);
  const radio = variant === 'radio';

  function onKeyDown(event) {
    if (!radio) return;
    const keys = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
    const step = keys[event.key];
    if (!step) return;
    event.preventDefault();
    const at = items.findIndex((item) => item.id === value);
    const next = items[(Math.max(at, 0) + step + items.length) % items.length];
    onChange(next.id);
    group.current?.querySelector(`[data-id="${next.id}"]`)?.focus();
  }

  return (
    <div ref={group} className="tabs" role={radio ? 'radiogroup' : 'group'} aria-label={label} onKeyDown={onKeyDown}>
      {items.map((item, i) => {
        const on = value === item.id;
        // In a radio group only the chosen one (or the first, if none) is in the tab order.
        const tabIndex = radio ? (on || (value == null && i === 0) ? 0 : -1) : undefined;
        return (
          <button
            key={item.id}
            type="button"
            data-id={item.id}
            role={radio ? 'radio' : undefined}
            aria-checked={radio ? on : undefined}
            aria-pressed={radio ? undefined : on}
            tabIndex={tabIndex}
            disabled={disabled}
            className={`tab ${on ? 'on' : ''}`}
            onClick={() => onChange(item.id)}
          >
            {item.label}
            {item.count != null && <span className="tab-count num">{item.count}</span>}
          </button>
        );
      })}
    </div>
  );
}
