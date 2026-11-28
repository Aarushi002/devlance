import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { EligibilityItem, Workspace } from '@devlance/shared';
import { ApiError, get } from './api';

export interface Account {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  twoFactorEnabled: boolean;
  capabilities: { client: boolean; freelancer: boolean };
  activeWorkspace: Workspace | null;
  staff: { roles: string[]; permissions: string[] } | null;
  unreadNotifications: number;
  freelancerChecklist: EligibilityItem[] | null;
}

export const accountKey = ['account'] as const;

/**
 * The signed-in account, or null when signed out. This is UI state only: every permission is
 * enforced by the API regardless of what the interface shows.
 */
export function useAccount() {
  return useQuery({
    queryKey: accountKey,
    queryFn: async () => {
      try {
        return await get<Account>('/me');
      } catch (error) {
        if (error instanceof ApiError && (error.status === 401 || error.status === 403))
          return null;
        throw error;
      }
    },
    staleTime: 30_000,
    retry: false,
  });
}

export function useRefreshAccount() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: accountKey });
}

export function hasPermission(account: Account | null | undefined, permission: string): boolean {
  return !!account?.staff?.permissions.includes(permission);
}
