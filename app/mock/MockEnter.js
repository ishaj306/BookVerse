'use client';

import { useRouter } from 'next/navigation';

const COOKIES = ['bv_mock_empty', 'bv_mock_big'];

/** Switches the development-only sample-data mode on or off. */
export default function MockEnter() {
  const router = useRouter();

  /** @param {'sample' | 'empty' | 'big'} mode */
  function enter(mode) {
    document.cookie = 'bv_mock=1; path=/; max-age=86400; samesite=lax';
    // Only the chosen mode's cookie is set; the others are cleared.
    for (const name of COOKIES) {
      const on = name === `bv_mock_${mode}`;
      document.cookie = `${name}=${on ? 1 : ''}; path=/; max-age=${on ? 86400 : 0}; samesite=lax`;
    }
    router.push('/dashboard');
  }

  function leave() {
    for (const name of ['bv_mock', ...COOKIES]) document.cookie = `${name}=; path=/; max-age=0; samesite=lax`;
    router.push('/');
  }

  return (
    <main className="page" style={{ maxWidth: 560, minHeight: '100svh', justifyContent: 'center' }}>
      <span className="eyebrow">Development only</span>
      <h1 className="h-page">Review mode</h1>
      <p className="muted" style={{ lineHeight: 1.6 }}>
        Look at every signed-in screen with sample books, no login and no database. Nothing you do here is saved.
        This page does not exist in a production build.
      </p>
      <div className="row wrap">
        <button type="button" className="btn btn-primary" onClick={() => enter('sample')}>Enter with sample data</button>
        <button type="button" className="btn btn-soft" onClick={() => enter('empty')}>Enter as a brand new reader</button>
        <button type="button" className="btn btn-soft" onClick={() => enter('big')}>Enter with 1,000 books</button>
        <button type="button" className="btn btn-ghost" onClick={leave}>Leave review mode</button>
      </div>
    </main>
  );
}
