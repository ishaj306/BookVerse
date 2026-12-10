import AppProviders from '@/components/AppProviders';
import ClerkShell from '@/components/ClerkShell';
import Colophon from '@/components/Colophon';
import Nav from '@/components/Nav';

export default function AppLayout({ children }) {
  return (
    <ClerkShell>
      <AppProviders>
        <div className="app-shell">
          <Nav />
          <main id="main" tabIndex={-1} style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>{children}</main>
          <Colophon />
        </div>
      </AppProviders>
    </ClerkShell>
  );
}
