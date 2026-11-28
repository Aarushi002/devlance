import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, FileText, Search, Send } from 'lucide-react';
import { ApiError, apiUrl, del, get, post, put } from '../../lib/api';
import { cn } from '../../lib/cn';
import { formatDateTime, timeAgo } from '../../lib/format';
import { useRealtime } from '../../lib/realtime';
import { privateMeta } from '../../lib/seo';
import { useAccount } from '../../lib/session';
import { useDebounced } from '../../hooks/use-debounced';
import { Button } from '../../components/ui/button';
import { Avatar } from '../../components/ui/data';
import { EmptyState, ErrorState, Loading } from '../../components/ui/feedback';
import { ConfirmDialog, Menu } from '../../components/ui/overlay';
import { toast } from '../../components/ui/toast';
import { ReportButton } from '../../features/report-button';
import { cleanIds, Uploader, uploadsBusy, type UploadedFile } from '../../features/uploader';

export const meta = () => privateMeta('Messages');

interface ConversationItem {
  id: string;
  job: { id: string; title: string } | null;
  otherUser: { id: string; name: string; image: string | null };
  lastMessageAt: string | null;
  lastMessage: { preview: string; fromMe: boolean; createdAt: string } | null;
  unreadCount: number;
}

interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  editedAt: string | null;
  deleted: boolean;
  createdAt: string;
  attachments: { id: string; name: string; type: string | null; url: string }[];
}

interface Thread {
  id: string;
  job: { id: string; title: string } | null;
  otherUser: { id: string; name: string; image: string | null; active: boolean };
  otherLastRead: { lastReadMessageId: string | null; lastReadAt: string | null } | null;
  canSend: boolean;
  blockedByMe: boolean;
  messages: Message[];
  nextCursor: string | null;
}

function ConversationList({ activeId }: { activeId?: string }) {
  const [q, setQ] = useState('');
  const query = useDebounced(q, 300);
  const { data, isLoading, error } = useQuery({
    queryKey: ['conversations', query],
    queryFn: () =>
      get<{ items: ConversationItem[] }>(
        `/conversations${query ? `?q=${encodeURIComponent(query)}` : ''}`,
      ),
  });
  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-line p-3">
        <label htmlFor="conv-search" className="sr-only">
          Search conversations
        </label>
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-ink-3"
            aria-hidden="true"
          />
          <input
            id="conv-search"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            maxLength={100}
            placeholder="Search people or messages"
            className="h-9 w-full rounded-sm border border-line bg-paper pl-8 pr-2 text-sm focus:border-pine focus:outline-none"
          />
        </div>
      </div>
      <div className="flex-1 overflow-y-auto">
        {isLoading ? <Loading /> : null}
        {error ? (
          <div className="p-3">
            <ErrorState error={error} />
          </div>
        ) : null}
        {data?.items.length === 0 ? (
          <p className="p-4 text-sm text-ink-3">
            {query
              ? 'No matches.'
              : 'No conversations yet. Conversations start from proposals, invitations and contracts.'}
          </p>
        ) : null}
        <ul>
          {data?.items.map((c) => (
            <li key={c.id}>
              <Link
                to={`/app/messages/${c.id}`}
                aria-current={c.id === activeId ? 'page' : undefined}
                className={cn(
                  'flex gap-3 border-b border-line px-3 py-3 hover:bg-paper',
                  c.id === activeId && 'bg-paper',
                )}
              >
                <Avatar name={c.otherUser.name} src={c.otherUser.image} size={36} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <p
                      className={cn(
                        'truncate text-sm',
                        c.unreadCount ? 'font-semibold text-ink' : 'text-ink',
                      )}
                    >
                      {c.otherUser.name}
                    </p>
                    <span className="shrink-0 text-2xs text-ink-3">
                      {c.lastMessageAt ? timeAgo(c.lastMessageAt) : ''}
                    </span>
                  </div>
                  {c.job ? <p className="truncate text-2xs text-ink-3">{c.job.title}</p> : null}
                  <p className={cn('truncate text-xs', c.unreadCount ? 'text-ink' : 'text-ink-3')}>
                    {c.lastMessage
                      ? `${c.lastMessage.fromMe ? 'You: ' : ''}${c.lastMessage.preview}`
                      : 'No messages yet'}
                  </p>
                </div>
                {c.unreadCount ? (
                  <span
                    className="tabular mt-1 h-5 rounded-xs bg-ochre-soft px-1.5 text-2xs font-semibold leading-5 text-ochre-ink"
                    aria-label={`${c.unreadCount} unread`}
                  >
                    {c.unreadCount}
                  </span>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function ThreadView({ id }: { id: string }) {
  const queryClient = useQueryClient();
  const { data: account } = useAccount();
  const socket = useRealtime((s) => s.socket);
  const [body, setBody] = useState('');
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const [showUpload, setShowUpload] = useState(false);
  const [typing, setTyping] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const lastTypingSent = useRef(0);
  const { data, isLoading, error } = useQuery({
    queryKey: ['conversation', id],
    queryFn: () => get<Thread>(`/conversations/${id}?limit=50`),
  });
  const [older, setOlder] = useState<Message[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  useEffect(() => {
    setOlder([]);
    setCursor(null);
  }, [id]);

  const messages = [...older, ...(data?.messages ?? [])];
  const lastMessage = data?.messages[data.messages.length - 1];

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' });
    if (lastMessage && lastMessage.senderId !== account?.id) {
      void post(`/conversations/${id}/read`, { messageId: lastMessage.id }).then(() => {
        void queryClient.invalidateQueries({ queryKey: ['conversations'] });
        void queryClient.invalidateQueries({ queryKey: ['unread-messages'] });
      });
    }
  }, [lastMessage?.id, id, account?.id, queryClient, lastMessage]);

  useEffect(() => {
    if (!socket) return;
    let timer: ReturnType<typeof setTimeout>;
    const onTyping = (e: { conversationId: string }) => {
      if (e.conversationId !== id) return;
      setTyping(true);
      clearTimeout(timer);
      timer = setTimeout(() => setTyping(false), 3000);
    };
    socket.on('conversation:typing', onTyping);
    return () => {
      socket.off('conversation:typing', onTyping);
      clearTimeout(timer);
    };
  }, [socket, id]);

  const send = useMutation({
    mutationFn: (payload: { body: string; clientMessageId: string; attachmentFileIds: string[] }) =>
      post<Message>(`/conversations/${id}/messages`, payload),
    onSuccess: () => {
      setBody('');
      setFiles([]);
      setShowUpload(false);
      void queryClient.invalidateQueries({ queryKey: ['conversation', id] });
      void queryClient.invalidateQueries({ queryKey: ['conversations'] });
    },
    onError: (e) =>
      toast.error(
        'Message not sent',
        e instanceof ApiError ? e.message : 'Check your connection and try again.',
      ),
  });
  const loadOlder = useMutation({
    mutationFn: () =>
      get<Thread>(`/conversations/${id}?limit=50&cursor=${cursor ?? data?.nextCursor ?? ''}`),
    onSuccess: (t) => {
      setOlder((prev) => [...t.messages, ...prev]);
      setCursor(t.nextCursor);
    },
  });
  const block = useMutation({
    mutationFn: () =>
      data?.blockedByMe
        ? del(`/blocks/${data.otherUser.id}`)
        : put(`/blocks/${data?.otherUser.id}`),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['conversation', id] }),
  });
  const removeMessage = useMutation({
    mutationFn: (messageId: string) => del(`/messages/${messageId}`),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['conversation', id] }),
  });

  if (isLoading) return <Loading />;
  if (error || !data)
    return (
      <div className="p-4">
        <ErrorState error={error} />
      </div>
    );
  const readUpTo = data.otherLastRead?.lastReadAt
    ? new Date(data.otherLastRead.lastReadAt).getTime()
    : 0;
  const hasMore = cursor !== null ? !!cursor : !!data.nextCursor;
  const submit = () => {
    const text = body.trim();
    if (!text || send.isPending || uploadsBusy(files)) return;
    // The client-generated id makes retries idempotent on the server.
    send.mutate({
      body: text,
      clientMessageId: crypto.randomUUID(),
      attachmentFileIds: cleanIds(files),
    });
  };

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            to="/app/messages"
            className="rounded-sm p-1 md:hidden"
            aria-label="Back to conversations"
          >
            <ArrowLeft className="size-5" />
          </Link>
          <Avatar name={data.otherUser.name} src={data.otherUser.image} size={32} />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{data.otherUser.name}</p>
            {data.job ? <p className="truncate text-2xs text-ink-3">{data.job.title}</p> : null}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <ReportButton targetType="USER" targetId={data.otherUser.id} compact />
          <ConfirmDialog
            trigger={
              <button type="button" className="text-xs text-ink-3 hover:text-ink">
                {data.blockedByMe ? 'Unblock' : 'Block'}
              </button>
            }
            title={
              data.blockedByMe ? `Unblock ${data.otherUser.name}?` : `Block ${data.otherUser.name}?`
            }
            description={
              data.blockedByMe
                ? 'They will be able to message you again.'
                : 'Neither of you will be able to send messages, and they cannot apply to your jobs.'
            }
            confirmLabel={data.blockedByMe ? 'Unblock' : 'Block'}
            tone={data.blockedByMe ? 'primary' : 'danger'}
            onConfirm={() => block.mutateAsync()}
          />
        </div>
      </header>
      <div
        className="flex-1 overflow-y-auto px-4 py-4"
        role="log"
        aria-live="polite"
        aria-label={`Conversation with ${data.otherUser.name}`}
      >
        {hasMore ? (
          <div className="mb-4 text-center">
            <Button
              variant="link"
              size="sm"
              loading={loadOlder.isPending}
              onClick={() => loadOlder.mutate()}
            >
              Load earlier messages
            </Button>
          </div>
        ) : null}
        {messages.length === 0 ? (
          <p className="text-center text-sm text-ink-3">No messages yet. Say hello.</p>
        ) : null}
        <ol className="space-y-3">
          {messages.map((m) => {
            const mine = m.senderId === account?.id;
            return (
              <li key={m.id} className={cn('flex', mine ? 'justify-end' : 'justify-start')}>
                <div
                  className={cn(
                    'group max-w-[85%] rounded-md border px-3 py-2 sm:max-w-[70%]',
                    mine ? 'border-pine/15 bg-pine-soft' : 'border-line bg-surface',
                  )}
                >
                  {m.deleted ? (
                    <p className="text-sm italic text-ink-3">Message deleted</p>
                  ) : (
                    // Plain text only: rendered as text nodes, never as HTML.
                    <p className="user-text text-sm text-ink">{m.body}</p>
                  )}
                  {m.attachments.map((a) => (
                    <a
                      key={a.id}
                      href={apiUrl(a.url)}
                      className="mt-1 flex items-center gap-1.5 text-xs text-pine hover:underline"
                    >
                      <FileText className="size-3.5" aria-hidden="true" />
                      {a.name}
                    </a>
                  ))}
                  <p className="mt-1 flex items-center gap-2 text-2xs text-ink-3">
                    <time dateTime={m.createdAt}>{formatDateTime(m.createdAt)}</time>
                    {m.editedAt ? <span>· edited</span> : null}
                    {mine && !m.deleted && new Date(m.createdAt).getTime() <= readUpTo ? (
                      <span>· Seen</span>
                    ) : null}
                    {!m.deleted ? (
                      mine ? (
                        <Menu
                          trigger={
                            <button
                              type="button"
                              className="opacity-60 hover:opacity-100"
                              aria-label="Message options"
                            >
                              •••
                            </button>
                          }
                          items={[
                            {
                              label: 'Delete message',
                              danger: true,
                              onSelect: () => removeMessage.mutate(m.id),
                            },
                          ]}
                        />
                      ) : (
                        <span className="opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                          <ReportButton targetType="MESSAGE" targetId={m.id} compact />
                        </span>
                      )
                    ) : null}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
        {typing ? (
          <p className="mt-3 text-xs text-ink-3" aria-live="polite">
            {data.otherUser.name} is typing…
          </p>
        ) : null}
        <div ref={bottom} />
      </div>
      {data.canSend ? (
        <form
          className="border-t border-line p-3"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          {showUpload ? (
            <div className="mb-2">
              <Uploader purpose="MESSAGE_ATTACHMENT" files={files} onChange={setFiles} />
            </div>
          ) : null}
          <div className="flex items-end gap-2">
            <label htmlFor="message-body" className="sr-only">
              Message
            </label>
            <textarea
              id="message-body"
              rows={2}
              maxLength={5000}
              value={body}
              onChange={(e) => {
                setBody(e.target.value);
                if (socket && Date.now() - lastTypingSent.current > 2000) {
                  lastTypingSent.current = Date.now();
                  socket.emit('conversation:typing', { conversationId: id });
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  submit();
                }
              }}
              placeholder="Write a message. Enter to send, Shift+Enter for a new line."
              className="min-h-11 flex-1 resize-none rounded-sm border border-line-strong bg-surface px-3 py-2 text-sm focus:border-pine focus:outline-none"
            />
            <Button
              variant="ghost"
              size="md"
              onClick={() => setShowUpload((v) => !v)}
              aria-expanded={showUpload}
            >
              Attach
            </Button>
            <Button
              type="submit"
              loading={send.isPending}
              disabled={!body.trim() || uploadsBusy(files)}
              icon={<Send className="size-4" />}
            >
              Send
            </Button>
          </div>
          <p className="mt-1.5 text-2xs text-ink-3">
            Never share passwords, one-time codes or banking credentials in messages.
          </p>
        </form>
      ) : (
        <p className="border-t border-line p-4 text-sm text-ink-3">
          {data.blockedByMe
            ? 'You blocked this user. Unblock them to send messages.'
            : 'You can no longer send messages in this conversation.'}
        </p>
      )}
    </div>
  );
}

export default function Messages() {
  const { id } = useParams();
  return (
    <div className="-mx-4 -my-6 flex h-[calc(100dvh-3.5rem)] border-line bg-surface sm:-mx-8 sm:-my-8 lg:h-dvh">
      <h1 className="sr-only">Messages</h1>
      <div
        className={cn('w-full border-r border-line md:w-80 md:shrink-0', id && 'hidden md:block')}
      >
        <ConversationList activeId={id} />
      </div>
      <div className={cn('min-w-0 flex-1', !id && 'hidden md:block')}>
        {id ? (
          <ThreadView key={id} id={id} />
        ) : (
          <div className="flex h-full items-center justify-center p-8">
            <EmptyState
              title="Select a conversation"
              description="Messages with clients and developers appear on the left."
            />
          </div>
        )}
      </div>
    </div>
  );
}
