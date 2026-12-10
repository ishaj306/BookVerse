'use client';

import Link from 'next/link';
import { useId, useState } from 'react';
import { normalizeTag } from '@/lib/validate';
import TagLink from './TagLink';

/**
 * A book's tags as chips, with a box to add more.
 *
 * `tags` is [{ tag, source }]. A tag that is a quick tag ("book" or "both") can
 * be removed with its ×. One that only exists on an inscription belongs to what
 * was written, so it is shown but not removable here.
 *
 * `suggestions` is [{ tag, count }] (the reader's own tags, most used first).
 * With `linkTags`, each chip's name opens that tag's thread (for tags that
 * already exist; leave it off while choosing tags that are not saved yet).
 *
 * @param {object} props
 * @param {{ tag: string, source: string }[]} props.tags
 * @param {{ tag: string, count: number }[]} [props.suggestions]
 * @param {(tag: string) => void} props.onAdd
 * @param {(tag: string) => void} props.onRemove
 * @param {string} [props.id] id of the text box, so a <label htmlFor> can point at it
 * @param {string} [props.label] accessible name of the box
 * @param {string} [props.placeholder]
 * @param {boolean} [props.autoFocus]
 * @param {boolean} [props.linkTags]
 */
export default function TagEditor({ tags, suggestions = [], onAdd, onRemove, id, label = 'Add a tag', placeholder = 'Add a tag, press Enter', autoFocus = false, linkTags = false }) {
  const [text, setText] = useState('');
  const ownId = useId();
  const typed = normalizeTag(text);
  const have = new Set(tags.map((t) => t.tag));
  const offered = suggestions.filter((s) => !have.has(s.tag) && s.tag.startsWith(typed)).slice(0, 8);

  function commit(raw) {
    const tag = normalizeTag(raw);
    if (tag && !have.has(tag)) onAdd(tag);
    setText('');
  }

  function onKeyDown(event) {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      commit(text);
    } else if (event.key === 'Backspace' && !text) {
      const last = [...tags].reverse().find((t) => t.source !== 'inscription');
      if (last) onRemove(last.tag);
    }
  }

  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="tag-input">
        {tags.map((t) => {
          if (t.source === 'inscription') {
            const note = 'From something you wrote about this book';
            return linkTags
              ? <TagLink key={t.tag} tag={t.tag} className="tag tag-quiet" title={note} />
              : <span key={t.tag} className="tag tag-quiet" title={note}>{t.tag}</span>;
          }
          if (linkTags) {
            return (
              <span key={t.tag} className="tag tag-chip">
                <Link href={`/tag/${encodeURIComponent(t.tag)}`}>{t.tag}</Link>
                <button type="button" onClick={() => onRemove(t.tag)} aria-label={`Remove tag ${t.tag}`}>×</button>
              </span>
            );
          }
          return <button key={t.tag} type="button" className="tag" onClick={() => onRemove(t.tag)} aria-label={`Remove tag ${t.tag}`}>{t.tag} ×</button>;
        })}
        <input
          id={id || ownId}
          aria-label={label}
          placeholder={tags.length ? 'Add another' : placeholder}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          onBlur={() => text.trim() && commit(text)}
          maxLength={40}
          autoFocus={autoFocus}
          autoComplete="off"
        />
      </div>
      {offered.length > 0 && (
        <div className="pillrow" role="group" aria-label="Your other tags">
          {offered.map((s) => (
            <button key={s.tag} type="button" className="chip chip-small chip-outline" onClick={() => commit(s.tag)}>{s.tag}</button>
          ))}
        </div>
      )}
    </div>
  );
}
