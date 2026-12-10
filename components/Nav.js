'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { useApi } from '@/lib/client-api';
import AddSheet from './AddSheet';
import Avatar from './Avatar';
import { Bow } from './ornaments';

const ICON = {
  home: 'M4 11l8-7 8 7v9H4z',
  library: 'M5 4h4v16H5zM11 4h4v16h-4zM17 6l3 .8-3.6 13.2-3-.8z',
  discover: 'M20 20l-4-4M11 5a6 6 0 100 12 6 6 0 000-12z',
  sky: 'M8 7l7-1M7 9l4 6M16 8l-3 7M6 5a2 2 0 100 4 2 2 0 000-4zM17 4a2 2 0 100 4 2 2 0 000-4zM12 14.5a2.5 2.5 0 100 5 2.5 2.5 0 000-5z',
  insights: 'M5 20V11M12 20V5M19 20v-7',
  pen: 'M4 20l4-1 11-11-3-3L5 16zM14 6l3 3',
  plus: 'M12 5v14M5 12h14',
};

/** The bar across the top of a desktop screen. */
const LINKS = [
  { href: '/dashboard', label: 'Home' },
  { href: '/library', label: 'Library' },
  { href: '/discover', label: 'Discover' },
  { href: '/journal', label: 'Journal' },
  { href: '/constellation', label: 'Constellation' },
  { href: '/insights', label: 'Insights' },
];

/** The tab bar on a phone: four places and the "+" in the middle (the "+" is also how you add a book). */
const TABS = [
  { href: '/dashboard', label: 'Home', icon: ICON.home },
  { href: '/library', label: 'Library', icon: ICON.library },
  { add: true },
  { href: '/journal', label: 'Journal', icon: ICON.pen },
  { href: '/constellation', label: 'Sky', icon: ICON.sky },
];

/** Pages that open on the night sky get a dark bar so the two join up. */
const DARK_ROUTES = ['/dashboard', '/constellation'];

const Svg = ({ d, size = 22, stroke = 1.8 }) => (
  <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
);

export default function Nav() {
  const pathname = usePathname();
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [sheet, setSheet] = useState(false);
  const { data } = useApi('/api/user');
  const user = data?.data;
  const dark = DARK_ROUTES.includes(pathname);

  const isOn = (href) =>
    pathname === href || (href === '/library' && pathname.startsWith('/book/')) || (href === '/journal' && (pathname.startsWith('/journal/') || pathname.startsWith('/tag/')));

  function search(event) {
    event.preventDefault();
    const q = query.trim();
    if (q) router.push(`/discover?q=${encodeURIComponent(q)}`);
  }

  return (
    <>
      <header className={`nav ${dark ? 'nav-dark' : ''}`}>
        <Link className="logo" href="/dashboard">
          <Bow width={40} />
          BookVerse
        </Link>
        <nav className="navlinks" aria-label="Main">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} className={isOn(l.href) ? 'on' : ''} aria-current={isOn(l.href) ? 'page' : undefined}>
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="nav-end">
          <form className="search" onSubmit={search} role="search">
            <Svg d={ICON.discover} size={18} stroke={2} />
            <input aria-label="Search for a book" placeholder="Search books, authors" value={query} onChange={(e) => setQuery(e.target.value)} />
          </form>
          <Link className="nav-icon" href="/discover" aria-label="Search for a book"><Svg d={ICON.discover} /></Link>
          <Link className="btn btn-primary btn-sm nav-cta" href="/journal/new">Inscribe</Link>
          <Link className="nav-icon nav-icon-solid" href="/journal/new" aria-label="Inscribe a thought"><Svg d={ICON.pen} /></Link>
          <Link href="/profile" aria-label="Your profile"><Avatar user={user} /></Link>
        </div>
      </header>

      <nav className="mtabs" aria-label="Main">
        {TABS.map((t) =>
          t.add ? (
            <button key="add" type="button" className="mtab-add" aria-haspopup="dialog" aria-label="Add a book, log pages or inscribe" onClick={() => setSheet(true)}>
              <Svg d={ICON.plus} size={26} stroke={2.2} />
            </button>
          ) : (
            <Link key={t.href} href={t.href} className={isOn(t.href) ? 'on' : ''} aria-current={isOn(t.href) ? 'page' : undefined}>
              <span className="ic"><Svg d={t.icon} /></span>
              {t.label}
            </Link>
          )
        )}
      </nav>

      <AddSheet open={sheet} onClose={() => setSheet(false)} />
    </>
  );
}
