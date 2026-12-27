import { useState } from 'react';
import Icon from '../../components/Icon';
import { useI18n, useText } from '../../lib/i18n';
import { Empty, Search, Pages } from '../dashboard/Controls';
import { type Report, accuracy, percent } from './types';
import { downloadGrades } from './csv';
import { downloadArchive } from './archive';
import Matrix from './Matrix';
import QuestionChart from './QuestionChart';
import '../learning/charts.css';
import './analytics.css';

type Props = {
  report: Report;
  questions: boolean;
  courseId: string;
  visit: (id: string) => void;
  revise: (key: string, item?: import('../design/types').ItemTarget) => void;
  busy: boolean;
};
export default function Analytics({
  report,
  questions,
  courseId,
  visit,
  revise,
  busy,
}: Props) {
  const t = useText();
  const { language } = useI18n();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [student, setStudent] = useState('');
  const [onlyPending, setOnlyPending] = useState(false);
  const { summary: s } = report;
  const active = report.students.find((p) => p.id === student);

  const groupNames = new Map(report.groups.map((g) => [g.id, g.name]));
  const titles = new Map(report.nodes.map((n) => [n.id, n.title]));
  const records = report.students.filter(
    (p) =>
      (!onlyPending || p.unresolvedIds.length) &&
      [p.displayName, p.code]
        .join(' ')
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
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
            report.week
              ? t('本周全部掌握', 'Week mastered')
              : t('已完成', 'Completed'),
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
      <div className="actions spread report-note">
        <span>
          {s.attempts} {t('次作答', 'graded attempts')} · {s.unresolved}{' '}
          {t('项待订正', 'unresolved')}
          {report.week
            ? ' · ' + t('全课完成 ', 'Completed course ') + s.courseCompleted
            : ''}
        </span>
        {report.generatedAt && (
          <small>
            {t(
              '按当前名单查看该题组记录。调班会改变历史版本的分班统计。',
              'Current roster applied to this question set. Transfers also change class totals in past editions.',
            )}{' '}
            {t('更新于 ', 'Updated ')}
            {new Date(report.generatedAt).toLocaleString(language, {
              timeZone: report.timeZone,
            })}{' '}
            · {report.timeZone}
          </small>
        )}
        <button
          disabled={busy}
          onClick={() => downloadArchive(report, t, courseId)}
        >
          <Icon name="download" />
          {t('结课留档', 'Archive report')} · HTML
        </button>
      </div>
      {!questions && (
        <Matrix report={report} courseId={courseId} visit={visit} />
      )}
      {questions ? (
        <>
          <QuestionChart
            report={report}
            courseId={courseId}
            revise={revise}
            visit={visit}
            busy={busy}
          />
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
                          {n.started ? percent(n.mastered, s.learners) : '—'}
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
                        <small>{p.code}</small>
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
                          ? new Date(p.lastAt).toLocaleDateString(language, {
                              timeZone: report.timeZone,
                            })
                          : p.completedIds.length
                            ? t('时间未知', 'Time unknown')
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
                  {active.displayName} · {active.code} · {active.attempts}{' '}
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
                {s.lessonCount > 0 &&
                  active.completedIds.length === s.lessonCount &&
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
              '导出包含所选班级、版本和周次的全部学生。搜索只影响本页显示。',
              'Export includes the selected class, edition and week. Search only filters this view.',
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
