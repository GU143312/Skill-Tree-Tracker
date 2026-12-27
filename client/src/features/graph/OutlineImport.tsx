import { useUnsaved, useConfirmChanges } from './changes';
import { useState } from 'react';
import { useText } from '../../lib/i18n';
import type { Http } from '../../lib/http';
import { impactSummary, type Run } from './impact';
import {
  OutlineEditor,
  OutlineReview,
  type Report,
  type Outline,
} from './OutlineReview';

type Draft = Outline & {
  id: string;
  topic: string;
  generationMode: string;
  durationWeeks: number;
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
  const [report, setReport] = useState<Report>();
  const [edits, setEdits] = useState<Outline>();
  const [editing, setEditing] = useState(false);
  useUnsaved('schedule', !!edits);
  const confirmChanges = useConfirmChanges();
  const impact = report?.impact;
  const preview = async (d: Draft, changes?: Outline) => {
    const data = await http<Report>(path + '/drafts/preview', 'POST', {
      draftId: d.id,
      edits: changes,
    });
    setDraft(d);
    setReport(data);
    setEdits(changes);
    setEditing(false);
  };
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
      await preview(data);
    });
  const apply = (mode: 'replace' | 'append') =>
    run(async () => {
      if (!draft || !impact || !report) return;
      if (
        mode === 'append' &&
        report.duplicateTitles.length &&
        !window.confirm(
          t(
            '有同名节点，仍追加一份独立副本吗？',
            'Append independent copies of the matching lessons?',
          ),
        )
      )
        return;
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
        edits,
        mode,
        expectedRevision: impact.revision,
        impactToken: impact.impactToken,
      });
      await onImport();
    });
  return (
    <section className="stack">
      <h2>{t('导入课程大纲', 'Import an outline')}</h2>
      {draft && editing ? (
        <OutlineEditor
          value={edits ?? draft}
          busy={busy}
          cancel={() => setEditing(false)}
          preview={(changes) => run(() => preview(draft, changes))}
        />
      ) : draft && report ? (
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
          <OutlineReview report={report} />
          <button disabled={busy} onClick={() => setEditing(true)}>
            {t('编辑节点和先修', 'Edit lessons & prerequisites')}
          </button>
          <button
            disabled={busy}
            onClick={() => run(() => preview(draft, edits))}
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
              if (!confirmChanges('schedule')) return;
              setDraft(undefined);
              setReport(undefined);
              setEdits(undefined);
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
            {t(
              '教师备忘（选填，本地模板不自动应用）',
              'Instructor note (optional, not applied by the local template)',
            )}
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
