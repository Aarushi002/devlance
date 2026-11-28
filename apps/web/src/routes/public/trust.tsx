import { seo } from '../../lib/seo';
import { TrustPage } from './static-pages';

export const meta = () =>
  seo({
    title: 'Trust and safety',
    description: 'The protections we have, and their limits.',
    path: '/trust-and-safety',
  });

export default TrustPage;
