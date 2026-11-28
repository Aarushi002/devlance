import type { Actor } from '../../http/context.js';

/**
 * Who may see a freelancer profile (and its portfolio files):
 *  - the owner, always;
 *  - anyone for PUBLIC profiles, signed-in users for LOGGED_IN profiles;
 *  - nobody else for HIDDEN profiles or non-active accounts.
 */
export function canViewFreelancerProfile(
  visibility: string,
  ownerStatus: string,
  viewer: Actor | null,
  ownerId: string | null,
): boolean {
  if (viewer && ownerId && viewer.userId === ownerId) return true;
  if (ownerStatus !== 'ACTIVE') return false;
  if (visibility === 'PUBLIC') return true;
  if (visibility === 'LOGGED_IN') return viewer !== null;
  return false;
}
