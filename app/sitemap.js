import { siteUrl } from '@/lib/site';

export default function sitemap() {
  const built = new Date();
  return [
    { url: siteUrl('/'), lastModified: built, changeFrequency: 'monthly', priority: 1 },
    { url: siteUrl('/privacy'), lastModified: built, changeFrequency: 'yearly', priority: 0.3 },
  ];
}
