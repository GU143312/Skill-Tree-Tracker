import { useState } from 'react';
import Icon from '../../components/Icon';
import { useI18n, useText } from '../../lib/i18n';
import { Empty, Search, Pages } from '../dashboard/Controls';
import { type Report, accuracy, percent } from './types';
import { downloadGrades } from './csv';

type Props = {
  report: Report;
  questions: boolean;
  courseId: string;
  visit: (id: string) => void;
};
export default function Analytics({
  report,
  questions,
  courseId,
  visit,
}: Props) {
  const t = useText();
  const { language } = useI18n();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [student, setStudent] = useState('');
  const [onlyPending, setOnlyPending] = useState(false);
  const { summary: s } = report;
  const active = report.students.find((p) => p.id === student);
  const errors = report.questions.filter((q) => q.incorrect > 0);
  const groupNames = new Map(report.groups.map((g) => [g.id, g.name]));
  const titles = new Map(report.nodes.map((n) => [n.id, n.title]));
  const records = report.students.filter(
    (p) =>
      (!onlyPending || p.unresolvedIds.length) &&
      p.displayName.toLowerCase().includes(search.trim().toLowerCase()),
  );
  const index = Math.min(page, Math.max(0, Math.ceil(records.length / 12) - 1));
  const current = !report.snapshotId;
  const title = (nodeId: string) =>
    current ? (
      <button className="link" onClick={() => visit(nodeId)}>
        {titles.get(nodeId)} ↗
      </button>
    ) : (
      titles.get(nodeId)
    );
  return (
    <div className="stack major">
      <section className="metric-row">
        {[
          [
            t('统计人数', 'Learners'),
            s.learners,
            t('名单与有记录的学生', 'Enrolled or active'),
          ],
          [
            t('已开始', 'Started'),
            s.started,
            t('有作答或完成记录', 'Attempt or completion'),
          ],
          [
            t('已完成', 'Completed'),
            s.completed,
            s.lessonCount + ' ' + t('个课程节点', 'course lessons'),
          ],
          [
            t('首次答对率', 'First-try accuracy'),
            accuracy(s),
            s.firstCorrect +
              ' / ' +
              s.firstTotal +
              ' ' +
              t('首次作答', 'first tries'),
          ],
        ].map(([label, value, detail]) => (
          <div className="panel" key={label}>
            <small>{label}</small>
            <strong>{value}</strong>
            <small>{detail}</small>
          </div>
        ))}
      </section>
      {questions ? (
        <>
          <section className="panel stack">
            <div className="actions spread">
              <h2>{t('节点掌握情况', 'Mastery by lesson')}</h2>
              <small>
                {t(
                  '掌握率以当前筛选范围内的学生总数为分母。',
                  'Mastery uses the filtered learner count.',
                )}
              </small>
            </div>
            {!report.nodes.length ? (
              <Empty
                title={t('此版本暂无节点', 'No lessons in this version')}
              />
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>{t('知识点', 'Lesson')}</th>
                      <th>{t('题组', 'Edition')}</th>
                      <th>{t('已开始', 'Started')}</th>
                      <th>{t('已掌握', 'Mastered')}</th>
                      <th>{t('掌握率', 'Mastery')}</th>
                      <th>{t('首次答对率', 'First-try accuracy')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.nodes.map((n) => (
                      <tr key={n.id}>
                        <td>{title(n.id)}</td>
                        <td>
                          {n.questionCount
                            ? 'v' + n.quizVersion
                            : t('自学', 'Self-study')}
                        </td>
                        <td>{n.started}</td>
                        <td>
                          {n.mastered} / {s.learners}
                        </td>
                        <td>
                          {percent(n.mastered, s.learners)}
                          <progress
                            max={s.learners || 1}
                            value={n.mastered}
                            aria-label={n.title}
                          />
                        </td>
                        <td>
                          {accuracy(n)}{' '}
                          <small>
                            {n.firstCorrect} / {n.firstTotal}
                          </small>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          <section className="panel stack">
            <h2>{t('高频错题', 'Most missed questions')}</h2>
            <small>
              {t(
                '按首次答错的人数排序，同一人重复作答不会重复计算。',
                'Ranked by the number of learners who missed the first try. Retries are excluded.',
              )}
            </small>
            {!errors.length ? (
              <Empty title={t('暂无首次答错的题目', 'No first-try mistakes')} />
            ) : (
              errors.map((q) => (
                <article className="problem-row" key={q.id}>
                  <div className="stack compact fill">
                    <small>{title(q.nodeId)}</small>
                    <b>{q.prompt}</b>
                    {q.commonMistake && (
                      <p>
                        {t('最常选错', 'Most selected distractor')} ·{' '}
                        {q.commonMistake.option} ({q.commonMistake.count})
                      </p>
                    )}
                  </div>
                  <div>
                    <span className="badge caution">
                      {q.incorrect} / {q.firstTotal} {t('首次答错', 'missed')}
                    </span>
                    <small>
                      {accuracy(q)} {t('首次答对', 'correct')}
                    </small>
                  </div>
                </article>
              ))
            )}
          </section>
        </>
      ) : (
        <section className="panel stack">
          <div className="actions spread">
            <h2>{t('学生进度', 'Student progress')}</h2>
            <button
              onClick={() => downloadGrades(report, t, courseId)}
              disabled={!report.students.length}
            >
              <Icon name="download" />
              {t('导出成绩 CSV', 'Export grades CSV')}
            </button>
          </div>
          <div className="actions spread">
            <Search
              value={search}
              onChange={(v) => {
                setSearch(v);
                setPage(0);
              }}
              placeholder={t('搜索学生', 'Find student')}
            />
            <label className="check">
              <input
                type="checkbox"
                checked={onlyPending}
                onChange={(e) => {
                  setOnlyPending(e.target.checked);
                  setPage(0);
                }}
              />
              {t(
                '仅显示有待重练题目的学生',
                'Only learners with unresolved questions',
              )}
            </label>
          </div>
          {records.length ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{t('学生', 'Student')}</th>
                    <th>{t('掌握节点', 'Lessons')}</th>
                    <th>{t('答对题目', 'Questions passed')}</th>
                    <th>{t('首次答对率', 'First-try accuracy')}</th>
                    <th>{t('待重练', 'To retry')}</th>
                    <th>{t('最近记录', 'Last activity')}</th>
                  </tr>
                </thead>
                <tbody>
                  {records.slice(index * 12, index * 12 + 12).map((p) => (
                    <tr
                      key={p.id}
                      className={student === p.id ? 'current' : ''}
                    >
                      <td>
                        <button
                          className="link"
                          aria-expanded={active?.id === p.id}
                          onClick={() =>
                            setStudent(active?.id === p.id ? '' : p.id)
                          }
                        >
                          {p.displayName}
                        </button>
                        <small>
                          {groupNames.get(p.groupId ?? '') ??
                            t('未分班', 'Ungrouped')}
                        </small>
                      </td>
                      <td>
                        {p.completedIds.length} / {s.lessonCount}
                        <progress
                          value={p.completedIds.length}
                          max={s.lessonCount || 1}
                          aria-label={p.displayName}
                        />
                      </td>
                      <td>
                        {p.passed} / {s.questionCount}
                      </td>
                      <td>{accuracy(p)}</td>
                      <td>{p.unresolvedIds.length}</td>
                      <td>
                        {p.lastAt
                          ? new Date(p.lastAt).toLocaleDateString(language)
                          : t('未开始', 'Not started')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty
              title={t('没有符合条件的学生', 'No matching students')}
              description={t(
                '可在班级与名单中添加学生。',
                'Add learners in Classes & roster.',
              )}
            />
          )}
          <Pages
            current={index}
            count={records.length}
            size={12}
            onChange={setPage}
          />
          {active && (
            <div className="drilldown stack">
              <div className="actions spread">
                <h3>
                  {active.displayName} · {active.attempts}{' '}
                  {t('次作答', 'attempts')}
                </h3>
                <button onClick={() => setStudent('')}>
                  {t('收起', 'Close')}
                </button>
              </div>
              <h4>{t('尚未掌握', 'Lessons remaining')}</h4>
              <div className="actions">
                {report.nodes
                  .filter((n) => !active.completedIds.includes(n.id))
                  .map((n) => (
                    <span className="badge" key={n.id}>
                      {title(n.id)}
                    </span>
                  ))}
                {active.completedIds.length === s.lessonCount &&
                  t('全部完成', 'All done')}
              </div>
              <h4>
                {t('待重练题目', 'Unresolved questions')} ·{' '}
                {active.unresolvedIds.length}
              </h4>
              {report.questions
                .filter((q) => active.unresolvedIds.includes(q.id))
                .map((q) => (
                  <p key={q.id}>{q.prompt}</p>
                ))}
            </div>
          )}
          <small>
            {t(
              '导出包含所选班级与版本的全部学生。搜索只影响本页显示。',
              'Export includes the selected class and edition. Search only filters this view.',
            )}
          </small>
        </section>
      )}
      <details className="panel">
        <summary>{t('统计口径', 'How to read these numbers')}</summary>
        <p>
          {t(
            '成绩仅来自官方树。首次答对率按每位学生每道题的第一次作答计算。教师试答、个人路径和通过后的练习不计入。保留掌握状态不会复制旧题分数。',
            'Only official work counts. Accuracy includes each student’s first try per question. Teacher previews, personal paths and practice are excluded. Carried mastery does not copy quiz scores.',
          )}
        </p>
        <p>
          {t(
            '版本筛选使用保存的节点和题组，按当前班级归属汇总该题组的所有作答，含保存版本后新增的记录。',
            'Saved versions select lessons and quiz editions. Results use current class membership and include all attempts on those editions, even after the save date.',
          )}
        </p>
      </details>
    </div>
  );
}
