import { SITE_DESCRIPTION, SITE_NAME } from '@/lib/site';

/** Lets a phone add BookVerse to the home screen and open it like an app. */
export default function manifest() {
  return {
    name: `${SITE_NAME}: your reading life, beautifully kept`,
    short_name: SITE_NAME,
    description: SITE_DESCRIPTION,
    start_url: '/dashboard',
    scope: '/',
    display: 'standalone',
    background_color: '#170b1b',
    theme_color: '#fff8f6',
    categories: ['books', 'lifestyle', 'productivity'],
    icons: [
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
      { src: '/pwa-icon/192', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/pwa-icon/512', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/pwa-icon/maskable', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
