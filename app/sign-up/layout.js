import ClerkShell from '@/components/ClerkShell';

export const metadata = { robots: { index: false, follow: true } };

export default function SignUpLayout({ children }) {
  return <ClerkShell>{children}</ClerkShell>;
}
