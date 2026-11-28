import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { io, type Socket } from 'socket.io-client';
import { create } from 'zustand';
import { accountKey } from './session';

/**
 * One authenticated socket per tab. The session cookie authenticates the handshake; the server
 * decides which events this user receives. Connection status is shared UI state (Zustand).
 */
type Status = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'offline';

interface RealtimeState {
  status: Status;
  socket: Socket | null;
  setStatus: (status: Status) => void;
  setSocket: (socket: Socket | null) => void;
}

export const useRealtime = create<RealtimeState>((set) => ({
  status: 'idle',
  socket: null,
  setStatus: (status) => set({ status }),
  setSocket: (socket) => set({ socket }),
}));

const SOCKET_URL = import.meta.env.VITE_PUBLIC_API_URL || undefined;

/** Connects while the user is signed in and wires server events to the query cache. */
export function useRealtimeConnection(enabled: boolean) {
  const queryClient = useQueryClient();
  const { setStatus, setSocket } = useRealtime();

  useEffect(() => {
    if (!enabled) return;
    const socket = io(SOCKET_URL, {
      path: '/socket.io',
      withCredentials: true,
      // Long-polling first, then upgrade to WebSocket where the path allows it. The hosted site
      // reaches the API through a Vercel rewrite, which carries polling but not WebSockets.
      transports: ['polling', 'websocket'],
      reconnectionDelay: 1_000,
      reconnectionDelayMax: 15_000,
    });
    setSocket(socket);
    setStatus('connecting');
    socket.on('connect', () => setStatus('connected'));
    socket.on('disconnect', () => setStatus('reconnecting'));
    socket.io.on('reconnect_attempt', () => setStatus('reconnecting'));
    socket.io.on('reconnect_failed', () => setStatus('offline'));
    socket.on('connect_error', () => setStatus('reconnecting'));

    socket.on('notification:new', () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      void queryClient.invalidateQueries({ queryKey: accountKey });
    });
    socket.on(
      'notification:count',
      () => void queryClient.invalidateQueries({ queryKey: accountKey }),
    );
    socket.on('message:new', (message: { conversationId: string }) => {
      void queryClient.invalidateQueries({ queryKey: ['conversation', message.conversationId] });
      void queryClient.invalidateQueries({ queryKey: ['conversations'] });
      void queryClient.invalidateQueries({ queryKey: ['unread-messages'] });
    });
    socket.on('message:updated', (message: { conversationId: string }) => {
      void queryClient.invalidateQueries({ queryKey: ['conversation', message.conversationId] });
    });
    socket.on('conversation:read', (event: { conversationId: string }) => {
      void queryClient.invalidateQueries({ queryKey: ['conversation', event.conversationId] });
    });

    return () => {
      socket.removeAllListeners();
      socket.close();
      setSocket(null);
      setStatus('idle');
    };
  }, [enabled, queryClient, setSocket, setStatus]);
}
