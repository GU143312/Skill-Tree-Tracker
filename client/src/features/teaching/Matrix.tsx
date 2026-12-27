import { useState } from 'react';
import { useText } from '../../lib/i18n';
import type { Report, Person } from './types';
import { cells, missing, type Cell } from './matrixCells';
import { downloadTable, matrixRows } from './csv';

type Props = { report: Report; courseId: string; visit: (id: string) => void };
function RosterBreakdown({
  entry,
  visit,
  close,
}: {
  entry: Cell;
  visit?: Props['visit'];
  close: () => void;
}) {
  const t = useText();
  const { unit, group, total, done, tried, idle, carried, self } = entry;
  const part = (title: string, students: Person[]) => (
    <section>
      <h4>
        {title} · {students.length}
      </h4>
      {students.map((p) => {
        const deps = missing(p, unit);
        const reason = p.carriedIds?.includes(unit.id)
          ? t('继承', 'Carried')
          : p.selfIds?.includes(unit.id)
            ? t('自学', 'Self-study')
            : p.completedIds.includes(unit.id)
              ? t('测验', 'Quiz')
              : '';
        return (
          <div key={p.id} className="matrix-person">
            <span>
              {p.displayName} <small>{p.code}</small>
            </span>
            {reason && <small className="badge">{reason}</small>}
            {!!deps.length && !reason && (
              <small>
                {t('尚缺先修', 'Prerequisites left')} ·{' '}
                {deps.map((l) => l.title).join(' / ')}
              </small>
            )}
          </div>
        );
      })}
      {!students.length && <small>—</small>}
    </section>
  );
  return (
    <section
      className="matrix-detail stack compact"
      id="class-breakdown"
      tabIndex={-1}
    >
      <div className="actions spread">
        <h3>
          {group.name} · {unit.title} · v{unit.quizVersion}
        </h3>
        <div className="actions">
          {visit && (
            <button onClick={() => visit(unit.id)}>
              {t('打开课节', 'Open lesson')} ↗
            </button>
          )}
          <button onClick={close}>{t('收起明细', 'Close details')}</button>
        </div>
      </div>
      <p>
        {t('统计人数', 'Learners')} {total} · {t('测验掌握', 'Quiz')}{' '}
        {done.length - carried.length - self.length} ·{' '}
        {t('自主完成', 'Self-study')} {self.length} · {t('继承掌握', 'Carried')}{' '}
        {carried.length}
      </p>
      <div className="people-grid">
        {part(t('已掌握', 'Mastered'), done)}
        {part(t('已尝试未掌握', 'Tried, not yet mastered'), tried)}
        {part(t('未尝试', 'No attempts'), idle)}
      </div>
      <small>
        {t(
          '未尝试可能因为尚未解锁，不能单凭这一项判断学习困难。继承掌握不计为新题首答。',
          'An unattempted lesson may still be locked. Carried mastery creates no first try on a new quiz.',
        )}
      </small>
    </section>
  );
}
export default function Matrix({ report, courseId, visit }: Props) {
  const t = useText(),
    rows = cells(report, t),
    [active, pick] = useState('');
  const entries = rows.flatMap((r) => r.items);
  const keyOf = (e: Cell) => e.group.id + ':' + e.unit.id;
  const selected = entries.find((e) => keyOf(e) === active);
  const rate = (c: Cell) =>
    c.rate == null ? '—' : Math.round(c.rate * 100) + '%';
  const ratio = (c: Cell) => (c.total ? c.done.length + ' / ' + c.total : '—');
  function select(e: Cell) {
    pick(keyOf(e));
    requestAnimationFrame(() => {
      const el = document.getElementById('class-breakdown');
      el?.focus({ preventScroll: true });
      el?.scrollIntoView({ block: 'nearest' });
    });
  }
  function tile(e: Cell) {
    const intensity =
      e.rate === null
        ? 'none'
        : e.rate === 0
          ? 'zero'
          : e.rate < 0.4
            ? 'low'
            : e.rate < 0.75
              ? 'mid'
              : 'high';
    return (
      <button
        className={'heat-cell heat-' + intensity}
        aria-label={[e.group.name, e.unit.title, ratio(e), rate(e)].join(' · ')}
        aria-expanded={selected === e}
        onClick={() => select(e)}
      >
        <b>{rate(e)}</b>
        <small>{e.total ? ratio(e) : t('无名单', 'Empty')}</small>
      </button>
    );
  }
  const header = [
    t('班级', 'Class'),
    t('课节', 'Lesson'),
    t('已掌握', 'Mastered'),
    t('尝试中', 'In progress'),
    t('未尝试', 'Not attempted'),
    t('继承', 'Carried'),
  ];
  return (
    <section className="panel stack matrix-panel">
      <div className="actions spread">
        <h2>{t('班级掌握矩阵', 'Mastery by class')}</h2>
        <button
          disabled={!entries.length}
          onClick={() =>
            downloadTable(matrixRows(report, t), report, courseId, 'mastery')
          }
        >
          {t('导出矩阵 CSV', 'Export matrix CSV')}
        </button>
      </div>
      {!report.nodes.length ? (
        <p>{t('此版本没有课节。', 'There are no lessons in this edition.')}</p>
      ) : (
        <>
          <p className="muted">
            {t(
              '每格为已掌握人数 / 本班统计人数。— 表示没有名单或学习证据，0% 表示有作答但尚无人掌握。点选任一格查看名单和缺少的先修。',
              'Cells show mastered / class size. — indicates an empty class or no recorded work. 0% means attempts with no mastery yet. Select a cell for learners and prerequisites.',
            )}
          </p>
          <div
            className="matrix-scroll"
            tabIndex={0}
            aria-label={t('各班级课节掌握率', 'Class mastery rates by lesson')}
          >
            <table>
              <thead>
                <tr>
                  <th scope="col">{t('班级', 'Class')}</th>
                  {report.nodes.map((n) => (
                    <th scope="col" key={n.id}>
                      <small>
                        {n.week ? 'W' + n.week : t('未排周', 'Unscheduled')}
                      </small>
                      {n.title}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map(({ group, items }) => (
                  <tr key={group.id}>
                    <th scope="row">{group.name}</th>
                    {items.map((e) => (
                      <td key={e.unit.id}>{tile(e)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="matrix-cards stack">
            {report.nodes.map((n, i) => (
              <section key={n.id}>
                <h4>
                  {n.title} ·{' '}
                  {n.week ? 'W' + n.week : t('未排周', 'Unscheduled')}
                </h4>
                <div>
                  {rows.map(({ group, items }) => (
                    <div key={group.id}>
                      <small>{group.name}</small>
                      {tile(items[i])}
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
          {selected && (
            <RosterBreakdown
              entry={selected}
              visit={report.snapshotId ? undefined : visit}
              close={() => pick('')}
            />
          )}
          <details className="plot-table">
            <summary>{t('按班级查看人数表', 'Class counts table')}</summary>
            <div className="table-scroll" tabIndex={0}>
              <table>
                <thead>
                  <tr>
                    {header.map((h) => (
                      <th key={h} scope="col">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {entries.map((e) => (
                    <tr key={keyOf(e)}>
                      <th scope="row">{e.group.name}</th>
                      <td>
                        <button className="link" onClick={() => select(e)}>
                          {e.unit.title}
                        </button>
                      </td>
                      <td>{ratio(e)}</td>
                      <td>{e.tried.length}</td>
                      <td>{e.idle.length}</td>
                      <td>{e.carried.length}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </section>
  );
}
