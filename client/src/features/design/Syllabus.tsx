import { useState } from 'react';
import { failure, type Http } from '../../lib/http';
import { useText } from '../../lib/i18n';
import { addTopics, topicSlots, weekGroups } from './plan';
import Compare from './Compare';
import type { CourseDocument, Design, Kit } from './types';

type Props = {
  doc: CourseDocument;
  design: Design;
  edit: (d: CourseDocument, key?: string) => void;
  http: Http;
  sourceKey?: string | null;
  close: () => void;
};
export default function Syllabus({
  doc,
  design,
  edit,
  http,
  sourceKey,
  close,
}: Props) {
  const t = useText(),
    s = doc.syllabus;
  const [error, setError] = useState(''),
    [pkg, setPackage] = useState<{ info: Kit; document: CourseDocument }>();
  const [loading, setLoading] = useState(false);
  const [minutes, setMinutes] = useState(Math.min(30, s.weeklyMinutes));
  const [linked, setLinked] = useState(true);
  const slots = topicSlots(doc, minutes);
  const full = doc.lessons.length + slots.length > 150;
  const patch = (fields: Partial<typeof s>, id?: string) =>
    edit({ ...doc, syllabus: { ...s, ...fields } }, id);
  const inferred = design.inferred.filter((g) =>
    doc.lessons.some((l) => l.key === g.key && !l.week),
  );
  async function compare() {
    setLoading(true);
    setError('');
    try {
      setPackage(
        await http<{ info: Kit; document: CourseDocument }>(
          '/course-kits/' + sourceKey,
        ),
      );
    } catch (e) {
      setError(failure(e));
    } finally {
      setLoading(false);
    }
  }
  return (
    <section className="panel stack syllabus">
      <div className="actions spread">
        <h2>{t('课程安排', 'Syllabus')}</h2>
        <button onClick={close}>{t('返回编排', 'Back to lessons')}</button>
      </div>
      <div className="two-fields">
        <label>
          {t('教学周数', 'Number of weeks')}
          <input
            type="number"
            min={1}
            max={52}
            value={s.weeks}
            onFocus={(e) => e.target.select()}
            onChange={(e) =>
              patch(
                {
                  weeks: Math.min(
                    52,
                    Math.max(1, Math.trunc(Number(e.target.value))),
                  ),
                },
                'weeks',
              )
            }
          />
        </label>
        <label>
          {t('每周分钟预算', 'Weekly budget in minutes')}
          <input
            type="number"
            min={1}
            max={10080}
            value={s.weeklyMinutes}
            onFocus={(e) => e.target.select()}
            onChange={(e) =>
              patch(
                {
                  weeklyMinutes: Math.min(
                    10080,
                    Math.max(1, Math.trunc(Number(e.target.value))),
                  ),
                },
                'weeklyMinutes',
              )
            }
          />
        </label>
      </div>
      <div className="actions">
        {weekGroups(doc)
          .filter((g) => g.units.length > 0)
          .map((g) => (
            <span
              className={'badge' + (g.over ? ' clash' : '')}
              key={g.week ?? 0}
            >
              {g.week ? 'W' + g.week : t('未排周', 'Unscheduled')} · {g.total}{' '}
              {t('分钟', 'min')}
              {g.over ? ' !' : ''}
            </span>
          ))}
      </div>
      <label>
        {t('必讲主题，每行一个', 'Required topics, one per line')}
        <textarea
          rows={4}
          value={s.requiredTopics.join('\n')}
          onChange={(e) =>
            patch(
              {
                requiredTopics: e.target.value
                  .split('\n')
                  .slice(0, 40)
                  .map((v) => v.slice(0, 500)),
              },
              'requiredTopics',
            )
          }
        />
      </label>
      <small>
        {t(
          '每个主题应出现在课节名称、简介、目标或任务中。最多 40 个主题。',
          'Each topic must occur in a title, introduction, objective or task. Up to 40 topics.',
        )}
      </small>
      {s.requiredTopics.some((k) => k.trim()) && (
        <details className="topic-slots">
          <summary>
            {t('从未覆盖主题编排大纲', 'Plan missing topics')} · {slots.length}
          </summary>
          <div className="stack">
            <p className="muted">
              {t(
                '按输入顺序使用每周剩余时间，放不下的课节列入未排周。只追加自学课节，已有课节不变。请在发布前填写教材。',
                'Use the remaining time each week, in topic order. Overflow lessons stay unscheduled. This appends self-study lessons and keeps existing work. Add materials before publishing.',
              )}
            </p>
            <label>
              {t('每节分钟数', 'Minutes per lesson')}
              <input
                type="number"
                min={1}
                max={600}
                value={minutes}
                onFocus={(e) => e.target.select()}
                onChange={(e) =>
                  setMinutes(
                    Math.min(
                      600,
                      Math.max(1, Math.trunc(Number(e.target.value))),
                    ),
                  )
                }
              />
            </label>
            <label className="actions">
              <input
                type="checkbox"
                checked={linked}
                onChange={(e) => setLinked(e.target.checked)}
              />
              {t(
                '让每个新课节依赖前一个新课节',
                'Require each new lesson before the next',
              )}
            </label>
            {slots.length ? (
              <ol>
                {slots.map((u) => (
                  <li key={u.topic}>
                    <b>{u.week ? 'W' + u.week : t('未排周', 'Unscheduled')}</b>{' '}
                    · {u.topic}
                  </li>
                ))}
              </ol>
            ) : (
              <p>
                {t(
                  '所有必讲主题均有覆盖。',
                  'All required topics are covered.',
                )}
              </p>
            )}
            {full && (
              <p role="alert">
                {t(
                  '超出每门课程 150 课节的上限。',
                  'This would exceed 150 lessons per course.',
                )}
              </p>
            )}
            <button
              disabled={!slots.length || full}
              onClick={() => {
                edit(addTopics(doc, slots, linked));
                close();
              }}
            >
              {t('追加到大纲', 'Append to outline')} · {slots.length}
            </button>
          </div>
        </details>
      )}
      <label>
        {t('教师备忘，仅教师可见', 'Private instructor notes')}
        <textarea
          rows={6}
          value={s.memo}
          maxLength={5000}
          onChange={(e) => patch({ memo: e.target.value }, 'memo')}
        />
      </label>
      {!!inferred.length && (
        <div className="stack compact">
          <h3>
            {t(
              '从副标题识别的周次',
              'Week suggestions from existing subtitles',
            )}
          </h3>
          {inferred.map((g) => (
            <div className="actions spread" key={g.key}>
              <span>
                {doc.lessons.find((l) => l.key === g.key)?.title} → W{g.week}
              </span>
              <button
                onClick={() =>
                  edit({
                    ...doc,
                    lessons: doc.lessons.map((l) =>
                      l.key === g.key ? { ...l, week: g.week } : l,
                    ),
                  })
                }
              >
                {t('采纳此周次', 'Use suggestion')}
              </button>
            </div>
          ))}
        </div>
      )}
      {sourceKey && (
        <div className="stack compact">
          <button disabled={loading} onClick={() => void compare()}>
            {t('与内置课程包对比', 'Compare to bundled kit')}
          </button>
          {error && (
            <p role="alert" className="alert">
              {error}
            </p>
          )}
          {pkg && (
            <>
              <h3>
                {pkg.info.title} · v{pkg.info.version}
              </h3>
              <Compare
                base={doc}
                local={pkg.document}
                from={t('当前草稿', 'Draft')}
                to={t('内置包', 'Bundled')}
              />
              <div className="actions">
                <button onClick={() => setPackage(undefined)}>
                  {t('保留当前内容', 'Keep current content')}
                </button>
                <button
                  onClick={() => {
                    if (
                      window.confirm(
                        t(
                          '将课程包内容载入草稿，可撤销。继续吗？',
                          'Load the kit into the draft? You can undo this.',
                        ),
                      )
                    ) {
                      edit(pkg.document);
                      close();
                    }
                  }}
                >
                  {t('载入课程包到草稿', 'Load kit into draft')}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
