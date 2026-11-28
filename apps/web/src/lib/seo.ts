import { brand } from '@devlance/shared';

const SITE = (import.meta.env.VITE_PUBLIC_SITE_URL ?? 'http://localhost:5173').replace(/\/$/, '');

/** Per-route metadata: unique title, description, canonical URL and social tags. */
export function seo(options: {
  title: string;
  description?: string;
  path?: string;
  noindex?: boolean;
  jsonLd?: Record<string, unknown>;
}) {
  const title =
    options.title === brand.name
      ? `${brand.name} — ${brand.tagline}`
      : `${options.title} · ${brand.name}`;
  const description = options.description ?? brand.description;
  const tags: Record<string, unknown>[] = [
    { title },
    { name: 'description', content: description },
    { property: 'og:title', content: title },
    { property: 'og:description', content: description },
    { property: 'og:type', content: 'website' },
    { property: 'og:site_name', content: brand.name },
    { name: 'twitter:card', content: 'summary' },
  ];
  if (options.path) {
    tags.push({ tagName: 'link', rel: 'canonical', href: `${SITE}${options.path}` });
    tags.push({ property: 'og:url', content: `${SITE}${options.path}` });
  }
  if (options.noindex) tags.push({ name: 'robots', content: 'noindex, nofollow' });
  if (options.jsonLd) tags.push({ 'script:ld+json': options.jsonLd });
  return tags;
}

/** Private pages: never indexed (robots.txt is not a security control; the API is). */
export const privateMeta = (title: string) => seo({ title, noindex: true });

/** Updates the document title for client-rendered detail pages once their data has loaded. */
export function setDocumentTitle(title: string) {
  if (typeof document !== 'undefined') document.title = `${title} · ${brand.name}`;
}
