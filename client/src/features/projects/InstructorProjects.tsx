import { useEffect, useState } from 'react';
import { failure, type Http } from '../../lib/http';
import { useText } from '../../lib/i18n';
import type { Queue, QueueItem } from './types';
import { when, shortKey } from './brief';
import { Status } from './Records';
import { Search, Pages } from '../dashboard/Controls';
import ReviewDialog from './ReviewDialog';

export default function InstructorProjects({
  http,
  courseId,
  design,
}: {
  http: Http;
  courseId: string;
  design: () => void;
}) {
  const t = useText(),
    path = '/courses/' + courseId + '/project';
  const [group, setGroup] = useState(''),
    [status, setStatus] = useState(''),
    [edition, setEdition] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [reload, bump] = useState(0);
  const [notice, notify] = useState('');
  const [item, open] = useState<QueueItem>();
  const [result, receive] = useState<{
    scope: string;
    data?: Queue;
    error?: string;
  }>();
  const params = new URLSearchParams();
  if (group) params.set('groupId', group);
  if (status) params.set('status', status);
  if (edition) params.set('edition', edition);
  const url = path + '/queue' + (params.size ? '?' + params.toString() : '');
  const scope = url + '#' + reload;
  useEffect(() => {
    const c = new AbortController();
    void http<Queue>(url, 'GET', undefined, c.signal)
      .then((data) => {
        if (!c.signal.aborted) receive({ scope, data });
      })
      .catch((e: unknown) => {
        if (!c.signal.aborted) receive({ scope, error: failure(e) });
      });
    return () => c.abort();
  }, [http, url, scope]);
  const ready = result?.scope === scope;
  const data = ready && result.data;
  const rows = data
    ? data.items.filter(({ person: p }) =>
        [p.displayName, p.code]
          .join(' ')
          .toLowerCase()
          .includes(search.trim().toLowerCase()),
      )
    : [];
  const index = Math.min(page, Math.max(0, Math.ceil(rows.length / 12) - 1));
  function refresh() {
    bump((v) => v + 1);
  }
  return (
    <section className="panel stack project-inbox">
      <header className="actions spread">
        <div>
          <h2>{t('结课作品', 'Final projects')}</h2>
          <small>
            {t(
              '按当前班级显示每个任务的最新提交。仅教师可复核，私人草稿与自评不进入名单。',
              'Latest submission per task, grouped by current class. Only instructors review. Drafts and self-assessments stay private.',
            )}
          </small>
        </div>
        <button onClick={refresh}>{t('刷新作品', 'Refresh projects')}</button>
      </header>
      {notice && (
        <p role="status" className="brief-success">
          {notice}
        </p>
      )}
      {data && !data.task?.enabled && (
        <div className="warning">
          {t(
            '提交已关闭。已提交的作品仍可查看。',
            'Submissions are paused. Earlier work remains available.',
          )}
          <button onClick={design}>
            {t('设计结课任务', 'Design final task')}
          </button>
        </div>
      )}
      <div className="brief-filters actions">
        <label>
          {t('作品班级', 'Project class')}
          <select
            value={group}
            onChange={(e) => {
              setPage(0);
              setGroup(e.target.value);
            }}
          >
            <option value="">{t('全部班级', 'All classes')}</option>
            <option value="ungrouped">{t('未分班', 'Ungrouped')}</option>
            {result?.data?.groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('复核状态', 'Review status')}
          <select
            value={status}
            onChange={(e) => {
              setPage(0);
              setStatus(e.target.value);
            }}
          >
            <option value="">{t('全部状态', 'All statuses')}</option>
            <option value="pending">{t('待复核', 'Pending review')}</option>
            <option value="revise">{t('待修改', 'Revise')}</option>
            <option value="approved">{t('已通过', 'Approved')}</option>
          </select>
        </label>
        <label>
          {t('任务范围', 'Task scope')}
          <select
            value={edition}
            onChange={(e) => {
              setPage(0);
              setEdition(e.target.value);
            }}
          >
            <option value="">{t('全部任务', 'All tasks')}</option>
            <option value="current">{t('当前任务', 'Current task')}</option>
            <option value="previous">{t('历史任务', 'Previous tasks')}</option>
          </select>
        </label>
        <Search
          value={search}
          onChange={(v) => {
            setPage(0);
            setSearch(v);
          }}
          placeholder={t('搜索姓名或代号', 'Name or learner code')}
        />
        {(group || status || edition || search) && (
          <button
            onClick={() => {
              setPage(0);
              setSearch('');
              setGroup('');
              setStatus('');
              setEdition('');
            }}
          >
            {t('清除筛选', 'Clear filters')}
          </button>
        )}
      </div>
      {!ready && <p role="status">{t('正在读取作品…', 'Loading projects…')}</p>}
      {ready && result.error && (
        <p role="alert" className="alert">
          {result.error}
        </p>
      )}
      {data && (
        <div className="stack compact">
          <div className="actions spread">
            <b>
              {t('作品', 'Projects')} · {rows.length}
            </b>
            {data.task && (
              <small>
                {t('当前任务', 'Current task')} · {shortKey(data.task.taskKey)}
              </small>
            )}
          </div>
          {!rows.length && (
            <p className="muted">
              {t('此范围内还没有作品。', 'No submissions in this scope.')}
            </p>
          )}
          {rows.slice(index * 12, index * 12 + 12).map((s) => (
            <article className="brief-row" key={s.id}>
              <div>
                <b>{s.person.displayName}</b>
                <small>
                  {s.person.groupName ?? t('未分班', 'Ungrouped')} ·{' '}
                  {s.person.code}
                </small>
                {!s.person.enrolled && (
                  <small>{t('已移出名单', 'No longer enrolled')}</small>
                )}
              </div>
              <div>
                <b>
                  {s.current ? t('当前', 'Current') : t('历史', 'Previous')} ·{' '}
                  {shortKey(s.taskKey)} · v{s.version}
                </b>
                <small>{when(s.submittedAt)}</small>
              </div>
              <div className="actions">
                <Status status={s.status} />
                {s.total !== null && <b>{s.total} / 100</b>}
              </div>
              <button
                onClick={() => {
                  notify('');
                  open(s);
                }}
              >
                {s.current &&
                s.person.enrolled &&
                data.task?.enabled &&
                s.status === 'pending'
                  ? t('复核作品', 'Review project')
                  : t('查看作品', 'View project')}
              </button>
            </article>
          ))}
          <Pages
            count={rows.length}
            size={12}
            onChange={setPage}
            current={index}
          />
        </div>
      )}
      {item && (
        <ReviewDialog
          key={item.id}
          id={item.id}
          http={http}
          path={path}
          close={(message) => {
            open(undefined);
            if (message) notify(message);
            refresh();
          }}
        />
      )}
    </section>
  );
}
