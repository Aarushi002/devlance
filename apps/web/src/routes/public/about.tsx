import { seo } from '../../lib/seo';
import { AboutPage } from './static-pages';

export const meta = () =>
  seo({ title: 'About', description: 'Why the platform exists and how it works.', path: '/about' });

export default AboutPage;
