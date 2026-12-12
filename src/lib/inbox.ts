import { useQuery, useQueryClient } from '@tanstack/react-query';

import { useSignedInUser } from '@/auth/AuthProvider';
import { apiRequest } from '@/lib/api';

/*
 * The Mailbox and Notifications, after ksetaria-web's useInboxQuery,
 * useMailbox, useNotificationBox and utils/inbox/inboxFormat.js. Both are
 * lists the server delivers (nothing here creates one); the recipient reads
 * and deletes them. Only the copy and what an item carries differ.
 */

/** The API's MailStatus / NotificationStatus. Deleted ones never reach the client. */
export const InboxStatus = { Sent: 1, Read: 2, Deleted: 3 } as const;

export type InboxKind = 'mail' | 'notifications';

export type InboxItem = {
  id: string;
  title: string;
  body: string;
  status: number;
  /** "dd-MM-yyyy HH:mm", UTC. */
  sendOn: string;
  /** Mail only. */
  sender?: string;
};

type MailRow = Omit<InboxItem, 'title'> & { subject: string; sender: string };

/** The badges ask again this often while the app is open (data/inbox.js). */
const UNREAD_POLL_MS = 60_000;
/** Past this many, a badge says "9+". */
export const INBOX_BADGE_MAX = 9;

const PATH: Record<InboxKind, string> = { mail: 'mail', notifications: 'notifications' };

async function listInbox(userId: string, kind: InboxKind): Promise<InboxItem[]> {
  if (kind === 'mail') {
    const rows = await apiRequest<MailRow[]>(`/api/users/${userId}/mail`);
    // Mail carries its title as `subject`.
    return (rows ?? []).map(({ subject, ...mail }) => ({ ...mail, title: subject }));
  }
  return (await apiRequest<InboxItem[]>(`/api/users/${userId}/notifications`)) ?? [];
}

const inboxKeys = {
  scope: (userId: string, kind: InboxKind) => [kind, userId] as const,
  list: (userId: string, kind: InboxKind) => [kind, userId, 'list'] as const,
  unread: (userId: string, kind: InboxKind) => [kind, userId, 'unread-count'] as const,
};

/**
 * One box: its items, and the three changes the recipient can make. Each
 * writes the cache first and asks the server after, so opening an item drops
 * the badge at once rather than after a round trip.
 */
export function useInbox(kind: InboxKind) {
  const { user } = useSignedInUser();
  const userId = user.userId;
  const queryClient = useQueryClient();
  const listKey = inboxKeys.list(userId, kind);
  const base = `/api/users/${userId}/${PATH[kind]}`;

  const query = useQuery({
    queryKey: listKey,
    queryFn: () => listInbox(userId, kind),
    // Delivered by the server, so a cached list never learns of new ones:
    // opening the page asks again.
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const change = async (update: (items: InboxItem[]) => InboxItem[], request: () => unknown) => {
    queryClient.setQueryData<InboxItem[]>(listKey, (current) => update(current ?? []));
    try {
      await request();
    } finally {
      void queryClient.invalidateQueries({ queryKey: inboxKeys.scope(userId, kind) });
    }
  };

  const markRead = (id: string) =>
    change(
      (items) =>
        items.map((item) => (item.id === id ? { ...item, status: InboxStatus.Read } : item)),
      () => apiRequest(`${base}/${id}/read`, { method: 'PUT' })
    );

  const markAllRead = () =>
    change(
      (items) =>
        items.map((item) =>
          item.status === InboxStatus.Sent ? { ...item, status: InboxStatus.Read } : item
        ),
      () => apiRequest(`${base}/read-all`, { method: 'PUT' })
    );

  const remove = (id: string) =>
    change(
      (items) => items.filter((item) => item.id !== id),
      () => apiRequest(`${base}/${id}`, { method: 'DELETE' })
    );

  return {
    items: query.data ?? [],
    isLoading: query.isPending,
    loadError: query.isError ? query.error.message : null,
    markRead,
    markAllRead,
    remove,
  };
}

/** The unread figure for a header button's badge, kept fresh while the app is open. */
export function useInboxUnreadCount(kind: InboxKind) {
  const { user } = useSignedInUser();
  const query = useQuery({
    queryKey: inboxKeys.unread(user.userId, kind),
    queryFn: () =>
      apiRequest<{ count: number }>(`/api/users/${user.userId}/${PATH[kind]}/unread-count`),
    staleTime: UNREAD_POLL_MS,
    refetchOnMount: 'always',
    refetchInterval: UNREAD_POLL_MS,
  });
  return Number(query.data?.count ?? 0);
}

// --- When -------------------------------------------------------------------

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const WEEK_MS = 7 * DAY_MS;

/** The API's "dd-MM-yyyy HH:mm", written in UTC, as a date. */
export function parseInboxTime(value: string): Date | null {
  const match = String(value ?? '').match(/^(\d{2})-(\d{2})-(\d{4})\s+(\d{2}):(\d{2})/);
  if (!match) return null;
  const [, day, month, year, hours, minutes] = match.map(Number);
  return new Date(Date.UTC(year, month - 1, day, hours, minutes));
}

/** How long ago, for the list: "Just now", "5m ago", "Yesterday", then the date. */
export function formatInboxRelative(sendOn: string, now = new Date()) {
  const date = parseInboxTime(sendOn);
  if (!date) return String(sendOn ?? '');
  const elapsed = now.getTime() - date.getTime();
  if (elapsed < MINUTE_MS) return 'Just now';
  if (elapsed < HOUR_MS) return `${Math.floor(elapsed / MINUTE_MS)}m ago`;
  if (elapsed < DAY_MS) return `${Math.floor(elapsed / HOUR_MS)}h ago`;
  if (elapsed < WEEK_MS) {
    const days = Math.floor(elapsed / DAY_MS);
    return days === 1 ? 'Yesterday' : `${days}d ago`;
  }
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** The full time, for an opened item: "8 Dec 2026, 12:03 pm". */
export function formatInboxTimestamp(sendOn: string) {
  const date = parseInboxTime(sendOn);
  if (!date) return String(sendOn ?? '');
  return date.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}
