import { useEffect, useRef, useState } from 'react';
import { FileText, Paperclip, X } from 'lucide-react';
import { UPLOAD_LIMITS, type FilePurpose } from '@devlance/shared';
import { ApiError, get, post } from '../lib/api';
import { Spinner } from '../components/ui/feedback';

export interface UploadedFile {
  id: string;
  name: string;
  status: 'uploading' | 'scanning' | 'clean' | 'rejected' | 'error';
  message?: string;
}

const ACCEPT: Record<FilePurpose, string> = {
  AVATAR: '.png,.jpg,.jpeg,.webp',
  PORTFOLIO: '.png,.jpg,.jpeg,.webp,.pdf',
  JOB_ATTACHMENT: '.png,.jpg,.jpeg,.webp,.pdf,.docx,.xlsx,.pptx,.txt,.md,.csv',
  PROPOSAL_ATTACHMENT: '.png,.jpg,.jpeg,.webp,.pdf,.docx,.xlsx,.pptx,.txt,.md,.csv',
  MESSAGE_ATTACHMENT: '.png,.jpg,.jpeg,.webp,.pdf,.docx,.xlsx,.pptx,.txt,.md,.csv',
  DELIVERABLE: '.png,.jpg,.jpeg,.webp,.pdf,.docx,.xlsx,.pptx,.txt,.md,.csv,.zip',
};

async function uploadOne(
  file: File,
  purpose: FilePurpose,
  onStatus: (s: Partial<UploadedFile>) => void,
): Promise<void> {
  const created = await post<{
    fileId: string;
    uploadUrl: string;
    headers: Record<string, string>;
  }>('/uploads', {
    purpose,
    fileName: file.name,
    sizeBytes: file.size,
    contentType: file.type || 'application/octet-stream',
  });
  onStatus({ id: created.fileId });
  const put = await fetch(created.uploadUrl, {
    method: 'PUT',
    headers: created.headers,
    body: file,
  });
  if (!put.ok) throw new Error('The upload failed. Please try again.');
  await post(`/uploads/${created.fileId}/complete`);
  onStatus({ status: 'scanning' });
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    const s = await get<{ status: string; rejectReason: string | null }>(
      `/uploads/${created.fileId}`,
    );
    if (s.status === 'CLEAN') return onStatus({ status: 'clean' });
    if (s.status === 'REJECTED')
      return onStatus({
        status: 'rejected',
        message: 'This file was rejected: its type is not allowed or it failed the malware scan.',
      });
  }
  onStatus({
    status: 'error',
    message: 'Checking the file is taking longer than usual. Try again later.',
  });
}

/** Multi-file uploader. Only files that pass type checks and the malware scan are reported as usable. */
export function Uploader({
  purpose,
  files,
  onChange,
  max = 5,
  label = 'Attach files',
}: {
  purpose: FilePurpose;
  files: UploadedFile[];
  onChange: (files: UploadedFile[]) => void;
  max?: number;
  label?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const latest = useRef(files);
  useEffect(() => {
    latest.current = files;
  }, [files]);
  const [error, setError] = useState<string | null>(null);
  const update = (key: string, patch: Partial<UploadedFile>) => {
    onChange(latest.current.map((f) => (f.id === key || f.name === key ? { ...f, ...patch } : f)));
  };
  const maxMb = Math.round(UPLOAD_LIMITS.maxBytes[purpose] / 1024 / 1024);

  return (
    <div>
      <input
        ref={input}
        type="file"
        multiple={max > 1}
        accept={ACCEPT[purpose]}
        className="sr-only"
        aria-label={label}
        onChange={(e) => {
          setError(null);
          const chosen = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (latest.current.length + chosen.length > max) {
            setError(`You can attach up to ${max} file${max === 1 ? '' : 's'}.`);
            return;
          }
          for (const file of chosen) {
            if (file.size > UPLOAD_LIMITS.maxBytes[purpose]) {
              setError(`${file.name} is larger than ${maxMb} MB.`);
              continue;
            }
            const key = `${file.name}-${Date.now()}`;
            latest.current = [...latest.current, { id: key, name: file.name, status: 'uploading' }];
            onChange(latest.current);
            let currentKey = key;
            uploadOne(file, purpose, (patch) => {
              update(currentKey, patch);
              if (patch.id) currentKey = patch.id;
            }).catch((err: unknown) =>
              update(currentKey, {
                status: 'error',
                message:
                  err instanceof ApiError || err instanceof Error ? err.message : 'Upload failed.',
              }),
            );
          }
        }}
      />
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={files.length >= max}
        className="inline-flex h-9 items-center gap-2 rounded-sm border border-dashed border-line-strong bg-surface px-3 text-sm text-ink-2 hover:border-ink-3 hover:text-ink disabled:opacity-50"
      >
        <Paperclip className="size-4" aria-hidden="true" /> {label}
      </button>
      <p className="mt-1 text-2xs text-ink-3">
        Up to {max} files, {maxMb} MB each. Files are scanned before anyone can download them.
      </p>
      {error ? (
        <p className="mt-1 text-xs text-danger" role="alert">
          {error}
        </p>
      ) : null}
      {files.length ? (
        <ul
          className="mt-2 divide-y divide-line rounded-sm border border-line bg-surface"
          aria-live="polite"
        >
          {files.map((f) => (
            <li key={f.id} className="flex items-center gap-2 px-3 py-2 text-sm">
              <FileText className="size-4 shrink-0 text-ink-3" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">{f.name}</span>
              {f.status === 'uploading' || f.status === 'scanning' ? (
                <span className="inline-flex items-center gap-1.5 text-2xs text-ink-3">
                  <Spinner size={12} /> {f.status === 'uploading' ? 'Uploading' : 'Checking'}
                </span>
              ) : f.status === 'clean' ? (
                <span className="text-2xs text-success">Ready</span>
              ) : (
                <span className="text-2xs text-danger" title={f.message}>
                  {f.status === 'rejected' ? 'Rejected' : 'Failed'}
                </span>
              )}
              <button
                type="button"
                aria-label={`Remove ${f.name}`}
                onClick={() => onChange(files.filter((x) => x.id !== f.id))}
                className="rounded-sm p-1 text-ink-3 hover:bg-sunken hover:text-ink"
              >
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {files.some((f) => f.message) ? (
        <p className="mt-1 text-xs text-danger">{files.find((f) => f.message)?.message}</p>
      ) : null}
    </div>
  );
}

export const cleanIds = (files: UploadedFile[]) =>
  files.filter((f) => f.status === 'clean').map((f) => f.id);
export const uploadsBusy = (files: UploadedFile[]) =>
  files.some((f) => f.status === 'uploading' || f.status === 'scanning');
