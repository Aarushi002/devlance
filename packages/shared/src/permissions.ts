/**
 * Staff permission codes. These are the ONLY permissions in the system; marketplace capabilities
 * (client / freelancer) are derived from profile ownership, not from roles.
 *
 * None of these grants access to private messages, private files, proposals or contracts.
 * Moderators see the evidence snapshot captured when a report was filed.
 */
export const StaffPermission = {
  USERS_READ: 'users.read',
  USERS_SUSPEND: 'users.suspend',
  JOBS_MODERATE: 'jobs.moderate',
  REVIEWS_MODERATE: 'reviews.moderate',
  REPORTS_READ: 'reports.read',
  REPORTS_MANAGE: 'reports.manage',
  TAXONOMY_MANAGE: 'taxonomy.manage',
  AUDIT_READ: 'audit.read',
  SECURITY_READ: 'security.read',
  SETTINGS_MANAGE: 'settings.manage',
  METRICS_READ: 'metrics.read',
  /** Super-administrator only: create staff roles and assign them. */
  ADMINS_MANAGE: 'admins.manage',
} as const;
export type StaffPermission = (typeof StaffPermission)[keyof typeof StaffPermission];
export const staffPermissionValues = Object.values(StaffPermission) as [
  StaffPermission,
  ...StaffPermission[],
];

export const staffPermissionLabels: Record<StaffPermission, string> = {
  'users.read': 'View user accounts',
  'users.suspend': 'Suspend and reactivate accounts',
  'jobs.moderate': 'Moderate job listings',
  'reviews.moderate': 'Moderate reviews',
  'reports.read': 'View reports',
  'reports.manage': 'Resolve reports',
  'taxonomy.manage': 'Manage categories and skills',
  'audit.read': 'View the administrative audit log',
  'security.read': 'View security events',
  'settings.manage': 'Change platform settings',
  'metrics.read': 'View platform metrics',
  'admins.manage': 'Manage administrators and staff roles',
};

/** Name of the built-in role created by migrations and assigned only through the CLI. */
export const SUPER_ADMIN_ROLE_NAME = 'Super administrator';
