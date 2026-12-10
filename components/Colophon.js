import Link from 'next/link';
import { toRoman } from '@/lib/roman';

/** The footer line. The year is worked out when the page is built, so it never goes stale by hand. */
export default function Colophon() {
  return (
    <footer className="footer">
      <span className="serif" style={{ fontSize: 22, fontWeight: 700, color: 'var(--rose-deep)' }}>BookVerse</span>
      <span>
        © {toRoman(new Date().getFullYear())} · Kept with care ·{' '}
        <Link href="/privacy" style={{ fontWeight: 600, textDecoration: 'underline', textUnderlineOffset: 3 }}>Privacy</Link>
      </span>
    </footer>
  );
}
