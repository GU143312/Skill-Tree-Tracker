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
  const restore = (version: Snapshot) =>
    run(async () => {
      const impact = await http<Impact>(path + '/impact');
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
      await http(path + '/versions/' + version.id + '/restore', 'POST', {
        expectedRevision: impact.revision,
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
        <article key={version.id} className="list-line row spread">
          <div>
            <strong>{version.name}</strong>
            <small>
              r{version.revision} ·{' '}
              {new Date(version.createdAt).toLocaleString()}
            </small>
          </div>
          <button disabled={busy} onClick={() => restore(version)}>
            {t('恢复', 'Restore')}
          </button>
        </article>
      ))}
    </section>
  );
}
