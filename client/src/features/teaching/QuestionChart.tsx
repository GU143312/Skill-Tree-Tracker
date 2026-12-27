import Corrections from './Corrections';
import { useState } from 'react';
import { useText } from '../../lib/i18n';
import type { Report, QuestionRow } from './types';
import { percent } from './types';
import { downloadTable, choiceRows } from './csv';

type Props = {
  report: Report;
  courseId: string;
  visit: (id: string) => void;
  revise: (key: string, item?: import('../design/types').ItemTarget) => void;
  busy: boolean;
};
export default function QuestionChart({
  report,
  courseId,
  visit,
  revise,
  busy,
}: Props) {
  const t = useText(),
    items = report.questions;
  const errors = items.filter((q) => q.incorrect > 0);
  const [selected, select] =
    useState<Pick<QuestionRow, 'id' | 'version' | 'nodeId' | 'itemKey'>>();
  const active = items.find((q) => q.id === selected?.id);
  const next =
    selected && !active
      ? items.find(
          (q) => q.nodeId === selected.nodeId && q.itemKey === selected.itemKey,
        )
      : undefined;
  const nodes = new Map(report.nodes.map((n) => [n.id, n])),
    lesson = active && nodes.get(active.nodeId);
  const max = Math.max(1, ...items.map((q) => q.incorrect));
  function show(q: QuestionRow) {
    select({
      id: q.id,
      version: q.version,
      nodeId: q.nodeId,
      itemKey: q.itemKey,
    });
    requestAnimationFrame(() => {
      const el = document.getElementById('distractors');
      el?.focus({ preventScroll: true });
      el?.scrollIntoView({ block: 'nearest' });
    });
  }
  const top = (q: QuestionRow) =>
    q.commonMistakes
      ?.map((m) => 'ABCD'[m.index] + ' · ' + m.option + ' (' + m.count + ')')
      .join(' / ') || '—';
  return (
    <section className="panel stack question-chart">
      <div className="actions spread">
        <h2>{t('首次错答分布', 'First-try errors')}</h2>
        <button
          disabled={!items.length}
          onClick={() =>
            downloadTable(
              choiceRows(report, t),
              report,
              courseId,
              'first-choices',
            )
          }
        >
          {t('导出选项 CSV', 'Export choices CSV')}
        </button>
      </div>
      <p className="muted">
        {t(
          '按首次答错人数排序，每人每题只算一次。待订正人数排除了已答对或已掌握的学生。点选一行查看四个选项。',
          'Ranked by learners who missed their first try. Unresolved excludes learners who later passed or mastered the lesson. Select a row to see choices.',
        )}
      </p>
      {errors.length ? (
        <div className="miss-list stack compact">
          {errors.map((q) => (
            <button
              className="miss-row"
              aria-expanded={q === active}
              onClick={() => show(q)}
              key={q.id}
            >
              <div className="miss-copy">
                <small>
                  {nodes.get(q.nodeId)?.title} · v{q.version}
                </small>
                <b>{q.prompt}</b>
                <small>
                  {t('最常选错', 'Top distractors')} · {top(q)}
                </small>
              </div>
              <div className="miss-count">
                <div className="actions spread">
                  <b>
                    {q.incorrect} / {q.firstTotal}{' '}
                    {t('首次答错', 'first misses')}
                  </b>
                  {q.firstTotal < 5 && (
                    <span className="badge caution">
                      {t('小样本', 'Small sample')}
                    </span>
                  )}
                </div>
                <span className="wrong-bar">
                  <i style={{ width: (100 * q.incorrect) / max + '%' }} />
                </span>
                <small>
                  {t('已订正', 'Corrected')} {q.correctedIds.length} ·{' '}
                  {t('仍待订正', 'Awaiting')} {q.awaitingIds.length}
                </small>
              </div>
            </button>
          ))}
        </div>
      ) : (
        <p className="muted">
          {report.summary.firstTotal
            ? t('当前没有首次错答。', 'No first-try mistakes.')
            : t('还没有正式首答记录。', 'No graded first tries yet.')}
        </p>
      )}
      {selected && !active && (
        <div role="status" className="warning">
          {t(
            '原题或评分版已变化。请切到历史版本查看原始作答。',
            'This item or scoring edition changed. Select a historical edition to see the original answers.',
          )}{' '}
          v{selected.version}
          {next && (
            <button onClick={() => show(next)}>
              {t('查看当前题组', 'View current set')} · v{next.version}
            </button>
          )}
          <button onClick={() => select(undefined)}>
            {t('关闭', 'Close')}
          </button>
        </div>
      )}
      {active && lesson && (
        <section className="stack chart-detail" tabIndex={-1} id="distractors">
          <div className="actions spread">
            <h3>
              {lesson.title} · v{active.version}
            </h3>
            <button onClick={() => select(undefined)}>
              {t('收起选项', 'Close choices')}
            </button>
          </div>
          <b>{active.prompt}</b>
          {active.target && (
            <small>
              {t('考查目标', 'Learning target')} · {active.target}
            </small>
          )}
          <p>
            {t('首答样本', 'First tries')} {active.firstTotal} ·{' '}
            {t('尚未通过', 'Unresolved')} {active.unresolved}
            {active.firstTotal < 5 && (
              <span className="badge caution">
                {t(
                  '小样本，建议先核对具体作答',
                  'Small sample. Inspect individual attempts first.',
                )}
              </span>
            )}
          </p>
          <Corrections key={active.id} question={active} report={report} />
          {active.options.map((option, i) => {
            const n = active.firstChoices[i] ?? 0,
              correct = i === active.correctOptionIndex;
            return (
              <div className="choice-split" key={i}>
                <div className="actions spread">
                  <b>
                    {'ABCD'[i]} ·{' '}
                    <span style={{ whiteSpace: 'pre-wrap' }}>{option}</span>{' '}
                    {correct && '✓ ' + t('正确', 'Correct')}
                  </b>
                  <span>
                    {n} / {active.firstTotal} · {percent(n, active.firstTotal)}
                  </span>
                </div>
                <span className="wrong-bar">
                  <i
                    className={correct ? 'right' : ''}
                    style={{
                      width: (100 * n) / (active.firstTotal || 1) + '%',
                    }}
                  />
                </span>
                <small>
                  {active.feedback[i] ||
                    t(
                      '未填写此选项的解释。',
                      'No feedback for this option yet.',
                    )}
                </small>
              </div>
            );
          })}
          <details>
            <summary>{t('课节与先修', 'Lesson and prerequisites')}</summary>
            <p>{lesson.description}</p>
            <small>
              {lesson.requires?.map((n) => n.title).join(' / ') ||
                t('无前置课节', 'No prerequisites')}
            </small>
          </details>
          <div className="actions">
            {!report.snapshotId && (
              <button onClick={() => visit(lesson.id)}>
                {t('打开课节', 'Open lesson')} ↗
              </button>
            )}
            {!report.snapshotId ? (
              <>
                <button disabled={busy} onClick={() => revise(lesson.key)}>
                  {t('起草讲解', 'Draft explanation')}
                </button>
                <button
                  disabled={busy}
                  className="primary"
                  onClick={() =>
                    revise(lesson.key, {
                      itemKey: active.itemKey,
                      version: active.version,
                    })
                  }
                >
                  {t('起草题目修订', 'Revise in draft')}
                </button>
              </>
            ) : (
              <small>
                {t(
                  '历史版本只读，切回当前内容后可起草修订。',
                  'Historical editions are read-only. Switch to current lessons to revise.',
                )}
              </small>
            )}
          </div>
        </section>
      )}
      <details className="plot-table">
        <summary>
          {t('全部题目首选分布表', 'First-choice table for all questions')} ·{' '}
          {items.length}
        </summary>
        <div tabIndex={0} className="table-scroll">
          <table>
            <caption>
              {t(
                '按首答统计，表内题目可展开',
                'First attempts only. Select a prompt to drill down.',
              )}
            </caption>
            <thead>
              <tr>
                {[
                  t('题目', 'Question'),
                  t('样本', 'Sample'),
                  'A',
                  'B',
                  'C',
                  'D',
                  t('首次答错', 'Incorrect'),
                  t('已订正', 'Corrected'),
                  t('仍待订正', 'Awaiting'),
                  t('订正率', 'Correction rate'),
                  t('题组', 'Quiz edition'),
                  t('待重练', 'Unresolved'),
                ].map((label) => (
                  <th scope="col" key={label}>
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map((q) => (
                <tr key={q.id}>
                  <th scope="row">
                    <button className="link" onClick={() => show(q)}>
                      {q.prompt}
                    </button>
                  </th>
                  <td>{q.firstTotal}</td>
                  {q.firstChoices.map((n, i) => (
                    <td key={i}>{n}</td>
                  ))}
                  <td>{q.incorrect}</td>
                  <td>{q.correctedIds.length}</td>
                  <td>{q.awaitingIds.length}</td>
                  <td>{percent(q.correctedIds.length, q.incorrect)}</td>
                  <td>v{q.version}</td>
                  <td>{q.unresolved}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
