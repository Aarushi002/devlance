import { brand } from '@devlance/shared';

/**
 * DRAFT legal documents (owner decision C2). They are written to describe how the product
 * actually works, but they have NOT been reviewed by a lawyer and must be approved by the
 * owner and qualified counsel before production publication. Company details come from
 * the central brand configuration.
 */
export interface LegalDoc {
  slug: string;
  title: string;
  summary: string;
  sections: { heading: string; body: string[] }[];
}

const name = brand.name;
const company = brand.company.legalName;
const support = brand.company.supportEmail;

export const LEGAL_LAST_UPDATED = '28 November 2026 (draft)';

export const LEGAL_DOCS: LegalDoc[] = [
  {
    slug: 'terms',
    title: 'Terms of service',
    summary: `The agreement between you and ${company} for using ${name}.`,
    sections: [
      {
        heading: 'Who we are',
        body: [
          `${name} is operated by ${company}, based in ${brand.company.country}. Registration details will be added before launch.`,
        ],
      },
      {
        heading: 'What the service is',
        body: [
          `${name} is a marketplace where clients post software projects and independent developers ("freelancers") propose to do the work. We provide tools for posting jobs, proposals, contracts, messaging and reviews.`,
          `${name} is not a party to agreements between clients and freelancers, does not employ freelancers, and does not guarantee the quality, safety or legality of any job or work.`,
        ],
      },
      {
        heading: 'Accounts',
        body: [
          'You must be at least 18 years old and able to form a binding contract. You must give accurate information and keep your sign-in details secure.',
          'One person may hold one account. An account may be used both to hire and to freelance.',
        ],
      },
      {
        heading: 'Payments',
        body: [
          `In this release ${name} does not process, hold, escrow or guarantee any payment. Payment terms are agreed directly between client and freelancer, who are each responsible for them, including any taxes.`,
        ],
      },
      {
        heading: 'Acceptable use',
        body: [
          'You agree to follow the Community guidelines, the Acceptable use policy and the Prohibited services policy. We may remove content and suspend accounts that break them.',
        ],
      },
      {
        heading: 'Content you provide',
        body: [
          'You keep ownership of what you post. You give us a licence to host and display it as needed to run the service. You are responsible for having the rights to anything you upload.',
          'Ownership of work delivered under a contract is agreed between client and freelancer in that contract.',
        ],
      },
      {
        heading: 'Suspension and termination',
        body: [
          'We may suspend or close accounts that break these terms or put other users at risk, as described in the Account suspension and termination policy. You may close your account at any time from Settings.',
        ],
      },
      {
        heading: 'Liability',
        body: [
          'To the extent permitted by law, the service is provided "as is". Limitations of liability will be finalised with legal counsel before launch.',
        ],
      },
      {
        heading: 'Governing law',
        body: [
          'These terms are intended to be governed by the laws of India. Jurisdiction and dispute-resolution clauses require legal review.',
        ],
      },
      { heading: 'Contact', body: [`Questions about these terms: ${support}.`] },
    ],
  },
  {
    slug: 'privacy',
    title: 'Privacy policy',
    summary: 'What personal data we collect, why, how long we keep it and your rights.',
    sections: [
      {
        heading: 'Our approach',
        body: [
          'We collect only the data needed to run the marketplace. This policy is drafted with the Digital Personal Data Protection Act, 2023 and its rules in mind, and with internationally recognised privacy principles. It has not yet been reviewed by counsel.',
        ],
      },
      {
        heading: 'Data we collect',
        body: [
          'Account data: name, email address, password (stored only as a one-way hash), and two-factor authentication settings.',
          'Profile data you choose to publish: headline, biography, skills, experience, portfolio, links, country and city.',
          'Marketplace activity: jobs, proposals, contracts, messages, reviews, reports and files you upload.',
          'Security data: sign-in times, IP addresses and browser information, used to protect accounts and detect abuse.',
          'We do not collect government identity documents or payment card details.',
        ],
      },
      {
        heading: 'How we use it',
        body: [
          'To provide the service, keep accounts secure, prevent fraud and spam, respond to reports, send transactional emails you can control in Settings, and meet legal obligations. We do not sell personal data and do not use it for advertising.',
        ],
      },
      {
        heading: 'Who can see what',
        body: [
          'Public profile fields are visible according to your visibility setting. Proposals, contracts, messages and files are visible only to the people involved. Administrators cannot read private messages; moderators see only what is attached to a report.',
        ],
      },
      {
        heading: 'Service providers',
        body: [
          'We use hosting, database, file storage, email delivery and error-monitoring providers under contract. The final list and their locations will be published before launch.',
        ],
      },
      {
        heading: 'Retention',
        body: [
          'Security logs: 1 year. Administrative audit logs: 2 years. Notifications: 180 days. Closed accounts: personal data removed 30 days after the deletion request; contracts and reviews other people rely on are kept with your name removed. Unfinished uploads are deleted after 24 hours. These periods are subject to legal review.',
        ],
      },
      {
        heading: 'Your rights',
        body: [
          'You can access and download your data (Settings → Privacy), correct it, and delete your account. You can withdraw consent for optional emails at any time. To raise a concern, contact our grievance officer (to be appointed before launch).',
        ],
      },
      {
        heading: 'Security',
        body: [
          'Passwords are hashed, sessions use secure HttpOnly cookies, connections are encrypted, files are scanned for malware, and access to personal data is restricted and logged. No system is perfectly secure; we will notify affected users of breaches as the law requires.',
        ],
      },
      { heading: 'Contact', body: [`Privacy questions: ${support}.`] },
    ],
  },
  {
    slug: 'cookies',
    title: 'Cookie policy',
    summary: 'The cookies we use and why.',
    sections: [
      {
        heading: 'Essential cookies only',
        body: [
          `${name} uses only cookies that are strictly necessary: a session cookie that keeps you signed in (HttpOnly, Secure, SameSite=Lax) and short-lived cookies used during sign-in and two-factor verification.`,
          'We do not use advertising or cross-site tracking cookies. If analytics are added later, this policy and a consent choice will be updated first.',
        ],
      },
    ],
  },
  {
    slug: 'community-guidelines',
    title: 'Community guidelines',
    summary: 'How we expect everyone to behave.',
    sections: [
      {
        heading: 'Be accurate',
        body: [
          'Describe jobs honestly, with a realistic scope and budget. Represent your own skills and work truthfully. Do not copy someone else’s portfolio.',
        ],
      },
      {
        heading: 'Be respectful',
        body: [
          'No harassment, threats, discrimination or abusive language. Disagree about the work, not the person.',
        ],
      },
      {
        heading: 'Keep it on the record',
        body: [
          'Agree scope, milestones and payment terms in writing in the contract. Never ask for or share passwords, one-time codes or banking credentials in messages.',
        ],
      },
      {
        heading: 'Report problems',
        body: [
          'Use the report option on jobs, profiles, messages and reviews. We aim to respond within 24 to 48 hours.',
        ],
      },
    ],
  },
  {
    slug: 'acceptable-use',
    title: 'Acceptable use policy',
    summary: 'What you may not do on or with the service.',
    sections: [
      {
        heading: 'Not allowed',
        body: [
          'Spam, bulk unsolicited messages or copy-pasted proposals; creating multiple accounts to evade limits or suspensions; scraping the service; probing, scanning or testing the security of the service without written permission; uploading malware; impersonating people or organisations; attempting to access data that is not yours.',
        ],
      },
      {
        heading: 'Enforcement',
        body: [
          'We may remove content, limit features or suspend accounts, and we record moderation actions in an audit log.',
        ],
      },
    ],
  },
  {
    slug: 'prohibited-services',
    title: 'Prohibited services policy',
    summary: 'Work that may not be posted or offered.',
    sections: [
      {
        heading: 'Prohibited work',
        body: [
          'Malware, spyware or tools intended to gain unauthorised access; credential stuffing, scraping of personal data or evasion of security controls; fake reviews, fake accounts or engagement manipulation; academic dishonesty; anything illegal in India or the user’s country; adult content; gambling or unlicensed financial services; work that infringes intellectual property.',
        ],
      },
      {
        heading: 'Security work',
        body: [
          'Legitimate security testing is allowed only with written authorisation from the owner of the systems being tested, stated in the job.',
        ],
      },
    ],
  },
  {
    slug: 'responsibilities',
    title: 'Client and freelancer responsibilities',
    summary: 'What each side is responsible for.',
    sections: [
      {
        heading: 'Clients',
        body: [
          'Provide a clear brief and the access needed to do the work; review deliverables promptly; pay as agreed; respect the freelancer’s time and other commitments.',
        ],
      },
      {
        heading: 'Freelancers',
        body: [
          'Only propose for work you can deliver; communicate delays early; deliver work you have the right to deliver; protect any client data and credentials you are given and return or delete them at the end of the contract.',
        ],
      },
      {
        heading: 'Both',
        body: [
          'Agree scope, milestones, intellectual-property ownership and payment in writing; keep communication on the platform where possible so it can be reviewed if there is a problem.',
        ],
      },
    ],
  },
  {
    slug: 'reporting',
    title: 'Content reporting policy',
    summary: 'How reports are handled.',
    sections: [
      {
        heading: 'What happens when you report',
        body: [
          'Your report is stored with a snapshot of the content as you saw it. A moderator reviews it, normally within 24 to 48 hours, and may remove content, warn, or suspend accounts. The reported person is not told who reported them.',
          'Moderators do not get general access to private conversations; they see only what was attached to the report.',
        ],
      },
    ],
  },
  {
    slug: 'suspension',
    title: 'Account suspension and termination policy',
    summary: 'When and how accounts are suspended.',
    sections: [
      {
        heading: 'Grounds',
        body: [
          'Serious or repeated breaches of our policies, fraud, risk to other users, or legal requirements.',
        ],
      },
      {
        heading: 'Process',
        body: [
          'Suspension signs the account out everywhere immediately and is recorded with a reason in our audit log. We email the account holder with the reason where it is safe to do so. You can ask for a review by replying to that email.',
        ],
      },
    ],
  },
  {
    slug: 'data-deletion',
    title: 'Data deletion policy',
    summary: 'What happens when you delete your account.',
    sections: [
      {
        heading: 'Deleting your account',
        body: [
          'Go to Settings → Privacy → Delete account. You are signed out everywhere immediately. After a 30-day grace period your profile, portfolio, files, notifications and the text of your messages are permanently deleted, and your account name is replaced with "Deleted user".',
          'Contracts and reviews that other people rely on are kept without your personal details. Security and audit logs are kept for their stated retention periods and then deleted.',
          'You cannot delete your account while you have an open contract; complete or cancel it first.',
        ],
      },
    ],
  },
  {
    slug: 'payments-disclaimer',
    title: 'Payment responsibility disclaimer',
    summary: `${name} does not process or protect payments.`,
    sections: [
      {
        heading: 'No payment processing',
        body: [
          `${name} does not process, hold, escrow, transfer or guarantee money in this release. There are no wallets, balances or withdrawals on the platform.`,
          'Clients and freelancers agree payment amounts, schedule and method directly and are solely responsible for them, including invoicing and taxes.',
        ],
      },
      {
        heading: 'Stay safe',
        body: [
          'Agree payment terms in the contract before starting work. Consider milestone-based payments. Never share banking passwords or one-time codes. Report anyone asking you to pay outside an agreed contract or to move the conversation off the platform to avoid it.',
        ],
      },
    ],
  },
];
