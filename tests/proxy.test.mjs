import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import nextConfig from '../next.config.mjs';

const require = createRequire(import.meta.url);
// The same library Next compiles `config.matcher` with.
const { pathToRegexp } = require('next/dist/compiled/path-to-regexp');

// proxy.js imports Clerk, which only loads under a bundler, so read the `config`
// object literal out of the file (Next requires it to be a literal anyway).
const source = readFileSync(new URL('../proxy.js', import.meta.url), 'utf8');
const literal = source.slice(source.indexOf('export const config =') + 'export const config ='.length).trim().replace(/;\s*$/, '');
const config = new Function(`return (${literal})`)();
const patterns = config.matcher.map((m) => pathToRegexp(m));

const runs = (url) => patterns.some((re) => re.test(url));

test('public, static pages never run Clerk, so they can be served from the CDN', () => {
  for (const url of ['/', '/privacy', '/privacy/', '/robots.txt', '/sitemap.xml', '/manifest.webmanifest', '/opengraph-image', '/opengraph-image-abc123', '/apple-icon', '/pwa-icon/192', '/icon.svg', '/_next/static/chunks/a.js']) {
    assert.equal(runs(url), false, `${url} should skip the proxy`);
  }
});

test('the signed-in app, auth pages and every API route do run it', () => {
  for (const url of ['/dashboard', '/library', '/book/123', '/discover', '/constellation', '/insights', '/profile', '/journal/new', '/tag/gothic', '/sign-in', '/sign-up', '/sign-up/verify', '/api/library', '/api/health', '/api/export']) {
    assert.equal(runs(url), true, `${url} should go through the proxy`);
  }
  // Only the exact public paths are exempt, not anything that merely starts the same way.
  assert.equal(runs('/privacy-settings'), true);
});

test('Clerk script versions are pinned unless overridden', () => {
  assert.match(nextConfig.env.NEXT_PUBLIC_CLERK_JS_VERSION, /^\d+\.\d+\.\d+$/);
  assert.match(nextConfig.env.NEXT_PUBLIC_CLERK_UI_VERSION, /^\d+\.\d+\.\d+$/);
});

test('a signed-in visitor to the landing page is sent to the dashboard at the edge', async () => {
  const redirects = await nextConfig.redirects();
  const home = redirects.find((r) => r.source === '/');
  assert.ok(home, 'a redirect for / exists');
  assert.equal(home.destination, '/dashboard');
  assert.equal(home.permanent, false);
  const cookie = home.has.find((h) => h.type === 'cookie');
  assert.equal(cookie.key, '__client_uat');
  // The cookie is "0" when signed out and a timestamp when signed in.
  const re = new RegExp(`^${cookie.value}$`);
  assert.equal(re.test('0'), false);
  assert.equal(re.test('1759760000'), true);
});
