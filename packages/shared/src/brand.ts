/**
 * Central brand and company configuration.
 *
 * Everything user-visible that identifies the business lives here so the provisional
 * name "DevLance" (not trademark-cleared) can be changed in one place. Environment-specific
 * values (URLs, domains) are NOT stored here: they come from environment configuration in
 * each app.
 */
export const brand = {
  name: 'DevLance',
  /** Short descriptor used in page titles and emails. */
  tagline: 'Software work, properly scoped.',
  description:
    'A marketplace for web, mobile and software development work. Post a scoped brief, compare proposals from developers, and run the project in one place.',
  company: {
    /** Registered company details are not finalised; shown only where legally required. */
    legalName: 'DevLance (company registration pending)',
    country: 'India',
    supportEmail: 'support@devlance.example',
    securityEmail: 'security@devlance.example',
    grievanceOfficer: 'To be appointed before launch',
  },
  /** Initial market defaults; every amount still carries its own ISO currency code. */
  defaults: {
    currency: 'INR',
    locale: 'en-IN',
    country: 'IN',
  },
} as const;

export type Brand = typeof brand;
