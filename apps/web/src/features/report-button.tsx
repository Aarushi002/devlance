import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Flag } from 'lucide-react';
import type { ReportCategory, ReportTargetType } from '@devlance/shared';
import { ApiError, post } from '../lib/api';
import { Button } from '../components/ui/button';
import { Alert } from '../components/ui/feedback';
import { Field, Select, Textarea } from '../components/ui/field';
import { Dialog } from '../components/ui/overlay';
import { toast } from '../components/ui/toast';

const CATEGORIES: { value: ReportCategory; label: string }[] = [
  { value: 'FRAUDULENT_JOB', label: 'Fraudulent or fake job' },
  { value: 'SPAM', label: 'Spam' },
  { value: 'FAKE_PROFILE', label: 'Fake profile' },
  { value: 'HARASSMENT', label: 'Harassment or abuse' },
  { value: 'INAPPROPRIATE_CONTENT', label: 'Inappropriate content' },
  { value: 'MALICIOUS_FILE', label: 'Malicious or suspicious file' },
  { value: 'IMPERSONATION', label: 'Impersonation' },
  {
    value: 'SUSPICIOUS_ACTIVITY',
    label: 'Suspicious activity (e.g. off-platform payment requests)',
  },
  { value: 'PROHIBITED_SERVICE', label: 'Prohibited service' },
];

export function ReportButton({
  targetType,
  targetId,
  label = 'Report',
  compact,
}: {
  targetType: ReportTargetType;
  targetId: string;
  label?: string;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<ReportCategory>('SPAM');
  const [details, setDetails] = useState('');
  const report = useMutation({
    mutationFn: () => post('/reports', { targetType, targetId, category, details }),
    onSuccess: () => {
      setOpen(false);
      setDetails('');
      toast.success(
        'Report sent',
        'Our moderation team aims to review reports within 24–48 hours.',
      );
    },
  });
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title="Report to moderators"
      description="Reports are confidential. The person you report is not told who reported them."
      trigger={
        <button
          type="button"
          className={
            compact
              ? 'inline-flex items-center gap-1 text-xs text-ink-3 hover:text-danger'
              : 'inline-flex items-center gap-1.5 text-sm text-ink-3 hover:text-danger'
          }
        >
          <Flag className="size-3.5" aria-hidden="true" /> {label}
        </button>
      }
      footer={
        <>
          <Button variant="secondary" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            loading={report.isPending}
            disabled={details.trim().length < 10}
            onClick={() => report.mutate()}
          >
            Send report
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {report.error ? (
          <Alert tone="danger">
            {report.error instanceof ApiError
              ? report.error.message
              : 'The report could not be sent.'}
          </Alert>
        ) : null}
        <Field label="What is the problem?" required>
          {(p) => (
            <Select
              {...p}
              value={category}
              onChange={(e) => setCategory(e.target.value as ReportCategory)}
            >
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Details" hint="What happened? At least 10 characters." required>
          {(p) => (
            <Textarea
              {...p}
              rows={4}
              maxLength={2000}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
            />
          )}
        </Field>
      </div>
    </Dialog>
  );
}
