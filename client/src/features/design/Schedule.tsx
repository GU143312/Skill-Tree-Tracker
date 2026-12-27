import { useState } from 'react';
import { useText } from '../../lib/i18n';
import type { CourseDocument, Unit } from './types';
import { weekGroups, schedule, moveUnits, shiftUnit } from './plan';
import { WeekOptions } from './UnitEditor';

type Props = {
  doc: CourseDocument;
  selected?: string;
  select: (key: string) => void;
  edit: (next: CourseDocument, field?: string) => void;
  add: (week: number | null) => void;
  settings: () => void;
};
function Diagram({
  doc,
  selected,
  select,
  plan,
}: {
  doc: CourseDocument;
  selected?: string;
  select: Props['select'];
  plan: ReturnType<typeof schedule>;
}) {
  const t = useText();
  const counts = new Map<number, number>(),
    rows = new Map<number, number>();
  for (const n of plan.levels.values()) counts.set(n, (counts.get(n) ?? 0) + 1);
  const width = Math.max(250, ...[...counts.values()].map((c) => c * 170));
  const height = (Math.max(0, ...counts.keys()) + 1) * 108;
  const boxes = doc.lessons.map((u) => {
    const n = plan.levels.get(u.key) ?? 0,
      index = rows.get(n) ?? 0;
    rows.set(n, index + 1);
    return {
      u,
      x: width / 2 + (index - ((counts.get(n) ?? 1) - 1) / 2) * 170,
      y: n * 108 + 4,
    };
  });
  const nodes = new Map(boxes.map((b) => [b.u.key, b]));
  return (
    <div
      className="plan-graph"
      tabIndex={0}
      aria-label={t(
        '技能树预览，使用列表调整先修与周次',
        'Skill tree preview. Use the list to edit dependencies and weeks.',
      )}
    >
      <div style={{ width, height, position: 'relative', margin: 'auto' }}>
        <svg aria-hidden="true" width={width} height={height}>
          <defs>
            <marker
              id="design-arrow"
              markerWidth="7"
              markerHeight="7"
              refX="5"
              refY="3"
              orient="auto"
            >
              <path d="M0,0 L0,6 L6,3 z" fill="#689a86" />
            </marker>
          </defs>
          {boxes.map(({ u, x, y }) =>
            u.requires.map((k) => {
              const a = nodes.get(k);
              if (!a) return null;
              const y1 = a.y + 68,
                center = (y + y1) / 2;
              const d =
                y - y1 > 110
                  ? `M${a.x} ${y1} C${a.x} ${y1 + 26},8 ${y1 + 8},8 ${y1 + 42} V${y - 32} Q8 ${y - 14},${x} ${y - 14} V${y - 3}`
                  : `M${a.x} ${y1} C${a.x} ${center},${x} ${center},${x} ${y - 3}`;
              return (
                <path
                  key={k + u.key}
                  d={d}
                  fill="none"
                  stroke={plan.conflicts.has(u.key) ? '#b54932' : '#689a86'}
                  strokeWidth={1.7}
                  markerEnd="url(#design-arrow)"
                />
              );
            }),
          )}
        </svg>
        {boxes.map(({ u, x, y }) => (
          <button
            key={u.key}
            aria-pressed={u.key === selected}
            onClick={() => select(u.key)}
            style={{
              position: 'absolute',
              top: y,
              left: x - 74,
              width: 148,
              height: 68,
            }}
          >
            <small>
              {u.week ? 'W' + u.week : '—'} · {u.minutes} {t('分钟', 'min')}
            </small>
            <span>{u.title || t('未命名', 'Untitled')}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
export default function Schedule({
  doc,
  selected,
  select,
  edit,
  add,
  settings,
}: Props) {
  const t = useText(),
    groups = weekGroups(doc),
    plan = schedule(doc);
  const [graph, showGraph] = useState(false),
    [fix, previewFix] = useState(false);
  const [marked, mark] = useState<string[]>([]),
    [target, setTarget] = useState('');
  const name = (week: number | null) =>
    week ? t('第 ' + week + ' 周', 'Week ' + week) : t('未排周', 'Unscheduled');
  const chosen = marked.filter((k) => doc.lessons.some((l) => l.key === k));
  function drop(e: React.DragEvent, week: number | null, before?: string) {
    e.preventDefault();
    e.stopPropagation();
    const key = e.dataTransfer.getData('application/x-skill-lesson');
    if (!doc.lessons.some((l) => l.key === key)) return;
    edit(moveUnits(doc, chosen.includes(key) ? chosen : [key], week, before));
    mark([]);
  }
  function row(u: Unit, i: number, units: Unit[]) {
    const label = u.title || t('未命名课节', 'Untitled lesson');
    const isSelected = selected === u.key;
    const move = (dir: 1 | -1) => edit(shiftUnit(doc, u.key, dir));
    return (
      <div
        className={'plan-row' + (isSelected ? ' current' : '')}
        key={u.key}
        draggable
        onDragStart={(e) =>
          e.dataTransfer.setData('application/x-skill-lesson', u.key)
        }
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => drop(e, u.week, u.key)}
        onKeyDown={(e) => {
          if (e.altKey && ['ArrowUp', 'ArrowDown'].includes(e.key)) {
            e.preventDefault();
            move(e.key === 'ArrowUp' ? -1 : 1);
          }
        }}
      >
        <input
          type="checkbox"
          aria-label={t('批选 ', 'Select for batch ') + label}
          checked={chosen.includes(u.key)}
          onChange={(e) =>
            mark(
              e.target.checked
                ? [...chosen, u.key]
                : chosen.filter((k) => k !== u.key),
            )
          }
        />
        <button
          className="plan-title"
          aria-current={isSelected ? 'true' : undefined}
          onClick={() => select(u.key)}
        >
          <b>{label}</b>
          <small>
            {u.minutes} {t('分钟', 'min')} ·{' '}
            {u.questions.length
              ? t(u.questions.length + ' 题', u.questions.length + ' Q')
              : t('自学', 'Self-study')}
            {u.locked ? ' · ' + t('暂停', 'Paused') : ''}
          </small>
          {plan.conflicts.has(u.key) && (
            <small className="clash">
              {t('先修顺序冲突', 'Prerequisite order conflict')}
            </small>
          )}
        </button>
        <div className="plan-move">
          <button
            onClick={() => move(-1)}
            aria-label={t('上移 ', 'Move up ') + label}
            title="Alt + ↑"
            disabled={i === 0}
          >
            ↑
          </button>
          <button
            onClick={() => move(1)}
            aria-label={t('下移 ', 'Move down ') + label}
            title="Alt + ↓"
            disabled={i === units.length - 1}
          >
            ↓
          </button>
        </div>
      </div>
    );
  }
  return (
    <>
      <aside className="stack panel week-rail">
        <div className="stack compact">
          <h3>{t('周安排', 'Schedule')}</h3>
          <small>
            {doc.lessons.reduce((n, l) => n + l.minutes, 0)} {t('分钟', 'min')}{' '}
            · {doc.lessons.length} {t('课节', 'lessons')}
          </small>
          <button onClick={settings}>{t('课程安排', 'Syllabus')}</button>
        </div>
        {groups.map(({ week, units, total, over }) => (
          <button
            className="week-target"
            key={week ?? 0}
            aria-label={name(week) + ' · ' + total + t(' 分钟', ' min')}
            aria-current={
              units.some((l) => l.key === selected) ? 'step' : undefined
            }
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => drop(e, week)}
            onClick={() => {
              showGraph(false);
              requestAnimationFrame(() =>
                document
                  .getElementById('week-' + week)
                  ?.scrollIntoView({ block: 'center' }),
              );
            }}
          >
            <div className="row spread">
              <strong>{name(week)}</strong>
              <span>{units.length}</span>
            </div>
            {!!week && (
              <span className="budget-track">
                <span
                  style={{
                    width:
                      Math.min(
                        100,
                        (total / doc.syllabus.weeklyMinutes) * 100,
                      ) + '%',
                    background: over ? '#b76133' : undefined,
                  }}
                />
              </span>
            )}
            <small>
              {total}
              {week ? ' / ' + doc.syllabus.weeklyMinutes : ''} {t('分', 'min')}{' '}
              {over ? t('超时', 'Over') : ''}
            </small>
          </button>
        ))}
      </aside>
      <section className="panel stack plan-list">
        <div className="actions spread">
          <div className="actions">
            <button aria-pressed={!graph} onClick={() => showGraph(false)}>
              {t('课节列表', 'Lessons')}
            </button>
            <button aria-pressed={graph} onClick={() => showGraph(true)}>
              {t('技能树', 'Skill tree')}
            </button>
          </div>
          <button
            className="primary"
            disabled={doc.lessons.length >= 150}
            onClick={() =>
              add(doc.lessons.find((l) => l.key === selected)?.week ?? 1)
            }
          >
            ＋ {t('添加课节', 'Add lesson')}
          </button>
        </div>
        {!graph && (
          <small>
            {t(
              '拖到另一周或某节课前。按 Alt + ↑ / ↓ 调整同周顺序。',
              'Drop on a week or before a lesson. Alt + ↑ / ↓ reorders a week.',
            )}
          </small>
        )}
        {!!chosen.length && (
          <div className="batch-move actions">
            <b>
              {chosen.length} {t('已选', 'selected')}
            </b>
            <select
              aria-label={t('批量教学周', 'Batch week')}
              value={target}
              onChange={(e) => setTarget(e.target.value)}
            >
              <WeekOptions weeks={doc.syllabus.weeks} />
            </select>
            <button
              onClick={() => {
                edit(moveUnits(doc, chosen, Number(target) || null));
                mark([]);
              }}
            >
              {t('批量移周', 'Move selected')}
            </button>
            <button className="link" onClick={() => mark([])}>
              {t('清空', 'Clear')}
            </button>
          </div>
        )}
        {plan.cycle ? (
          <div className="alert" role="alert">
            {t(
              '先修形成环路，请手动解除一条依赖。',
              'A cycle was found. Remove a prerequisite.',
            )}
          </div>
        ) : (
          plan.conflicts.size > 0 && (
            <div className="stack compact warning">
              <b>
                {t('先修顺序冲突', 'Prerequisite order conflict')} ·{' '}
                {plan.conflicts.size}
              </b>
              <button onClick={() => previewFix(!fix)}>
                {fix ? t('收起', 'Close') : t('预览修正', 'Preview repair')}
              </button>
              {fix && (
                <>
                  {plan.fixes.map((f) => (
                    <small key={f.key}>
                      {f.title} · {name(f.from)} #{f.position} → {name(f.to)} #
                      {f.next}
                    </small>
                  ))}
                  <button
                    onClick={() => {
                      edit(plan.proposal);
                      previewFix(false);
                    }}
                  >
                    {t('应用修正，可撤销', 'Apply repair · undo available')}
                  </button>
                </>
              )}
            </div>
          )
        )}
        {graph ? (
          <Diagram doc={doc} selected={selected} select={select} plan={plan} />
        ) : (
          groups.map(({ week, units, total, over }) => (
            <section
              className="plan-week"
              id={'week-' + week}
              key={week ?? 0}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => drop(e, week)}
            >
              <div className="actions spread">
                <h4>
                  {name(week)} · {total} {t('分钟', 'min')}{' '}
                  {over && (
                    <span className="clash">
                      {t('超过预算', 'Over budget')}
                    </span>
                  )}
                </h4>
                <button
                  className="link"
                  disabled={doc.lessons.length >= 150}
                  aria-label={t('添加课节到 ', 'Add lesson to ') + name(week)}
                  onClick={() => add(week)}
                >
                  ＋
                </button>
              </div>
              {units.map((l, i) => row(l, i, units))}
              {!units.length && (
                <p className="empty-week">
                  {t('拖放课节或点击 ＋', 'Drop lessons or use ＋')}
                </p>
              )}
            </section>
          ))
        )}
      </section>
    </>
  );
}
