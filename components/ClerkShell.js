import { ClerkProvider } from '@clerk/nextjs';

/**
 * Clerk, only where it is needed: the signed-in app and the sign-in / sign-up
 * pages. The landing page, the privacy page and the error pages never load
 * Clerk's scripts, which keeps the first visit light (about 130 KB less).
 *
 * The script versions are pinned in next.config.mjs (NEXT_PUBLIC_CLERK_JS_VERSION
 * and NEXT_PUBLIC_CLERK_UI_VERSION). Left unpinned, Clerk answers every page load
 * with a redirect that the browser may not cache.
 */
export default function ClerkShell({ children }) {
  return (
    <ClerkProvider
      appearance={{
        variables: {
          colorPrimary: '#a8234b',
          colorText: '#3a2028',
          borderRadius: '16px',
          fontFamily: 'var(--f-body), system-ui, sans-serif',
        },
      }}
    >
      {children}
    </ClerkProvider>
  );
}
