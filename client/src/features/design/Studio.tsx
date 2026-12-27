import { useState, useEffect, useRef } from 'react';
import { useText } from '../../lib/i18n';
import type { Http } from '../../lib/http';
import { blankUnit, copyUnit, removeUnit, moveUnits, same } from './plan';
import { useDesign } from './useDesign';
import Review from './Review';
import { exportDraft, maxDraftBytes } from './draftSize';
import UnitEditor from './UnitEditor';
import Schedule from './Schedule';
import Preview from './Preview';
import Syllabus from './Syllabus';
import Compare from './Compare';
import './studio.css';

type Props = {
  http: Http;
  courseId: string;
  title: string;
  userId: string;
  focusKey?: string;
  focusItem?: import('./types').ItemTarget;
  onExit: () => void;
  sourceKey?: string | null;
};
type View = 'editor' | 'review' | 'preview' | 'syllabus';
export default function Studio({
  http,
  courseId,
  title,
  userId,
  focusKey,
  focusItem,
  onExit,
  sourceKey,
}: Props) {
  const t = useText();
  const model = useDesign(http, courseId, userId, onExit);
  const { server: d, doc, busy, edit, conflict, dirty, error } = model;
  const [key, setKey] = useState(focusKey),
    [view, show] = useState<View>('editor');
  const [panel, setPanel] = useState<'plan' | 'unit'>(
    focusKey ? 'unit' : 'plan',
  );
  const [quiz, setQuiz] = useState(!!focusItem);
  const located = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const lesson = doc?.lessons.find((l) => l.key === key) ?? doc?.lessons[0];
  useEffect(() => {
    if (!lesson || located.current || !focusItem || focusKey !== lesson.key)
      return;
    const index = lesson.questions.findIndex(
      (q) =>
        q.itemKey === focusItem.itemKey &&
        focusItem.version === d?.quizVersions[lesson.key],
    );
    if (index < 0) return;
    const target = document.getElementById('quiz-' + index);
    if (target) {
      target.focus();
      target.scrollIntoView({ block: 'center' });
      located.current = true;
    }
  }, [lesson, focusKey, focusItem, d?.quizVersions]);
  const unmatched =
    doc?.lessons.flatMap((l) => {
      if (
        !d?.live.lessons.some(
          (old) => old.key === l.key && old.questions.length,
        )
      )
        return [];
      return l.questions.flatMap((q, i) =>
        q.itemKey ? [] : [{ key: l.key, index: i }],
      );
    }) ?? [];
  const errors = d?.issues.filter((i) => i.level === 'error') ?? [];
  const tooLarge = !!model.size?.tooLarge;
  const saveText = tooLarge
    ? t('草稿超限，未保存', 'Too large to save')
    : busy
      ? t('处理中…', 'Working…')
      : conflict
        ? t('需要核对', 'Compare changes')
        : error
          ? t('操作失败', 'Action failed')
          : dirty
            ? t('等待保存', 'Unsaved')
            : d?.draftId
              ? t('草稿已保存', 'Draft saved')
              : t('当前版本', 'Current edition');
  function open(view: View) {
    show(view);
    window.scrollTo({ top: 0 });
  }
  function focusUnit(
    k?: string,
    question?: number,
    askQuiz = false,
    focusTitle = false,
  ) {
    if (!k) {
      open('syllabus');
      return;
    }
    setKey(k);
    setQuiz(question !== undefined || askQuiz);
    setPanel('unit');
    show('editor');
    requestAnimationFrame(() => {
      const el = document.getElementById(
        question !== undefined ? 'quiz-' + question : 'unit-title',
      );
      const editor = document.querySelector('.unit-editor');
      if (editor) editor.scrollTop = 0;
      if (focusTitle || question !== undefined) el?.focus();
      if (question !== undefined) el?.scrollIntoView({ block: 'center' });
      else if (window.innerWidth <= 940) window.scrollTo({ top: 0 });
    });
  }
  function add(week: number | null) {
    if (!doc || doc.lessons.length >= 150) return;
    const unit = blankUnit(week);
    edit(
      moveUnits({ ...doc, lessons: [...doc.lessons, unit] }, [unit.key], week),
    );
    focusUnit(unit.key, undefined, false, true);
  }
  function copy() {
    if (!doc || !lesson) return;
    const result = copyUnit(
      doc,
      lesson,
      lesson.title + t(' · 副本', ' · copy'),
    );
    edit(result.doc);
    focusUnit(result.duplicate.key, undefined, false, true);
  }
  function remove() {
    if (!doc || !lesson) return;
    if (
      !window.confirm(
        t(
          '从草稿移除本节及相关先修关系？可撤销，发布后才生效。',
          'Remove this lesson and its links from the draft? You can undo this before publication.',
        ),
      )
    )
      return;
    const next = removeUnit(doc, lesson.key);
    edit(next);
    setKey(next.lessons[0]?.key);
    setPanel('plan');
    setQuiz(false);
  }
  function back() {
    if ((dirty || conflict) && !busy) dialog.current?.showModal();
    else if (!busy) onExit();
  }
  useEffect(() => {
    function keydown(e: KeyboardEvent) {
      if (!e.ctrlKey && !e.metaKey) return;
      if (e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (dirty && !busy && !conflict) void model.save();
      } else if (
        view === 'editor' &&
        !['INPUT', 'TEXTAREA', 'SELECT'].includes(
          (e.target as HTMLElement)?.tagName,
        ) &&
        ['z', 'y'].includes(e.key.toLowerCase())
      ) {
        e.preventDefault();
        model.travel(e.key.toLowerCase() === 'y' || e.shiftKey);
      }
    }
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  });
  function dispatchIssue(k?: string, q?: number) {
    if (!k && d?.issues.some((i) => i.code === 'empty')) {
      open('editor');
      add(1);
      return;
    }
    const quizIssue = d?.issues.some(
      (i) => i.key === k && ['quiz', 'mastery', 'review'].includes(i.code),
    );
    focusUnit(k, q, quizIssue);
  }
  return (
    <main className="st studio stack" data-view={view}>
      <header className="studio-top actions spread">
        <button disabled={busy} onClick={back}>
          ← {t('返回', 'Back')}
        </button>
        <div className="fill">
          <small>{t('课程设计', 'Course design')}</small>
          <h2>{title}</h2>
        </div>
        {d && (
          <div className="actions">
            <div className="save-status">
              <b role="status">{saveText}</b>
              {d.updatedAt && (
                <small>
                  {new Date(d.updatedAt).toLocaleTimeString()} · r{d.revision}
                </small>
              )}
            </div>
            <button
              disabled={
                busy || tooLarge || !!conflict || (!dirty && !!d.draftId)
              }
              onClick={() => void model.save()}
              title="Ctrl + S"
            >
              {t('保存草稿', 'Save draft')}
            </button>
            {view !== 'editor' && (
              <button onClick={() => open('editor')}>
                {t('继续设计', 'Continue editing')}
              </button>
            )}
            {view !== 'preview' && (
              <button disabled={!lesson} onClick={() => open('preview')}>
                {t('学生预览', 'Preview')}
              </button>
            )}
            {view !== 'review' && (
              <button
                disabled={busy || tooLarge || !!conflict}
                className="primary"
                onClick={() => void model.refreshReview(() => open('review'))}
              >
                {t('检查并发布', 'Review & publish')}
              </button>
            )}
          </div>
        )}
      </header>
      {doc && model.size && (model.size.nearLimit || !model.persistent) && (
        <section
          className="panel stack draft-size"
          role={tooLarge ? 'alert' : 'status'}
        >
          <strong>
            {t('草稿大小', 'Draft size')} · {model.size.bytes.toLocaleString()}{' '}
            / {maxDraftBytes.toLocaleString()} {t('字节', 'bytes')} (3 MiB)
          </strong>
          {model.size.nearLimit && (
            <p>
              {tooLarge
                ? t(
                    '已暂停保存，编辑仍在本页。先导出备份，再缩短示例、撤销复制或拆分课程。',
                    'Saving paused. Your edits are still here. Export a backup, then shorten examples, undo a copy or split the course.',
                  )
                : t(
                    '已接近保存上限，复制课节前请先备份。',
                    'Close to the save limit. Back up before copying a lesson.',
                  )}
            </p>
          )}
          <div className="actions">
            <button onClick={() => exportDraft(doc)}>
              {t('导出草稿备份', 'Export draft backup')} · JSON
            </button>
            <small>
              {t(
                '含教师备忘和答案。请私下保管，可打开文件复制内容。',
                'Includes instructor notes and answers. Keep this file private. Open it to copy your work.',
              )}
            </small>
          </div>
        </section>
      )}
      {unmatched.length > 0 && (
        <div className="warning actions" role="status">
          <span>
            {t(
              '有 ' +
                unmatched.length +
                ' 道旧草稿题目无法唯一对应原题。已保留草稿内容，请在发布前核对。',
              unmatched.length +
                ' older draft question(s) could not be matched. Your work is intact. Check before publishing.',
            )}
          </span>
          <button
            onClick={() => focusUnit(unmatched[0].key, unmatched[0].index)}
          >
            {t('核对题目', 'Check question')}
          </button>
        </div>
      )}
      {model.recovered && (
        <div className="warning">
          {t(
            '已取回本标签页未同步的编辑。',
            'Recovered unsynced edits in this tab.',
          )}
        </div>
      )}
      {!model.persistent && (
        <div className="warning">
          {t(
            '浏览器暂时无法备份，请在离开前确认已保存。',
            'Browser backup is unavailable. Save before leaving.',
          )}
        </div>
      )}
      {focusItem &&
        focusKey &&
        d &&
        doc &&
        (d.quizVersions[focusKey] !== focusItem.version ||
          !doc.lessons
            .find((l) => l.key === focusKey)
            ?.questions.some((q) => q.itemKey === focusItem.itemKey)) && (
          <div className="alert" role="alert">
            {t(
              '原题或版本已变化，未自动定位。请核对草稿和当前版。',
              'The item or edition changed. Check the draft against the current edition before editing.',
            )}
          </div>
        )}
      {error && (
        <div role="alert" className="alert actions spread">
          {error}
          {!conflict && (
            <button
              disabled={busy}
              onClick={() =>
                d
                  ? dirty
                    ? void model.save()
                    : void model.refreshReview(() => open('review'))
                  : model.retry()
              }
            >
              {t('重试', 'Retry')}
            </button>
          )}
        </div>
      )}
      {conflict && doc && (
        <section className="panel stack conflict-panel" role="alert">
          <h3>{t('另一处改动需要核对', 'Compare concurrent changes')}</h3>
          <p>
            {t(
              '你的输入已保留。继续使用本地内容会替换最新草稿，正式课要等确认发布才会更新。',
              'Your edits are here. Saving your copy replaces the latest draft. Learners see changes only after publication.',
            )}
          </p>
          <Compare
            base={conflict.document}
            local={doc}
            from={t('最新草稿', 'Latest design')}
            to={t('本地输入', 'Local edits')}
          />
          {conflict.baseRevision !== conflict.liveRevision && (
            <Compare
              base={conflict.live}
              local={doc}
              from={t('最新正式版', 'Live edition')}
              to={t('本地输入', 'Local edits')}
            />
          )}
          <div className="actions">
            {conflict.baseRevision === conflict.liveRevision ? (
              <button
                disabled={busy}
                onClick={() => {
                  model.useLatest();
                  open('editor');
                }}
              >
                {t('采用最新内容', 'Use latest')}
              </button>
            ) : (
              <button
                disabled={busy}
                onClick={() => {
                  if (
                    confirm(
                      t(
                        '放弃这个过期的草稿并读取正式课程？',
                        'Discard the outdated draft and load the current course?',
                      ),
                    )
                  )
                    void model.discard(conflict);
                }}
              >
                {t('放弃过期草稿', 'Discard outdated draft')}
              </button>
            )}
            <button
              className="primary"
              disabled={busy || tooLarge}
              onClick={() => void model.save(() => open('editor'), conflict)}
            >
              {t('核对后以本地内容保存', 'Save my reviewed copy')}
            </button>
          </div>
        </section>
      )}
      {d && doc ? (
        <>
          {view === 'review' ? (
            <Review
              key={d.impact.impactToken + ':' + d.revision}
              design={d}
              busy={busy || !!conflict || dirty}
              publish={(a) => void model.publish(a)}
              go={dispatchIssue}
            />
          ) : view === 'preview' && lesson ? (
            <Preview doc={doc} unit={lesson} close={() => open('editor')} />
          ) : view === 'syllabus' ? (
            <Syllabus
              doc={doc}
              edit={edit}
              design={d}
              http={http}
              sourceKey={sourceKey}
              close={() => open('editor')}
            />
          ) : (
            <>
              <div className="studio-tools actions spread">
                <div className="actions">
                  <button
                    disabled={!model.canUndo}
                    onClick={() => model.travel(false)}
                  >
                    ↶ {t('撤销', 'Undo')}
                  </button>
                  <button
                    disabled={!model.canRedo}
                    onClick={() => model.travel(true)}
                  >
                    ↷ {t('重做', 'Redo')}
                  </button>
                  <button
                    className="compact-syllabus"
                    onClick={() => open('syllabus')}
                  >
                    {t('课程安排', 'Syllabus')}
                  </button>
                  {d.inferred.length > 0 && (
                    <button className="link" onClick={() => open('syllabus')}>
                      {t('核对识别周次', 'Check suggested weeks')}
                    </button>
                  )}
                </div>
                <div className="actions">
                  {!dirty && !!d.issues.length && (
                    <button className="link" onClick={() => open('review')}>
                      {errors.length} {t('项阻断', 'blocking')} ·{' '}
                      {d.issues.length - errors.length}{' '}
                      {t('项提示', 'warnings')}
                    </button>
                  )}
                  {(d.draftId || dirty) && (
                    <button
                      disabled={busy || !!conflict}
                      className="link"
                      onClick={() => {
                        if (
                          confirm(
                            t(
                              '放弃这门课的全部设计草稿，返回当前正式内容？',
                              'Discard this design draft and reload the current course?',
                            ),
                          )
                        )
                          void model.discard();
                      }}
                    >
                      {t('放弃草稿', 'Discard draft')}
                    </button>
                  )}
                </div>
              </div>
              <nav className="actions studio-switch">
                <button
                  aria-pressed={panel === 'plan'}
                  onClick={() => setPanel('plan')}
                >
                  {t('大纲', 'Outline')}
                </button>
                <button
                  disabled={!lesson}
                  aria-pressed={panel === 'unit'}
                  onClick={() => setPanel('unit')}
                >
                  {t('编辑课节', 'Lesson editor')}
                </button>
              </nav>
              <div className="studio-grid" data-panel={panel}>
                <Schedule
                  doc={doc}
                  selected={lesson?.key}
                  select={focusUnit}
                  edit={edit}
                  add={add}
                  settings={() => open('syllabus')}
                />
                {lesson ? (
                  <UnitEditor
                    key={lesson.key}
                    unit={lesson}
                    supportsProject={
                      (d.sourceKey ?? sourceKey) === 'python-orders' &&
                      lesson.key === 'orders.deliver'
                    }
                    doc={doc}
                    live={d.live.lessons.find((l) => l.key === lesson.key)}
                    quiz={quiz}
                    setQuiz={setQuiz}
                    edit={edit}
                    copy={copy}
                    remove={remove}
                    needsPolicy={
                      same(d.document, doc) &&
                      errors.some(
                        (i) => i.code === 'mastery' && i.key === lesson.key,
                      )
                    }
                  />
                ) : (
                  <section className="panel stack empty-editor">
                    <h2>{t('从第一节课开始', 'Start the first lesson')}</h2>
                    <p>
                      {t(
                        '添加教学目标、例子和任务，也可以设置自主完成。',
                        'Add a goal, example and task. You can offer self-study or a quiz.',
                      )}
                    </p>
                    <button className="primary" onClick={() => add(1)}>
                      {t('创建第一节课', 'Create first lesson')}
                    </button>
                  </section>
                )}
              </div>
            </>
          )}
        </>
      ) : (
        !error && <p role="status">{t('读取中…', 'Loading…')}</p>
      )}
      <dialog ref={dialog} aria-labelledby="exit-design">
        <div className="stack">
          <h3 id="exit-design">
            {t('离开课程设计？', 'Leave course design?')}
          </h3>
          <p>
            {t(
              '放弃本地输入只会撤销尚未保存的修改。已保存的设计草稿仍然保留。',
              'Discarding local edits leaves your saved draft intact.',
            )}
          </p>
          <div className="actions">
            <button onClick={() => dialog.current?.close()}>
              {t('继续编辑', 'Keep editing')}
            </button>
            <button onClick={model.leaveLocal}>
              {t('放弃本地输入', 'Discard local edits')}
            </button>
            <button
              className="primary"
              disabled={!!conflict || busy || tooLarge}
              onClick={() => {
                dialog.current?.close();
                void model.save(onExit);
              }}
            >
              {t('保存并离开', 'Save and leave')}
            </button>
          </div>
        </div>
      </dialog>
    </main>
  );
}
