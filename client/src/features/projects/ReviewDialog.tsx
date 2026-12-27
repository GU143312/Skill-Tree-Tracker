import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../../lib/api';
import { failure, type Http } from '../../lib/http';
import { useText } from '../../lib/i18n';
import ProjectDialog from './ProjectDialog';
import { RecordCard } from './Records';
import { when, useRequestKey } from './brief';
import type { History, Outcome, Review } from './types';

type Props = {
  http: Http;
  id: string;
  path: string;
  close: (message?: string) => void;
};
export default function ReviewDialog({ http, id, path, close }: Props) {
  const t = useText();
  const [data, setData] = useState<History>();
  const [score, mark] = useState<Record<number, string>>({});
  const [feedback, comment] = useState('');
  const [checkedInClass, checked] = useState(false);
  const [previous, setPrevious] = useState(1);
  const [error, setError] = useState('');
  const [stale, block] = useState(false);
  const [busy, wait] = useState(false);
  const saving = useRef(false);
  const keyed = useRequestKey();
  const url = path + '/submissions/' + id;
  useEffect(() => {
    const c = new AbortController();
    void http<History>(url, 'GET', undefined, c.signal)
      .then((result) => {
        if (!c.signal.aborted) setData(result);
      })
      .catch((e: unknown) => {
        if (!c.signal.aborted) setError(failure(e));
      });
    return () => c.abort();
  }, [http, url]);
  const [latest, ...earlier] = data?.versions ?? [];
  const rubric = latest?.spec.rubric ?? [];
  const complete =
    rubric.length > 0 &&
    rubric.every(
      (r, i) => /^\d+$/.test(score[i] ?? '') && Number(score[i]) <= r.points,
    );
  const scores = rubric.map((_, i) => Number(score[i] ?? 0));
  const verify = rubric.some((r) => r.inClass);
  const dirty = !!(Object.keys(score).length || feedback || checkedInClass);
  const ready =
    complete && !busy && !stale && data?.canReview && latest?.id === id;
  async function send(outcome: Outcome) {
    if (!ready || saving.current) return;
    saving.current = true;
    wait(true);
    setError('');
    try {
      const result = await http<Review>(
        url + '/review',
        'POST',
        keyed({ outcome, scores, feedback: feedback.trim(), checkedInClass }),
      );
      close(
        data.person.code +
          ' · v' +
          latest.version +
          ' · ' +
          (result.outcome === 'approved'
            ? t('已通过', 'Approved')
            : t('已退回修改', 'Returned for revision')) +
          ' · ' +
          result.total +
          '/100',
      );
    } catch (e) {
      setError(failure(e));
      if (e instanceof ApiError && e.status === 409) block(true);
    } finally {
      saving.current = false;
      wait(false);
    }
  }
  return (
    <ProjectDialog
      title={t('作品复核', 'Project review')}
      dirty={dirty}
      busy={busy}
      close={() => close()}
      view={error ? 'error' : 'review'}
    >
      {error && (
        <p className="alert" role="alert">
          {error}{' '}
          {stale &&
            t(
              '本页保留了输入。请复制需要的内容，关闭后重新查看。',
              'Your input is still here. Copy what you need, then close and reopen.',
            )}
        </p>
      )}
      {!data && !error && <p role="status">{t('正在读取…', 'Loading…')}</p>}
      {data && latest && (
        <>
          <div className="actions spread">
            <div>
              <h3>
                {data.person.displayName} ·{' '}
                {data.person.groupName ?? t('未分班', 'Ungrouped')}
              </h3>
              <small>
                {data.person.code} · {latest.spec.title}
              </small>
            </div>
            {earlier.length > 0 && (
              <label>
                {t('对照版本', 'Compare with')}
                <select
                  value={previous}
                  onChange={(e) => setPrevious(Number(e.target.value))}
                >
                  <option value="0">{t('只看最新版', 'Latest only')}</option>
                  {earlier.map((entry, i) => (
                    <option key={entry.id} value={i + 1}>
                      v{entry.version} · {when(entry.submittedAt)}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <div className="brief-compare">
            {earlier[previous - 1] && (
              <RecordCard entry={earlier[previous - 1]} />
            )}
            <RecordCard entry={latest} />
          </div>
          {data.canReview ? (
            <section className="stack brief-mark">
              <h3>
                {t('逐项评分', 'Mark each criterion')} · v{latest.version}
              </h3>
              {rubric.map((r, i) => (
                <label key={i} className="brief-score">
                  <span>
                    {r.label}
                    {r.inClass && (
                      <small>{t('课堂核验', 'Check in class')}</small>
                    )}
                  </span>
                  <input
                    disabled={busy || stale}
                    aria-label={t(
                      '第 ' + (i + 1) + ' 项得分',
                      'Score ' + (i + 1),
                    )}
                    required
                    type="number"
                    min="0"
                    max={r.points}
                    step="1"
                    value={score[i] ?? ''}
                    onChange={(e) => mark({ ...score, [i]: e.target.value })}
                  />
                  <b>/ {r.points}</b>
                </label>
              ))}
              <div className="actions spread">
                <b aria-live="polite">
                  {t('总分', 'Total')} ·{' '}
                  {complete ? scores.reduce((sum, v) => sum + v, 0) : '—'} / 100
                </b>
                {!complete && (
                  <small>
                    {t(
                      '每项填写不超过该项满分的非负整数。',
                      'Use whole scores between zero and each maximum.',
                    )}
                  </small>
                )}
              </div>
              {verify && (
                <label className="check">
                  <input
                    type="checkbox"
                    disabled={busy || stale}
                    checked={checkedInClass}
                    onChange={(e) => checked(e.target.checked)}
                  />
                  {t(
                    '已现场检查标注的图表或复现步骤（通过前必选）',
                    'I verified the marked chart or reproduction steps in class (required for approval)',
                  )}
                </label>
              )}
              <label>
                {t('评语与修改建议', 'Feedback and revision advice')}
                <textarea
                  rows={3}
                  maxLength={1200}
                  value={feedback}
                  disabled={busy || stale}
                  onChange={(e) => comment(e.target.value)}
                  placeholder={t(
                    '退回时请明确指出如何修改。',
                    'Explain what to change when returning this draft.',
                  )}
                />
              </label>
              <small>
                {t(
                  '提交后学生可以看到分项成绩和评语。这份反馈会随当前作品版本保留，不可改写。',
                  'The learner will see scores and feedback. This decision stays with the submitted version and cannot be overwritten.',
                )}
              </small>
              <div className="actions">
                <button
                  disabled={!ready || !feedback.trim()}
                  onClick={() => void send('revise')}
                >
                  {t('退回修改', 'Return for revision')}
                </button>
                <button
                  className="primary"
                  disabled={!ready || (verify && !checkedInClass)}
                  onClick={() => void send('approved')}
                >
                  {t('确认通过', 'Approve project')}
                </button>
              </div>
            </section>
          ) : (
            !latest.review && (
              <p className="warning">
                {t(
                  '当前只读。请确认任务版本、学生名单和最新提交。',
                  'Read only. Check the current task, enrollment and latest submission.',
                )}
              </p>
            )
          )}
        </>
      )}
    </ProjectDialog>
  );
}
