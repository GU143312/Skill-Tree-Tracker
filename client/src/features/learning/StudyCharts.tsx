import { useState } from 'react';
import { useText } from '../../lib/i18n';
import type { Http } from '../../lib/http';
import type { Overview, Reference, Summary, WeeklyLesson } from './types';
import DailyActivity from './DailyActivity';
import './charts.css';

type Props = {
  personal: boolean;
  overview: Overview;
  initial?: string;
  http: Http;
  go: (item: Reference, id?: string) => void;
};
type Status = WeeklyLesson['status'];
const statuses: Status[] = ['mastered', 'available', 'locked'];

function Weekly({
  tree,
  visit,
  updated,
}: {
  tree: Summary;
  visit: (nodeId: string) => void;
  updated?: string;
}) {
  const t = useText();
  const [focus, pick] = useState<{ week: number | null; status: Status }>();
  const units = tree.lessons ?? [];
  const byId = new Map(units.map((u) => [u.id, u]));
  const byWeek = new Map<number | null, WeeklyLesson[]>();
  for (const unit of units) {
    const row = byWeek.get(unit.week) ?? [];
    row.push(unit);
    byWeek.set(unit.week, row);
  }
  const rows = [...byWeek]
    .sort(([a], [b]) => (a ?? 100) - (b ?? 100))
    .map(([week, lessons]) => ({
      week,
      total: lessons.length,
      groups: statuses.map((status) =>
        lessons.filter((u) => u.status === status),
      ),
    }));
  const weekTitle = (w: number | null) =>
    w ? t('第 ' + w + ' 周', 'Week ' + w) : t('未排周', 'Unscheduled');
  const labels = {
    mastered: t('已掌握', 'Mastered'),
    available: t('可学习', 'Available'),
    locked: t('已锁定', 'Locked'),
  };
  const detail = focus
    ? byWeek.get(focus.week)?.filter((l) => l.status === focus.status)
    : undefined;
  const recommended =
    detail?.find((v) => v.id === tree.next?.id) ?? detail?.[0];
  if (!units.length)
    return (
      <p className="muted">
        {t(
          '本课程还没有开放的课节。',
          'No lessons are available for this course yet.',
        )}
      </p>
    );
  return (
    <section
      className="stack week-progress"
      aria-label={t('每周进度', 'Weekly progress')}
    >
      <div className="actions spread">
        <p>
          <b>
            {tree.completed} / {tree.total}
          </b>{' '}
          {t('课节已掌握', 'lessons mastered')} · {tree.ready}{' '}
          {t('节可学习', 'available')}
        </p>
        <div className="actions plot-legend">
          {statuses.map((status) => (
            <span key={status}>
              <i className={'swatch ' + status} />
              {labels[status]}
            </span>
          ))}
        </div>
      </div>
      <div className="week-scroll stack compact">
        {rows.map(({ week, total, groups }) => (
          <div className="week-row" key={week ?? 0}>
            <b>{weekTitle(week)}</b>
            <div className="week-band">
              {groups.map(
                (items, i) =>
                  items.length > 0 && (
                    <button
                      key={i}
                      className={'piece ' + statuses[i]}
                      style={{ flexGrow: items.length }}
                      aria-label={
                        weekTitle(week) +
                        ' · ' +
                        labels[statuses[i]] +
                        ' ' +
                        items.length
                      }
                      aria-pressed={
                        focus?.week === week && focus.status === statuses[i]
                      }
                      onClick={() => pick({ week, status: statuses[i] })}
                    >
                      <span>{items.length}</span>
                    </button>
                  ),
              )}
            </div>
            <span>
              {groups[0].length} / {total}
            </span>
          </div>
        ))}
      </div>
      {focus && !!detail?.length && (
        <section className="chart-detail stack compact">
          <div className="actions spread">
            <b>
              {weekTitle(focus.week)} · {labels[focus.status]} {detail.length}
            </b>
            <button className="link" onClick={() => pick(undefined)}>
              {t('收起', 'Close')}
            </button>
          </div>
          {recommended && focus.status === 'available' && (
            <button className="primary" onClick={() => visit(recommended.id)}>
              {t('开始学习', 'Start')} → {recommended.title}
            </button>
          )}
          {detail.map((unit) => (
            <div key={unit.id} className="actions spread">
              <button className="link" onClick={() => visit(unit.id)}>
                {unit.title} ↗
              </button>
              {focus.status === 'mastered' && (
                <small>
                  {unit.source === 'carry'
                    ? t('继承掌握', 'Carried forward')
                    : unit.source === 'self'
                      ? t('自主完成', 'Self-study')
                      : t('通过测验', 'Quiz passed')}
                </small>
              )}
              {focus.status === 'locked' && (
                <div className="actions">
                  {unit.paused && (
                    <small>{t('教师已暂停', 'Paused by instructor')}</small>
                  )}
                  {!!unit.unmet.length && (
                    <small>{t('先完成', 'Complete first')}</small>
                  )}
                  {unit.unmet.map((k) => (
                    <button key={k} onClick={() => visit(k)}>
                      {byId.get(k)?.title ?? '—'}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </section>
      )}
      <div className="actions spread">
        <details className="plot-table">
          <summary>{t('查看每周数据表', 'Weekly data table')}</summary>
          <div className="table-scroll" tabIndex={0}>
            <table>
              <caption>{t('各周课节数', 'Lessons per week')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('周次', 'Week')}</th>
                  {statuses.map((s) => (
                    <th scope="col" key={s}>
                      {labels[s]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.week ?? 0}>
                    <th scope="row">{weekTitle(r.week)}</th>
                    {r.groups.map((g, i) => (
                      <td key={i}>
                        {g.length ? (
                          <button
                            onClick={() =>
                              pick({ week: r.week, status: statuses[i] })
                            }
                          >
                            {g.length}
                          </button>
                        ) : (
                          0
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
        <small>
          {t('点选分段查看课节', 'Select a segment for lessons')}
          {updated
            ? ' · ' +
              t('更新于 ', 'Updated ') +
              new Date(updated).toLocaleTimeString(undefined, {
                timeZone: tree.timeZone,
              }) +
              (tree.timeZone ? ' · ' + tree.timeZone : '')
            : ''}
        </small>
      </div>
    </section>
  );
}
export default function StudyCharts({
  personal,
  overview,
  http,
  go,
  initial,
}: Props) {
  const t = useText();
  const trees = overview.trees.filter(
    (tree) => tree.treeType === (personal ? 'personal' : 'official'),
  );
  const [id, setId] = useState(initial ?? trees[0]?.treeId);
  const [daily, setDaily] = useState(false);
  const current = trees.find((tree) => tree.treeId === id) ?? trees[0];
  if (!current || !current.lessons) return null;
  function visit(nodeId: string, questionId?: string) {
    const m = current.lessons?.find((n) => n.id === nodeId);
    if (!m) return;
    go(
      {
        nodeId,
        treeId: current.treeId,
        courseId: current.courseId,
        treeTitle: current.title,
        title: m.title,
      },
      questionId,
    );
  }
  return (
    <section className="panel stack study-plots">
      <div className="actions spread">
        <div className="actions">
          <button aria-pressed={!daily} onClick={() => setDaily(false)}>
            {t('每周进度', 'Weekly progress')}
          </button>
          <button aria-pressed={daily} onClick={() => setDaily(true)}>
            {t('学习复盘', 'Activity')}
          </button>
        </div>
        <select
          aria-label={t('图表课程', 'Chart course')}
          value={current.treeId}
          onChange={(e) => setId(e.target.value)}
        >
          {trees.map((tree) => (
            <option key={tree.treeId} value={tree.treeId}>
              {tree.title}
            </option>
          ))}
        </select>
      </div>
      {daily ? (
        <DailyActivity
          key={current.treeId}
          tree={current}
          http={http}
          visit={visit}
          mistakes={overview.mistakes.filter(
            (m) => m.treeId === current.treeId && !m.resolved,
          )}
          updated={overview.generatedAt}
        />
      ) : (
        <Weekly
          key={current.treeId}
          tree={current}
          visit={visit}
          updated={overview.generatedAt}
        />
      )}
    </section>
  );
}
