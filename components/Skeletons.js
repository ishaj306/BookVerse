import { Skeleton } from './States';

/**
 * Loading placeholders that take the same room as the real thing, so nothing
 * jumps when the content arrives. Each returns a fragment of blocks, to sit
 * directly inside a `.page` (which spaces them).
 */

const Status = ({ label }) => <span className="sr-only" role="status">{label}</span>;

export function StatsSkeleton() {
  return (
    <div className="stats-row" aria-hidden="true">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="stat-cell"><Skeleton w={92} h={12} /><Skeleton w={84} h={52} r={8} /></div>
      ))}
    </div>
  );
}

/** The home page below the sky: numbers, the goal, the activity grid. */
export function HomeSkeleton() {
  return (
    <>
      <Status label="Loading your reading" />
      <StatsSkeleton />
      <div className="stack" style={{ gap: 18 }} aria-hidden="true">
        <Skeleton w="min(300px, 70%)" h={40} r={10} />
        <Skeleton w="min(520px, 100%)" h={24} r={12} />
      </div>
      <div className="stack" style={{ gap: 14 }} aria-hidden="true">
        <Skeleton w="min(240px, 60%)" h={40} r={10} />
        <Skeleton w="min(760px, 100%)" h={124} r={8} />
      </div>
    </>
  );
}

/** Rows of books waiting on their ledges. */
export function ShelfSkeleton({ rows = 2, perRow = 6 }) {
  const heights = [150, 170, 142, 176, 158, 150];
  return (
    <div className="shelves" aria-hidden="true">
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="shelf-row">
          <div className="shelf-books" style={{ minHeight: 170 }}>
            {Array.from({ length: perRow }, (_, i) => <Skeleton key={i} w={84} h={heights[(i + r) % heights.length]} r={8} />)}
          </div>
          <div className="ledge wood" style={{ animation: 'none', opacity: 0.55 }} />
        </div>
      ))}
    </div>
  );
}

/** The library: tabs, the shelf chips, and two shelves. */
export function LibrarySkeleton() {
  return (
    <>
      <Status label="Loading your library" />
      <div className="tabs" aria-hidden="true" style={{ gap: 28, paddingBottom: 12 }}>
        {[48, 96, 84, 56, 70].map((w, i) => <Skeleton key={i} w={w} h={20} r={8} />)}
      </div>
      <div className="pillrow" aria-hidden="true">
        {[64, 96, 118, 104].map((w, i) => <Skeleton key={i} w={w} h={32} r={999} />)}
      </div>
      <ShelfSkeleton />
    </>
  );
}

/** A book's own page: the cover on the left, its details on the right. */
export function FolioSkeleton() {
  return (
    <div className="folio" aria-busy="true">
      <Status label="Opening this book" />
      <Skeleton h={420} r={12} />
      <div className="stack" style={{ gap: 18 }}>
        <Skeleton w={140} h={12} />
        <Skeleton w="80%" h={72} r={10} />
        <Skeleton w={200} h={16} />
        <Skeleton w="min(420px, 100%)" h={34} r={999} />
        <Skeleton w="100%" h={6} r={3} />
        <Skeleton w="min(380px, 100%)" h={44} r={999} />
        <Skeleton h={96} r={12} />
      </div>
    </div>
  );
}

/** Search results while they are being found. */
export function DiscoverSkeleton() {
  return (
    <div className="masonry" aria-busy="true">
      <Status label="Searching the stacks" />
      {[300, 240, 280, 220, 300, 260, 240, 290].map((h, i) => (
        <div key={i} className="stack book-fig" style={{ gap: 10 }}><Skeleton h={h} r={10} /><Skeleton w="70%" h={14} /><Skeleton w="45%" h={12} /></div>
      ))}
    </div>
  );
}

/** Insights: the numbers, the bars and the genre meters. */
export function InsightsSkeleton() {
  return (
    <>
      <Status label="Loading your year" />
      <StatsSkeleton />
      <div className="grid g-main" aria-hidden="true">
        <div className="stack" style={{ gap: 18 }}>
          <Skeleton w={240} h={40} r={10} />
          <Skeleton h={240} r={12} />
        </div>
        <div className="stack" style={{ gap: 18 }}>
          <Skeleton w={160} h={40} r={10} />
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} h={34} r={999} />)}
        </div>
      </div>
    </>
  );
}

/** The writing page, before the library has arrived. */
export function ComposerSkeleton() {
  return (
    <div className="page page-narrow">
      <Status label="Opening the page" />
      <div className="row" style={{ gap: 20, alignItems: 'flex-end' }} aria-hidden="true">
        <Skeleton w={68} h={102} r={6} />
        <div className="stack" style={{ gap: 12, flex: 1 }}><Skeleton w={110} h={12} /><Skeleton w="70%" h={52} r={10} /></div>
      </div>
      <Skeleton h={50} r={14} />
      <Skeleton h={150} r={12} />
      <Skeleton h={50} r={14} />
    </div>
  );
}

/** The profile page, before the details arrive. */
export function ProfileSkeleton() {
  return (
    <div className="page">
      <Status label="Loading your profile" />
      <div className="profile-head" aria-hidden="true">
        <Skeleton w={96} h={96} r={999} />
        <div className="stack" style={{ gap: 10, flex: 1, minWidth: 220 }}><Skeleton w={150} h={12} /><Skeleton w="min(360px, 80%)" h={56} r={10} /></div>
      </div>
      <div className="grid g-main" aria-hidden="true">
        <div className="stack" style={{ gap: 28 }}><Skeleton h={130} r={12} /><Skeleton h={130} r={12} /></div>
        <div className="stack" style={{ gap: 28 }}><Skeleton h={200} r={12} /><Skeleton h={120} r={12} /></div>
      </div>
    </div>
  );
}
