'use client';

import { useState } from 'react';
import { STATUSES, STATUS_LABELS } from '@/lib/client-api';

/**
 * What can be done to the books picked in the library: put them on a shelf (an
 * existing one, or a new one made on the spot) or move them to a reading status.
 * It sits at the bottom of the screen above the phone's tab bar.
 *
 * @param {object} props
 * @param {number} props.count books picked
 * @param {number} props.loaded books on screen that could be picked
 * @param {{ id: string, name: string }[]} props.shelves
 * @param {boolean} props.busy a change is being made
 * @param {() => void} props.onSelectAll
 * @param {(shelf: { id: string, name: string }) => void} props.onShelf
 * @param {(name: string) => void} props.onNewShelf make a shelf with this name and put the books on it
 * @param {(status: string) => void} props.onStatus
 * @param {() => void} props.onDone
 */
export default function BulkBar({ count, loaded, shelves, busy, onSelectAll, onShelf, onNewShelf, onStatus, onDone }) {
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');

  function pickShelf(event) {
    const value = event.target.value;
    event.target.value = '';
    if (value === '__new') return setNaming(true);
    const shelf = shelves.find((s) => s.id === value);
    if (shelf) onShelf(shelf);
  }

  function pickStatus(event) {
    const value = event.target.value;
    event.target.value = '';
    if (value) onStatus(value);
  }

  function createShelf(event) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    onNewShelf(trimmed);
    setNaming(false);
    setName('');
  }

  return (
    <div className="bulk-bar" role="region" aria-label="Actions for the selected books">
      <p className="bulk-count num" role="status">{count === 0 ? 'Pick some books' : `${count} selected`}</p>
      {count < loaded && <button type="button" className="link-quiet" onClick={onSelectAll}>Select all {loaded} shown</button>}

      {naming ? (
        <form className="bulk-new" onSubmit={createShelf}>
          <label className="sr-only" htmlFor="bulk-shelf-name">Name of the new shelf</label>
          <input id="bulk-shelf-name" className="input input-small" autoFocus maxLength={80} placeholder="Name the shelf" value={name} onChange={(e) => setName(e.target.value)} />
          <button type="submit" className="btn btn-soft btn-sm" disabled={!name.trim() || count === 0 || busy}>Create and add</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setNaming(false)}>Cancel</button>
        </form>
      ) : (
        <>
          <label className="sr-only" htmlFor="bulk-shelf">Add the selected books to a shelf</label>
          <select id="bulk-shelf" className="shelve-select bulk-select" defaultValue="" onChange={pickShelf} disabled={count === 0 || busy}>
            <option value="" disabled>Add to shelf…</option>
            {shelves.map((shelf) => <option key={shelf.id} value={shelf.id}>{shelf.name}</option>)}
            <option value="__new">+ New shelf…</option>
          </select>
          <label className="sr-only" htmlFor="bulk-status">Change the status of the selected books</label>
          <select id="bulk-status" className="shelve-select bulk-select" defaultValue="" onChange={pickStatus} disabled={count === 0 || busy}>
            <option value="" disabled>Mark as…</option>
            {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
          </select>
        </>
      )}

      <button type="button" className="btn btn-primary btn-sm bulk-done" onClick={onDone}>Done</button>
    </div>
  );
}
