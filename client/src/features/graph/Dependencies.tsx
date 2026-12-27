import { useState } from 'react';
import { useText } from '../../lib/i18n';
import type { Lesson, Graph } from '../../lib/treeApi';

type Props = {
  lesson: Lesson;
  graph: Graph;
  disabled: boolean;
  select: (id: string) => void;
  connect: (a: string, b: string) => void;
  remove: (id: string) => void;
};
export default function Dependencies({
  lesson,
  graph,
  disabled,
  select,
  connect,
  remove,
}: Props) {
  const [from, setFrom] = useState('');
  const t = useText();
  const editable = graph.accessMode === 'editable' && !graph.studio;
  const before = graph.edges.filter((e) => e.targetNodeId === lesson.id);
  const possible = graph.nodes.filter(
    (n) => n.id !== lesson.id && !before.some((e) => e.sourceNodeId === n.id),
  );
  if (!before.length && (!possible.length || !editable)) return null;
  return (
    <div className="stack compact">
      <h4>
        {t('先修节点', 'Prerequisites')} · {before.length}
      </h4>
      {before.map((e) => {
        const node = graph.nodes.find((n) => n.id === e.sourceNodeId);
        return (
          node && (
            <div className="row" key={e.id}>
              <button className="link fill" onClick={() => select(node.id)}>
                {node.status === 'mastered' ? '✓ ' : '↖ '}
                {node.title}
              </button>
              {editable && (
                <button disabled={disabled} onClick={() => remove(e.id)}>
                  {t('移除依赖', 'Unlink')}
                </button>
              )}
            </div>
          )
        );
      })}
      {editable && possible.length > 0 && (
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            if (possible.some((n) => n.id === from)) {
              connect(from, lesson.id);
              setFrom('');
            }
          }}
        >
          <select
            className="fill"
            disabled={disabled}
            aria-label={t('添加先修节点', 'Add prerequisite')}
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          >
            <option value="">
              {t('选择先修节点…', 'Choose prerequisite…')}
            </option>
            {possible.map((n) => (
              <option value={n.id} key={n.id}>
                {n.title}
              </option>
            ))}
          </select>
          <button disabled={!from || disabled}>{t('添加依赖', 'Link')}</button>
        </form>
      )}
    </div>
  );
}
