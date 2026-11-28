import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ApiError, get, post } from '../lib/api';
import { Button } from '../components/ui/button';
import { Alert } from '../components/ui/feedback';
import { Field, Select, Textarea } from '../components/ui/field';
import { Dialog } from '../components/ui/overlay';
import { toast } from '../components/ui/toast';
import type { JobSummary, Paginated } from './marketplace';

/** Client invites a freelancer to one of the client's open jobs. */
export function InviteDialog({
  freelancerId,
  freelancerName,
}: {
  freelancerId: string;
  freelancerName: string;
}) {
  const [open, setOpen] = useState(false);
  const [jobId, setJobId] = useState('');
  const [message, setMessage] = useState('');
  const jobs = useQuery({
    queryKey: ['my-jobs', 'open'],
    queryFn: () => get<Paginated<JobSummary>>('/me/jobs?status=open&pageSize=50'),
    enabled: open,
  });
  const invite = useMutation({
    mutationFn: () => post(`/jobs/${jobId}/invitations`, { freelancerId, message }),
    onSuccess: () => {
      setOpen(false);
      toast.success('Invitation sent', `${freelancerName} has been notified.`);
    },
  });
  const openJobs = jobs.data?.items.filter((j) => j.status === 'PUBLISHED') ?? [];
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title={`Invite ${freelancerName}`}
      description="They will be notified and can apply even if the job is invite-only."
      trigger={<Button>Invite to a job</Button>}
      footer={
        <>
          <Button variant="secondary" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button loading={invite.isPending} disabled={!jobId} onClick={() => invite.mutate()}>
            Send invitation
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {invite.error ? (
          <Alert tone="danger">
            {invite.error instanceof ApiError
              ? invite.error.message
              : 'The invitation could not be sent.'}
          </Alert>
        ) : null}
        {jobs.data && openJobs.length === 0 ? (
          <Alert tone="info">
            You have no published jobs. Publish a job first, then invite developers to it.
          </Alert>
        ) : null}
        <Field label="Job" required>
          {(p) => (
            <Select {...p} value={jobId} onChange={(e) => setJobId(e.target.value)}>
              <option value="">Choose one of your open jobs</option>
              {openJobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.title}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Message" optional hint="Say why you think they are a good fit.">
          {(p) => (
            <Textarea
              {...p}
              rows={4}
              maxLength={1000}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
          )}
        </Field>
      </div>
    </Dialog>
  );
}
