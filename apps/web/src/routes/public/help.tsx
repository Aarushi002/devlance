import { seo } from '../../lib/seo';
import { HelpPage } from './static-pages';

export const meta = () =>
  seo({
    title: 'Help centre',
    description: 'Answers to common questions about hiring, freelancing and accounts.',
    path: '/help',
  });

export default HelpPage;
