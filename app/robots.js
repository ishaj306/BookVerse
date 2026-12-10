import { SITE_URL } from '@/lib/site';

/**
 * Only the landing page and the privacy page are for search engines. The rest
 * of the site is one person's private library behind a sign-in.
 */
export default function robots() {
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/privacy'],
        disallow: ['/api/', '/dashboard', '/library', '/book/', '/discover', '/constellation', '/insights', '/journal', '/tag/', '/profile', '/sign-in', '/sign-up'],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
