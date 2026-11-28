import { seo } from '../../lib/seo';
import { ContactPage } from './static-pages';

export const meta = () =>
  seo({ title: 'Contact', description: 'Contact the team.', path: '/contact' });

export default ContactPage;
