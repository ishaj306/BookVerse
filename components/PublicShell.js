import Link from 'next/link';
import Colophon from './Colophon';
import { Bow } from './ornaments';

/** A light frame for pages that are public and static (privacy). No Clerk, no sign-in state. */
export default function PublicShell({ children }) {
  return (
    <div className="app-shell">
      <header className="nav">
        <Link className="logo" href="/"><Bow width={40} />BookVerse</Link>
        <div className="nav-end">
          <Link className="btn btn-primary btn-sm" href="/sign-in">Sign in</Link>
        </div>
      </header>
      <main id="main" tabIndex={-1} style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>{children}</main>
      <Colophon />
    </div>
  );
}
