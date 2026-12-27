import { useEffect, useState } from 'react';
import { failure, type Http } from '../../lib/http';
import { useText } from '../../lib/i18n';
import type { Mistake, Summary } from './types';
type Place = { nodeId: string; title: string; current: boolean };
type Attempt = Place & {
  questionId: string;
  prompt: string;
  version: number;
  isCorrect: boolean;
  first: boolean;
  selectedOptionIndex: number;
  createdAt: string;
};
type Day = {
  date: string;
  today: boolean;
  coverage: 'unknown' | 'partial' | 'full';
  visits: Place[];
  self: Place[];
  attempts: Attempt[];
  active: boolean | null;
  submissions: number;
  firstTotal: number;
  firstCorrect: number;
};
type Calendar = {
  treeId: string;
  generatedAt: string;
  trackingSince: string;
  timeZone: string;
  days: Day[];
  activeDays: number;
};
type Props = {
  tree: Summary;
  http: Http;
  visit: (nodeId: string, q?: string) => void;
  mistakes: Mistake[];
  updated?: string;
};

export default function DailyActivity({
  tree,
  http,
  visit,
  mistakes,
  updated,
}: Props) {
  const t = useText();
  const [period, setPeriod] = useState<7 | 28>(7),
    [day, pick] = useState('');
  const [count, retry] = useState(0);
  const [result, setResult] = useState<{
    key: string;
    calendar?: Calendar;
    error?: string;
  }>();
  const url = '/learning/trees/' + tree.treeId + '/activity?days=' + period;
  const key = [url, updated, count].join('|');
  const data = key === result?.key ? result : undefined;
  useEffect(() => {
    const c = new AbortController();
    http<Calendar>(url, 'GET', undefined, c.signal)
      .then((calendar) => {
        if (c.signal.aborted) return;
        setResult({ key, calendar });
      })
      .catch((e) => {
        if (!c.signal.aborted) setResult({ key, error: failure(e) });
      });
    return () => c.abort();
  }, [url, key, http]);
  const calendar = data?.calendar;
  const days = calendar?.days ?? [],
    detail = days.find((d) => d.date === day);
  const peak = Math.max(1, ...days.map((d) => d.submissions));
  const attempts = days.reduce((n, d) => n + d.submissions, 0);
  const isPath = tree.treeType === 'personal';
  const active = (d: Day) =>
    d.active === true
      ? t('活跃', 'Active')
      : d.active === false
        ? t('无活动', 'No activity')
        : t('访问数据不全', 'Visit history incomplete');
  function link(p: Place, id?: string) {
    return p.current ? (
      <button className="link" onClick={() => visit(p.nodeId, id)}>
        {p.title} ↗
      </button>
    ) : (
      <small>
        {p.title} · {t('历史版本', 'Earlier edition')}
      </small>
    );
  }
  return (
    <section
      aria-label={t('每日学习活动', 'Daily activity')}
      className="stack daily-plot"
    >
      <div className="actions spread">
        <div className="actions">
          {([7, 28] as const).map((n) => (
            <button
              key={n}
              aria-pressed={period === n}
              onClick={() => {
                setPeriod(n);
                pick('');
              }}
            >
              {t('近 ' + n + ' 天', 'Last ' + n + ' days')}
            </button>
          ))}
        </div>
        <b>
          {isPath
            ? t('个人路径 · 独立记录', 'Personal path · separate')
            : t('正式课程', 'Course activity')}
        </b>
      </div>
      {!data && (
        <p role="status">{t('读取学习日…', 'Loading your calendar…')}</p>
      )}
      {data?.error && (
        <p className="alert" role="alert">
          {data.error}{' '}
          <button onClick={() => retry((n) => n + 1)}>
            {t('重试', 'Retry')}
          </button>
        </p>
      )}
      {calendar && (
        <>
          <div className="actions spread">
            <p>
              <b>{calendar.activeDays}</b>{' '}
              {t('个有记录的学习日', 'recorded active days')} ·{' '}
              <b>{attempts}</b> {t('次正式提交', 'graded attempts')}
            </p>
            <small>
              {calendar.timeZone} · {t('今天尚未结束', 'Today in progress')}
            </small>
          </div>
          <div
            className={'calendar-bars days-' + period}
            role="group"
            aria-label={t(
              '每日提交次数和学习日',
              'Daily submissions and active days',
            )}
          >
            {days.map((d) => (
              <button
                className="date-bar"
                key={d.date}
                aria-pressed={d === detail}
                aria-label={
                  d.date +
                  ' · ' +
                  d.submissions +
                  ' ' +
                  t('次提交', 'submissions') +
                  ' · ' +
                  active(d)
                }
                onClick={() => pick(d.date)}
              >
                <span className="amount">{d.submissions}</span>
                <span
                  className={
                    'shaft' + (d.coverage !== 'full' ? ' partial' : '')
                  }
                >
                  <i style={{ height: (100 * d.submissions) / peak + '%' }} />
                </span>
                <b>
                  {d.today
                    ? t('今', 'Now')
                    : period === 7
                      ? d.date.slice(5).replace('-', '/')
                      : d.date.slice(-2)}
                </b>
                <span className={'activity-mark' + (d.active ? ' active' : '')}>
                  {d.active ? '●' : d.active === null ? '?' : '–'}
                </span>
              </button>
            ))}
          </div>
          <small>
            {days[0]?.date} — {days.at(-1)?.date} ·{' '}
            {t(
              '柱高表示正式提交次数。● 表示有访问、提交或自主完成，练习不计入。',
              'Bars count graded attempts. ● marks a visit, submission or self-completion. Practice is excluded.',
            )}
          </small>
          {days.some((d) => d.coverage !== 'full') && (
            <small>
              {t(
                '斜纹或 ? 表示访问历史不完整，已有的作答仍列出。访问统计启用于 ',
                'Stripes or ? indicate incomplete visit history. Graded attempts are still shown. Visit tracking started ',
              )}
              {new Date(calendar.trackingSince).toLocaleDateString(undefined, {
                timeZone: calendar.timeZone,
              })}
            </small>
          )}
          {detail && (
            <section className="chart-detail stack compact">
              <div className="actions spread">
                <h3>
                  {detail.date} · {active(detail)}
                </h3>
                <button className="link" onClick={() => pick('')}>
                  {t('收起', 'Close')}
                </button>
              </div>
              <p>
                {detail.submissions} {t('次正式提交', 'submissions')} ·{' '}
                {t('首答正确', 'First tries correct')}{' '}
                {detail.firstTotal
                  ? detail.firstCorrect + ' / ' + detail.firstTotal
                  : '—'}
              </p>
              {detail.attempts.map((a, i) => (
                <div key={i} className="attempt-entry">
                  <small>
                    {new Date(a.createdAt).toLocaleTimeString(undefined, {
                      timeZone: calendar.timeZone,
                    })}{' '}
                    · v{a.version} ·{' '}
                    {a.first ? t('首答', 'First try') : t('重试', 'Retry')}
                  </small>
                  <p>{a.prompt}</p>
                  <div className="actions">
                    <b>
                      {'ABCD'[a.selectedOptionIndex] ?? '—'} ·{' '}
                      {a.isCorrect
                        ? t('答对', 'Correct')
                        : t('答错', 'Incorrect')}
                    </b>
                    {link(a, a.questionId)}
                  </div>
                </div>
              ))}
              {!!detail.visits.length && (
                <div className="actions">
                  <b>{t('访问', 'Visited')}</b>
                  {detail.visits.map((v) => (
                    <span key={v.nodeId}>{link(v)}</span>
                  ))}
                </div>
              )}
              {!!detail.self.length && (
                <div className="actions">
                  <b>{t('自主完成', 'Self-completed')}</b>
                  {detail.self.map((v) => (
                    <span key={v.nodeId}>{link(v)}</span>
                  ))}
                </div>
              )}
            </section>
          )}
          <div className="actions spread">
            <details className="plot-table">
              <summary>{t('每日数据表', 'Daily data table')}</summary>
              <div tabIndex={0} className="table-scroll">
                <table>
                  <caption>
                    {t(
                      '提交、首答与活跃日',
                      'Attempts, first tries and activity',
                    )}
                  </caption>
                  <thead>
                    <tr>
                      {[
                        t('日期', 'Date'),
                        t('正式提交', 'Attempts'),
                        t('首答正确', 'First correct'),
                        t('活动', 'Activity'),
                      ].map((h) => (
                        <th key={h} scope="col">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {days.map((d) => (
                      <tr key={d.date}>
                        <th scope="row">
                          <button onClick={() => pick(d.date)}>{d.date}</button>
                        </th>
                        <td>{d.submissions}</td>
                        <td>
                          {d.firstTotal
                            ? d.firstCorrect + ' / ' + d.firstTotal
                            : '—'}
                        </td>
                        <td>{active(d)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
            <small>
              {t('更新于 ', 'Updated ')}
              {new Date(calendar.generatedAt).toLocaleString(undefined, {
                timeZone: calendar.timeZone,
              })}
            </small>
          </div>
          {mistakes.length ? (
            <details className="daily-mistakes">
              <summary>
                {t('当前待订正', 'Unresolved now')} · {mistakes.length}
              </summary>
              <div className="stack compact">
                {mistakes.map((m) => (
                  <button
                    key={m.questionId}
                    onClick={() => visit(m.nodeId, m.questionId)}
                  >
                    {m.locked
                      ? t('先核对先修', 'Check prerequisites')
                      : t('去订正', 'Retry')}{' '}
                    · {m.prompt} →
                  </button>
                ))}
              </div>
            </details>
          ) : (
            <p className="muted">
              {t('当前没有待订正题目。', 'No unresolved questions right now.')}
            </p>
          )}
        </>
      )}
    </section>
  );
}
