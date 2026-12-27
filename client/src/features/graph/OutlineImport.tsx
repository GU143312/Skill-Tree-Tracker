import { useState } from 'react';
import { useText } from '../../lib/i18n';
import type { Http } from '../../lib/http';
import type { Impact } from '../../lib/treeApi';
import { impactSummary, type Run } from './impact';

type Draft = {
  id: string;
  topic: string;
  generationMode: string;
  durationWeeks: number;
  nodes: { id: string; title: string; description: string }[];
  edges: { sourceId: string; targetId: string }[];
};
type Props = {
  http: Http;
  path: string;
  topic: string;
  busy: boolean;
  run: Run;
  onImport: () => Promise<void>;
};

export default function OutlineImport({
  http,
  path,
  topic,
  busy,
  run,
  onImport,
}: Props) {
  const t = useText();
  const [draft, setDraft] = useState<Draft>();
  const [title, setTitle] = useState(topic);
  const [difficulty, setDifficulty] = useState('beginner');
  const [weeks, setWeeks] = useState(4);
  const [nodeCount, setNodeCount] = useState(6);
  const [edgeCount, setEdgeCount] = useState(5);
  const [notes, setNotes] = useState('');
  const [impact, setImpact] = useState<Impact>();
  const generate = () =>
    run(async () => {
      const data = await http<Draft>('/skill-trees/generate', 'POST', {
        topic: title.trim(),
        difficulty,
        durationWeeks: weeks,
        targetNodeCount: nodeCount,
        targetEdgeCount: edgeCount,
        extraConstraints: notes.trim() || undefined,
      });
      setDraft(data);
      setImpact(await http<Impact>(path + '/impact'));
    });
  const apply = (mode: 'replace' | 'append') =>
    run(async () => {
      if (!draft || !impact) return;
      if (
        mode === 'replace' &&
        impact.nodes > 0 &&
        !window.confirm(
          t('覆盖当前技能树？', 'Replace the current tree?') +
            '\n' +
            impactSummary(impact, t),
        )
      )
        return;
      await http(path + '/drafts/import', 'POST', {
        draftId: draft.id,
        mode,
        expectedRevision: impact.revision,
      });
      await onImport();
    });
  return (
    <section className="stack">
      <h2>{t('导入课程大纲', 'Import an outline')}</h2>
      {draft ? (
        <div className="stack">
          <h3>{draft.topic}</h3>
          {draft.generationMode === 'mock' && (
            <p className="warning">
              {t(
                '这是本地模板，导入前请核对内容。',
                'Local template. Check the content before importing.',
              )}
            </p>
          )}
          <p>
            {draft.nodes.length} {t('节点', 'nodes')} · {draft.edges.length}{' '}
            {t('依赖', 'dependencies')} · {draft.durationWeeks}{' '}
            {t('周', 'weeks')}
          </p>
          {draft.nodes.map((n) => (
            <details key={n.id}>
              <summary>{n.title}</summary>
              <p>{n.description}</p>
              {draft.edges
                .filter((e) => e.targetId === n.id)
                .map((e) => (
                  <small key={e.sourceId}>
                    ← {draft.nodes.find((x) => x.id === e.sourceId)?.title}
                  </small>
                ))}
            </details>
          ))}
          {impact && <small>{impactSummary(impact, t)}</small>}
          <button
            disabled={busy}
            onClick={() =>
              run(async () => setImpact(await http<Impact>(path + '/impact')))
            }
          >
            {t('更新影响范围', 'Refresh impact')}
          </button>
          <button
            className="primary"
            disabled={busy || !impact}
            onClick={() => apply('append')}
          >
            {t('保留原树并追加', 'Append to tree')}
          </button>
          {!!impact?.nodes && (
            <button
              className="danger"
              disabled={busy}
              onClick={() => apply('replace')}
            >
              {t('覆盖原树', 'Replace tree')}
            </button>
          )}
          <button
            disabled={busy}
            onClick={() => {
              setDraft(undefined);
              setImpact(undefined);
            }}
          >
            {t('返回修改', 'Revise outline')}
          </button>
        </div>
      ) : (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            generate();
          }}
        >
          <label>
            {t('主题', 'Topic')}
            <input
              required
              maxLength={150}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <label>
            {t('难度', 'Difficulty')}
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value)}
            >
              <option value="beginner">{t('入门', 'Beginner')}</option>
              <option value="intermediate">{t('中级', 'Intermediate')}</option>
              <option value="advanced">{t('进阶', 'Advanced')}</option>
            </select>
          </label>
          <div className="row">
            <label>
              {t('周数', 'Weeks')}
              <input
                required
                type="number"
                min={1}
                max={52}
                value={weeks}
                onChange={(e) => setWeeks(Number(e.target.value))}
              />
            </label>
            <label>
              {t('节点', 'Nodes')}
              <input
                required
                type="number"
                min={1}
                max={30}
                value={nodeCount}
                onChange={(e) => setNodeCount(Number(e.target.value))}
              />
            </label>
            <label>
              {t('依赖', 'Edges')}
              <input
                required
                type="number"
                min={0}
                max={60}
                value={edgeCount}
                onChange={(e) => setEdgeCount(Number(e.target.value))}
              />
            </label>
          </div>
          <label>
            {t('额外要求（选填）', 'Optional requirements')}
            <textarea
              rows={3}
              maxLength={1500}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </label>
          <small>
            {t(
              '未配置模型时使用本地模板。先预览，再选择追加或覆盖。',
              'Uses a local template when unconfigured. Preview before appending or replacing.',
            )}
          </small>
          <button className="primary" disabled={!title.trim() || busy}>
            {t('预览大纲', 'Preview outline')}
          </button>
        </form>
      )}
    </section>
  );
}
