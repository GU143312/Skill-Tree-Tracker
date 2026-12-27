import { useText } from '../../lib/i18n';
import type { Brief, Review, Spec, Submitted, Outcome, T } from './types';
import { money, shortKey, totalCents, when } from './brief';
import './projects.css';

export function Status({ status }: { status: Outcome | 'pending' }) {
  const t = useText();
  return (
    <span className={'badge brief-status ' + status}>
      {status === 'approved'
        ? t('已通过', 'Approved')
        : status === 'revise'
          ? t('待修改', 'Revise')
          : t('待复核', 'Pending review')}
    </span>
  );
}

export function BriefView({ data, total }: { data: Brief; total?: number }) {
  const t = useText();
  return (
    <div className="brief-view stack compact">
      <small>{t('统计口径', 'Analysis scope')}</small>
      <p>{data.basis || '—'}</p>
      <div className="actions spread">
        <b>
          {t('有效行数', 'Valid rows')} · {data.validRows || '—'}
        </b>
        <strong className="brief-total">
          {money(total ?? totalCents(data))}
        </strong>
      </div>
      <dl className="brief-amounts">
        {data.regions.map((r, i) => (
          <div key={i}>
            <dt>{r.name || '—'}</dt>
            <dd>{r.amount || '—'}</dd>
          </div>
        ))}
      </dl>
      <small>{t('异常处理', 'Exception handling')}</small>
      <p>{data.explanation || '—'}</p>
      <small>{t('结论与局限', 'Conclusion and limits')}</small>
      <p>{data.conclusion || '—'}</p>
    </div>
  );
}

export function Criteria({
  spec,
  t,
  review,
}: {
  spec: Spec;
  t: T;
  review?: Review | null;
}) {
  return (
    <ol className="brief-criteria">
      {spec.rubric.map((r, i) => (
        <li key={i}>
          <span>
            {r.label}{' '}
            {r.inClass && <small>{t('课堂核验', 'Check in class')}</small>}
          </span>
          <b>
            {review && review.scores[i] + ' / '}
            {r.points}
          </b>
        </li>
      ))}
    </ol>
  );
}

export function Requirements({ spec, t }: { spec: Spec; t: T }) {
  return (
    <details className="brief-spec">
      <summary>{t('任务与量表', 'Task and rubric')} · 100</summary>
      <p>{spec.task}</p>
      <Criteria spec={spec} t={t} />
      {spec.checks.map((check, i) => (
        <small key={i}>· {check}</small>
      ))}
    </details>
  );
}

export function Feedback({ entry }: { entry: Submitted }) {
  const t = useText();
  const r = entry.review;
  if (!r) return null;
  return (
    <section className="brief-feedback stack compact">
      <div className="actions spread">
        <strong>
          {t('教师反馈', 'Instructor feedback')} · v{entry.version}
        </strong>
        <b>{r.total} / 100</b>
      </div>
      {r.feedback && <p>{r.feedback}</p>}
      <small>
        {when(r.reviewedAt)}{' '}
        {r.checkedInClass && ' · ' + t('已课堂核验', 'Checked in class')}
      </small>
      <details>
        <summary>{t('逐项得分', 'Score breakdown')}</summary>
        <Criteria spec={entry.spec} t={t} review={r} />
      </details>
    </section>
  );
}

export function RecordCard({ entry: v }: { entry: Submitted }) {
  const t = useText();
  return (
    <article className="brief-record stack compact">
      <div className="actions spread">
        <h4>
          v{v.version} · {when(v.submittedAt)}
        </h4>
        <Status status={v.review?.outcome ?? 'pending'} />
      </div>
      <small>
        {t('任务', 'Task')} {shortKey(v.taskKey)} · {t('回执', 'Receipt')}{' '}
        {v.id}
      </small>
      <BriefView data={v.content} total={v.totalCents} />
      <Feedback entry={v} />
      <Requirements spec={v.spec} t={t} />
    </article>
  );
}
