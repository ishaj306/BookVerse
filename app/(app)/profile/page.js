'use client';

import { SignOutButton, useClerk } from '@clerk/nextjs';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import Avatar from '@/components/Avatar';
import { useConfirm, useToast } from '@/components/Feedback';
import GoodreadsImport from '@/components/GoodreadsImport';
import Reveal from '@/components/Reveal';
import { ProfileSkeleton } from '@/components/Skeletons';
import { ErrorNote, Skeleton } from '@/components/States';
import { Pearls } from '@/components/ornaments';
import { api, downloadExport, invalidate, useApi } from '@/lib/client-api';

function GoalBlock({ title, type, unit, goal, year, onSaved, setError }) {
  const [target, setTarget] = useState('');
  const [saving, setSaving] = useState(false);

  async function save(event) {
    event.preventDefault();
    const n = parseInt(target, 10);
    if (!n) return;
    setSaving(true);
    try {
      await api('/api/goals', { method: 'POST', body: { type, target: n, year } });
      setTarget('');
      onSaved();
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  const beads = Math.min(type === 'yearly_books' ? goal?.target || 0 : 40, 60);
  const percent = goal ? Math.min(100, Math.round((goal.current / goal.target) * 100)) : 0;

  return (
    <Reveal className="block stack" style={{ gap: 16 }}>
      <div className="row-between" style={{ alignItems: 'baseline' }}>
        <div className="stack" style={{ gap: 6 }}>
          <span className="eyebrow">Yearly goal · {title}</span>
          <h2 className="h-sec num">{goal ? `${goal.current.toLocaleString()} of ${goal.target.toLocaleString()}` : 'Not set yet'}</h2>
        </div>
        {goal && <span className="stat" style={{ fontSize: 44, color: 'var(--rose-dark)' }}>{percent}%</span>}
      </div>
      {goal && <Pearls total={beads} filled={Math.round((percent / 100) * beads)} size={type === 'yearly_books' ? 24 : 15} gap={5} tone={type === 'yearly_books' ? 'deep' : 'rose'} />}
      <form className="row wrap" onSubmit={save}>
        <label className="sr-only" htmlFor={`goal-${type}`}>{title} target</label>
        <input id={`goal-${type}`} className="input input-small" style={{ maxWidth: 190 }} inputMode="numeric" placeholder={`Target ${unit}`} value={target} onChange={(e) => setTarget(e.target.value.replace(/\D/g, ''))} />
        <button className="btn btn-soft btn-sm" type="submit" disabled={saving || !target}>{goal ? 'Change goal' : 'Set goal'}</button>
      </form>
    </Reveal>
  );
}

function ProfileForm({ profile, onSaved, setError }) {
  const [name, setName] = useState(profile?.name || '');
  const [bio, setBio] = useState(profile?.bio || '');
  const [saved, setSaved] = useState(false);

  async function save(event) {
    event.preventDefault();
    setError(null);
    setSaved(false);
    try {
      await api('/api/user', { method: 'PATCH', body: { name, bio } });
      setSaved(true);
      onSaved();
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <form className="stack" style={{ gap: 14 }} onSubmit={save}>
      <div className="field"><label htmlFor="name">Display name</label><input id="name" className="input" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></div>
      <div className="field"><label htmlFor="bio">Bio</label><textarea id="bio" className="input" rows={3} maxLength={500} value={bio} onChange={(e) => setBio(e.target.value)} /></div>
      <div className="row">
        <button className="btn btn-primary btn-sm" type="submit">Save changes</button>
        {saved && <span className="muted" role="status" style={{ fontSize: 14 }}>Saved.</span>}
      </div>
    </form>
  );
}

/** The sky remembers where every star was put; this lets a tangled one be laid out afresh. */
function SkyBlock({ setError }) {
  const confirm = useConfirm();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function layOutAgain() {
    const ok = await confirm({
      title: 'Lay out your sky again?',
      body: 'Every star goes back to a fresh place, found from the threads between your books. Stars you dragged to a place of your own are forgotten. Your books, tags and ribbons are not touched.',
      confirmLabel: 'Lay it out again',
    });
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      await api('/api/constellation/layout', { method: 'DELETE' });
      invalidate('/api/constellation');
      toast('Your sky will be laid out afresh the next time you open it');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Reveal className="block stack" style={{ gap: 14 }}>
      <h2 className="h-sec">Your sky</h2>
      <p className="muted" style={{ lineHeight: 1.6 }}>
        Each star stays where it was put, so your constellation looks the same every time and a new book is placed among the old ones. If it has become tangled, you can have it laid out again.
      </p>
      <div className="row wrap">
        <button type="button" className="btn btn-soft btn-sm" onClick={layOutAgain} disabled={busy}>Lay out my sky again</button>
      </div>
    </Reveal>
  );
}

/** Taking your data with you, and leaving. Both are promised on the privacy page. */
function DataBlock({ setError }) {
  const confirm = useConfirm();
  const toast = useToast();
  const router = useRouter();
  const { signOut } = useClerk();
  const [busy, setBusy] = useState(false);

  async function download() {
    setBusy(true);
    setError(null);
    try {
      await downloadExport();
      toast('Your data was saved to a file');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function deleteAccount() {
    const ok = await confirm({
      title: 'Delete your account?',
      body: 'This permanently deletes your library, inscriptions, reading sessions, shelves and threads, and your sign-in account. It cannot be undone. Download your data first if you want to keep it.',
      requireText: 'delete',
      confirmLabel: 'Delete everything',
      tone: 'danger',
    });
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      await api('/api/account', { method: 'DELETE', body: { confirm: 'delete' } });
      try {
        await signOut({ redirectUrl: '/' });
      } catch {
        // The account is already gone, so there is no session left to end.
        router.replace('/');
      }
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  return (
    <Reveal className="block stack" style={{ gap: 14 }}>
      <h2 className="h-sec">Your data</h2>
      <p className="muted" style={{ lineHeight: 1.6 }}>
        Everything you have kept here belongs to you. Take a copy any time, or remove it all. <Link href="/privacy" style={{ fontWeight: 600 }}>How it is handled</Link>.
      </p>
      <div className="row wrap">
        <button type="button" className="btn btn-soft btn-sm" onClick={download} disabled={busy}>Download my data</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={deleteAccount} disabled={busy}>Delete my account</button>
      </div>
    </Reveal>
  );
}

function ShelfRow({ shelf, onRename, onDelete }) {
  const [name, setName] = useState(null);

  if (name !== null) {
    return (
      <form className="row" style={{ gap: 6 }} onSubmit={(event) => { event.preventDefault(); if (name.trim()) { onRename(shelf, name.trim()); setName(null); } }}>
        <label className="sr-only" htmlFor={`rename-${shelf.id}`}>Shelf name</label>
        <input id={`rename-${shelf.id}`} className="input input-small" autoFocus maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn btn-soft btn-sm" type="submit" disabled={!name.trim()}>Save</button>
        <button className="btn btn-ghost btn-sm" type="button" onClick={() => setName(null)}>Cancel</button>
      </form>
    );
  }
  return (
    <div className="shelf-item" style={{ cursor: 'default' }}>
      <span className="pearl pearl-rose" />{shelf.name}<span className="count num">{shelf.book_count}</span>
      <button type="button" className="link-quiet" onClick={() => setName(shelf.name)} aria-label={`Rename shelf ${shelf.name}`}>Rename</button>
      <button type="button" className="link-quiet" onClick={() => onDelete(shelf)} aria-label={`Delete shelf ${shelf.name}`}>Delete</button>
    </div>
  );
}

export default function Profile() {
  const year = new Date().getFullYear();
  const confirm = useConfirm();
  const toast = useToast();
  const user = useApi('/api/user');
  const goals = useApi(`/api/goals?year=${year}`);
  const shelves = useApi('/api/shelves');
  const [error, setError] = useState(null);

  const profile = user.data?.data;
  const goalOf = (type) => (goals.data?.data || []).find((g) => g.type === type);

  async function removeShelf(shelf) {
    const ok = await confirm({
      title: `Delete “${shelf.name}”?`,
      body: 'The shelf goes away. The books on it stay in your library.',
      confirmLabel: 'Delete shelf',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await api('/api/shelves', { method: 'DELETE', body: { id: shelf.id } });
      toast(`Deleted ${shelf.name}`);
      shelves.reload();
    } catch (e) {
      setError(e.message);
    }
  }

  async function renameShelf(shelf, name) {
    try {
      await api('/api/shelves', { method: 'PATCH', body: { id: shelf.id, name } });
      shelves.reload();
    } catch (e) {
      setError(e.message);
    }
  }

  if (user.loading) return <ProfileSkeleton />;

  return (
    <div className="page">
      <ErrorNote message={error || user.error || goals.error || shelves.error} />

      <header className="profile-head">
        <Avatar user={profile} size={96} />
        <div className="stack" style={{ gap: 8, flex: 1, minWidth: 220 }}>
          <span className="eyebrow">Your profile{profile?.created_at ? ` · reading since ${new Date(profile.created_at).getFullYear()}` : ''}</span>
          <h1 className="h-page" style={{ fontSize: 'clamp(40px, 6vw, 64px)' }}>{profile?.name || 'Reader'}</h1>
          <p className="muted" style={{ maxWidth: '52ch' }}>{profile?.bio || 'Add a short bio below.'}</p>
        </div>
        <div className="page-head-actions">
          <Link className="btn btn-soft btn-sm" href="/insights">Your year in reading</Link>
          <SignOutButton redirectUrl="/"><button type="button" className="btn btn-ghost btn-sm">Sign out</button></SignOutButton>
        </div>
      </header>

      <div className="grid g-main" style={{ gap: 'clamp(32px, 6vw, 72px)' }}>
        <div className="stack" style={{ gap: 36 }}>
          {goals.loading ? <Skeleton h={260} r={12} /> : (
            <>
              <GoalBlock title="Books" type="yearly_books" unit="books" goal={goalOf('yearly_books')} year={year} onSaved={goals.reload} setError={setError} />
              <GoalBlock title="Pages" type="yearly_pages" unit="pages" goal={goalOf('yearly_pages')} year={year} onSaved={goals.reload} setError={setError} />
            </>
          )}
          <GoodreadsImport />
        </div>

        <div className="stack" style={{ gap: 36 }}>
          <Reveal className="block stack" style={{ gap: 16 }}>
            <h2 className="h-sec">Details</h2>
            <ProfileForm key={profile?.id} profile={profile} onSaved={user.reload} setError={setError} />
          </Reveal>

          <Reveal className="block stack" style={{ gap: 12 }}>
            <h2 className="h-sec">My shelves</h2>
            {(shelves.data?.data || []).length === 0 && <p className="muted">No shelves yet. Create one from the Library.</p>}
            {(shelves.data?.data || []).map((s) => (
              <ShelfRow key={s.id} shelf={s} onRename={renameShelf} onDelete={removeShelf} />
            ))}
          </Reveal>

          <SkyBlock setError={setError} />
          <DataBlock setError={setError} />
        </div>
      </div>
    </div>
  );
}
