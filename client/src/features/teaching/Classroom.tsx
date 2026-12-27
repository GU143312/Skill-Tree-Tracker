import { useState, useEffect, useRef } from 'react';
import { useI18n, useText } from '../../lib/i18n';
import { failure, type Http } from '../../lib/http';
import type { CourseSummary } from '../../types/app';
import type { OpenTree } from '../learning/types';
import Icon from '../../components/Icon';
import InstructorProjects from '../projects/InstructorProjects';
import Analytics from './Analytics';
import { stamp, type Design } from '../design/types';
import Roster from './Roster';
import CourseForm from './CourseForm';
import { saveDraft } from './courseDraft';
import { ApiError } from '../../lib/api';
import type { Report } from './types';

type Props = {
  design: import('../design/types').OpenDesign;
  http: Http;
  course: CourseSummary;
  open: OpenTree;
  refresh: () => Promise<void>;
  onBack: () => void;
  reloadKey: number;
};
type View = 'summary' | 'analysis' | 'roster' | 'settings' | 'projects';
export default function Classroom({
  design,
  http,
  course,
  open,
  refresh,
  onBack,
  reloadKey,
}: Props) {
  const t = useText();
  const { language } = useI18n();
  const [view, setView] = useState<View>('summary');
  const [group, setGroup] = useState('');
  const [version, setVersion] = useState('');
  const [week, setWeek] = useState('');
  const [report, setReport] = useState<Report>();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [reload, requestReload] = useState(0);
  const counter = useRef(0);
  const path = '/courses/' + course.id;
  const tabs = {
    summary: t('学习进度', 'Progress'),
    analysis: t('节点与错题', 'Lessons & questions'),
    ...(course.sourceKey === 'python-orders'
      ? { projects: t('结课作品', 'Final projects') }
      : {}),
    roster: t('班级与名单', 'Classes & roster'),
    settings: t('课程设置', 'Settings'),
  };
  const showAnalytics = view === 'summary' || view === 'analysis';
  useEffect(() => {
    const id = ++counter.current;
    const abort = new AbortController();
    const params = new URLSearchParams();
    if (group) params.set('groupId', group);
    if (version) params.set('snapshotId', version);
    if (week) params.set('week', week);
    const url =
      path + '/analytics' + (params.size ? '?' + params.toString() : '');
    async function read() {
      if (abort.signal.aborted) return;
      setLoading(true);
      try {
        const result = await http<Report>(url, 'GET', undefined, abort.signal);
        if (!abort.signal.aborted && id === counter.current) {
          setReport(result);
          setError('');
        }
      } catch (e) {
        if (!abort.signal.aborted && id === counter.current) {
          setReport(undefined);
          setError(failure(e));
        }
      } finally {
        if (!abort.signal.aborted && id === counter.current) setLoading(false);
      }
    }
    queueMicrotask(() => void read());
    return () => abort.abort();
  }, [path, http, group, version, week, reload, reloadKey]);
  function run(work: () => Promise<void>) {
    if (busy) return;
    setError('');
    setMessage('');
    setBusy(true);
    void work()
      .then(async () => {
        setMessage(t('更改已保存。', 'Changes saved.'));
        setGroup('');
        setVersion('');
        setWeek('');
        requestReload((v) => v + 1);
        await refresh();
      })
      .catch((e) => {
        setError(failure(e));
        if (e instanceof ApiError && e.status === 409) void refresh();
      })
      .finally(() => setBusy(false));
  }
  const visit = (nodeId: string) => open(course, { nodeId });
  const matches =
    report &&
    report.groupId === (group || null) &&
    report.snapshotId === (version || null) &&
    (report.week ?? '') === week;
  async function revise(
    key: string,
    item?: import('../design/types').ItemTarget,
  ) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const route = path + '/design';
      const state = await http<Design>(route);
      const lesson = state.document.lessons.find((l) => l.key === key);
      if (!lesson)
        throw new Error(
          t(
            '草稿中没有该课节，请先核对设计。',
            'This draft no longer contains that lesson. Check the design first.',
          ),
        );
      if (
        item &&
        state.quizVersions[key] === item.version &&
        !lesson.questions.some((q) => q.itemKey === item.itemKey) &&
        lesson.questions.some((q) => !q.itemKey)
      )
        throw new Error(
          t(
            '旧草稿中有题目无法唯一对应。请打开课程设计，选择“核对题目”。',
            'The older draft has unmatched questions. Open Course design and choose Check question.',
          ),
        );
      if (
        item &&
        (state.quizVersions[key] !== item.version ||
          !lesson.questions.some((q) => q.itemKey === item.itemKey))
      )
        throw new Error(
          t(
            '题组已更新，或该题已从草稿中移除。请刷新报表并核对课程设计。',
            'This edition changed or the draft no longer contains the question. Refresh the report and check Course design.',
          ),
        );
      if (!state.draftId)
        await http(route, 'PATCH', {
          ...stamp(state),
          document: state.document,
        });
      design(course.id, key, item);
    } catch (e) {
      setError(failure(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="stack major">
      <div>
        <button className="link" onClick={onBack}>
          <Icon name="back" />
          {t('返回课程', 'All courses')}
        </button>
        <div className="page-title actions spread">
          <h1>{course.title}</h1>
          <div className="actions">
            <button onClick={() => design(course.id)}>
              {t('课程设计', 'Design course')}
            </button>
            <button onClick={() => open(course, { versions: true })}>
              <Icon name="clock" />
              {t('版本历史', 'Versions')}
            </button>
            <button className="primary" onClick={() => open(course)}>
              <Icon name="tree" />
              {t('进入官方树', 'Open Official Tree')}
            </button>
          </div>
        </div>
      </div>
      <div className="section-nav">
        {(Object.keys(tabs) as View[]).map((id) => (
          <button
            key={id}
            disabled={busy}
            aria-pressed={view === id}
            onClick={() => {
              setView(id);
              setError('');
              setMessage('');
              if (!report && !loading && id !== 'settings') {
                requestReload((v) => v + 1);
              }
              if (id === 'roster') {
                setGroup('');
                setVersion('');
                setWeek('');
              }
            }}
          >
            {tabs[id]}
          </button>
        ))}
      </div>
      {error && (
        <div className="alert row spread" role="alert">
          {error}
          <button
            onClick={() => {
              setError('');
              requestReload((v) => v + 1);
            }}
          >
            {t('重新加载', 'Reload')}
          </button>
          {showAnalytics && (group || version || week) && (
            <button
              onClick={() => {
                setError('');
                setGroup('');
                setVersion('');
                setWeek('');
              }}
            >
              {t('清空筛选', 'Clear filters')}
            </button>
          )}
        </div>
      )}
      {message && (
        <div className="ok" role="status">
          {message}
        </div>
      )}
      {view === 'projects' ? (
        <InstructorProjects
          http={http}
          courseId={course.id}
          design={() => design(course.id, 'orders.deliver')}
        />
      ) : view === 'settings' ? (
        <section className="management-grid">
          <div className="panel stack">
            <h2>{t('课程信息', 'Course details')}</h2>
            <CourseForm
              key={course.updatedAt ?? course.id}
              course={course}
              busy={busy}
              save={(data) =>
                run(async () => {
                  await http(path, 'PATCH', {
                    ...data,
                    expectedUpdatedAt: course.updatedAt,
                  });
                  saveDraft(course);
                })
              }
            />
          </div>
          <div className="panel stack">
            <h2>{t('归档与删除', 'Archive or delete')}</h2>
            <p>
              {t(
                '归档后官方课程对学生隐藏，教师仍可查看历史记录并重新发布。',
                'Archive to hide the official course from students while retaining history and publication controls.',
              )}
            </p>
            {course.status !== 'archived' && (
              <button
                disabled={busy}
                onClick={() => {
                  if (
                    window.confirm(t('归档这门课程？', 'Archive this course?'))
                  )
                    run(async () => {
                      await http(path + '/status', 'PATCH', {
                        status: 'archived',
                      });
                    });
                }}
              >
                {t('归档课程', 'Archive course')}
              </button>
            )}
            <p className="muted">
              {t(
                '删除会移除课程和关联的技能树，无法撤销。已有作答、进度、学习目标、笔记、收藏、自检、作品草稿、提交或个人路径修改时，请使用归档。',
                'Deletion permanently removes the course and related trees. Use archive if attempts, progress, goals, notes, bookmarks, self-checks, project drafts, submissions or edited plans exist.',
              )}
            </p>
            <button
              className="danger"
              disabled={busy}
              onClick={() => {
                if (
                  !window.confirm(
                    t('确定永久删除课程', 'Permanently delete') +
                      ' “' +
                      course.title +
                      '”?',
                  )
                )
                  return;
                setBusy(true);
                setError('');
                void http(path, 'DELETE')
                  .then(onBack)
                  .catch((e) => setError(failure(e)))
                  .finally(() => setBusy(false));
              }}
            >
              {t('删除课程', 'Delete Course')}
            </button>
          </div>
        </section>
      ) : (
        <>
          {showAnalytics && report && (
            <div className="actions report-scope">
              <label>
                {t('班级范围', 'Class')}
                <select
                  aria-label={t('班级范围', 'Class')}
                  value={group}
                  onChange={(e) => setGroup(e.target.value)}
                >
                  <option value="">{t('全部班级', 'All classes')}</option>
                  <option value="ungrouped">{t('未分班', 'Ungrouped')}</option>
                  {report.groups.map((g) => (
                    <option value={g.id} key={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t('课程版本', 'Course version')}
                <select
                  aria-label={t('课程版本', 'Course version')}
                  value={version}
                  onChange={(e) => {
                    setVersion(e.target.value);
                    setWeek('');
                  }}
                >
                  <option value="">{t('当前内容', 'Current lessons')}</option>
                  {report.versions.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} · r{v.revision} ·{' '}
                      {new Date(v.createdAt).toLocaleDateString(language)}
                    </option>
                  ))}
                  {report.standalone?.map((v) => (
                    <option key={v.id} value={v.id}>
                      {t('仅此课节', 'Lesson only')} · {v.title} · v
                      {v.quizVersion}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t('教学周', 'Week')}
                <select
                  aria-label={t('教学周', 'Week')}
                  value={week}
                  disabled={report.snapshotId !== (version || null)}
                  onChange={(e) => setWeek(e.target.value)}
                >
                  <option value="">{t('全部周次', 'All weeks')}</option>
                  {report.weeks?.map((w) => (
                    <option key={w ?? 0} value={w ?? 'unscheduled'}>
                      {w
                        ? t('第 ' + w + ' 周', 'Week ' + w)
                        : t('未排周', 'Unscheduled')}
                    </option>
                  ))}
                </select>
              </label>
              {version && (
                <span className="badge caution">
                  {version.startsWith('lesson:')
                    ? t(
                        '单节历史题组 · 无课程快照',
                        'Lesson history · no course snapshot',
                      )
                    : t(
                        '历史题组 · 当前班级',
                        'Saved edition · current roster',
                      )}
                </span>
              )}
            </div>
          )}
          {loading && !matches && (
            <p role="status">{t('正在汇总…', 'Calculating…')}</p>
          )}
          {report &&
            matches &&
            (view === 'roster' ? (
              <Roster
                report={report}
                http={http}
                path={path}
                run={run}
                busy={busy || loading}
                restricted={course.audience === 'enrolled'}
              />
            ) : (
              <Analytics
                key={[view, group, version, week].join('|')}
                courseId={course.id}
                report={report}
                questions={view === 'analysis'}
                visit={visit}
                revise={revise}
                busy={busy || loading}
              />
            ))}
        </>
      )}
    </div>
  );
}
