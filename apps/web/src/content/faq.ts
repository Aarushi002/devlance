import { brand } from '@devlance/shared';

/** Help-centre content. Kept in one module per area so it can be translated later. */
export const FAQ_ITEMS = [
  {
    q: `Does ${brand.name} handle payments?`,
    a: `Not in this release. ${brand.name} does not process, hold or guarantee payments, and there is no escrow. Agree the amount, schedule and method in writing before work starts. Report anyone who asks you to pay outside an agreed contract or to share banking passwords.`,
  },
  {
    q: 'What does it cost to use?',
    a: 'Posting jobs, sending proposals and messaging are free during this release. Freelancers can send a limited number of proposals per day to keep the marketplace free of spam.',
  },
  {
    q: 'Can one account both hire and freelance?',
    a: 'Yes. Choose your main purpose when you sign up and turn on the other workspace later from the sidebar. Switching workspaces only changes what you see; it never gives access to anyone else’s data.',
  },
  {
    q: 'Who can see my proposal?',
    a: 'Only you and the client who posted the job. Other freelancers and the public never see proposal contents or prices.',
  },
  {
    q: 'What do I need before I can send proposals?',
    a: 'A verified email address and a complete profile: a headline, a biography of at least 150 characters, your main service category, at least three skills, your country and your availability.',
  },
  {
    q: 'How do reviews work?',
    a: 'Both sides can review each other once a contract is completed. Reviews stay hidden until both have been submitted, or for 30 days, so neither side can retaliate. Reviews cannot be edited afterwards.',
  },
  {
    q: 'Which files can I upload?',
    a: 'Images (PNG, JPEG, WebP), PDF, Word, Excel and PowerPoint documents, plain text, and ZIP archives for deliverables. Every file is checked for its real type and scanned for known malware before it can be downloaded.',
  },
  {
    q: 'How do I report a problem?',
    a: 'Use the “Report” option on the job, profile, message or review. Reports go to our moderation team, who aim to respond within 24 to 48 hours.',
  },
  {
    q: 'How do I delete my account?',
    a: 'Go to Settings → Privacy. Your account is closed immediately and your personal data is removed after 30 days. Contracts and reviews that other people rely on are kept with your name removed.',
  },
];
