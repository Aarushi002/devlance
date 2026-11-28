import { seo } from '../../lib/seo';
import { CategoriesPage } from './static-pages';

export const meta = () =>
  seo({
    title: 'Service categories',
    description: 'All service categories and the skills in each.',
    path: '/categories',
  });

export default CategoriesPage;
