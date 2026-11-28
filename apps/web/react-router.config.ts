import type { Config } from '@react-router/dev/config';

/**
 * SPA mode with prerendered public pages (ADR-010): marketing and legal pages are rendered to
 * static HTML at build time for fast first paint and SEO; everything else is client-rendered.
 */
export default {
  appDirectory: 'src',
  ssr: false,
  prerender: [
    '/',
    '/how-it-works',
    '/about',
    '/help',
    '/trust-and-safety',
    '/contact',
    '/categories',
    '/legal/terms',
    '/legal/privacy',
    '/legal/cookies',
    '/legal/community-guidelines',
    '/legal/acceptable-use',
    '/legal/prohibited-services',
    '/legal/payments-disclaimer',
  ],
} satisfies Config;
