import { clerkMiddleware, createRouteMatcher } from '@clerk/nextjs/server';

// Routes inside the matcher below that still don't need a signed-in user.
const isPublicRoute = createRouteMatcher([
  '/sign-in(.*)',   // Sign in
  '/sign-up(.*)',   // Sign up
  '/api/health',    // Health check
  '/mock(.*)',      // Development review mode (404s in production)
]);

export default clerkMiddleware(async (auth, request) => {
  // Development only: review mode (see /mock) lets the signed-in screens render
  // with sample data. Never active in a production build, and API routes still
  // check the user themselves.
  if (process.env.NODE_ENV !== 'production' && request.cookies.get('bv_mock')?.value === '1') {
    return;
  }

  if (!isPublicRoute(request)) {
    await auth.protect();
  }
});

export const config = {
  matcher: [
    // Run Clerk on everything except the public, static pages. Those never see the
    // proxy at all, so they are served straight from the CDN: the landing page
    // (the `.+` below needs at least one character after "/"), the privacy page,
    // Next internals, the generated metadata files (robots, sitemap, manifest, the
    // share image, the icons) and any file with a static extension.
    '/((?!_next|privacy/?$|robots\\.txt$|sitemap\\.xml$|manifest\\.webmanifest$|opengraph-image|twitter-image|apple-icon|pwa-icon|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest|txt|xml)).+)',
    // Always run for API routes
    '/(api|trpc)(.*)',
  ],
};
