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
  const request = useRef({ sequence: 0 });
  const current = useRef<Graph | null>(null);
  const needsRefresh = useRef(false);
  const notifications = useRef<Y.Map<number> | null>(null);
  const refresh = useCallback(async () => {
    const seq = ++request.current.sequence;
    try {
      const data = await http<Graph>(path);
      if (
        seq === request.current.sequence &&
        data.revision >= (current.current?.revision ?? 0)
      ) {
        current.current = data;
        needsRefresh.current = false;
        setGraph(data);
        setLoadError('');
      }
    } catch (error) {
      if (seq === request.current.sequence) {
        needsRefresh.current = true;
        if (error instanceof ApiError && [403, 404].includes(error.status)) {
          setGraph(null);
          current.current = null;
        }
        setLoadError(failure(error));
      }
    }
  }, [http, path]);

  const changed = useCallback(
    async (shared = true) => {
      // A lost REST response must not lead us to publish a guessed graph.
      if (shared) notifications.current?.set('changed', Date.now());
      await refresh();
    },
    [refresh],
  );

  useEffect(() => {
    let active = true;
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
          ++request.current.sequence;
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
    const focus = () => {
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
      ++lifetime.sequence;
      notifications.current = null;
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
