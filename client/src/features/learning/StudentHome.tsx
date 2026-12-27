import { useState } from 'react';
import StudyCharts from './StudyCharts';
import { useI18n, useText } from '../../lib/i18n';
import { failure, type Http } from '../../lib/http';
import type { CourseSummary } from '../../types/app';
import type { Tab } from '../dashboard/Shell';
import Icon from '../../components/Icon';
import { Empty, Search, Pages } from '../dashboard/Controls';
import ReviewShelf from './ReviewShelf';
import type { Overview, Summary, OpenTree, Reference } from './types';
import StudyBanner from './StudyBanner';

type Props = {
  tab: Tab;
  select: (t: Tab, treeId?: string) => void;
  reviewTree?: string;
  http: Http;
  courses: CourseSummary[];
  overview: Overview;
  open: OpenTree;
  refresh: () => Promise<void>;
};
type Entry = { course: CourseSummary; summary?: Summary; personal: boolean };

function parentOf(item: Summary): CourseSummary {
  return {
    id: item.courseId ?? item.treeId,
    title: item.title,
    status: 'archived',
    officialTreeId: '',
    ownerUserId: '',
    officialTree: {
      id: '',
      title: item.title,
      isPublic: false,
      treeType: 'official',
    },
  };
}
export default function StudentHome({
  tab,
  select,
  reviewTree,
  http,
  courses,
  overview,
  open,
  refresh,
}: Props) {
  const t = useText();
  const { language } = useI18n();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(0);
  const [creating, setCreating] = useState('');
  const [error, setError] = useState('');
  const personal = tab === 'plans';
  const byTree = new Map(overview.trees.map((a) => [a.treeId, a]));
  const byCourse = new Map(courses.map((c) => [c.id, c]));
  function go(item: Reference, questionId?: string, review = false) {
    const tree = byTree.get(item.treeId);
    if (!tree) return;
    const course = byCourse.get(tree.courseId ?? '') ?? parentOf(tree);
    open(course, {
      treeId: item.treeId,
      nodeId: item.nodeId,
      questionId,
      review,
    });
  }
  if (tab === 'mistakes' || tab === 'notes')
    return (
      <ReviewShelf
        data={overview}
        initialTree={reviewTree}
        mistakes={tab === 'mistakes'}
        go={go}
        http={http}
      />
    );

  const plans = overview.trees.filter((tree) => tree.treeType === 'personal');
  const catalog: Entry[] = personal
    ? plans.map((summary) => ({
        summary,
        course: byCourse.get(summary.courseId ?? '') ?? parentOf(summary),
        personal: true,
      }))
    : courses.map((course) => ({
        course,
        summary: byTree.get(course.officialTreeId),
        personal: false,
      }));
  const entries = catalog.filter(({ course, summary }) => {
    const matches = [
      course.title,
      course.description,
      course.owner?.displayName,
      summary?.title,
    ]
      .join(' ')
      .toLowerCase()
      .includes(search.trim().toLowerCase());
    if (!matches) return false;
    const finished = !!summary?.total && summary.completed === summary.total;
    const started = !!summary?.lastAt || !!summary?.completed;
    return (
      filter === 'all' ||
      (filter === 'learning'
        ? started && !finished
        : filter === 'done'
          ? finished
          : !started)
    );
  });
  const index = Math.min(page, Math.max(0, Math.ceil(entries.length / 9) - 1));
  const featured = overview.trees.find(
    (v) => v.treeType === (personal ? 'personal' : 'official') && v.next,
  );
  const resume = (record: Summary) => {
    const c = byCourse.get(record.courseId ?? '') ?? parentOf(record);
    open(c, { treeId: record.treeId, nodeId: record.next?.id });
  };
  async function fork(course: CourseSummary) {
    if (creating) return;
    setCreating(course.id);
    setError('');
    try {
      const plan = await http<{ id: string }>(
        '/courses/' + course.id + '/fork',
        'POST',
        {},
      );
      open(course, { treeId: plan.id });
      await refresh();
    } catch (e) {
      setError(failure(e));
    } finally {
      setCreating('');
    }
  }
  const recent = overview.recent
    .filter(
      (m) =>
        byTree.get(m.treeId)?.treeType === (personal ? 'personal' : 'official'),
    )
    .slice(0, 4);
  return (
    <div className="stack major">
      <div className="page-title row spread">
        <div>
          <h1>
            {personal
              ? t('个人学习路径', 'Personal paths')
              : t('学习中心', 'Learning home')}
          </h1>
          <p>
            {personal
              ? t(
                  '从课程复制知识点和依赖关系，按自己的计划调整，不计入正式成绩。',
                  'Copy a course structure and adapt it to your goals. Personal progress is separate from grades.',
                )
              : t(
                  '按先修顺序学习，随时回到上次的位置。',
                  'Follow prerequisites and pick up where you left off.',
                )}
          </p>
        </div>
        {personal && (
          <button onClick={() => select('courses')}>
            <Icon name="book" />
            {t('从课程创建', 'Choose course')}
          </button>
        )}
      </div>
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      {featured && (
        <StudyBanner
          summary={featured}
          onResume={() => resume(featured)}
          pending={personal ? 0 : featured.unresolved}
          onReview={() => select('mistakes', featured.treeId)}
        />
      )}
      <StudyCharts
        personal={personal}
        overview={overview}
        http={http}
        initial={featured?.treeId}
        go={go}
      />
      <section className="stack">
        <div className="actions spread">
          <h2>
            {personal ? t('我的路径', 'My paths') : t('我的课程', 'My courses')}{' '}
            <span className="badge">{entries.length}</span>
          </h2>
          <div className="actions narrow">
            <Search
              value={search}
              onChange={(v) => {
                setSearch(v);
                setPage(0);
              }}
              placeholder={t('搜索课程', 'Search courses')}
            />
            <select
              aria-label={t('学习状态', 'Progress filter')}
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value);
                setPage(0);
              }}
            >
              <option value="all">{t('全部进度', 'All progress')}</option>
              <option value="learning">{t('学习中', 'In progress')}</option>
              <option value="done">{t('已完成', 'Completed')}</option>
              <option value="new">{t('未开始', 'Not started')}</option>
            </select>
          </div>
        </div>
        {entries.length ? (
          <div className="course-grid">
            {entries
              .slice(index * 9, index * 9 + 9)
              .map(({ course, summary }) => {
                const id = summary?.treeId ?? course.officialTreeId;
                const done = summary?.completed ?? 0,
                  total = summary?.total ?? 0,
                  group = course.myGroup;
                return (
                  <article
                    className="panel course-card stack"
                    data-course-id={course.id}
                    key={id}
                  >
                    <div className="row spread">
                      <span className="course-symbol">
                        <Icon name={personal ? 'route' : 'tree'} size={21} />
                      </span>
                      <span className="badge">
                        {personal
                          ? t('个人', 'Personal')
                          : (group?.name ??
                            (course.audience === 'enrolled'
                              ? t('限名单', 'Enrolled')
                              : t('公开课程', 'Open')))}
                      </span>
                    </div>
                    <div className="fill">
                      <h3>{course.title}</h3>
                      <small>
                        {personal
                          ? t('自主管理', 'Self-paced')
                          : course.owner?.displayName}
                      </small>
                      {group?.targetDate && !personal && (
                        <small className="due">
                          <Icon name="calendar" size={14} />
                          {t('目标日期', 'Target date')}{' '}
                          {group.targetDate.slice(0, 10)}
                        </small>
                      )}
                      {course.description && (
                        <p className="excerpt">{course.description}</p>
                      )}
                    </div>
                    <div className="stack compact course-progress">
                      <div className="row spread">
                        <small>
                          {done} / {total} {t('已掌握', 'mastered')}
                        </small>
                        <b>
                          {total ? Math.round((100 * done) / total) + '%' : '—'}
                        </b>
                      </div>
                      <progress
                        value={done}
                        max={total || 1}
                        aria-label={course.title}
                      />
                      {summary?.goal && (
                        <small className="goal-summary">
                          {t('目标', 'Goal')} · {summary.goal.title} ·{' '}
                          {summary.goal.reached
                            ? t('已完成', 'Done')
                            : summary.goal.remaining +
                              t(' 个节点待学', ' to go')}
                        </small>
                      )}
                    </div>
                    <div className="actions course-actions">
                      <button
                        className="primary"
                        onClick={() => open(course, { treeId: id })}
                      >
                        {personal
                          ? t('打开路径', 'Open path')
                          : course.canEditOfficialTree
                            ? t('编辑官方树', 'Edit Official Tree')
                            : t('查看官方树', 'View Official Tree')}
                        <Icon name="arrow" size={16} />
                      </button>
                      {!personal &&
                        (course.myPersonalTreeId ? (
                          <button
                            className="link"
                            onClick={() =>
                              open(course, { treeId: course.myPersonalTreeId! })
                            }
                          >
                            {t('打开个人路径', 'My path')}
                          </button>
                        ) : (
                          <button
                            disabled={!!creating}
                            onClick={() => void fork(course)}
                          >
                            <Icon name="plus" size={15} />
                            {t('创建个人路径', 'Create path')}
                          </button>
                        ))}
                    </div>
                  </article>
                );
              })}
          </div>
        ) : (
          <Empty
            title={
              search || filter !== 'all'
                ? t('没有符合条件的课程', 'No matches')
                : personal
                  ? t('还没有个人路径', 'No personal paths yet')
                  : t('目前没有可用课程', 'No courses available')
            }
            description={
              personal
                ? t(
                    '在课程卡片上选择「创建个人路径」。',
                    'Choose Create path on a course card.',
                  )
                : t(
                    '请检查筛选条件，或向教师确认课程是否已发布。',
                    'Check the filters or ask your teacher about publication.',
                  )
            }
          />
        )}
        <Pages
          current={index}
          count={entries.length}
          size={9}
          onChange={setPage}
        />
      </section>
      {recent.length > 0 && (
        <section className="stack">
          <h2>{t('最近学习', 'Recently studied')}</h2>
          <div className="panel recent-list">
            {recent.map((v) => (
              <button key={v.nodeId} onClick={() => go(v)}>
                <Icon name={v.completed ? 'check' : 'clock'} />
                <span className="fill">
                  <b>{v.title}</b>
                  <small>{v.treeTitle}</small>
                </span>
                <small>{new Date(v.at).toLocaleDateString(language)}</small>
                <Icon name="arrow" />
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
