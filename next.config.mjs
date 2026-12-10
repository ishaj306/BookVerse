/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,

  // Clerk's browser scripts, pinned. Unpinned ("@6") they are fetched through a
  // redirect that is never cached; pinned they are immutable for a year. Bump
  // these now and then (see docs/GO-LIVE.md), or set the env vars to override.
  env: {
    NEXT_PUBLIC_CLERK_JS_VERSION: process.env.NEXT_PUBLIC_CLERK_JS_VERSION || '6.38.0',
    NEXT_PUBLIC_CLERK_UI_VERSION: process.env.NEXT_PUBLIC_CLERK_UI_VERSION || '1.39.0',
  },

  async redirects() {
    return [
      // Browsers ask for /favicon.ico regardless of the <link>; point them at the bow icon.
      { source: '/favicon.ico', destination: '/icon.svg', permanent: false },
      // Someone who is already signed in has no use for the landing page. Clerk keeps a
      // `__client_uat` cookie that is 0 when signed out and a timestamp when signed in, so
      // this is decided at the edge without running any code. If the cookie is ever
      // missing, they simply see the landing page and its buttons still work.
      {
        source: '/',
        has: [{ type: 'cookie', key: '__client_uat', value: '[1-9][0-9]*' }],
        destination: '/dashboard',
        permanent: false,
      },
    ];
  },

  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },
};

export default nextConfig;
