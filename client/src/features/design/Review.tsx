import { useState } from 'react';
import Compare from './Compare';
import { useText } from '../../lib/i18n';
import type { Design, Issue } from './types';

const reasons: Record<string, [string, string]> = {
  empty: ['先添加至少一节课', 'Add at least one lesson'],
  key: ['课节标识重复', 'Duplicate lesson key'],
  title: ['补充课节名称', 'Give this lesson a title'],
  repeatedTitle: ['存在同名课节', 'Repeated lesson title'],
  unscheduled: ['尚未排周', 'Not scheduled'],
  week: ['超出设定周数', 'Week exceeds course length'],
  incomplete: [
    '建议补齐目标、任务、检查点和时长',
    'Add an objective, task, checkpoint and duration',
  ],
  example: ['完善示例及误区', 'Complete the example and pitfall'],
  rubric: [
    '量表各项要有名称，总分应为 100',
    'Label each criterion and assign 100 points in total',
  ],
  duplicateEdge: ['先修重复', 'Repeated prerequisite'],
  dependency: [
    '检查缺失的先修或自身依赖',
    'Missing or self-referencing prerequisite',
  ],
  backwards: ['先修课排得太晚', 'Prerequisite is scheduled too late'],
  order: [
    '同周先修课需排在前面',
    'Move the prerequisite earlier in the same week',
  ],
  quiz: [
    '测验课需有题目，自学课不能保留题目',
    'Add questions for a quiz or remove them for self-study',
  ],
  mastery: [
    '题组已更改，请选择掌握保留策略',
    'Choose how to handle prior mastery',
  ],
  prompt: ['补充题干', 'Enter a prompt'],
  duplicatePrompt: ['题干重复', 'Repeated question'],
  choices: ['填写四个互不重复的选项', 'Enter four distinct choices'],
  answer: ['选择一个有效答案', 'Select a valid answer'],
  review: ['请审核题目', 'Review this question'],
  feedback: [
    '建议补齐提示、解析和各选项反馈',
    'Add a hint, explanation and feedback for each option',
  ],
  cycle: ['先修存在环路', 'Prerequisites form a cycle'],
  isolated: ['本节与其他课节没有关联', 'This lesson is disconnected'],
  budget: ['该周超过课时预算', 'Over weekly budget'],
  topic: ['必讲主题尚未覆盖', 'Required topic is missing'],
  pending: [
    '先在官方树处理待审核题组',
    'Finish reviewing the pending edition in the official tree',
  ],
};
const groups: Record<string, [string, string]> = {
  feedback: ['解析更新，沿用掌握', 'Feedback changed · mastery retained'],
  add: ['新增', 'New'],
  move: ['调序或移周', 'Rescheduled'],
  quiz: ['换卷', 'New assessment'],
  requires: ['先修变化', 'Prerequisites'],
  content: ['教材修改', 'Material'],
  retire: ['退役', 'Retired'],
  reactivate: ['重新启用', 'Reactivated'],
  settings: ['教学安排', 'Syllabus'],
};
export function Issues({
  items,
  design,
  go,
}: {
  items: Issue[];
  design: Design;
  go: (key?: string, q?: number) => void;
}) {
  const t = useText();
  return (
    <ul className="stack compact">
      {items.map((issue, i) => {
        const { code, key, detail, question } = issue;
        const name = design.document.lessons.find((l) => l.key === key)?.title;
        return (
          <li key={i}>
            <button className="issue-link" onClick={() => go(key, question)}>
              {[
                name,
                question != null
                  ? t('题 ' + (question + 1), 'Q' + (question + 1))
                  : null,
                t(...(reasons[code] ?? [code, code])),
                detail,
              ]
                .filter(Boolean)
                .join(' · ')}{' '}
              ↗
            </button>
          </li>
        );
      })}
    </ul>
  );
}
export default function Review({
  design: d,
  go,
  busy,
  publish,
}: {
  design: Design;
  go: (key?: string, q?: number) => void;
  busy: boolean;
  publish: (accept: boolean) => void;
}) {
  const t = useText(),
    [accepted, setAccepted] = useState(false);
  const errors = d.issues.filter((i) => i.level === 'error'),
    warnings = d.issues.filter((i) => i.level === 'warning');
  const blocked =
    errors.length > 0 || d.liveRevision !== d.baseRevision || !d.draftId;
  return (
    <section className="release-review stack panel">
      <div className="actions spread">
        <h2>{t('发布检查', 'Release review')}</h2>
        <span className="badge">
          {d.changes.length} {t('项变化', 'changes')}
        </span>
      </div>
      {d.baseRevision !== d.liveRevision && (
        <p className="alert">
          {t(
            '已发布结构有更新，请先核对差异。',
            'The live tree changed. Compare it before continuing.',
          )}
        </p>
      )}
      {!d.draftId && (
        <p className="muted">{t('没有待发布的草稿。', 'No pending draft.')}</p>
      )}
      {errors.length > 0 && (
        <div className="alert stack compact">
          <b>
            {t('发布前必须处理', 'Required changes')} · {errors.length}
          </b>
          <Issues items={errors} design={d} go={go} />
        </div>
      )}
      {warnings.length > 0 && (
        <div className="warning stack compact">
          <b>
            {t('建议核对', 'Worth checking')} · {warnings.length}
          </b>
          <Issues items={warnings} design={d} go={go} />
          <label className="row">
            <input
              type="checkbox"
              checked={accepted}
              onChange={(e) => setAccepted(e.target.checked)}
            />
            {t(
              '我已核对以上提示，仍然发布',
              'I reviewed these warnings and want to continue',
            )}
          </label>
        </div>
      )}
      {d.changes.map(({ key, title, kinds, completions }) => {
        const old = d.live.lessons.find((l) => l.key === key),
          next = d.document.lessons.find((l) => l.key === key);
        return (
          <div className="change-item stack compact" key={key}>
            <div className="actions spread">
              <b>{title || t('课程安排', 'Syllabus')}</b>
              <div className="actions">
                {kinds.map((k) => (
                  <span className="badge" key={k}>
                    {t(...(groups[k] ?? [k, k]))}
                  </span>
                ))}
              </div>
            </div>
            {completions > 0 && (
              <small>
                {t(
                  '当前题组受影响的掌握记录',
                  'Affected completions in the current edition',
                )}{' '}
                · {completions}
              </small>
            )}
            {kinds.includes('move') && (
              <small>
                {t('周次', 'Week')} · {old?.week ?? '—'} → {next?.week ?? '—'}
              </small>
            )}
            {kinds.includes('quiz') && (
              <small>
                {next?.mastery === 'keep'
                  ? t('沿用原掌握', 'Carry mastery')
                  : next?.mastery === 'retake'
                    ? t('重新学习', 'Require a retake')
                    : t('未选择', 'Undecided')}
              </small>
            )}
            {kinds.includes('requires') && (
              <small>
                {[
                  old?.requires
                    .map((k) => d.live.lessons.find((n) => n.key === k)?.title)
                    .join(' / ') || '—',
                  next?.requires
                    .map(
                      (k) => d.document.lessons.find((n) => n.key === k)?.title,
                    )
                    .join(' / ') || '—',
                ].join(' → ')}
              </small>
            )}
          </div>
        );
      })}
      {d.live.lessons.length > 0 && (
        <details className="editor-details">
          <summary>{t('展开字段差异', 'Compare individual fields')}</summary>
          <Compare
            base={d.live}
            local={d.document}
            from={t('当前版本', 'Current')}
            to={t('草稿', 'Draft')}
          />
        </details>
      )}
      <div className="stack compact">
        <b>{t('当前正式课程', 'Current course')}</b>
        <p>
          {d.impact.nodes} {t('节课', 'lessons')} · {d.impact.attempts}{' '}
          {t('次作答', 'attempts')} · {d.impact.completions}{' '}
          {t('条掌握记录', 'completions')}
        </p>
        <small>
          {t(
            '发布后学生将看到这一版。旧题组与学习记录保留。退役课节的私人资料可从复习页取回。',
            'Students will see this edition. Earlier assessments and records remain. Learners can retrieve retired notes in Review.',
          )}
        </small>
      </div>
      <button
        className="primary"
        disabled={blocked || busy || (warnings.length > 0 && !accepted)}
        onClick={() => publish(accepted)}
      >
        {busy
          ? t('发布中…', 'Publishing…')
          : t('确认发布', 'Confirm publication')}
      </button>
    </section>
  );
}
