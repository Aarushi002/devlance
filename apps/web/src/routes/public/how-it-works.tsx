import { seo } from '../../lib/seo';
import { HowItWorksPage } from './static-pages';

export const meta = () =>
  seo({
    title: 'How it works',
    description: 'How a project runs on the platform, from brief to completed contract.',
    path: '/how-it-works',
  });

export default HowItWorksPage;
