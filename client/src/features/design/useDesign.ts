import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError } from '../../lib/api';
import { failure, type Http } from '../../lib/http';
import { useText } from '../../lib/i18n';
import { useUnsaved } from '../graph/changes';
import { draftRequest } from './draftSize';
import { same } from './plan';
import { stamp, type CourseDocument, type Design } from './types';

type Backup = {
  stamp: ReturnType<typeof stamp>;
  document: CourseDocument;
  conflict?: boolean;
};
const fallback = new Map<string, Backup>();
function backup(key: string, copy?: Backup) {
  if (copy) fallback.set(key, copy);
  else fallback.delete(key);
  try {
    if (copy) sessionStorage.setItem(key, JSON.stringify(copy));
    else sessionStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}
function recover(key: string) {
  try {
    const d =
      fallback.get(key) ??
      (JSON.parse(sessionStorage.getItem(key) ?? 'null') as Backup | null);
    if (d?.stamp && Array.isArray(d.document?.lessons) && d.document.syllabus)
      return d;
  } catch {
    /* No browser storage. */
  }
}

export function useDesign(
  http: Http,
  courseId: string,
  userId: string,
  onExit: () => void,
) {
  const t = useText();
  const url = '/courses/' + courseId + '/design';
  const storage = 'skill-tree:design:v1:' + userId + ':' + courseId;
  const [server, setServer] = useState<Design>();
  const [doc, setDoc] = useState<CourseDocument>();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [recovered, setRecovered] = useState(false),
    [persistent, setPersistent] = useState(true);
  const [conflict, setConflict] = useState<Design>();
  const [reload, retry] = useState(0);
  const past = useRef<CourseDocument[]>([]),
    future = useRef<CourseDocument[]>([]);
  const current = useRef<CourseDocument | undefined>(undefined);
  const editing = useRef<{ field?: string; at: number }>({ at: 0 });
  const lock = useRef(false);
  const dirty = !!server && !!doc && !same(server.document, doc);
  const request = useMemo(
    () => (doc && server ? draftRequest(doc, server, conflict) : undefined),
    [doc, server, conflict],
  );
  useUnsaved('design', dirty || busy);
  const accept = useCallback(
    (data: Design, local?: CourseDocument) => {
      const next = local ?? data.document;
      setServer(data);
      setDoc(next);
      current.current = next;
      setConflict(undefined);
      setError('');
      const pending = !same(next, data.document);
      setPersistent(
        backup(
          storage,
          pending ? { stamp: stamp(data), document: next } : undefined,
        ),
      );
      if (!pending) setRecovered(false);
    },
    [storage],
  );

  useEffect(() => {
    const c = new AbortController();
    http<Design>(url, 'GET', undefined, c.signal)
      .then((data) => {
        if (c.signal.aborted) return;
        const copy = recover(storage);
        const restored = copy && !same(copy.document, data.document);
        accept(data, restored ? copy.document : undefined);
        setRecovered(!!restored);
        if (
          (restored && (copy.conflict || !same(copy.stamp, stamp(data)))) ||
          data.baseRevision !== data.liveRevision
        ) {
          setConflict(data);
          if (restored) backup(storage, { ...copy, conflict: true });
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(failure(e));
      });
    return () => c.abort();
  }, [url, http, reload, accept, storage]);
  function edit(next: CourseDocument, field?: string, history = true) {
    if (!server || !doc || same(doc, next)) return;
    const now = Date.now();
    if (history) {
      if (
        !field ||
        editing.current.field !== field ||
        now - editing.current.at > 1200
      ) {
        past.current = [...past.current.slice(-39), doc];
      }
      future.current = [];
    }
    editing.current = { field, at: now };
    current.current = next;
    setDoc(next);
    setError('');
    setPersistent(
      backup(
        storage,
        !same(next, server.document) || lock.current
          ? { stamp: stamp(server), document: next, conflict: !!conflict }
          : undefined,
      ),
    );
  }
  function travel(redo: boolean) {
    const from = redo ? future : past,
      to = redo ? past : future;
    const next = from.current.pop();
    if (next && doc) {
      to.current.push(doc);
      edit(next, undefined, false);
    }
  }
  async function handle(e: unknown) {
    setError(failure(e));
    if (e instanceof ApiError && e.status === 409) {
      try {
        const latest = await http<Design>(url);
        if (
          server &&
          same(stamp(server), stamp(latest)) &&
          latest.baseRevision === latest.liveRevision
        ) {
          setServer(latest);
          setError(
            t(
              '学习记录已变化，已更新影响范围。请重新核对并确认。',
              'Learning records changed. Check the refreshed impact before confirming again.',
            ),
          );
        } else setConflict(latest);
      } catch (error) {
        setError(failure(error));
      }
    }
  }
  async function execute(work: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (e) {
      await handle(e);
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  async function save(after?: () => void, rebase?: Design) {
    if (!doc || !server || !request || request.tooLarge || rebase !== conflict)
      return;
    await execute(async () => {
      const data = await http<Design>(url, 'PATCH', request.body);
      // A slower response must never overwrite the next keystroke.
      const local = current.current !== doc ? current.current : undefined;
      accept(data, local);
      if (!local) after?.();
    });
  }
  useEffect(() => {
    if (!dirty || busy || conflict || error || request?.tooLarge) return;
    const timer = window.setTimeout(() => void save(), 2000);
    return () => clearTimeout(timer);
  });
  function resetHistory() {
    past.current = [];
    future.current = [];
    editing.current = { at: 0 };
  }
  function useLatest() {
    if (!conflict) return;
    resetHistory();
    accept(conflict);
    if (conflict.baseRevision !== conflict.liveRevision) setConflict(conflict);
  }
  function discard(data = server) {
    if (!data) return;
    return execute(async () => {
      const latest = await http<Design>(url + '/discard', 'POST', stamp(data));
      resetHistory();
      accept(latest);
    });
  }
  function refreshReview(after: () => void) {
    if (!server || conflict) return;
    if (dirty) return save(after);
    return execute(async () => {
      const latest = await http<Design>(url);
      if (
        !same(stamp(latest), stamp(server)) ||
        latest.baseRevision !== latest.liveRevision
      )
        setConflict(latest);
      else if (current.current === doc) {
        accept(latest);
        after();
      }
    });
  }
  function publish(acceptWarnings: boolean) {
    if (!server || dirty || conflict) return;
    return execute(async () => {
      await http(url + '/publish', 'POST', {
        ...stamp(server),
        impactToken: server.impact.impactToken,
        acceptWarnings,
      });
      backup(storage);
      onExit();
    });
  }
  function leaveLocal() {
    backup(storage);
    onExit();
  }
  return {
    server,
    doc,
    busy,
    error,
    dirty,
    size: request,
    conflict,
    recovered,
    persistent,
    edit,
    save,
    publish,
    discard,
    refreshReview,
    useLatest,
    leaveLocal,
    retry: () => retry((v) => v + 1),
    canUndo: past.current.length > 0,
    canRedo: future.current.length > 0,
    travel,
  };
}
