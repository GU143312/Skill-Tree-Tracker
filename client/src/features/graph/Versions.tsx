import { useEffect, useState } from 'react';
import type { Http } from '../../lib/http';
import { failure } from '../../lib/http';
import { useText } from '../../lib/i18n';
import type { Impact } from '../../lib/treeApi';
import { impactSummary, type Run } from './impact';

type Snapshot = {
  id: string;
  name: string;
  revision: number;
  createdAt: string;
};
type Change = { title: string; kinds: string[]; from?: number; to?: number };
type Preview = { changes: Change[]; impact: Impact };
const actions: Record<string, [string, string]> = {
  reactivate: ['重新启用', 'Reactivate'],
  retire: ['退役', 'Retire'],
  lesson: ['标题或锁定', 'Title or lock'],
  quiz: ['题组', 'Assessment'],
  feedback: ['反馈或题序', 'Feedback or question order'],
  material: ['教材或排期', 'Content or week'],
  layout: ['位置', 'Position'],
  links: ['先修关系', 'Prerequisites'],
  syllabus: ['课程安排', 'Syllabus'],
};
type Props = {
  http: Http;
  path: string;
  busy: boolean;
  run: Run;
  onRestore: () => Promise<void>;
};

export default function Versions({ http, path, busy, run, onRestore }: Props) {
  const [versions, setVersions] = useState<Snapshot[]>([]);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [preview, setPreview] = useState<Preview & { version: Snapshot }>();
  const t = useText();
  useEffect(() => {
    const controller = new AbortController();
    http<Snapshot[]>(path + '/versions', 'GET', undefined, controller.signal)
      .then((items) => {
        if (!controller.signal.aborted)
          setVersions((current) => [
            ...current,
            ...items.filter((item) => !current.some((v) => v.id === item.id)),
          ]);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(failure(e));
      });
    return () => controller.abort();
  }, [http, path]);
  const previewRestore = (version: Snapshot) =>
    run(async () => {
      setPreview(undefined);
      setPreview(undefined);
      const result = await http<Preview>(
        path + '/versions/' + version.id + '/preview',
      );
      setPreview({ ...result, version });
      requestAnimationFrame(() =>
        document.getElementById('compare-restore')?.focus(),
      );
    });
  const restore = ({ version, impact }: Preview & { version: Snapshot }) =>
    run(async () => {
      if (
        !window.confirm(
          t('恢复到', 'Restore') +
            ' “' +
            version.name +
            '”?\n' +
            impactSummary(impact, t),
        )
      )
        return;
      setPreview(undefined);
      await http(path + '/versions/' + version.id + '/restore', 'POST', {
        expectedRevision: impact.revision,
        impactToken: impact.impactToken,
      });
      await onRestore();
    });
  return (
    <section className="stack">
      <h2>{t('版本历史', 'Version history')}</h2>
      <p className="muted">
        {t(
          '保存结构、节点内容和已发布的题组版本。恢复时保留学生作答历史。',
          'Save the graph, lesson content and published quiz editions. Restoring keeps attempt history.',
        )}
      </p>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          run(async () => {
            const item = await http<Snapshot>(path + '/versions', 'POST', {
              name: name.trim(),
            });
            setVersions((list) =>
              list.some((v) => v.id === item.id) ? list : [item, ...list],
            );
            setName('');
          });
        }}
      >
        <label>
          {t('版本名称', 'Version name')}
          <input
            required
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <button className="primary" disabled={busy || !name.trim()}>
          {t('保存版本', 'Save version')}
        </button>
      </form>
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      {versions.map((version) => (
        <article key={version.id} className="list-line stack compact">
          <div className="row spread">
            <div>
              <strong>{version.name}</strong>
              <small>
                r{version.revision} ·{' '}
                {new Date(version.createdAt).toLocaleString()}
              </small>
            </div>
            <button disabled={busy} onClick={() => previewRestore(version)}>
              {t('恢复', 'Restore')}
            </button>
          </div>
          {preview?.version.id === version.id && (
            <section
              className="stack compact warning"
              id="compare-restore"
              tabIndex={-1}
            >
              <h4>
                {t('恢复前核对', 'Review restore')} · {version.name} · r
                {version.revision}
              </h4>
              {preview.changes.length === 0 && (
                <small>
                  {t('结构和题组相同', 'Identical structure and assessments')}
                </small>
              )}
              {preview.changes.map((change, i) => (
                <p key={i}>
                  <b>{change.title}</b>{' '}
                  {change.kinds.map((k) => t(...actions[k])).join(' · ')}{' '}
                  {change.kinds.includes('quiz') &&
                    'v' + change.from + ' → v' + change.to}
                </p>
              ))}
              <p>{impactSummary(preview.impact, t)}</p>
              <div className="actions">
                <button disabled={busy} onClick={() => setPreview(undefined)}>
                  {t('取消', 'Cancel')}
                </button>
                <button
                  disabled={busy}
                  className="primary"
                  onClick={() => restore(preview)}
                >
                  {t('确认恢复', 'Confirm restore')}
                </button>
              </div>
            </section>
          )}
        </article>
      ))}
    </section>
  );
}
