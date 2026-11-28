import { Link } from 'react-router';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { get, post } from '../../lib/api';
import { cn } from '../../lib/cn';
import { timeAgo } from '../../lib/format';
import { privateMeta } from '../../lib/seo';
import { accountKey } from '../../lib/session';
import { Button } from '../../components/ui/button';
import { PageHeader } from '../../components/ui/data';
import { EmptyState, ErrorState, SkeletonRows } from '../../components/ui/feedback';

export const meta = () => privateMeta('Notifications');

interface Item {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

export default function Notifications() {
  const queryClient = useQueryClient();
  const query = useInfiniteQuery({
    queryKey: ['notifications', 'feed'],
    queryFn: ({ pageParam }) =>
      get<{ items: Item[]; nextCursor: string | null; unread: number }>(
        `/notifications?limit=30${pageParam ? `&cursor=${pageParam}` : ''}`,
      ),
    initialPageParam: '',
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    void queryClient.invalidateQueries({ queryKey: accountKey });
  };
  const readAll = useMutation({
    mutationFn: () => post('/notifications/read-all'),
    onSuccess: refresh,
  });
  const readOne = useMutation({
    mutationFn: (id: string) => post(`/notifications/${id}/read`),
    onSuccess: refresh,
  });
  const items = query.data?.pages.flatMap((p) => p.items) ?? [];
  const unread = query.data?.pages[0]?.unread ?? 0;
  return (
    <>
      <PageHeader
        title="Notifications"
        description={unread ? `${unread} unread` : 'All caught up'}
        actions={
          unread ? (
            <Button
              variant="secondary"
              loading={readAll.isPending}
              onClick={() => readAll.mutate()}
            >
              Mark all as read
            </Button>
          ) : null
        }
      />
      {query.isLoading ? <SkeletonRows /> : null}
      {query.error ? <ErrorState error={query.error} /> : null}
      {query.data && items.length === 0 ? (
        <EmptyState
          title="No notifications"
          description="Proposal updates, messages and contract changes will appear here. Choose which ones are emailed in Settings."
        />
      ) : null}
      {items.length ? (
        <ul className="divide-y divide-line rounded-md border border-line bg-surface">
          {items.map((n) => (
            <li
              key={n.id}
              className={cn('flex items-start gap-3 px-5 py-3.5', !n.readAt && 'bg-ochre-soft/30')}
            >
              <span
                className={cn(
                  'mt-1.5 size-2 shrink-0 rounded-full',
                  n.readAt ? 'bg-transparent' : 'bg-ochre',
                )}
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                {n.link ? (
                  <Link
                    to={n.link}
                    onClick={() => !n.readAt && readOne.mutate(n.id)}
                    className={cn(
                      'text-sm hover:underline',
                      n.readAt ? 'text-ink-2' : 'font-medium text-ink',
                    )}
                  >
                    {n.title}
                  </Link>
                ) : (
                  <p className="text-sm">{n.title}</p>
                )}
                {n.body ? <p className="text-xs text-ink-3">{n.body}</p> : null}
                <p className="mt-0.5 text-2xs text-ink-3">
                  {timeAgo(n.createdAt)}
                  {n.readAt ? '' : ' · unread'}
                </p>
              </div>
              {!n.readAt ? (
                <button
                  type="button"
                  className="text-xs text-pine hover:underline"
                  onClick={() => readOne.mutate(n.id)}
                >
                  Mark read
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {query.hasNextPage ? (
        <div className="mt-4">
          <Button
            variant="secondary"
            loading={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
          >
            Load more
          </Button>
        </div>
      ) : null}
    </>
  );
}
