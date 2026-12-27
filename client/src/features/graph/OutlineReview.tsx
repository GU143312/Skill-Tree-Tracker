import { useUnsaved, useConfirmChanges } from './changes';
import { useState } from 'react';
import { useText } from '../../lib/i18n';
import type { Impact } from '../../lib/treeApi';
import { impactSummary } from './impact';

type Topic = { id: string; title: string; description: string };
type Link = { sourceId: string; targetId: string };
export type Outline = { nodes: Topic[]; edges: Link[] };
export type Report = {
  impact: Impact;
  schedule: { nodes: (Topic & { week: number })[]; edges: Link[] };
  current: {
    title: string;
    questions: { prompt: string; pending: boolean }[];
  }[];
  removedEdges: { from: string; to: string }[];
  duplicateTitles: string[];
};

export function OutlineEditor({
  value,
  preview,
  cancel,
  busy,
}: {
  value: Outline;
  preview: (v: Outline) => void;
  cancel: () => void;
  busy: boolean;
}) {
  const t = useText();
  const [nodes, setNodes] = useState(value.nodes);
  const [edges, setEdges] = useState(value.edges);
  const [id, setId] = useState(value.nodes[0].id);
  useUnsaved('outline', nodes !== value.nodes || edges !== value.edges);
  const confirmChanges = useConfirmChanges();
  const node = nodes.find((n) => n.id === id)!;
  const update = (fields: Partial<Pick<Topic, 'title' | 'description'>>) =>
    setNodes(nodes.map((n) => (n === node ? { ...n, ...fields } : n)));
  const invalid = nodes.find(
    (n) =>
      !n.title.trim() || n.title.length > 200 || n.description.length > 5000,
  );
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        preview({ nodes, edges });
      }}
    >
      <label>
        {t('修改节点', 'Edit lesson')}
        <select
          disabled={busy}
          value={id}
          onChange={(e) => setId(e.target.value)}
        >
          {nodes.map((n, i) => (
            <option value={n.id} key={n.id}>
              {i + 1}. {n.title}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t('大纲节点标题', 'Lesson title')}
        <input
          disabled={busy}
          required
          maxLength={200}
          value={node.title}
          onChange={(e) => update({ title: e.target.value })}
        />
      </label>
      <label>
        {t('大纲节点说明', 'Lesson description')}
        <textarea
          disabled={busy}
          rows={4}
          maxLength={5000}
          value={node.description}
          onChange={(e) => update({ description: e.target.value })}
        />
      </label>
      {nodes.length > 1 && (
        <div className="stack compact">
          <strong>
            {t('本节的先修节点', 'Prerequisites for this lesson')}
          </strong>
          <small>
            {t(
              '可多选。重新预览时会检查循环并更新周次。',
              'Select any lessons. The preview checks for cycles and recalculates the schedule.',
            )}
          </small>
          {nodes
            .filter((n) => n.id !== id)
            .map((n) => {
              const has = edges.some(
                (e) => e.sourceId === n.id && e.targetId === id,
              );
              return (
                <label className="choice" key={n.id}>
                  <input
                    type="checkbox"
                    checked={has}
                    disabled={busy || (!has && edges.length >= 60)}
                    onChange={() =>
                      setEdges(
                        has
                          ? edges.filter(
                              (e) => e.sourceId !== n.id || e.targetId !== id,
                            )
                          : [...edges, { sourceId: n.id, targetId: id }],
                      )
                    }
                  />
                  {n.title}
                </label>
              );
            })}
        </div>
      )}
      {invalid && (
        <small role="alert">
          {t(
            '请检查节点标题和说明。',
            'Check the title and description of lesson ',
          )}{' '}
          #{nodes.indexOf(invalid) + 1}
        </small>
      )}
      <div className="actions">
        <button className="primary" disabled={!!invalid || busy}>
          {t('重新预览', 'Review changes')}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            if (confirmChanges('outline')) cancel();
          }}
        >
          {t('放弃修改', 'Discard edits')}
        </button>
      </div>
    </form>
  );
}

export function OutlineReview({ report }: { report: Report }) {
  const t = useText();
  const {
    schedule: { edges, nodes },
    current,
    removedEdges,
    duplicateTitles,
    impact,
  } = report;
  const names = new Map(nodes.map((n) => [n.id, n.title]));
  return (
    <div className="stack compact">
      <strong>
        {t('新增内容', 'New content')} · +{nodes.length} {t('节点', 'lessons')}{' '}
        · +{edges.length} {t('依赖', 'links')}
      </strong>
      <small>
        {t(
          '按先修顺序排课。展开节点查看说明与依赖。',
          'Lessons are in prerequisite order. Expand to view details.',
        )}
      </small>
      {nodes.map((n) => {
        const before = edges.filter((e) => e.targetId === n.id);
        return (
          <details key={n.id} className="outline-week">
            <summary>
              <b>{t('第 ' + n.week + ' 周', 'Week ' + n.week)}</b> · {n.title}
            </summary>
            <p>{n.description}</p>
            <small>
              {before.length
                ? t('先修', 'Requires') +
                  ' · ' +
                  before.map((e) => names.get(e.sourceId)).join(' / ')
                : t('无先修要求', 'No prerequisites')}
            </small>
          </details>
        );
      })}
      <small>
        {t('追加后', 'After append')} · {current.length + nodes.length}{' '}
        {t('节点', 'lessons')} · {edges.length + removedEdges.length}{' '}
        {t('依赖', 'links')}
      </small>
      {!!duplicateTitles.length && (
        <p className="warning">
          {t(
            '存在同名节点，追加会创建新节点',
            'Appending makes new copies of these titles',
          )}{' '}
          · {duplicateTitles.join(' / ')}
        </p>
      )}
      {!!current.length && (
        <details className="outline-impact">
          <summary>
            {t('覆盖将移入历史', 'Archived on replacement')} · {current.length}{' '}
            {t('节点', 'lessons')} · {removedEdges.length} {t('依赖', 'links')}
          </summary>
          <p>
            {t(
              '新节点从零开始。下列题目和作答保留在旧版本。',
              'New lessons start fresh. These questions and results stay with the previous edition.',
            )}
          </p>
          {current.map((n, i) => (
            <div key={i} className="stack compact">
              <b>{n.title}</b>
              {n.questions.map((q, k) => (
                <small key={k}>
                  {q.pending
                    ? t('待发布', 'Pending')
                    : t('已发布', 'Published')}{' '}
                  · {q.prompt}
                </small>
              ))}
            </div>
          ))}
          {removedEdges.map((e, i) => (
            <small key={i}>
              {e.from} → {e.to}
            </small>
          ))}
        </details>
      )}
      {!!current.length && <small>{impactSummary(impact, t)}</small>}
    </div>
  );
}
