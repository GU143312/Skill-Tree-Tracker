import { useText } from '../../lib/i18n';
import { duplicateChoices } from '../assessment/validation';
import QuestionFields from '../assessment/QuestionFields';
import { blankQuiz, changedQuiz, changeUnit, moveUnits } from './plan';
import type { CourseDocument, Quiz, Unit } from './types';

type Props = {
  doc: CourseDocument;
  unit: Unit;
  supportsProject: boolean;
  live?: Unit;
  quiz: boolean;
  setQuiz: (value: boolean) => void;
  edit: (next: CourseDocument, field?: string) => void;
  copy: () => void;
  remove: () => void;
  needsPolicy: boolean;
};
export function WeekOptions({ weeks }: { weeks: number }) {
  const t = useText();
  return (
    <>
      <option value="">{t('未排周', 'Unscheduled')}</option>
      {Array.from({ length: weeks }, (_, i) => (
        <option value={i + 1} key={i}>
          {t('第 ' + (i + 1) + ' 周', 'Week ' + (i + 1))}
        </option>
      ))}
    </>
  );
}
export default function UnitEditor({
  doc,
  unit: u,
  supportsProject,
  live,
  quiz,
  setQuiz,
  edit,
  copy,
  remove,
  needsPolicy,
}: Props) {
  const t = useText();
  function patch(values: Partial<Unit>, field?: string) {
    edit(
      changeUnit(doc, u.key, values),
      field ? u.key + '-' + field : undefined,
    );
  }
  function revise(i: number, values: Partial<Quiz>, field: string) {
    patch(
      {
        questions: u.questions.map((q, k) =>
          i === k ? { ...q, ...values, reviewed: values.reviewed ?? false } : q,
        ),
      },
      'q' + i + field,
    );
  }
  const field = (
    k:
      | 'description'
      | 'objective'
      | 'input'
      | 'example'
      | 'output'
      | 'task'
      | 'misconception',
    label: string,
    rows = 3,
  ) => (
    <label>
      {label}
      <textarea
        rows={rows}
        className={k === 'example' ? 'code-field' : ''}
        maxLength={k === 'example' ? 12000 : 5000}
        value={u[k]}
        onChange={(e) => patch({ [k]: e.target.value }, k)}
      />
    </label>
  );
  const policy = changedQuiz(live, u) || needsPolicy;
  const available = [
    'orders.csv',
    'valid-orders.csv',
    'guide.md',
    'report.md',
    'library.sql',
  ];
  const missing = u.requires.filter(
    (k) => !doc.lessons.some((l) => l.key === k),
  );
  return (
    <section
      className="panel stack unit-editor"
      aria-label={t('课节编辑器', 'Lesson editor')}
    >
      <header className="actions spread">
        <h3>{t('编辑课节', 'Edit lesson')}</h3>
        <div className="actions">
          <button onClick={copy} disabled={doc.lessons.length >= 150}>
            {t('复制课节', 'Duplicate')}
          </button>
          <button className="danger" onClick={remove}>
            {t('移除', 'Remove')}
          </button>
        </div>
      </header>
      <label>
        {t('课节名称', 'Lesson title')}
        <input
          id="unit-title"
          value={u.title}
          placeholder={t('为本节命名', 'Name this lesson')}
          maxLength={200}
          onChange={(e) => patch({ title: e.target.value }, 'title')}
        />
      </label>
      <div className="actions editor-tabs">
        <button aria-pressed={!quiz} onClick={() => setQuiz(false)}>
          {t('教学内容', 'Material')}
        </button>
        <button aria-pressed={quiz} onClick={() => setQuiz(true)}>
          {t('测验', 'Assessment')} · {u.questions.length}
        </button>
      </div>
      {policy && (
        <div className="warning stack compact">
          <label>
            {t('更换题组后的掌握策略', 'Prior mastery after this change')}
            <select
              value={u.mastery}
              onChange={(e) =>
                patch({ mastery: e.target.value as Unit['mastery'] })
              }
            >
              <option value="unset">{t('请选择', 'Choose a policy')}</option>
              <option value="keep">
                {t(
                  '保留掌握，沿用原学习时间',
                  'Carry mastery and original date',
                )}
              </option>
              <option value="retake">
                {t('要求重学，保留历史', 'Require retake and keep history')}
              </option>
            </select>
          </label>
        </div>
      )}
      {!quiz ? (
        <div className="stack">
          <div className="two-fields">
            <label>
              {t('教学周', 'Teaching week')}
              <select
                aria-label={t('教学周', 'Teaching week')}
                value={u.week ?? ''}
                onChange={(e) =>
                  edit(moveUnits(doc, [u.key], Number(e.target.value) || null))
                }
              >
                <WeekOptions weeks={doc.syllabus.weeks} />
                {u.week && u.week > doc.syllabus.weeks ? (
                  <option value={u.week}>
                    {u.week} · {t('超出范围', 'Outside course')}
                  </option>
                ) : null}
              </select>
            </label>
            <label>
              {t('分钟', 'Minutes')}
              <input
                type="number"
                min={0}
                max={600}
                value={u.minutes || ''}
                onChange={(e) =>
                  patch(
                    {
                      minutes: Math.max(
                        0,
                        Math.min(600, Math.trunc(Number(e.target.value))),
                      ),
                    },
                    'minutes',
                  )
                }
              />
            </label>
          </div>
          <details className="editor-details">
            <summary>
              {t('先修课节', 'Prerequisites')} · {u.requires.length}
            </summary>
            <div className="stack compact">
              {doc.lessons.length === 1 && (
                <small>
                  {t(
                    '添加其他课节后可设置。',
                    'Add another lesson to link it.',
                  )}
                </small>
              )}
              {missing.map((k) => (
                <button
                  key={k}
                  onClick={() =>
                    patch({ requires: u.requires.filter((r) => r !== k) })
                  }
                >
                  {t('删除失效依赖', 'Remove unavailable prerequisite')} {k}
                </button>
              ))}
              {doc.lessons
                .filter((l) => l.key !== u.key)
                .map((l) => (
                  <label key={l.key} className="row">
                    <input
                      type="checkbox"
                      checked={u.requires.includes(l.key)}
                      onChange={(e) =>
                        patch({
                          requires: e.target.checked
                            ? [...u.requires, l.key]
                            : u.requires.filter((k) => k !== l.key),
                        })
                      }
                    />
                    {l.title || l.key}
                  </label>
                ))}
            </div>
          </details>
          <label className="row">
            <input
              type="checkbox"
              checked={u.locked}
              onChange={(e) => patch({ locked: e.target.checked })}
            />
            {t('暂停本节作答', 'Pause this assessment')}
          </label>
          {field('description', t('课节简介', 'Introduction'), 2)}
          {field('objective', t('学习目标', 'Learning objective'))}
          <details className="editor-details">
            <summary>
              {t('示例与素材', 'Example & resources')} · {u.assets.length}
            </summary>
            <div className="stack">
              {field('input', t('示例输入', 'Input'))}
              {field('example', t('示范步骤或代码', 'Walkthrough or code'), 8)}
              {field('output', t('预期输出', 'Expected output'))}
              <fieldset className="stack compact">
                <legend>{t('本地素材', 'Included resources')}</legend>
                {available.map((file) => (
                  <label className="row" key={file}>
                    <input
                      checked={u.assets.includes(file)}
                      type="checkbox"
                      onChange={(e) =>
                        patch({
                          assets: e.target.checked
                            ? [...u.assets, file]
                            : u.assets.filter((a) => a !== file),
                        })
                      }
                    />
                    {file}
                  </label>
                ))}
              </fieldset>
            </div>
          </details>
          {field('task', t('动手任务', 'Hands-on task'), 4)}
          {field('misconception', t('常见误区', 'Common pitfall'), 2)}
          <fieldset className="stack compact">
            <legend>{t('作品检查点', 'Checkpoints')}</legend>
            {u.checks.map((v, i) => (
              <div className="row" key={i}>
                <input
                  value={v}
                  maxLength={500}
                  aria-label={t('检查点 ', 'Checkpoint ') + (i + 1)}
                  onChange={(e) =>
                    patch(
                      {
                        checks: u.checks.map((c, j) =>
                          j === i ? e.target.value : c,
                        ),
                      },
                      'check' + i,
                    )
                  }
                />
                <button
                  aria-label={t('移除检查点 ', 'Remove checkpoint ') + (i + 1)}
                  onClick={() =>
                    patch({ checks: u.checks.filter((_, j) => j !== i) })
                  }
                >
                  ×
                </button>
              </div>
            ))}
            <button
              disabled={u.checks.length >= 16}
              onClick={() => patch({ checks: [...u.checks, ''] })}
            >
              ＋ {t('添加检查点', 'Add checkpoint')}
            </button>
          </fieldset>
          <details className="editor-details">
            <summary>
              {t('自检量表', 'Self-assessment rubric')} ·{' '}
              {u.rubric.reduce((s, r) => s + r.points, 0)}/100
            </summary>
            <div className="stack compact">
              {u.rubric.map(({ label, points }, i) => (
                <div className="row" key={i}>
                  <input
                    aria-label={t('评分标准 ', 'Criterion ') + (i + 1)}
                    value={label}
                    maxLength={500}
                    onChange={(e) =>
                      patch(
                        {
                          rubric: u.rubric.map((r, j) =>
                            i === j ? { ...r, label: e.target.value } : r,
                          ),
                        },
                        'rubric' + i,
                      )
                    }
                  />
                  <input
                    className="rubric-points"
                    aria-label={t('分值 ', 'Points ') + (i + 1)}
                    type="number"
                    min={1}
                    max={100}
                    value={points}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) =>
                      patch(
                        {
                          rubric: u.rubric.map((r, j) =>
                            i === j
                              ? {
                                  ...r,
                                  points: Math.min(
                                    100,
                                    Math.max(
                                      1,
                                      Math.trunc(Number(e.target.value)),
                                    ),
                                  ),
                                }
                              : r,
                          ),
                        },
                        'points' + i,
                      )
                    }
                  />
                  <button
                    aria-label={t('移除标准 ', 'Remove criterion ') + (i + 1)}
                    onClick={() =>
                      patch({ rubric: u.rubric.filter((_, j) => j !== i) })
                    }
                  >
                    ×
                  </button>
                </div>
              ))}
              <button
                disabled={u.rubric.length >= 10}
                onClick={() =>
                  patch({ rubric: [...u.rubric, { label: '', points: 10 }] })
                }
              >
                ＋ {t('添加标准', 'Add criterion')}
              </button>
            </div>
          </details>
          {(supportsProject || u.project) && (
            <section className="project-invite stack compact">
              <label className="check">
                <input
                  type="checkbox"
                  checked={!!u.project}
                  onChange={(e) =>
                    patch({
                      project: e.target.checked ? 'sales-brief' : undefined,
                    })
                  }
                />
                {t('启用结课简报提交', 'Enable final brief submissions')}
              </label>
              <small>
                {t(
                  '发布后，在册学生可以提交正文和地区金额。教师按本节量表逐项复核，图表和脚本在课堂核验。关闭后已有记录仍可查阅。',
                  'Once published, enrolled learners can submit text and regional totals. Review with this rubric and inspect charts and scripts in class. Pausing keeps the records readable.',
                )}
              </small>
              {u.project && (
                <small>
                  {t(
                    '在学生预览中试填。变动任务、检查点或量表会开启新的任务版本。',
                    'Try it in Student preview. Editing the task, checkpoints or rubric creates a separate task version.',
                  )}
                </small>
              )}
            </section>
          )}
          <small>
            {t('稳定标识', 'Lesson key')} · {u.key}
          </small>
        </div>
      ) : (
        <div className="stack st-manual">
          <label>
            {t('学习方式', 'Completion method')}
            <select
              value={u.type}
              onChange={(e) => {
                const next = e.target.value as Unit['type'];
                if (
                  next === 'self' &&
                  u.questions.length &&
                  !confirm(
                    t(
                      '转为自学会从本草稿移除测验。继续吗？',
                      'Remove questions from this draft and switch to self-study?',
                    ),
                  )
                )
                  return;
                patch({
                  type: next,
                  questions: next === 'self' ? [] : [blankQuiz()],
                  mastery: 'unset',
                });
              }}
            >
              <option value="self">{t('自主完成', 'Self-study')}</option>
              <option value="quiz">{t('通过测验', 'Pass a quiz')}</option>
            </select>
          </label>
          {u.type === 'self' ? (
            <p className="muted">
              {t(
                '学生可在解锁后自行标记完成。作品自检另存。',
                'Learners mark this complete once unlocked. Their self-check is separate.',
              )}
            </p>
          ) : (
            <>
              <small>
                {t(
                  '每次修改后请重新审核。只改讲解、反馈或题序会保留答题进度。',
                  'Review after editing. Feedback and question order changes preserve attempts and progress.',
                )}
              </small>
              {u.questions.map((q, i) => {
                const valid =
                  q.prompt.trim() &&
                  q.options.every((o) => o.trim()) &&
                  q.correctOptionIndex >= 0 &&
                  !duplicateChoices(q.options).length;
                return (
                  <fieldset
                    className="stack compact quiz-editor"
                    key={q.itemKey ?? i}
                    id={'quiz-' + i}
                    tabIndex={-1}
                  >
                    <legend>
                      {t('题目', 'Question')} {i + 1} ·{' '}
                      {q.reviewed
                        ? t('已审核', 'Reviewed')
                        : t('待审核', 'Review needed')}
                    </legend>
                    {!q.itemKey && !!live?.questions.length && (
                      <div className="warning stack compact">
                        <p>
                          {t(
                            '无法把这道旧题唯一对应到当前题组。请对照当前版检查题干、选项和答案。作为新题会更换本节评分版本。',
                            'This older question has no unique match. Check the prompt, choices and answer against the live version. A new question starts a new scoring version for this lesson.',
                          )}
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            revise(
                              i,
                              { itemKey: crypto.randomUUID() },
                              'identity',
                            )
                          }
                        >
                          {t(
                            '确认为新题并重新审核',
                            'Treat as new and review again',
                          )}
                        </button>
                      </div>
                    )}
                    {u.questions.length > 1 && (
                      <div className="actions">
                        {[-1, 1].map((step) => (
                          <button
                            key={step}
                            disabled={!u.questions[i + step]}
                            aria-label={t(
                              (step < 0 ? '上移' : '下移') +
                                '第 ' +
                                (i + 1) +
                                ' 题',
                              'Move question ' +
                                (i + 1) +
                                (step < 0 ? ' up' : ' down'),
                            )}
                            onClick={() => {
                              const items = [...u.questions];
                              items.splice(i, 1);
                              items.splice(i + step, 0, q);
                              patch({ questions: items });
                              requestAnimationFrame(() =>
                                document
                                  .getElementById('quiz-' + (i + step))
                                  ?.focus(),
                              );
                            }}
                          >
                            {step < 0
                              ? t('↑ 上移', '↑ Move up')
                              : t('↓ 下移', '↓ Move down')}
                          </button>
                        ))}
                      </div>
                    )}
                    <label>
                      {t('考查目标', 'Learning target')}
                      <input
                        value={q.target}
                        maxLength={500}
                        onChange={(e) =>
                          revise(i, { target: e.target.value }, 'target')
                        }
                      />
                    </label>
                    <QuestionFields
                      i={i}
                      form={q}
                      feedback={q.feedback}
                      change={(values) =>
                        revise(i, values, Object.keys(values)[0])
                      }
                      explain={(feedback) =>
                        revise(i, { feedback }, 'feedback')
                      }
                    />
                    <div className="actions spread">
                      <label className="row">
                        <input
                          type="checkbox"
                          aria-label={t(
                            '已审核第 ' + (i + 1) + ' 题',
                            'Reviewed question ' + (i + 1),
                          )}
                          checked={q.reviewed}
                          disabled={!valid && !q.reviewed}
                          onChange={(e) =>
                            revise(
                              i,
                              { reviewed: e.target.checked },
                              'reviewed',
                            )
                          }
                        />
                        {t('已核对答案与解析', 'Reviewed answer and feedback')}
                      </label>
                      <button
                        className="danger"
                        onClick={() =>
                          patch({
                            questions: u.questions.filter(
                              (_, index) => index !== i,
                            ),
                          })
                        }
                      >
                        {t('移除此题', 'Remove question')}
                      </button>
                    </div>
                  </fieldset>
                );
              })}
              <button
                disabled={u.questions.length >= 40}
                onClick={() =>
                  patch({ questions: [...u.questions, blankQuiz()] })
                }
              >
                ＋ {t('添加题目', 'Add question')}
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
}
