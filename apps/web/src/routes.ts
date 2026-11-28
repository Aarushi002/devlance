import { index, layout, prefix, route, type RouteConfig } from '@react-router/dev/routes';

/** Every route is code-split automatically by the React Router Vite plugin. */
export default [
  layout('components/layout/public-layout.tsx', [
    index('routes/public/home.tsx'),
    route('jobs', 'routes/public/jobs.tsx'),
    route('jobs/:id', 'routes/public/job-detail.tsx'),
    route('freelancers', 'routes/public/freelancers.tsx'),
    route('freelancers/:id', 'routes/public/freelancer-profile.tsx'),
    route('categories', 'routes/public/categories.tsx'),
    route('how-it-works', 'routes/public/how-it-works.tsx'),
    route('about', 'routes/public/about.tsx'),
    route('contact', 'routes/public/contact.tsx'),
    route('help', 'routes/public/help.tsx'),
    route('trust-and-safety', 'routes/public/trust.tsx'),
    route('legal/:doc', 'routes/public/legal.tsx'),
  ]),

  layout('routes/auth/auth-layout.tsx', [
    route('sign-in', 'routes/auth/sign-in.tsx'),
    route('sign-in/two-factor', 'routes/auth/two-factor.tsx'),
    route('sign-up', 'routes/auth/sign-up.tsx'),
    route('verify-email', 'routes/auth/verify-email.tsx'),
    route('forgot-password', 'routes/auth/forgot-password.tsx'),
    route('reset-password', 'routes/auth/reset-password.tsx'),
  ]),

  ...prefix('app', [
    layout('components/layout/app-layout.tsx', [
      index('routes/app/dashboard.tsx'),
      route('onboarding', 'routes/app/onboarding.tsx'),
      route('client/jobs', 'routes/app/client-jobs.tsx'),
      route('client/jobs/new', 'routes/app/job-editor.tsx', { id: 'job-new' }),
      route('client/jobs/:id/edit', 'routes/app/job-editor.tsx', { id: 'job-edit' }),
      route('client/jobs/:id', 'routes/app/client-job.tsx'),
      route('client/jobs/:jobId/proposals/:id', 'routes/app/proposal.tsx', {
        id: 'proposal-client',
      }),
      route('jobs/:id/apply', 'routes/app/apply.tsx'),
      route('proposals', 'routes/app/proposals.tsx'),
      route('proposals/:id', 'routes/app/proposal.tsx', { id: 'proposal-freelancer' }),
      route('invitations', 'routes/app/invitations.tsx'),
      route('saved-jobs', 'routes/app/saved-jobs.tsx'),
      route('contracts', 'routes/app/contracts.tsx'),
      route('contracts/:id', 'routes/app/contract.tsx'),
      route('messages', 'routes/app/messages.tsx', { id: 'messages-index' }),
      route('messages/:id', 'routes/app/messages.tsx', { id: 'messages-thread' }),
      route('notifications', 'routes/app/notifications.tsx'),
      route('profile', 'routes/app/profile.tsx'),
      route('settings', 'routes/app/settings.tsx'),
    ]),
  ]),

  ...prefix('admin', [
    layout('routes/admin/admin-layout.tsx', [
      index('routes/admin/overview.tsx'),
      route('users', 'routes/admin/users.tsx'),
      route('users/:id', 'routes/admin/user.tsx'),
      route('jobs', 'routes/admin/jobs.tsx'),
      route('reports', 'routes/admin/reports.tsx'),
      route('reviews', 'routes/admin/reviews.tsx'),
      route('taxonomy', 'routes/admin/taxonomy.tsx'),
      route('audit', 'routes/admin/audit.tsx'),
      route('security', 'routes/admin/security.tsx'),
      route('settings', 'routes/admin/settings.tsx'),
      route('staff', 'routes/admin/staff.tsx'),
    ]),
  ]),

  route('*', 'routes/not-found.tsx'),
] satisfies RouteConfig;
