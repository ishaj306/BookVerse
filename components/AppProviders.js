'use client';

import { SWRConfig } from 'swr';
import { swrOptions } from '@/lib/client-api';
import { FeedbackProvider } from './Feedback';

/** What every signed-in screen shares: one data cache, and toasts and confirmations. */
export default function AppProviders({ children }) {
  return (
    <SWRConfig value={swrOptions}>
      <FeedbackProvider>{children}</FeedbackProvider>
    </SWRConfig>
  );
}
