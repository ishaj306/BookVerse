import ClerkShell from '@/components/ClerkShell';

// A sign-in form is not something to find in a search engine.
export const metadata = { robots: { index: false, follow: true } };

export default function SignInLayout({ children }) {
  return <ClerkShell>{children}</ClerkShell>;
}
