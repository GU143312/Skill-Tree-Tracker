import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../../lib/api';
import { failure, type Http } from '../../lib/http';
import { useText } from '../../lib/i18n';
import {
  money,
  checkBrief,
  emptyBrief,
  matches,
  shortKey,
  useRequestKey,
  when,
} from './brief';
import BriefFields from './BriefFields';
import ProjectDialog from './ProjectDialog';
import {
  BriefView,
  Feedback,
  RecordCard,
  Requirements,
  Status,
} from './Records';
import type { Brief, Draft, Mine, Receipt, Target } from './types';

type Props = { courseId: string; http: Http; close: () => void };
type Edit = Target & { revision: number; content: Brief };
const blank = emptyBrief();

export function HistoryButton({
  courseId,
  http,
  open,
}: Omit<Props, 'close'> & { open: () => void }) {
  const t = useText();
  const [hasWork, show] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    void http<Mine>(
      '/courses/' + courseId + '/project/mine',
      'GET',
      undefined,
      c.signal,
    )
      .then((data) => {
        if (!c.signal.aborted)
          show(!!(data.drafts.length || data.versions.length));
      })
      .catch(() => {
        if (!c.signal.aborted) show(true);
      });
    return () => c.abort();
  }, [http, courseId]);
  return hasWork ? (
    <button onClick={open}>{t('作品记录', 'Project history')}</button>
  ) : null;
}

export default function LearnerProject({ http, courseId, close }: Props) {
  const t = useText(),
    path = '/courses/' + courseId + '/project';
  const [mine, setMine] = useState<Mine>();
  const [edit, setEdit] = useState<Edit>();
  const [preview, setPreview] = useState<Draft>();
  const [receipt, confirm] = useState<Receipt>();
  const [error, setError] = useState('');
  const [message, notify] = useState('');
  const [busy, setBusy] = useState(false);
  const working = useRef(false);
  const keyed = useRequestKey();
  const load = useCallback(
    async (signal?: AbortSignal) => {
      const data = await http<Mine>(path + '/mine', 'GET', undefined, signal);
      if (!signal?.aborted) setMine(data);
      return data;
    },
    [http, path],
  );
  useEffect(() => {
    const c = new AbortController();
    void load(c.signal).catch((e: unknown) => {
      if (!c.signal.aborted) setError(failure(e));
    });
    return () => c.abort();
  }, [load]);

  const task = mine?.task ?? null;
  const draft = mine?.drafts.find((v) => matches(task, v));
  const older = mine?.drafts.filter((v) => !matches(task, v)) ?? [];
  const last = mine?.versions.find((v) => matches(task, v));
  const conflict =
    !!edit &&
    (!matches(task, edit) || edit.revision !== (draft?.revision ?? 0));
  const approved = last?.review?.outcome === 'approved';
  const canEdit = task?.enabled && !mine?.locked && !approved;
  const pending = !!last && !last.review;
  const current = edit?.content ?? draft?.content ?? blank;
  const next = (last?.version ?? 0) + 1;
  const revision = draft?.revision ?? 0;

  function change(data: Brief) {
    if (!task) return;
    setEdit({
      nodeId: task.nodeId,
      taskKey: task.taskKey,
      revision,
      content: data,
    });
    notify('');
    confirm(undefined);
    setError('');
  }
  async function run(action: () => Promise<void>) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError('');
    notify('');
    try {
      await action();
    } catch (e) {
      setError(failure(e));
      if (e instanceof ApiError && [403, 409].includes(e.status)) {
        setPreview(undefined);
        try {
          await load();
        } catch {
          /* Keep the local copy and the original error. */
        }
      }
    } finally {
      setBusy(false);
      working.current = false;
    }
  }
  function refresh() {
    void run(async () => {
      setPreview(undefined);
      await load();
    });
  }
  function save(forSubmission = false) {
    if (!task || conflict || !canEdit) return;
    void run(async () => {
      if (forSubmission) {
        const issue = checkBrief(current, t);
        if (issue) throw new Error(issue);
      }
      const saved =
        edit || !draft
          ? await http<Draft>(path + '/draft', 'PATCH', {
              nodeId: task.nodeId,
              taskKey: task.taskKey,
              revision,
              content: current,
            })
          : draft;
      setMine(
        (old) =>
          old && {
            ...old,
            drafts: [saved, ...old.drafts.filter((d) => !matches(saved, d))],
          },
      );
      setEdit(undefined);
      if (forSubmission) setPreview(saved);
      else
        notify(
          t(
            '已保存私人草稿。教师只能看到你正式提交的版本。',
            'Private draft saved. Only submitted versions reach the instructor.',
          ),
        );
    });
  }
  function submit() {
    if (!preview || !canEdit || pending) return;
    void run(async () => {
      const { nodeId, taskKey, revision } = preview;
      const received = await http<Receipt>(
        path + '/submissions',
        'POST',
        keyed({ nodeId, taskKey, revision, previousVersion: next - 1 }),
      );
      confirm(received);
      setPreview(undefined);
      await load();
    });
  }

  const stale = !!edit && (conflict || !canEdit);
  const taskInfo = task && <Requirements spec={task.spec} t={t} />;
  return (
    <ProjectDialog
      title={
        preview
          ? t('确认提交', 'Confirm submission')
          : t('我的结课作品', 'My final project')
      }
      close={close}
      busy={busy}
      dirty={!!edit}
      view={
        error
          ? 'error'
          : preview
            ? 'confirm'
            : receipt
              ? 'receipt'
              : message
                ? 'saved'
                : 'draft'
      }
    >
      {error && (
        <div role="alert" className="alert">
          {error}{' '}
          <button disabled={busy} onClick={refresh}>
            {t('读取最新版本', 'Refresh versions')}
          </button>
        </div>
      )}
      {message && (
        <p role="status" className="brief-success">
          {message}
        </p>
      )}
      {receipt && (
        <div role="status" className="brief-success" data-receipt={receipt.id}>
          <b>
            {t('已提交', 'Submitted')} · v{receipt.version}
          </b>
          <small>
            {t('回执', 'Receipt')} {receipt.id} · {when(receipt.submittedAt)}
          </small>
        </div>
      )}
      {!mine && !error && (
        <p role="status">{t('正在读取作品…', 'Loading project…')}</p>
      )}
      {mine && task && (
        <header className="brief-head stack compact">
          <div className="actions spread">
            <h3>{task.spec.title}</h3>
            {last && <Status status={last.review?.outcome ?? 'pending'} />}
          </div>
          <small>
            {t('任务', 'Task')} {shortKey(task.taskKey)} ·{' '}
            {t(
              '测验、自评和教师评分分开记录。',
              'Quiz, self-check and instructor scores are separate.',
            )}
          </small>
          {taskInfo}
        </header>
      )}
      {preview ? (
        <section className="stack">
          <h3>
            {t('提交预览', 'Submission preview')} · v{next}
          </h3>
          <BriefView data={preview.content} />
          <p className="warning">
            {t(
              '教师将看到本次版本的正文与金额，提交后不能覆盖。图表和脚本请在课堂展示。',
              'The instructor will receive this fixed copy with your figures. Show charts and scripts in class.',
            )}
          </p>
          <div className="actions">
            <button disabled={busy} onClick={() => setPreview(undefined)}>
              {t('继续编辑', 'Keep editing')}
            </button>
            <button className="primary" disabled={busy} onClick={submit}>
              {t('确认提交', 'Confirm submission')} · v{next}
            </button>
          </div>
        </section>
      ) : (
        mine && (
          <>
            <div className="actions spread">
              <b>
                {last
                  ? t('最近提交', 'Last submission') + ' · v' + last.version
                  : t('本任务尚未提交', 'No submission for this task')}
              </b>
              <button disabled={busy} onClick={refresh}>
                {t('刷新反馈', 'Refresh feedback')}
              </button>
            </div>
            {last && <Feedback entry={last} />}
            {(!task?.enabled || mine.locked) && (
              <p className="warning">
                {task?.enabled
                  ? t(
                      '本节尚未解锁，可先查看以往作品。',
                      'This lesson is locked. You can still read your earlier work.',
                    )
                  : t(
                      '提交已关闭，已有记录可查阅。',
                      'Submissions are paused. Previous work remains available.',
                    )}
              </p>
            )}
            {older.length > 0 && (
              <p className="warning">
                {t(
                  '任务或量表已变化。原稿保留在下方，不会自动用于新任务。',
                  'Task or rubric changed. Previous drafts are kept below and are never applied automatically.',
                )}
              </p>
            )}
            {stale && edit && (
              <section className="stack compact brief-conflict" role="alert">
                <b>
                  {t('尚未同步的输入', 'Unsaved input')} ·{' '}
                  {shortKey(edit.taskKey)}
                </b>
                <BriefView data={edit.content} />
                {draft && (
                  <details>
                    <summary>
                      {t('查看最新私人草稿', 'Inspect latest private draft')}
                    </summary>
                    <BriefView data={draft.content} />
                  </details>
                )}
                <div className="actions">
                  <button
                    disabled={busy}
                    onClick={() => {
                      if (
                        window.confirm(
                          t('放弃未同步的内容？', 'Discard unsaved text?'),
                        )
                      )
                        setEdit(undefined);
                    }}
                  >
                    {t('放弃本地输入', 'Discard local input')}
                  </button>
                  {canEdit && (
                    <button
                      disabled={busy}
                      onClick={() => change(edit.content)}
                    >
                      {t(
                        '将本地内容放入当前编辑框',
                        'Use this copy in the current editor',
                      )}
                    </button>
                  )}
                </div>
              </section>
            )}
            {canEdit && !stale && (
              <section className="stack">
                <h3>
                  {t('私人草稿', 'Private draft')}{' '}
                  {draft && (
                    <small>
                      {t('上次保存', 'Last saved')} · {when(draft.updatedAt)}
                    </small>
                  )}
                </h3>
                <small>
                  {t(
                    '只提交简报正文与关键数字。课堂核验图表、脚本和原始数据。',
                    'Submit the narrative and numbers here. Bring the chart, script and data to class.',
                  )}
                </small>
                {pending && (
                  <p className="warning">
                    {t(
                      '教师正在复核。现在改草稿不会改变已交作品，收到退回建议后可重交。',
                      'Under review. Draft edits do not change your submission. You can resubmit after a revision request.',
                    )}
                  </p>
                )}
                <BriefFields
                  t={t}
                  value={current}
                  onChange={change}
                  disabled={busy}
                />
                <div className="actions spread">
                  <button disabled={busy || !edit} onClick={() => save()}>
                    {t('保存私人草稿', 'Save private draft')}
                  </button>
                  {!pending && (
                    <button
                      className="primary"
                      disabled={busy}
                      onClick={() => save(true)}
                    >
                      {t('预览提交', 'Preview submission')} · v{next}
                    </button>
                  )}
                </div>
              </section>
            )}
            {!canEdit && draft && (
              <details className="brief-spec">
                <summary>{t('查看私人草稿', 'Read private draft')}</summary>
                <BriefView data={draft.content} />
              </details>
            )}
            {older.map((v) => (
              <details key={v.nodeId + v.taskKey} className="brief-spec">
                <summary>
                  {t('历史私人草稿', 'Previous private draft')} ·{' '}
                  {shortKey(v.taskKey)} · {when(v.updatedAt)}
                </summary>
                <Requirements spec={v.spec} t={t} />
                <BriefView data={v.content} />
                {canEdit && (
                  <button
                    disabled={busy || !!edit}
                    onClick={() => change(v.content)}
                  >
                    {t('复制到当前编辑框', 'Copy to current editor')}
                  </button>
                )}
              </details>
            ))}
            {!!mine.versions.length && (
              <section className="stack brief-history">
                <h3>
                  {t('提交与反馈记录', 'Submissions and feedback')} ·{' '}
                  {mine.versions.length}
                </h3>
                {mine.versions.map((v) => (
                  <details key={v.id}>
                    <summary>
                      {matches(task, v)
                        ? t('本任务', 'This task')
                        : t('历史任务', 'Earlier task')}{' '}
                      · v{v.version} · {money(v.totalCents)} ·{' '}
                      {when(v.submittedAt)}
                    </summary>
                    <RecordCard entry={v} />
                  </details>
                ))}
              </section>
            )}
          </>
        )
      )}
    </ProjectDialog>
  );
}
