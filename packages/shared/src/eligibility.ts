/**
 * Minimum freelancer profile requirements before bidding (owner decision A9).
 * Pure function shared by the API (authoritative) and the web app (progress display).
 */
export const FREELANCER_PROFILE_RULES = {
  headlineMin: 10,
  headlineMax: 120,
  bioMin: 150,
  bioMax: 5000,
  minSkills: 3,
  maxSkills: 25,
} as const;

export interface FreelancerProfileSnapshot {
  headline: string | null;
  bio: string | null;
  primaryCategoryId: string | null;
  country: string | null;
  availability: string | null;
  skillCount: number;
}

export interface EligibilityItem {
  key: 'emailVerified' | 'headline' | 'bio' | 'category' | 'skills' | 'country' | 'availability';
  label: string;
  met: boolean;
}

export function freelancerBiddingChecklist(
  profile: FreelancerProfileSnapshot | null,
  emailVerified: boolean,
): EligibilityItem[] {
  const r = FREELANCER_PROFILE_RULES;
  const headlineLength = profile?.headline?.trim().length ?? 0;
  const bioLength = profile?.bio?.trim().length ?? 0;
  return [
    { key: 'emailVerified', label: 'Verify your email address', met: emailVerified },
    {
      key: 'headline',
      label: `Add a professional headline (${r.headlineMin}–${r.headlineMax} characters)`,
      met: headlineLength >= r.headlineMin && headlineLength <= r.headlineMax,
    },
    {
      key: 'bio',
      label: `Write a biography of at least ${r.bioMin} characters`,
      met: bioLength >= r.bioMin,
    },
    {
      key: 'category',
      label: 'Choose your primary service category',
      met: !!profile?.primaryCategoryId,
    },
    {
      key: 'skills',
      label: `Add at least ${r.minSkills} technical skills`,
      met: (profile?.skillCount ?? 0) >= r.minSkills,
    },
    { key: 'country', label: 'Set your country', met: !!profile?.country },
    { key: 'availability', label: 'Set your availability', met: !!profile?.availability },
  ];
}

export function isEligibleToBid(
  profile: FreelancerProfileSnapshot | null,
  emailVerified: boolean,
): boolean {
  return freelancerBiddingChecklist(profile, emailVerified).every((item) => item.met);
}

export function profileCompletionPercent(
  profile: FreelancerProfileSnapshot | null,
  emailVerified: boolean,
): number {
  const items = freelancerBiddingChecklist(profile, emailVerified);
  return Math.round((items.filter((i) => i.met).length / items.length) * 100);
}
