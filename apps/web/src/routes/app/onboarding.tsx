import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useMutation } from '@tanstack/react-query';
import { BriefcaseBusiness, Code2 } from 'lucide-react';
import { post } from '../../lib/api';
import { privateMeta } from '../../lib/seo';
import { useAccount, useRefreshAccount } from '../../lib/session';
import { Button } from '../../components/ui/button';
import { PageHeader } from '../../components/ui/data';
import { RadioCards } from '../../components/ui/field';
import { PENDING_ROLE_KEY } from '../auth/sign-up';

export const meta = () => privateMeta('Set up your workspace');

/** Activates the client or freelancer workspace. Grants marketplace capability only, never staff rights. */
export default function Onboarding() {
  const { data: account } = useAccount();
  const refresh = useRefreshAccount();
  const navigate = useNavigate();
  const stored =
    typeof window !== 'undefined' ? window.localStorage.getItem(PENDING_ROLE_KEY) : null;
  const [role, setRole] = useState<'client' | 'freelancer'>(
    account?.capabilities.client ? 'freelancer' : stored === 'freelancer' ? 'freelancer' : 'client',
  );
  const activate = useMutation({
    mutationFn: () => post(`/me/capabilities/${role}`),
    onSuccess: async () => {
      window.localStorage.removeItem(PENDING_ROLE_KEY);
      await refresh();
      navigate(role === 'freelancer' ? '/app/profile' : '/app/client/jobs/new');
    },
  });
  const options = [
    {
      value: 'client' as const,
      title: 'Hire talent',
      description: 'Post jobs, review proposals and manage contracts.',
      icon: <BriefcaseBusiness className="size-4" />,
    },
    {
      value: 'freelancer' as const,
      title: 'Find freelance work',
      description: 'Create your profile and portfolio, then send proposals.',
      icon: <Code2 className="size-4" />,
    },
  ].filter(
    (o) =>
      !(o.value === 'client' ? account?.capabilities.client : account?.capabilities.freelancer),
  );
  return (
    <div className="max-w-2xl">
      <PageHeader
        title="Set up your workspace"
        description="Choose how you want to use the platform. You can add the other workspace at any time."
      />
      {options.length === 0 ? (
        <p className="text-sm text-ink-2">
          Both workspaces are already active. Switch between them from the sidebar.
        </p>
      ) : (
        <div className="space-y-6">
          <RadioCards
            legend="Workspace"
            name="workspace"
            value={role}
            onChange={setRole}
            options={options}
          />
          <Button loading={activate.isPending} onClick={() => activate.mutate()}>
            Continue
          </Button>
        </div>
      )}
    </div>
  );
}
