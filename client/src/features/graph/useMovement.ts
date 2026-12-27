import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Http } from '../../lib/http';
import { failure } from '../../lib/http';
import { positionOf, type Graph, type Point } from '../../lib/treeApi';
import { useText } from '../../lib/i18n';

type Move = { id: string; from: Point; to: Point; local: boolean };
type Kind = 'drag' | 'undo' | 'redo';
function same(a: Point, b: Point) {
  return Math.abs(a.x - b.x) < 0.01 && Math.abs(a.y - b.y) < 0.01;
}

export function useMovement(
  graph: Graph | null,
  http: Http,
  path: string,
  changed: (shared?: boolean) => Promise<void>,
  report: (message: string) => void,
) {
  const text = useText();
  const local = graph?.accessMode === 'readonly';
  const [positions, setPositions] = useState<Record<string, Point>>({});
  const [past, setPast] = useState<Move[]>([]);
  const [future, setFuture] = useState<Move[]>([]);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const start = useRef<{ id: string; from: Point; revision: number } | null>(
    null,
  );
  const [preview, setPreview] = useState<{
    id: string;
    position: Point;
  } | null>(null);
  const points = useMemo(
    () => new Map(graph?.nodes.map((n, i) => [n.id, positionOf(n, i)])),
    [graph],
  );
  const getPosition = useCallback(
    (id: string) => (local && positions[id] ? positions[id] : points.get(id)),
    [points, local, positions],
  );
  const clear = useCallback(() => {
    setPast([]);
    setFuture([]);
    setPositions({});
    setPreview(null);
    start.current = null;
  }, []);
  const apply = useCallback(
    async (move: Move, kind: Kind, expected?: number) => {
      if (saving.current || !graph) return;
      const lesson = graph.nodes.find((n) => n.id === move.id);
      const current = getPosition(move.id);
      const target = kind === 'undo' ? move.from : move.to;
      if (
        !lesson ||
        !current ||
        move.local !== local ||
        !same(current, kind === 'undo' ? move.to : move.from)
      ) {
        report(
          text(
            '节点已变化，已取消移动。',
            'This node changed. Move cancelled.',
          ),
        );
        clear();
        return;
      }
      saving.current = true;
      setBusy(true);
      try {
        if (local) setPositions((old) => ({ ...old, [move.id]: target }));
        else {
          setPreview({ id: move.id, position: target });
          await http(path + '/nodes/' + move.id, 'PATCH', {
            metadata: { position: target },
            expectedPositionRevision: expected ?? lesson.positionRevision,
          });
          await changed();
        }
        if (kind === 'undo') {
          setPast((p) => p.slice(0, -1));
          setFuture((f) => [...f, move]);
        } else {
          setPast((p) => [...p.slice(-49), move]);
          setFuture((f) => (kind === 'drag' ? [] : f.slice(0, -1)));
        }
        report(
          local
            ? text(
                '仅调整了你的本地布局。',
                'Layout changed on this device only.',
              )
            : text('已保存位置。', 'Position saved.'),
        );
      } catch (error) {
        report(
          text(
            '位置保存失败，请重新拖动。',
            'Could not save this position. Drag to retry. ',
          ) + failure(error),
        );
        await changed(false);
      } finally {
        saving.current = false;
        setBusy(false);
        setPreview(null);
      }
    },
    [graph, local, http, path, getPosition, changed, report, text, clear],
  );
  const undo = useCallback(() => {
    if (past.length) void apply(past[past.length - 1], 'undo');
  }, [apply, past]);
  const redo = useCallback(() => {
    if (future.length) void apply(future[future.length - 1], 'redo');
  }, [apply, future]);
  useEffect(() => {
    function keyboard(e: KeyboardEvent) {
      if (
        !(e.ctrlKey || e.metaKey) ||
        e.altKey ||
        (e.target instanceof Element &&
          e.target.closest('input,textarea,select,[contenteditable],dialog'))
      )
        return;
      const key = e.key.toLowerCase();
      if (key !== 'z' && key !== 'y') return;
      e.preventDefault();
      if (key === 'y' || e.shiftKey) redo();
      else undo();
    }
    window.addEventListener('keydown', keyboard);
    return () => window.removeEventListener('keydown', keyboard);
  }, [undo, redo]);
  return {
    clear,
    undo,
    redo,
    busy,
    canUndo: !busy && past.length > 0,
    canRedo: !busy && future.length > 0,
    position: (id: string) =>
      preview?.id === id ? preview.position : getPosition(id)!,
    begin: (id: string) => {
      const n = graph?.nodes.find((item) => item.id === id);
      if (n && !saving.current)
        start.current = {
          id,
          revision: n.positionRevision,
          from: getPosition(id)!,
        };
    },
    drag: (id: string, position: Point) => {
      if (start.current?.id === id) setPreview({ id, position });
    },
    end: (id: string, to: Point) => {
      const started = start.current;
      start.current = null;
      setPreview(null);
      if (started?.id === id && !same(started.from, to))
        void apply(
          { id, from: started.from, to, local },
          'drag',
          started.revision,
        );
    },
  };
}
