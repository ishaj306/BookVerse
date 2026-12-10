// @ts-check
/**
 * Where the site lives, for absolute URLs in metadata, the sitemap and share
 * previews. Set NEXT_PUBLIC_SITE_URL once the real domain exists; until then
 * Vercel's production URL is used, and localhost during development.
 */
function origin() {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL;
  if (explicit) return explicit.replace(/\/+$/, '');
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (vercel) return `https://${vercel}`;
  return 'http://localhost:3000';
}

export const SITE_URL = origin();
export const SITE_NAME = 'BookVerse';
export const SITE_TAGLINE = 'Your reading life, beautifully kept.';
export const SITE_DESCRIPTION =
  'A personal reading archive. Shelve what you read, write down what it made you feel, and watch the threads between your books light up a night sky.';

export const siteUrl = (path = '/') => new URL(path, `${SITE_URL}/`).toString();

/** Contact line for the privacy page. Prefer a real address once there is one. */
export const CONTACT_EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL || '';
export const REPO_URL = 'https://github.com/ishaj306/BookVerse';
