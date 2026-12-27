import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { HocuspocusProvider } from '@hocuspocus/provider';
import * as Y from 'yjs';
import { ApiError } from '../../lib/api';
import { failure, httpClient } from '../../lib/http';
import type { Graph, WorkspaceProps } from '../../lib/treeApi';

type Presence = { userId: string; displayName: string; role: string };
type StorageState = {
  status: 'ready' | 'degraded' | 'disabled';
  lastWriteFailed: boolean;
  storage?: 'disabled' | 'connected' | 'disconnected';
};
type Connection = 'connecting' | 'synced' | 'offline' | 'error' | 'disabled';

// Only change notifications and presence travel over Yjs. Node data and grades
// always come from the authenticated REST response for this particular viewer.
export function useGraph({
  apiBaseUrl,
  collabUrl,
  user,
  token,
  onAuthError,
  treeId,
}: WorkspaceProps) {
  const http = useMemo(
    () => httpClient(apiBaseUrl, token, onAuthError),
    [apiBaseUrl, token, onAuthError],
  );
  const path = '/trees/' + treeId;
  const [graph, setGraph] = useState<Graph | null>(null);
  const [loadError, setLoadError] = useState('');
  const [connection, setConnection] = useState<Connection>('connecting');
  const [members, setMembers] = useState<Presence[]>([]);
  const [storage, setStorage] = useState<StorageState>();
  const request = useRef<{ active?: AbortController; queued?: Promise<void> }>(
    {},
  );
  const current = useRef<Graph | null>(null);
  const needsRefresh = useRef(false);
  const localChannel = useRef<BroadcastChannel | null>(null);
  const notifications = useRef<Y.Map<number> | null>(null);
  const refresh = useCallback(() => {
    // One read for a burst of same-turn focus/online signals. A later signal
    // (including a completed submission) invalidates an older in-flight read.
    const state = request.current;
    if (state.queued) return state.queued;
    state.active?.abort();
    const controller = new AbortController();
    const { signal } = controller;
    state.active = controller;
    state.queued = Promise.resolve().then(async () => {
      if (signal.aborted) return;
      state.queued = undefined;
      try {
        const data = await http<Graph>(path, 'GET', undefined, signal);
        if (
          !signal.aborted &&
          data.revision >= (current.current?.revision ?? 0)
        ) {
          current.current = data;
          needsRefresh.current = false;
          setGraph(data);
          setLoadError('');
        }
      } catch (error) {
        if (!signal.aborted) {
          needsRefresh.current = true;
          if (error instanceof ApiError && [403, 404].includes(error.status)) {
            setGraph(null);
            current.current = null;
          }
          setLoadError(failure(error));
        }
      } finally {
        if (state.active === controller) state.active = undefined;
      }
    });
    return state.queued;
  }, [http, path]);

  const changed = useCallback(
    async (shared = true) => {
      // A lost REST response must not lead us to publish a guessed graph.
      if (shared) notifications.current?.set('changed', Date.now());
      else localChannel.current?.postMessage('progress');
      await refresh();
    },
    [refresh],
  );

  useEffect(() => {
    let active = true;
    // Notify only other windows for this account on this device. The
    // recipient always reads its own progress from the server.
    if (user.role === 'student' && typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel(
        'learning:' + user.userId + ':' + treeId,
      );
      channel.onmessage = ({ data }) => {
        if (active && data === 'progress') void refresh();
      };
      localChannel.current = channel;
    }
    const doc = new Y.Doc();
    const notify = doc.getMap<number>('changes');
    notifications.current = notify;
    let provider: HocuspocusProvider | undefined;
    const restart = () => {
      if (!active || provider) return;
      provider = new HocuspocusProvider({
        url: collabUrl,
        name: 'updates:' + treeId,
        document: doc,
        token,
        onSynced: ({ state }) => {
          if (active && state) {
            setConnection('synced');
            void refresh();
          }
        },
        onDisconnect: () => {
          if (active) {
            setConnection('offline');
            setMembers([]);
          }
        },
        onAuthenticationFailed: () => {
          if (active) setConnection('error');
        },
        onAwarenessChange: ({ states }) => {
          const byUser = new Map<string, Presence>();
          for (const state of states) {
            const peer = state.user as Presence | undefined;
            if (
              peer &&
              typeof peer.userId === 'string' &&
              typeof peer.displayName === 'string'
            )
              byUser.set(peer.userId, peer);
          }
          if (active) setMembers([...byUser.values()]);
        },
      });
      provider.setAwarenessField('user', {
        userId: user.userId,
        displayName: user.displayName,
        role: user.role,
      });
    };
    async function check() {
      try {
        const health = await http<StorageState>('/collab');
        if (!active) return;
        setStorage(health);
        if (health.status === 'disabled') {
          provider?.destroy();
          provider = undefined;
          setConnection('disabled');
          setMembers([]);
        } else restart();
        const v = await http<Pick<Graph, 'revision' | 'accessMode'>>(
          path + '/version',
        );
        if (
          active &&
          (needsRefresh.current ||
            v.revision !== current.current?.revision ||
            v.accessMode !== current.current?.accessMode)
        )
          await refresh();
      } catch (error) {
        if (!active) return;
        needsRefresh.current = true;
        if (error instanceof ApiError && [403, 404].includes(error.status)) {
          request.current.active?.abort();
          request.current.queued = undefined;
          current.current = null;
          setGraph(null);
          provider?.destroy();
          provider = undefined;
        }
        setLoadError(failure(error));
      }
    }
    const incoming = (event: Y.YMapEvent<number>) => {
      if (active && !event.transaction.local) void refresh();
    };
    let pendingFocus = false;
    const focus = () => {
      if (pendingFocus) return;
      pendingFocus = true;
      queueMicrotask(() => {
        pendingFocus = false;
      });
      void refresh();
      void check();
    };
    const offline = () => setConnection('offline');
    notify.observe(incoming);
    const lifetime = request.current;
    queueMicrotask(() => {
      if (active) {
        void refresh();
        void check();
      }
    });
    const timer = window.setInterval(() => {
      if (!document.hidden) void check();
    }, 10000);
    window.addEventListener('online', focus);
    window.addEventListener('focus', focus);
    window.addEventListener('offline', offline);
    return () => {
      active = false;
      lifetime.active?.abort();
      lifetime.queued = undefined;
      notifications.current = null;
      localChannel.current?.close();
      localChannel.current = null;
      window.clearInterval(timer);
      window.removeEventListener('online', focus);
      window.removeEventListener('focus', focus);
      window.removeEventListener('offline', offline);
      notify.unobserve(incoming);
      provider?.destroy();
      doc.destroy();
    };
  }, [treeId, collabUrl, user, token, refresh, http, path]);

  return {
    http,
    path,
    graph,
    members,
    connection,
    storage,
    loadError,
    refresh,
    changed,
  };
}
