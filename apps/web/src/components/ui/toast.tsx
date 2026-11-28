import { Toast as RToast } from 'radix-ui';
import { CheckCircle2, XCircle } from 'lucide-react';
import { create } from 'zustand';
import { cn } from '../../lib/cn';

interface ToastItem {
  id: number;
  title: string;
  description?: string;
  tone: 'success' | 'danger' | 'neutral';
}

interface ToastState {
  toasts: ToastItem[];
  push: (toast: Omit<ToastItem, 'id'>) => void;
  dismiss: (id: number) => void;
}

let next = 1;
const useToasts = create<ToastState>((set) => ({
  toasts: [],
  push: (toast) => set((s) => ({ toasts: [...s.toasts, { ...toast, id: next++ }].slice(-4) })),
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

export const toast = {
  success: (title: string, description?: string) =>
    useToasts.getState().push({ title, description, tone: 'success' }),
  error: (title: string, description?: string) =>
    useToasts.getState().push({ title, description, tone: 'danger' }),
  info: (title: string, description?: string) =>
    useToasts.getState().push({ title, description, tone: 'neutral' }),
};

/** Toast viewport (Radix Toast: announced politely to screen readers, swipe/escape to dismiss). */
export function Toaster() {
  const { toasts, dismiss } = useToasts();
  return (
    <RToast.Provider swipeDirection="right" duration={5000}>
      {toasts.map((t) => (
        <RToast.Root
          key={t.id}
          onOpenChange={(open) => !open && dismiss(t.id)}
          className="flex items-start gap-3 rounded-md border border-line bg-surface p-3.5 pr-4 shadow-overlay"
        >
          {t.tone === 'success' ? (
            <CheckCircle2 className="mt-0.5 size-4 text-success" aria-hidden="true" />
          ) : null}
          {t.tone === 'danger' ? (
            <XCircle className="mt-0.5 size-4 text-danger" aria-hidden="true" />
          ) : null}
          <div className="min-w-0">
            <RToast.Title
              className={cn(
                'text-sm font-semibold',
                t.tone === 'danger' ? 'text-danger' : 'text-ink',
              )}
            >
              {t.title}
            </RToast.Title>
            {t.description ? (
              <RToast.Description className="mt-0.5 text-sm text-ink-3">
                {t.description}
              </RToast.Description>
            ) : null}
          </div>
        </RToast.Root>
      ))}
      <RToast.Viewport className="fixed bottom-4 right-4 z-[var(--z-toast)] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2 outline-none" />
    </RToast.Provider>
  );
}
