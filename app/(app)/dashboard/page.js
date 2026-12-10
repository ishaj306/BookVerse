'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';
import { useToast } from '@/components/Feedback';
import FinishSheet from '@/components/FinishSheet';
import Heatmap from '@/components/Heatmap';
import NightScene from '@/components/NightScene';
import Reveal from '@/components/Reveal';
import { HomeSkeleton } from '@/components/Skeletons';
import { Failed } from '@/components/States';
import TagLink from '@/components/TagLink';
import TodayPanel from '@/components/TodayPanel';
import { Pearls } from '@/components/ornaments';
import { api, invalidate, localToday, useApi, useChanges } from '@/lib/client-api';
import { useMounted } from '@/lib/hooks';
import { withoutReading } from '@/lib/home-state';

/** What else shows the reader's books and pages, once a change here has landed. */
const refreshAround = () => invalidate('/api/library', '/api/analytics', '/api/constellation', '/api/folio/', '/api/insights');

function greeting(hour) {
  return hour < 5 ? 'Still up' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
}

const heroText = { color: 'rgba(255, 233, 240, 0.85)', fontSize: 17, lineHeight: 1.5, textShadow: '0 2px 18px rgba(10,4,12,.9)' };

export default function Dashboard() {
  // The greeting and the date depend on the reader's clock, so they wait for
  // the browser. Rendering them on the server would bake in the build time.
  const mounted = useMounted();
  const now = mounted ? new Date() : null;

  const toast = useToast();
  const today = localToday();
  const homeKey = `/api/home?today=${today}`;
  const user = useApi('/api/user');
  const home = useApi(homeKey);
  const [finishing, setFinishing] = useState(null);

  // Logging pages, starting and finishing books show at once and reach the server in order.
  const onError = useCallback((error) => toast(error.message, { tone: 'error' }), [toast]);
  const changes = useChanges(homeKey, { onError, onSettled: refreshAround });

  /** A book is finished: it leaves "reading" now, and the sheet asks how it went. */
  function finish(entry) {
    changes.apply(
      (current) => withoutReading(current, entry.book_id),
      () => api('/api/library', { method: 'PATCH', body: { id: entry.id, status: 'read', today } })
    );
    setFinishing(entry);
  }

  const a = home.data?.analytics;
  const stars = home.data?.stars || [];
  const edges = home.data?.edges || [];
  const inscriptions = home.data?.inscriptions || [];

  const name = (user.data?.data?.name || '').split(' ')[0];
  const reading = a?.currentlyReading?.[0];
  const goal = (a?.goals || []).find((g) => g.type === 'yearly_books');
  const loaded = Boolean(home.data);
  const hasBooks = stars.length > 0;

  let heroLine;
  if (reading) {
    heroLine = (
      <>
        You are reading <strong style={{ color: '#fff' }}>{reading.book?.title}</strong>
        {reading.book?.pages ? `, page ${Math.round(reading.progress || 0)} of ${reading.book.pages}` : ''}.
      </>
    );
  } else if (home.error && !loaded) {
    heroLine = 'We could not open your library just now.';
  } else if (!loaded) {
    heroLine = ' ';
  } else {
    heroLine = hasBooks ? 'Nothing on the nightstand tonight.' : 'Your sky is empty. Shelve a book and it becomes your first star.';
  }

  return (
    <>
      <section className="home-hero">
        <NightScene mode="compact" stars={stars} edges={edges} hrefFor={(star) => `/book/${star.id}`} label="Your night sky. Each star is a book in your library." />
        <div className="home-copy">
          <span className="eyebrow">{now ? now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }) : ' '}</span>
          <h1>{now ? greeting(now.getHours()) : 'Welcome back'}{name ? <>, <em>{name}</em></> : null}.</h1>
          <p style={heroText}>{heroLine}</p>
          <div className="row wrap">
            {reading ? (
              <Link className="btn btn-glow btn-sm" href={`/book/${reading.book_id}`}>Continue reading</Link>
            ) : home.error && !loaded ? (
              <button type="button" className="btn btn-glow btn-sm" onClick={home.reload}>Try again</button>
            ) : (
              <Link className="btn btn-glow btn-sm" href={hasBooks ? '/library' : '/discover'}>{hasBooks ? 'Choose a book' : 'Find a book'}</Link>
            )}
            <Link className="btn btn-line btn-sm" href="/constellation">Open the sky</Link>
          </div>
        </div>
      </section>

      <div className="page">
        {a ? (
          <>
            <TodayPanel home={home.data} today={today} changes={changes} onFinish={finish} />

            <Reveal className="stats-row">
              <div className="stat-cell"><span className="eyebrow">Books this year</span><span className="stat">{a.booksReadCount}</span></div>
              <div className="stat-cell"><span className="eyebrow">Pages</span><span className="stat">{a.totalPages.toLocaleString()}</span></div>
              <div className="stat-cell"><span className="eyebrow">Day streak</span><span className="stat">{a.streak.current}</span></div>
              <div className="stat-cell"><span className="eyebrow">Best streak</span><span className="stat">{a.streak.longest}</span></div>
            </Reveal>

            <Reveal className="stack" style={{ gap: 18 }}>
              <div className="row-between" style={{ alignItems: 'baseline' }}>
                <h2 className="h-sec">{goal ? <>{goal.current} of {goal.target} books</> : 'Your yearly goal'}</h2>
                {!goal && <Link className="link-arrow" href="/profile" style={{ fontWeight: 600 }}>Set a goal</Link>}
              </div>
              {goal ? (
                <>
                  <Pearls total={Math.min(goal.target, 60)} filled={Math.min(goal.current, goal.target, 60)} size={24} gap={6} />
                  <p className="muted" style={{ fontSize: 14 }}>{Math.max(0, goal.target - goal.current)} more pearls by 31 December.</p>
                </>
              ) : (
                <p className="muted">Set a target and every finished book becomes a pearl on your necklace.</p>
              )}
            </Reveal>

            <Reveal className="stack" style={{ gap: 14 }}>
              <div className="row-between" style={{ alignItems: 'baseline' }}>
                <h2 className="h-sec">Reading activity</h2>
                <span className="muted" style={{ fontSize: 13 }}>Last 26 weeks · <Link className="link-arrow" href="/insights" style={{ fontWeight: 600 }}>Your year</Link></span>
              </div>
              <Heatmap data={a.heatmapData} today={today} />
            </Reveal>

            <Reveal className="stack" style={{ gap: 6 }}>
              <div className="row-between" style={{ alignItems: 'baseline', marginBottom: 12 }}>
                <h2 className="h-sec">Recent inscriptions</h2>
                <span className="row" style={{ gap: 18 }}><Link className="link-arrow" href="/journal" style={{ fontWeight: 600 }}>All of them</Link><Link className="link-arrow" href="/journal/new" style={{ fontWeight: 600 }}>Write a new one</Link></span>
              </div>
              {inscriptions.length === 0 ? (
                <p className="muted" style={{ padding: '16px 0' }}>Nothing written yet. Open a book and say what you thought.</p>
              ) : (
                <div>
                  {inscriptions.map((entry) => (
                    <article key={entry.id} className="entry">
                      <div className="stack" style={{ gap: 4 }}>
                        <Link href={`/book/${entry.book_id}`} style={{ fontWeight: 600 }}>{entry.book_title || 'A book'}</Link>
                        <span className="muted" style={{ fontSize: 13 }}>{entry.page_number ? `Page ${entry.page_number}` : new Date(entry.created_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</span>
                      </div>
                      <div className="stack" style={{ gap: 10 }}>
                        <p className="quote">{entry.quote || entry.content}</p>
                        <div className="row wrap" style={{ gap: 6 }}>{(entry.tags || []).map((t) => <TagLink key={t} tag={t} />)}</div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </Reveal>
          </>
        ) : home.error ? (
          <Failed title="Your reading did not load" message={home.error} onRetry={home.reload} />
        ) : (
          <HomeSkeleton />
        )}
      </div>

      <FinishSheet open={Boolean(finishing)} onClose={() => setFinishing(null)} book={finishing?.book} entry={finishing} />
    </>
  );
}
