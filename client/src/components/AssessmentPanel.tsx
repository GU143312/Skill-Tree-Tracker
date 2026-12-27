import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError } from '../lib/api';
import { failure, httpClient } from '../lib/http';
import { useI18n, useText } from '../lib/i18n';
import type { AuthUser } from '../types/app';
import type {
  Question,
  QuestionInput,
  Answer,
  SelectedNode,
} from '../features/assessment/types';
import { useConfirmChanges } from '../features/graph/changes';
import Practice from '../features/assessment/Practice';
import ManualEditor from '../features/assessment/ManualEditor';

function ChoiceNotes({ question: q }: { question: Question }) {
  const t = useText();
  if (!q.choiceFeedback?.some(Boolean)) return null;
  return (
    <details className="choice-notes">
      <summary>{t('逐项解析', 'Review each choice')}</summary>
      {q.choiceFeedback.map(
        (line, i) =>
          line && (
            <p key={i}>
              <b>
                {'ABCD'[i]} · {q.options[i]}
              </b>{' '}
              — {line}
            </p>
          ),
      )}
    </details>
  );
}

type Props = {
  studio?: boolean;
  // The graph replaces this object on a fresh read (focus, reconnect or another window).
  learnerSync?: object;
  apiBaseUrl: string;
  authToken: string;
  currentUser: AuthUser;
  node: SelectedNode | null;
  focusQuestion?: string;
  review?: boolean;
  onAuthError?: (message: string) => void;
  onChanged?: (shared: boolean) => Promise<void>;
  onComplete?: () => Promise<void>;
};

// Each node/edition gets a distinct request lifecycle. Stale async callbacks
// cannot replace the questions in a newly selected lesson.
export default function AssessmentPanel(props: Props) {
  if (!props.node) return null;
  return (
    <Questions
      key={props.node.id + ':' + props.node.quizVersion}
      {...props}
      node={props.node}
    />
  );
}

function Questions({
  studio,
  learnerSync,
  apiBaseUrl,
  authToken,
  currentUser,
  node,
  focusQuestion,
  review,
  onChanged,
  onComplete,
  onAuthError,
}: Props & { node: SelectedNode }) {
  const http = useMemo(
    () => httpClient(apiBaseUrl, authToken, onAuthError),
    [apiBaseUrl, authToken, onAuthError],
  );
  const path = '/nodes/' + node.id + '/assessments';
  const teacher = currentUser.role === 'teacher';
  const t = useText();
  const { language } = useI18n();
  const [questions, setQuestions] = useState<Question[]>([]);
  const [history, setHistory] = useState<Question[] | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<Record<string, number>>({});
  const [feedback, setFeedback] = useState<Record<string, boolean>>({});
  const [completed, setCompleted] = useState(false);
  const confirmChanges = useConfirmChanges();
  const [editing, setEditing] = useState<{
    id: string;
    updatedAt?: string;
    values: QuestionInput;
  }>();
  const [manual, setManual] = useState(false);
  const [count, setCount] = useState(3);
  const [fallback, setFallback] = useState(1);
  const [keep, setKeep] = useState(false);
  const request = useRef(0);
  const submissions = useRef(new Map<string, { choice: number; id: string }>());
  const retry = useRef<{ payload: string; id: string } | null>(null);
  const active = questions.filter((q) => !q.pending && q.status === 'approved');
  if (focusQuestion)
    active.sort(
      (a, b) => Number(b.id === focusQuestion) - Number(a.id === focusQuestion),
    );
  const focusRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (ready && focusQuestion && !review)
      focusRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [ready, focusQuestion, review]);
  const pending = questions.filter((q) => q.pending || q.status === 'draft');
  const mastered = !teacher && (completed || node.status === 'mastered');
  const practiceItems = active.filter(
    (q) => !q.needsReview && (mastered || q.passed),
  );
  const locked = !teacher && node.status === 'locked';
  const load = useCallback(
    async (signal?: AbortSignal) => {
      const seq = ++request.current;
      try {
        const result = await http<Question[]>(path, 'GET', undefined, signal);
        if (!signal?.aborted && request.current === seq) {
          setQuestions(result);
          setSelected((prev) =>
            Object.fromEntries(
              Object.entries(prev).filter(([id]) =>
                result.some((q) => q.id === id && !q.passed),
              ),
            ),
          );
          setFeedback((prev) =>
            Object.fromEntries(
              Object.entries(prev).filter(([id, ok]) =>
                result.some((q) => q.id === id && (!q.passed || ok)),
              ),
            ),
          );
          setEditing((previous) =>
            previous &&
            result.some(
              (q) => q.id === previous.id && q.status === 'draft' && q.pending,
            )
              ? previous
              : undefined,
          );
          setReady(true);
          setError('');
        }
      } catch (e) {
        if (!signal?.aborted && request.current === seq) setError(failure(e));
      }
    },
    [http, path],
  );
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [
    load,
    learnerSync,
    node.pendingVersion,
    node.questionCount,
    node.reviewedCount,
  ]);
  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await work();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        retry.current = null;
        await load();
      }
      setError(failure(e));
    } finally {
      setBusy(false);
    }
  };
  function keyed(data: object) {
    const payload = JSON.stringify(data);
    if (!retry.current || retry.current.payload !== payload)
      retry.current = { payload, id: crypto.randomUUID() };
    return { ...data, requestId: retry.current.id };
  }
  async function afterWrite(shared: boolean) {
    retry.current = null;
    setHistory(null);
    await onChanged?.(shared);
  }
  function generate() {
    void run(async () => {
      const result = await http<{
        questions: Question[];
        generationMode: string;
        requestedCount?: number;
        batchState?: 'pending' | 'published';
      }>(
        path + (active.length ? '/regenerate' : '/generate'),
        'POST',
        keyed({
          nodeTitle: node.label,
          nodeDescription: node.description || undefined,
          difficulty: 'medium',
          count,
          fallbackCount: fallback,
          language: language === 'en' ? 'en' : 'zh',
          keepMastery: keep,
          expectedVersion: node.quizVersion,
        }),
      );
      ++request.current;
      const actual = result.questions.length;
      const requested = result.requestedCount ?? count;
      if (result.batchState === 'published') {
        await load();
        setMessage(
          t('这批题已发布。', 'This batch has already been published.'),
        );
      } else {
        setQuestions([...result.questions, ...active]);
        setMessage(
          result.generationMode === 'ai'
            ? t(
                `已生成 ${actual} 道题，请逐题审核。`,
                `Generated ${actual} items. Review each one.`,
              )
            : t(
                `计划 ${requested} 道，本地模板提供 ${actual} 道不同的示例题（备用设置 ${fallback} 道）。请逐题审核。`,
                `Requested ${requested}. Local templates supplied ${actual} distinct examples (fallback setting ${fallback}). Review each one.`,
              ),
        );
      }
      await afterWrite(true);
    });
  }
  function edit(q: Question) {
    const {
      prompt,
      options,
      difficulty,
      correctOptionIndex,
      hint,
      explanation,
    } = q;
    if (correctOptionIndex === undefined) return;
    setEditing({
      id: q.id,
      updatedAt: q.updatedAt,
      values: {
        prompt,
        options,
        difficulty,
        correctOptionIndex,
        hint,
        explanation,
      },
    });
  }
  function revise(values: QuestionInput) {
    if (!editing) return;
    void run(async () => {
      const updated = await http<Question>(path + '/' + editing.id, 'PATCH', {
        ...values,
        expectedUpdatedAt: editing.updatedAt,
      });
      ++request.current;
      setEditing(undefined);
      setQuestions((list) =>
        list.map((q) => (q.id === updated.id ? updated : q)),
      );
      setMessage(
        t(
          '草稿修改已保存，请核对后审批。',
          'Draft saved. Review before approving.',
        ),
      );
      await afterWrite(true);
    });
  }
  function approve(q: Question) {
    void run(async () => {
      const updated = await http<Question>(
        path + '/' + q.id + '/approve',
        'POST',
        { expectedUpdatedAt: q.updatedAt },
      );
      ++request.current;
      if (updated.pending)
        setQuestions((list) => list.map((x) => (x.id === q.id ? updated : x)));
      else
        setQuestions(
          pending.map((x) => ({
            ...x,
            ...(x.id === updated.id ? updated : {}),
            pending: false,
          })),
        );
      setMessage(
        updated.pending
          ? t(
              '已审核，待整组通过后发布。',
              'Approved. Publish after the remaining reviews.',
            )
          : t('题目已审批，可正常作答。', 'Published and ready to answer.'),
      );
      await afterWrite(true);
    });
  }
  function discard() {
    const version = node.pendingVersion ?? pending[0]?.version;
    if (
      version === undefined ||
      !window.confirm(
        t(
          '放弃这批草稿？当前题目和成绩保持不变。',
          'Discard this draft? Published material and grades stay intact.',
        ),
      )
    )
      return;
    void run(async () => {
      await http(path + '/draft/' + version, 'DELETE');
      ++request.current;
      setQuestions(active);
      await afterWrite(true);
    });
  }
  function save(forms: QuestionInput[], replace: boolean) {
    void run(async () => {
      const batch = await http<Question[]>(
        path + '/manual/batch',
        'POST',
        keyed({
          questions: forms,
          replace,
          keepMastery: keep,
          expectedVersion: node.quizVersion,
        }),
      );
      ++request.current;
      setQuestions(replace ? batch : [...active, ...batch]);
      setManual(false);
      setMessage(t('已发布手动题目。', 'Questions published.'));
      await afterWrite(true);
      if (onChanged) await load();
    });
  }
  function answer(q: Question) {
    const choice = selected[q.id];
    if (choice === undefined) {
      setError(t('请先选择答案。', 'Select an answer.'));
      return;
    }
    void run(async () => {
      // A lost receipt is ambiguous. Keep the same ID until an acknowledgement
      // or a deliberate change of choice, independently for each question.
      const prior = submissions.current.get(q.id);
      if (!teacher && prior?.choice !== choice)
        submissions.current.set(q.id, { choice, id: crypto.randomUUID() });
      const result = await http<Answer>(path + '/answer', 'POST', {
        questionId: q.id,
        selectedOptionIndex: choice,
        requestId: submissions.current.get(q.id)?.id,
      }).catch(async (e: unknown) => {
        if (e instanceof ApiError && e.status >= 400 && e.status < 500) {
          submissions.current.delete(q.id);
          if (e.status === 400) await load();
        }
        throw e;
      });
      submissions.current.delete(q.id);
      ++request.current; // Disregard reads that started before this answer was saved.
      setFeedback((v) => ({ ...v, [q.id]: result.isCorrect }));
      if (!teacher && !result.isCorrect)
        setQuestions((list) =>
          list.map((x) =>
            x.id === q.id ? { ...x, retry: true, hint: result.hint } : x,
          ),
        );
      if (!teacher && result.isCorrect) {
        setQuestions((list) =>
          list.map((x) =>
            x.id === q.id
              ? {
                  ...x,
                  passed: true,
                  explanation: result.explanation,
                  choiceFeedback: result.choiceFeedback,
                }
              : x,
          ),
        );
        if (result.nodeStatus === 'mastered') {
          setCompleted(true);
          setMessage(
            t('回答正确，已掌握本节内容。', 'Correct. Lesson mastered.'),
          );
        }
      }
      if (!teacher) await onChanged?.(false);
    });
  }
  function card(q: Question, i: number, draft: boolean) {
    const done = !teacher && q.passed;
    if (draft && editing?.id === q.id)
      return (
        <ManualEditor
          key={q.id}
          hasActive={false}
          draft={editing.values}
          busy={busy}
          save={(items) => revise(items[0])}
          cancel={() => {
            if (confirmChanges('questions')) setEditing(undefined);
          }}
        />
      );
    const retry = !teacher && !done && q.retry;
    return (
      <article
        className={
          'question stack' + (focusQuestion === q.id ? ' focus-question' : '')
        }
        key={q.id}
        ref={focusQuestion === q.id ? focusRef : undefined}
      >
        <div className="row spread">
          <strong>
            {i + 1}. {q.prompt}
          </strong>
          {done && (
            <span className="badge positive">{t('已通过', 'Passed')}</span>
          )}
        </div>
        {q.target && (
          <small>
            {t('考查目标', 'Learning target')} · {q.target}
          </small>
        )}
        {q.needsReview && (
          <p className="warning">
            {teacher
              ? t(
                  '此题的选项需要复核。请修订草稿或替换题组。',
                  'Please review the options. Edit the draft or replace this set.',
                )
              : t(
                  '此题正在等待教师复核。',
                  'This question needs teacher review.',
                )}
          </p>
        )}
        {retry && feedback[q.id] === undefined && (
          <p className="warning">
            {t('上次未答对，再试一次。', 'Try this question again. ')}
            {q.hint}
          </p>
        )}
        {q.options.map((option, index) => (
          <label
            className={'choice' + (selected[q.id] === index ? ' selected' : '')}
            key={index}
          >
            <input
              type="radio"
              disabled={draft || busy || done || q.needsReview}
              name={q.id}
              checked={selected[q.id] === index}
              onChange={() => {
                submissions.current.delete(q.id);
                setSelected((v) => ({ ...v, [q.id]: index }));
              }}
            />
            <span style={{ whiteSpace: 'pre-wrap' }}>{option}</span>
            {teacher && q.correctOptionIndex === index && (
              <strong aria-label={t('正确答案', 'Answer key')}>✓</strong>
            )}
          </label>
        ))}
        {draft && q.status === 'draft' && (
          <div className="actions">
            <button disabled={busy || !!editing} onClick={() => edit(q)}>
              {t('修改草稿', 'Edit draft')}
            </button>
            <button
              disabled={busy || !!editing || q.needsReview}
              className="primary"
              onClick={() => approve(q)}
            >
              {t('审批通过', 'Approve')}
            </button>
          </div>
        )}
        {draft && q.status === 'approved' && (
          <small>
            {t(
              '已审核，等待其它题目。',
              'Reviewed. Waiting for the rest of the set.',
            )}
          </small>
        )}
        {!draft && !done && (
          <button
            className={teacher ? '' : 'primary'}
            disabled={busy || q.status !== 'approved' || q.needsReview}
            onClick={() => answer(q)}
          >
            {teacher
              ? t('试答（不计分）', 'Preview answer')
              : t('提交答案', 'Submit answer')}
          </button>
        )}
        {teacher && q.hint && (
          <small>
            {t('提示', 'Hint')} · {q.hint}
          </small>
        )}
        {(done || teacher) && q.explanation && (
          <p className="muted">
            {t('解析', 'Explanation')} · {q.explanation}
          </p>
        )}
        {(done || teacher) && <ChoiceNotes question={q} />}
        {feedback[q.id] !== undefined && (
          <p role="status" className={feedback[q.id] ? 'ok' : 'warning'}>
            {feedback[q.id]
              ? t('回答正确', 'Correct')
              : q.hint ||
                t(
                  '再试一次。先回顾知识点说明和先修内容。',
                  'Try again after reviewing the lesson and its prerequisites.',
                )}
          </p>
        )}
      </article>
    );
  }
  return (
    <section className="st-quiz stack">
      <div className="row spread">
        <h3>
          {teacher
            ? t('测评管理', 'Assessments')
            : t('知识测验', 'Knowledge check')}
        </h3>
        {node.quizVersion && <span className="muted">v{node.quizVersion}</span>}
      </div>
      {error && (
        <div role="alert" className="alert">
          {error}{' '}
          <button onClick={() => void load()}>{t('刷新', 'Refresh')}</button>
        </div>
      )}
      {message && !mastered && (
        <p role="status" className="ok">
          {message}
        </p>
      )}
      {teacher && (
        <>
          {studio ? (
            <small>
              {t(
                '在课程设计中修订题组。',
                'Revise questions in Course design.',
              )}
            </small>
          ) : pending.length > 0 ? (
            <div className="draft-box stack">
              <div className="row spread">
                <b>
                  {t('待发布题组', 'Pending edition')} · v{pending[0]?.version}
                </b>
                <button disabled={busy || !!editing} onClick={discard}>
                  {t('放弃草稿', 'Discard draft')}
                </button>
              </div>
              <small>
                {t(
                  '全部通过后自动切换。',
                  'Publishes after the last approval. ',
                )}
                {node.keepMastery
                  ? t('保留已掌握成绩。', 'Keep mastery.')
                  : t(
                      '学生需要重答，保留历史。',
                      'Require a retake. History is kept.',
                    )}
              </small>
              {pending.map((q, i) => card(q, i, true))}
            </div>
          ) : (
            <>
              <label className="check">
                <input
                  type="checkbox"
                  checked={keep}
                  onChange={(e) => setKeep(e.target.checked)}
                />
                {t('发布后保留已掌握成绩', 'Carry mastery to the next edition')}
              </label>
              <small>
                {t(
                  '不勾选时，新版本需要重答。历史作答始终保留。',
                  'Otherwise a new edition requires a retake. Previous attempts remain in history.',
                )}
              </small>
              <label className="check">
                <input
                  type="checkbox"
                  checked={manual}
                  disabled={busy}
                  onChange={(e) => {
                    if (e.target.checked || confirmChanges('questions'))
                      setManual(e.target.checked);
                  }}
                />
                {t('老师手动编辑题目', 'Write questions manually')}
              </label>
              {manual ? (
                <ManualEditor
                  busy={busy}
                  hasActive={active.length > 0}
                  save={save}
                />
              ) : (
                <>
                  <div className="row">
                    <label>
                      {t('生成题数', 'Questions')}
                      <input
                        type="number"
                        min={1}
                        max={10}
                        aria-label={t('AI生成题目数量', 'Question count')}
                        value={count}
                        onChange={(e) => setCount(Number(e.target.value))}
                      />
                    </label>
                    <label>
                      {t('离线备用题数', 'Local fallback')}
                      <input
                        type="number"
                        min={1}
                        max={10}
                        aria-label={t('AI失败备用题数量', 'Fallback count')}
                        value={fallback}
                        onChange={(e) => setFallback(Number(e.target.value))}
                      />
                    </label>
                  </div>
                  <button
                    className="primary"
                    disabled={
                      !ready ||
                      busy ||
                      count < 1 ||
                      count > 10 ||
                      fallback < 1 ||
                      fallback > 10
                    }
                    onClick={generate}
                  >
                    {active.length
                      ? t('生成新版草稿', 'Draft a replacement')
                      : t('生成题目', 'Generate questions')}
                  </button>
                </>
              )}
            </>
          )}
          <button
            disabled={busy}
            onClick={() => {
              if (history) setHistory(null);
              else
                void run(async () =>
                  setHistory(await http<Question[]>(path + '/history')),
                );
            }}
          >
            {history
              ? t('收起历史', 'Hide history')
              : t('查看题组历史', 'Question history')}
          </button>
          {history && (
            <div className="stack muted">
              {history.length === 0
                ? t('尚无题目', 'No questions yet')
                : history.map((q) => (
                    <p key={q.id}>
                      v{q.version} ·{' '}
                      {q.active
                        ? t('当前', 'Live')
                        : q.pending
                          ? t('草稿', 'Draft')
                          : t('历史', 'Past')}{' '}
                      · {q.prompt} · {q.attempts} {t('次作答', 'attempts')}
                    </p>
                  ))}
            </div>
          )}
          {active.length > 0 && (
            <h4>{t('已发布题目', 'Published questions')}</h4>
          )}
        </>
      )}
      {locked ? (
        <p className="muted">
          {t(
            '该节点尚未解锁。请先完成前置节点后再作答。',
            'Complete all prerequisites before answering.',
          )}
        </p>
      ) : mastered ? (
        <>
          <p className="ok" role="status">
            {t('该节点已掌握，无需重复作答。', 'Mastered. No retake needed.')}
          </p>
          {active
            .filter(
              (q) => (q.explanation || q.choiceFeedback?.length) && q.passed,
            )
            .map((q) => (
              <div key={q.id} className="muted">
                <b>{q.prompt}</b>
                <p>{q.explanation}</p>
                <ChoiceNotes question={q} />
              </div>
            ))}
        </>
      ) : (
        active.map((q, i) => card(q, i, false))
      )}
      {!teacher && !locked && !!practiceItems.length && (
        <Practice
          http={http}
          path={path}
          items={practiceItems}
          initial={review ? focusQuestion : undefined}
        />
      )}
      {!locked &&
        !mastered &&
        ready &&
        !active.length &&
        !teacher &&
        onComplete &&
        node.questionCount === 0 && (
          <button
            className="primary"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await onComplete();
                setCompleted(true);
              })
            }
          >
            {t('标记为已学完', 'Mark complete')}
          </button>
        )}
    </section>
  );
}
