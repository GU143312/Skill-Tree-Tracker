import { useEffect, useState } from 'react';
import { useText } from '../../lib/i18n';
import { failure, type Http } from '../../lib/http';
import { usePrivateDrafts, taskIdentity } from './draftContext';
import type { Material } from '../design/types';
import './lesson.css';

type Props = {
  material: Material;
  title?: string;
  http?: Http;
  nodeId?: string;
  editRevision?: number;
  interactive?: boolean;
  translate?: (zh: string, en: string) => string;
};
type Check = {
  checked: boolean[];
  scores: number[];
  revision: number;
  reset?: boolean;
};

function SelfAssessment({
  material: m,
  title,
  http,
  nodeId,
  editRevision,
  interactive,
  translate,
}: Props) {
  const local = useText(),
    t = translate ?? local;
  const url = '/learning/nodes/' + nodeId + '/check';
  const drafts = usePrivateDrafts();
  const taskKey = taskIdentity(m);
  const original = drafts?.items.find(
    (d) => d.kind === 'check' && d.nodeId === nodeId && d.taskKey === taskKey,
  );
  const draft =
    interactive && original?.kind === 'check' ? original : undefined;
  const [server, setCheck] = useState<Check>();
  const check: Check | undefined = draft ?? server;
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const dirty = !!draft;
  const [busy, setBusy] = useState(false);
  const [refresh, retry] = useState(0);
  useEffect(() => {
    if (!interactive || !http) return;
    const abort = new AbortController();
    void http<Check>(url, 'GET', undefined, abort.signal)
      .then((state) => {
        if (abort.signal.aborted) return;
        setCheck(state);
        setError('');
        setSaved(false);
      })
      .catch((e) => {
        if (!abort.signal.aborted) setError(failure(e));
      });
    return () => abort.abort();
  }, [url, http, interactive, refresh]);
  const total = check?.scores.reduce((a, b) => a + b, 0) ?? 0;
  function change(input: Partial<Check>) {
    if (!check || !nodeId || !drafts) return;
    const { checked, scores, revision } = { ...check, ...input };
    drafts.put({
      kind: 'check',
      nodeId,
      title: title ?? m.key,
      taskKey,
      task: m.task,
      checks: m.checks,
      rubric: m.rubric,
      checked,
      scores,
      revision,
    });
    setSaved(false);
  }
  async function save() {
    if (!http || !check || busy || !draft) return;
    setError('');
    setBusy(true);
    try {
      const { revision, checked, scores } = check;
      setCheck(
        await http<Check>(url, 'PATCH', {
          revision,
          checked,
          scores,
          editRevision,
        }),
      );
      setSaved(true);
      drafts?.drop(draft);
    } catch (e) {
      setError(failure(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="self-check stack compact">
      <div className="actions spread">
        <h4>{t('作品自检', 'Self-check')}</h4>
        {check && m.checks.length > 0 && (
          <span className="badge">
            {check.checked.filter(Boolean).length} / {m.checks.length}
          </span>
        )}
      </div>
      <small>
        {t(
          '仅自己可见，单独保存。自检不计入测验掌握或教师评分。',
          'Private, saved separately. Does not count as quiz mastery or instructor grading.',
        )}
      </small>
      {check?.reset && (
        <p className="warning">
          {t(
            '任务或量表已更新，请重新自检。',
            'The task or criteria changed. Recheck your work.',
          )}
        </p>
      )}
      {m.checks.map((line, i) => (
        <label key={i} className="row">
          {interactive ? (
            <input
              type="checkbox"
              disabled={!check || busy}
              checked={!!check?.checked[i]}
              onChange={(e) =>
                change({
                  checked: check?.checked.map((c, index) =>
                    index === i ? e.target.checked : c,
                  ),
                })
              }
            />
          ) : (
            <span>□</span>
          )}
          <span>{line}</span>
        </label>
      ))}
      {m.rubric.map(({ label, points }, i) => (
        <label key={i} className="row spread">
          <span className="fill">{label}</span>
          {interactive && (
            <input
              type="number"
              min={0}
              max={points}
              disabled={!check || busy}
              value={check?.scores[i] ?? 0}
              onFocus={(e) => e.target.select()}
              onChange={(e) =>
                change({
                  scores: check?.scores.map((n, index) =>
                    index === i
                      ? Math.max(
                          0,
                          Math.min(points, Math.trunc(Number(e.target.value))),
                        )
                      : n,
                  ),
                })
              }
            />
          )}
          <b>/ {points}</b>
        </label>
      ))}
      {m.rubric.length > 0 && (
        <p>
          {check && <b>{total} / 100 · </b>}
          {t('建议自查线 80 分。', 'Suggested self-check target of 80.')}
        </p>
      )}
      {interactive && (
        <div className="actions">
          <button disabled={!dirty || busy} onClick={() => void save()}>
            {busy ? t('保存中…', 'Saving…') : t('保存自检', 'Save self-check')}
          </button>
          {saved && (
            <span role="status" className="ok">
              {t('自检已保存', 'Self-check saved')}
            </span>
          )}
        </div>
      )}
      {error && (
        <div role="alert" className="alert">
          {error}
          <button
            onClick={() => {
              if (
                !dirty ||
                window.confirm(
                  t(
                    '放弃本地自检更改并重新读取？',
                    'Discard these changes and reload your self-check?',
                  ),
                )
              ) {
                if (draft) drafts?.drop(draft);
                setCheck(undefined);
                retry((v) => v + 1);
              }
            }}
          >
            {t('重新读取', 'Reload')}
          </button>
        </div>
      )}
    </section>
  );
}
export default function LessonMaterial(props: Props) {
  const { material: m, http, nodeId, translate } = props;
  const local = useText(),
    t = translate ?? local;
  const [error, setError] = useState('');
  async function download(name: string) {
    if (!http || !nodeId) return;
    setError('');
    try {
      const file = await http<{ filename: string; text: string }>(
        '/learning/nodes/' + nodeId + '/resources/' + encodeURIComponent(name),
      );
      const link = document.createElement('a');
      link.href = URL.createObjectURL(
        new Blob([file.text], {
          type: name.endsWith('.csv')
            ? 'text/csv;charset=utf-8'
            : 'text/plain;charset=utf-8',
        }),
      );
      link.download = file.filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } catch (e) {
      setError(failure(e));
    }
  }
  return (
    <article className="lesson-material stack">
      <header className="stack compact">
        <div className="actions">
          {m.week && <b>{t('第 ' + m.week + ' 周', 'Week ' + m.week)}</b>}
          {m.minutes > 0 && (
            <small>
              {m.minutes} {t('分钟', 'min')}
            </small>
          )}
          <span className="badge">
            {m.type === 'quiz'
              ? t('测验课', 'Assessment')
              : t('自学课', 'Self-study')}
          </span>
        </div>
        {m.objective && (
          <p>
            <b>{t('目标', 'Goal')} · </b>
            {m.objective}
          </p>
        )}
      </header>
      {m.assets.length > 0 && (
        <div className="actions">
          {m.assets.map((file) =>
            http && nodeId ? (
              <button key={file} onClick={() => void download(file)}>
                ↓ {file}
              </button>
            ) : (
              <span className="badge" key={file}>
                {file}
              </span>
            ),
          )}
        </div>
      )}
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      {(m.input || m.example || m.output) && (
        <section className="stack compact">
          <h4>{t('跟做示例', 'Worked example')}</h4>
          {m.input && (
            <p>
              <b>{t('输入', 'Input')} · </b>
              {m.input}
            </p>
          )}
          {m.example && (
            <pre tabIndex={0}>
              <code>{m.example}</code>
            </pre>
          )}
          {m.output && (
            <p>
              <b>{t('预期输出', 'Expected result')} · </b>
              {m.output}
            </p>
          )}
        </section>
      )}
      {m.task && (
        <section className="stack compact">
          <h4>{t('动手练习', 'Your task')}</h4>
          <p>{m.task}</p>
        </section>
      )}
      {m.misconception && (
        <details>
          <summary>{t('常见误区', 'Common pitfall')}</summary>
          <p>{m.misconception}</p>
        </details>
      )}
      {!!(m.checks.length || m.rubric.length) && <SelfAssessment {...props} />}
    </article>
  );
}
