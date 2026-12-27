import { lazy, useState } from 'react';
import type { OpenDesign } from '../design/types';
const KitLibrary = lazy(() => import('../design/KitLibrary'));
import { useText } from '../../lib/i18n';
import type { CourseSummary } from '../../types/app';
import { type Http, failure } from '../../lib/http';
import type { OpenTree } from '../learning/types';
import Icon from '../../components/Icon';
import CourseForm from './CourseForm';
import { Search, Empty, Pages } from '../dashboard/Controls';

type Props = {
  http: Http;
  courses: CourseSummary[];
  refresh: () => Promise<void>;
  open: OpenTree;
  manage: (id: string) => void;
  design: OpenDesign;
};

export default function TeacherHome({
  http,
  courses,
  refresh,
  open,
  manage,
  design,
}: Props) {
  const t = useText();
  const [creating, setCreating] = useState(false);
  const [library, setLibrary] = useState(false);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const labels = {
    all: t('全部', 'All'),
    draft: t('草稿', 'Draft'),
    published: t('已发布', 'Published'),
    archived: t('已归档', 'Archived'),
  };
  const filtered = courses.filter(
    (c) =>
      (filter === 'all' || c.status === filter) &&
      [c.title, c.description]
        .join(' ')
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  const index = Math.min(page, Math.max(0, Math.ceil(filtered.length / 9) - 1));
  function run(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    void fn()
      .then(refresh)
      .catch((e) => setError(failure(e)))
      .finally(() => setBusy(false));
  }
  function status(c: CourseSummary, next: string) {
    if (next === c.status) return;
    if (
      next === 'published' &&
      c.studio &&
      (!c.officialTree._count?.nodes || c.hasDraft)
    ) {
      design(c.id);
      return;
    }
    if (
      c.status === 'published' &&
      !window.confirm(
        t(
          '学生将无法继续打开这门官方课程，已保存记录会保留。继续吗？',
          'Students will lose access to the course. History will be kept. Continue?',
        ),
      )
    )
      return;
    run(async () => {
      await http('/courses/' + c.id + '/status', 'PATCH', { status: next });
    });
  }
  const live = courses.filter((c) => c.status === 'published');
  const nodes = live.reduce(
    (n, c) => n + (c.officialTree._count?.nodes ?? 0),
    0,
  );
  const seats = live.reduce(
    (n, c) => n + (c._count?.studentPermissions ?? 0),
    0,
  );
  return (
    <div className="stack major">
      <div className="page-title actions spread">
        <div>
          <h1>{t('教学工作台', 'Teaching dashboard')}</h1>
          <p>
            {t(
              '编排学习路径，发布测验，查看学生进度。',
              'Plan lessons, publish assessments and follow your students’ progress.',
            )}
          </p>
        </div>
        <div className="actions">
          <button
            aria-expanded={library}
            onClick={() => {
              setLibrary(!library);
              setCreating(false);
            }}
          >
            <Icon name="book" />
            {t('课程包', 'Course kits')}
          </button>
          <button
            className="primary"
            onClick={() => {
              setCreating((v) => !v);
              setLibrary(false);
              setError('');
            }}
          >
            <Icon name={creating ? 'close' : 'plus'} />
            {creating ? t('关闭', 'Close') : t('新建课程', 'New course')}
          </button>
        </div>
      </div>
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      {library ? (
        <KitLibrary
          http={http}
          design={design}
          courses={courses}
          refresh={refresh}
        />
      ) : creating ? (
        <div className="panel stack">
          <h2>{t('创建课程', 'Create a course')}</h2>
          <CourseForm
            busy={busy}
            cancel={() => setCreating(false)}
            save={(data) =>
              run(async () => {
                const course = await http<CourseSummary>('/courses', 'POST', {
                  ...data,
                  studio: true,
                });
                setCreating(false);
                await refresh();
                design(course.id);
              })
            }
          />
        </div>
      ) : (
        <section className="overview-strip">
          <div>
            <Icon name="book" />
            <span>{t('已发布课程', 'Published courses')}</span>
            <b>{live.length}</b>
          </div>
          <div>
            <Icon name="tree" />
            <span>{t('已发布节点', 'Published lessons')}</span>
            <b>{nodes}</b>
          </div>
          <div>
            <Icon name="people" />
            <span>{t('在读名单人次', 'Active enrollments')}</span>
            <b>{seats}</b>
          </div>
        </section>
      )}
      <section className="stack">
        <div className="actions spread">
          <div className="segmented">
            {Object.entries(labels).map(([id, name]) => (
              <button
                key={id}
                aria-pressed={filter === id}
                onClick={() => {
                  setFilter(id);
                  setPage(0);
                }}
              >
                {name}
              </button>
            ))}
          </div>
          <Search
            placeholder={t('搜索课程', 'Search courses')}
            value={search}
            onChange={(v) => {
              setSearch(v);
              setPage(0);
            }}
          />
        </div>
        {!filtered.length ? (
          <Empty
            title={
              search || filter !== 'all'
                ? t('没有符合条件的课程', 'No matches')
                : t('还没有可显示的课程。', 'No courses to display yet.')
            }
            description={
              courses.length
                ? undefined
                : t(
                    '创建第一门课程，再添加知识点。',
                    'Create a course to add your first lesson.',
                  )
            }
          />
        ) : (
          <div className="course-grid">
            {filtered.slice(index * 9, index * 9 + 9).map((c) => (
              <article
                key={c.id}
                data-course-id={c.id}
                className="panel course-card stack"
              >
                <div className="row spread">
                  <span className="course-symbol">
                    <Icon name="tree" size={21} />
                  </span>
                  <select
                    className={'status-select ' + c.status}
                    value={c.status}
                    disabled={busy}
                    onChange={(e) => status(c, e.target.value)}
                    aria-label={t('课程状态', 'Course status')}
                  >
                    <option value="draft">{labels.draft}</option>
                    <option value="published">{labels.published}</option>
                    <option value="archived">{labels.archived}</option>
                  </select>
                </div>
                <div className="fill">
                  <h3>{c.title}</h3>
                  {c.hasDraft && (
                    <small>
                      {t('含设计草稿，仅教师可见', 'Private design draft')}
                    </small>
                  )}
                  <small>
                    {c.audience === 'enrolled'
                      ? t('仅名单可见', 'Enrolled students')
                      : t('公开课程', 'Open course')}
                  </small>
                  {c.description && <p className="excerpt">{c.description}</p>}
                </div>
                <div className="course-counts row">
                  <span>
                    {c.officialTree._count?.nodes ?? 0} {t('个节点', 'lessons')}
                  </span>
                  <span>
                    {c._count?.groups ?? 0} {t('个班级', 'classes')}
                  </span>
                  <span>
                    {c._count?.studentPermissions ?? 0}{' '}
                    {t('名学生', 'enrolled')}
                  </span>
                </div>
                <div className="actions course-actions">
                  <button
                    className={c.studio ? 'primary' : ''}
                    onClick={() => design(c.id)}
                  >
                    {t('课程设计', 'Design course')}
                  </button>
                  <button
                    className={!c.studio ? 'primary' : ''}
                    onClick={() => open(c)}
                  >
                    {t('进入官方树', 'Open Official Tree')}
                    <Icon name="arrow" />
                  </button>
                  <button onClick={() => manage(c.id)}>
                    <Icon name="chart" />
                    {t('教学管理', 'Manage')}
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
        <Pages
          current={index}
          count={filtered.length}
          size={9}
          onChange={setPage}
        />
      </section>
    </div>
  );
}
