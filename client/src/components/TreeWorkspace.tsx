import { useRef, useState } from 'react';
import { failure } from '../lib/http';
import { useText } from '../lib/i18n';
import {
  positionOf,
  type Impact,
  type Lesson,
  type WorkspaceProps,
} from '../lib/treeApi';
import { useGraph } from '../features/graph/useGraph';
import { useMovement } from '../features/graph/useMovement';
import { impactSummary } from '../features/graph/impact';
import GraphCanvas from '../features/graph/GraphCanvas';
import Versions from '../features/graph/Versions';
import LessonEditor from '../features/graph/LessonEditor';
import Dependencies from '../features/graph/Dependencies';
import OutlineImport from '../features/graph/OutlineImport';
import {
  WorkspaceChanges,
  useConfirmChanges,
  type Changes,
} from '../features/graph/changes';
import {
  PrivateDrafts,
  DraftRecovery,
} from '../features/learning/privateDrafts';
import {
  usePrivateDrafts,
  taskIdentity,
} from '../features/learning/draftContext';
import StudyTools from '../features/learning/StudyTools';
import LearnerProject, {
  HistoryButton,
} from '../features/projects/LearnerProject';
import LessonMaterial from '../features/learning/LessonMaterial';
import AssessmentPanel from './AssessmentPanel';
import '../features/graph/workspace.css';

type Panel =
  | 'overview'
  | 'lesson'
  | 'edge'
  | 'add'
  | 'versions'
  | 'outline'
  | 'members';

export default function TreeWorkspace(props: WorkspaceProps) {
  const [changes] = useState<Changes>(() => new Set());
  return (
    <WorkspaceChanges.Provider value={changes}>
      <PrivateDrafts key={props.user.userId + ':' + props.treeId}>
        <Workspace {...props} />
      </PrivateDrafts>
    </WorkspaceChanges.Provider>
  );
}

function Workspace(props: WorkspaceProps) {
  const { user, course, onBack, initialNodeId } = props;
  const t = useText();
  const {
    http,
    path,
    graph,
    members,
    connection,
    storage,
    loadError,
    refresh,
    changed,
  } = useGraph(props);
  const [panel, setPanel] = useState<Panel>(
    props.showVersions ? 'versions' : initialNodeId ? 'lesson' : 'overview',
  );
  const [project, showProject] = useState(false);
  const [selection, setSelection] = useState(initialNodeId);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [size, setSize] = useState(412);
  const [expanded, setExpanded] = useState(false);
  const confirmLeave = useConfirmChanges();
  const privateDrafts = usePrivateDrafts();
  const [canvas, setCanvas] = useState(0);
  const [list, setList] = useState(false);
  const [search, setSearch] = useState('');
  const working = useRef(false);
  const sidebar = useRef<HTMLElement>(null);
  const motion = useMovement(graph, http, path, changed, setFeedback);
  const teacher = user.role === 'teacher';
  const home = (
    <button
      onClick={() => {
        if (confirmLeave()) onBack();
      }}
    >
      ← {t('返回课程', 'Courses')}
    </button>
  );
  const notice = error || loadError;
  if (!graph)
    return (
      <main className="st loading-screen stack">
        {home}
        {notice ? (
          <div className="alert" role="alert">
            {notice}{' '}
            <button onClick={() => void refresh()}>{t('重试', 'Retry')}</button>
          </div>
        ) : (
          <div role="status">{t('正在加载技能树…', 'Loading your tree…')}</div>
        )}
      </main>
    );

  const movable = graph.accessMode === 'editable';
  const editable = movable && !graph.studio;
  const owner = graph.ownerUserId === user.userId;
  const projectArea =
    !teacher &&
    graph.treeType === 'official' &&
    course.sourceKey === 'python-orders' &&
    course.isEnrolled;
  const projectOpen = graph.nodes.some(
    (n) => n.metadata.lesson?.project === 'sales-brief',
  );
  const lesson =
    panel === 'lesson'
      ? graph.nodes.find((n) => n.id === selection)
      : undefined;
  const edge =
    panel === 'edge' ? graph.edges.find((e) => e.id === selection) : undefined;
  const mastered = graph.nodes.filter((n) => n.status === 'mastered').length;
  const available = graph.nodes.filter((n) => n.status === 'available');
  const nextLesson = graph.guidance?.next ?? available[0];
  const goal = graph.guidance?.goal;
  const label = (id: string) => graph.nodes.find((n) => n.id === id)?.title;
  const status = {
    available: t('可学习', 'Available'),
    locked: t('已锁定', 'Locked'),
    mastered: t('已掌握', 'Mastered'),
  };
  const sync = {
    connecting: t('连接中', 'Connecting'),
    synced: t('已同步', 'Synced'),
    offline: t('正在重连', 'Reconnecting'),
    error: t('同步受限', 'Sync limited'),
    disabled: t('定时刷新', 'Polling'),
  };
  function open(next: Panel, id?: string, saved = false) {
    if (!saved && (panel !== next || selection !== id)) {
      if (!confirmLeave()) return;
      if (privateDrafts?.items.length) privateDrafts.clear();
    }
    setPanel(next);
    setSelection(id);
    setError('');
    setFeedback('');
    if (sidebar.current) sidebar.current.scrollTop = 0;
  }
  function select(id?: string) {
    open(id ? 'lesson' : 'overview', id);
  }
  async function mutate(action: () => Promise<void>) {
    if (working.current) throw new Error('Saving');
    working.current = true;
    setBusy(true);
    setError('');
    setFeedback('');
    try {
      await action();
    } catch (e) {
      setError(failure(e));
      await refresh();
      throw e;
    } finally {
      working.current = false;
      setBusy(false);
    }
  }
  const run = (action: () => Promise<void>) => {
    void mutate(action).catch(() => {
      /* error displayed in workspace */
    });
  };
  function connect(a: string, b: string) {
    if (!editable) return;
    run(async () => {
      await http(path + '/edges', 'POST', { sourceNodeId: a, targetNodeId: b });
      await changed();
      setFeedback(t('依赖已保存。', 'Dependency saved.'));
    });
  }
  const removeEdge = (id: string) =>
    run(async () => {
      await http(path + '/edges/' + id, 'DELETE');
      if (panel === 'edge') open('overview');
      await changed();
      setFeedback(t('连线已删除。', 'Dependency removed.'));
    });
  const removed = (node: Lesson) =>
    run(async () => {
      if (!confirmLeave()) return;
      const data = await http<Impact>(path + '/impact?nodeId=' + node.id);
      if (data.lastPublishedLesson) {
        setError(
          t(
            '公开课需要保留至少一节课。请先添加替代课节，或撤回发布。',
            'Keep at least one lesson. Add a replacement or unpublish this course first.',
          ),
        );
        return;
      }
      if (
        !window.confirm(
          t('删除节点', 'Remove') +
            ' “' +
            node.title +
            '”?\n' +
            impactSummary(data, t),
        )
      )
        return;
      await http(
        path +
          '/nodes/' +
          node.id +
          '?revision=' +
          data.revision +
          '&impactToken=' +
          data.impactToken,
        'DELETE',
      );
      open('overview', undefined, true);
      await changed();
      motion.clear();
      setFeedback(t('已移至版本历史。', 'Saved in version history.'));
    });
  async function replaced() {
    await changed();
    motion.clear();
    setCanvas((v) => v + 1);
    open('overview', undefined, true);
    setFeedback(t('技能树已更新。', 'Tree updated.'));
  }
  function lessonList(items: Lesson[]) {
    return (
      <div className="stack compact lesson-list">
        {items.map((item) => (
          <button
            className="list-entry"
            key={item.id}
            aria-current={lesson?.id === item.id ? 'step' : undefined}
            onClick={() => select(item.id)}
          >
            <span className="fill">
              <b>
                {goal?.id === item.id ? '◎ ' : ''}
                {item.title}
              </b>
              {item.metadata.subtitle && (
                <small>{item.metadata.subtitle}</small>
              )}
            </span>
            <span className={'badge ' + item.status}>
              {status[item.status]}
            </span>
          </button>
        ))}
      </div>
    );
  }
  const navigator = (
    <div className="stack navigator">
      <input
        type="search"
        value={search}
        placeholder={t('查找节点', 'Find a lesson')}
        aria-label={t('查找节点', 'Find a lesson')}
        onChange={(e) => setSearch(e.target.value)}
      />
      {lessonList(
        graph.nodes.filter((n) =>
          n.title.toLowerCase().includes(search.trim().toLowerCase()),
        ),
      )}
    </div>
  );
  return (
    <main className={'st workspace' + (expanded ? ' reading' : '')}>
      <header className="work-header row">
        {home}
        <div className="fill">
          <h1 title={course.title}>{course.title}</h1>
          <small>
            {graph.treeType === 'personal'
              ? t('个人学习路径', 'Personal path')
              : t('官方技能树', 'Course tree')}{' '}
            ·{' '}
            {movable && graph.studio
              ? t('可调整布局', 'Layout editing')
              : editable
                ? t('可编辑', 'Editable')
                : t('拖动仅本地可见', 'Local layout only')}
          </small>
        </div>
        <button className="sync row" onClick={() => open('members')}>
          <span className={'dot ' + connection} />
          <span>{sync[connection]}</span>
          <b>{members.length}</b>
        </button>
        <button onClick={() => void refresh()}>{t('刷新', 'Refresh')}</button>
      </header>
      {project && projectArea && (
        <LearnerProject
          key={course.id + ':' + user.userId}
          http={http}
          courseId={course.id}
          close={() => showProject(false)}
        />
      )}
      <div className="work-tools actions">
        {projectArea &&
          (projectOpen ? (
            <button onClick={() => showProject(true)}>
              {t('我的作品', 'My project')}
            </button>
          ) : (
            <HistoryButton
              courseId={course.id}
              http={http}
              open={() => showProject(true)}
            />
          ))}
        <button
          aria-pressed={list}
          onClick={() => {
            setExpanded(false);
            setList((v) => !v);
          }}
        >
          {list ? t('图形视图', 'Graph') : t('节点列表', 'Lessons')}
        </button>
        <button
          className="reading-toggle"
          aria-pressed={expanded}
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? t('显示画布', 'Show map') : t('展开面板', 'Full panel')}
        </button>
        {editable && (
          <button className="primary" onClick={() => open('add')}>
            ＋ {t('添加节点', 'Add node')}
          </button>
        )}
        {owner && teacher && !graph.studio && (
          <button onClick={() => open('outline')}>
            {t('导入大纲', 'Import')}
          </button>
        )}
        {owner && teacher && props.onDesign && (
          <button
            className={graph.studio ? 'primary' : ''}
            onClick={() => {
              if (confirmLeave())
                props.onDesign?.(
                  lesson?.metadata.lesson?.key ??
                    (lesson ? 'legacy.' + lesson.id : undefined),
                );
            }}
          >
            {t('课程设计', 'Design course')}
          </button>
        )}
        {owner && (
          <button onClick={() => open('versions')}>
            {t('版本历史', 'Versions')}
          </button>
        )}
        <button
          title="Ctrl + Z"
          disabled={!motion.canUndo || busy}
          onClick={motion.undo}
        >
          {t('撤销', 'Undo')}
        </button>
        <button
          title="Ctrl + Y"
          disabled={!motion.canRedo || busy}
          onClick={motion.redo}
        >
          {t('重做', 'Redo')}
        </button>
        {!movable && (
          <button onClick={motion.clear}>
            {t('重置布局', 'Reset layout')}
          </button>
        )}
        <small className="graph-counts">
          {graph.nodes.length} {t('节点', 'nodes')} · {graph.edges.length}{' '}
          {t('连线', 'links')} · r{graph.revision}
        </small>
      </div>
      {storage?.status === 'degraded' && (
        <div className="warning">
          {storage.storage === 'disconnected'
            ? t(
                '数据库暂不可用。请保留未保存的修改，恢复后重试。',
                'Database connection lost. Keep your changes and retry saving after recovery.',
              )
            : t(
                '协作通知暂时无法保存。请刷新以确认课程状态。',
                'Collaboration notifications could not be saved. Refresh to check the course.',
              )}
        </div>
      )}
      {notice ? (
        <div className="alert row spread" role="alert">
          {notice}
          <button
            onClick={() => {
              setError('');
              void refresh();
            }}
          >
            {t('刷新', 'Refresh')}
          </button>
        </div>
      ) : (
        feedback && (
          <div
            role="status"
            className="toast"
            onAnimationEnd={() => setFeedback('')}
          >
            {feedback}
          </div>
        )
      )}
      <div className="workspace-body">
        <section className="canvas" aria-label={t('技能树画布', 'Skill tree')}>
          {list ? (
            <div className="canvas-list">{navigator}</div>
          ) : (
            <GraphCanvas
              key={canvas}
              graph={graph}
              motion={motion}
              active={lesson?.id}
              edge={edge?.id}
              disabled={busy}
              select={select}
              selectEdge={(id) => open('edge', id)}
              connect={connect}
            />
          )}
        </section>
        <div
          role="separator"
          tabIndex={0}
          aria-valuemin={310}
          aria-valuemax={640}
          aria-valuenow={size}
          aria-orientation="vertical"
          className="resize"
          aria-label={t('调整右侧面板宽度', 'Resize sidebar')}
          onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId))
              setSize(
                Math.max(310, Math.min(640, window.innerWidth - e.clientX)),
              );
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
              setSize((v) =>
                Math.max(
                  310,
                  Math.min(640, v + (e.key === 'ArrowLeft' ? 20 : -20)),
                ),
              );
          }}
        />
        <aside className="sidebar stack" ref={sidebar} style={{ width: size }}>
          {!teacher && <DraftRecovery lesson={lesson} />}
          {panel !== 'overview' && (
            <button className="link" onClick={() => select()}>
              ← {t('课程概览', 'Overview')}
            </button>
          )}
          {panel === 'members' ? (
            <>
              <h2>{t('协作成员', 'Collaborators')}</h2>
              <p>
                {sync[connection]} · {members.length} {t('人在线', 'online')}
              </p>
              {members.map((m) => (
                <div key={m.userId} className="list-line">
                  {m.displayName}
                  {m.userId === user.userId ? t('（我）', ' (me)') : ''}
                  <small>{m.role}</small>
                </div>
              ))}
              <small>
                {t(
                  '其他成员只会收到公共内容变动通知。学习进度由服务器为你单独计算。',
                  'Only shared changes are announced. The server calculates your own progress separately.',
                )}
              </small>
            </>
          ) : panel === 'add' && editable ? (
            <>
              <h2>{t('添加节点', 'Add node')}</h2>
              <LessonEditor
                key="new"
                teacher={teacher}
                busy={busy}
                save={(values) =>
                  mutate(async () => {
                    const right = graph.nodes.reduce(
                      (max, n, i) => Math.max(max, positionOf(n, i).x),
                      -240,
                    );
                    const node = await http<Lesson>(path + '/nodes', 'POST', {
                      ...values,
                      metadata: {
                        ...values.metadata,
                        position: { x: right + 340, y: 100 },
                      },
                    });
                    await changed();
                    open('lesson', node.id, true);
                  })
                }
              />
            </>
          ) : panel === 'versions' && owner ? (
            <Versions
              http={http}
              path={path}
              busy={busy}
              run={run}
              onRestore={replaced}
            />
          ) : panel === 'outline' && owner && teacher && !graph.studio ? (
            <OutlineImport
              http={http}
              path={path}
              topic={course.title}
              busy={busy}
              run={run}
              onImport={replaced}
            />
          ) : edge ? (
            <>
              <h2>{t('依赖关系', 'Dependency')}</h2>
              <button onClick={() => select(edge.sourceNodeId)}>
                {label(edge.sourceNodeId)}
              </button>
              <span>↓</span>
              <button onClick={() => select(edge.targetNodeId)}>
                {label(edge.targetNodeId)}
              </button>
              {editable && (
                <button
                  disabled={busy}
                  className="danger"
                  onClick={() => removeEdge(edge.id)}
                >
                  {t('删除当前连线', 'Remove dependency')}
                </button>
              )}
            </>
          ) : lesson ? (
            <div className="stack" key={lesson.id}>
              <div className="row spread">
                <h2>{lesson.title}</h2>
                <span className={'badge ' + lesson.status}>
                  {status[lesson.status]}
                </span>
              </div>
              {!teacher && (
                <>
                  {lesson.metadata.subtitle && (
                    <b>{lesson.metadata.subtitle}</b>
                  )}
                  {lesson.metadata.description && (
                    <p className="lesson-copy">{lesson.metadata.description}</p>
                  )}
                  <StudyTools
                    title={lesson.title}
                    http={http}
                    nodeId={lesson.id}
                    treeId={graph.id}
                    isGoal={graph.guidance?.goal?.id === lesson.id}
                    onChange={() => changed(false)}
                  />
                  {!!lesson.unmet.length && lesson.status !== 'mastered' && (
                    <div className="prereq-notice">
                      <b>
                        {t('还需完成', 'Complete first')} ·{' '}
                        {lesson.unmet.length}
                      </b>
                      <div className="actions">
                        {lesson.unmet.map((id) => (
                          <button
                            className="link"
                            onClick={() => select(id)}
                            key={id}
                          >
                            ↖ {label(id)}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
              {!teacher &&
                graph.treeType === 'official' &&
                lesson.metadata.lesson?.project && (
                  <section className="project-invite stack compact">
                    <h3>{t('结课简报', 'Final brief')}</h3>
                    <small>
                      {!projectArea
                        ? t(
                            '请联系教师加入课程名单。',
                            'Ask the teacher to add you to the roster.',
                          )
                        : lesson.status === 'locked'
                          ? t(
                              '完成先修并解锁后即可提交。',
                              'Complete prerequisites and unlock the lesson to submit.',
                            )
                          : t(
                              '提交文字和地区金额，图表和脚本请在课堂展示。',
                              'Submit your narrative and totals. Bring charts and scripts to class.',
                            )}
                    </small>
                    {projectArea && (
                      <button
                        className="primary"
                        onClick={() => showProject(true)}
                      >
                        {t('填写与查看反馈', 'Write brief and view feedback')}
                      </button>
                    )}
                  </section>
                )}
              {lesson.metadata.lesson && (
                <LessonMaterial
                  key={lesson.id + ':' + taskIdentity(lesson.metadata.lesson)}
                  title={lesson.title}
                  material={lesson.metadata.lesson}
                  http={http}
                  nodeId={lesson.id}
                  editRevision={lesson.editRevision}
                  interactive={!teacher && lesson.status !== 'locked'}
                />
              )}
              {editable && (
                <details className="editor-block" open={teacher || undefined}>
                  <summary>{t('编辑节点', 'Edit lesson')}</summary>
                  <LessonEditor
                    lesson={lesson}
                    teacher={teacher}
                    busy={busy}
                    remove={() => removed(lesson)}
                    save={(values) =>
                      mutate(async () => {
                        await http(
                          path + '/nodes/' + lesson.id,
                          'PATCH',
                          values,
                        );
                        await changed();
                        setFeedback(t('节点信息已保存。', 'Lesson saved.'));
                      })
                    }
                  />
                </details>
              )}
              {lesson.manualLocked && (
                <p className="warning">
                  {t(
                    '老师已暂停此节点。',
                    'The instructor has paused this lesson.',
                  )}
                </p>
              )}
              {(editable || !lesson.unmet.length) && (
                <Dependencies
                  lesson={lesson}
                  graph={graph}
                  select={select}
                  connect={connect}
                  remove={removeEdge}
                  disabled={busy}
                />
              )}
              <AssessmentPanel
                learnerSync={teacher ? undefined : lesson}
                studio={graph.studio}
                focusQuestion={
                  lesson.id === initialNodeId
                    ? props.initialQuestionId
                    : undefined
                }
                review={lesson.id === initialNodeId && props.review}
                apiBaseUrl={props.apiBaseUrl}
                authToken={props.token}
                currentUser={user}
                node={{
                  ...lesson,
                  label: lesson.title,
                  subtitle: lesson.metadata.subtitle,
                  description: lesson.metadata.description,
                }}
                onAuthError={props.onAuthError}
                onChanged={changed}
                onComplete={async () => {
                  await http(
                    path + '/nodes/' + lesson.id + '/complete',
                    'POST',
                    { version: lesson.quizVersion },
                  );
                  await changed(false);
                }}
              />
              {!teacher && lesson.status === 'mastered' && nextLesson && (
                <button
                  className="primary"
                  onClick={() => select(nextLesson.id)}
                >
                  {t('下一节', 'Next')} → {nextLesson.title}
                </button>
              )}
            </div>
          ) : (
            <>
              <h2>{t('课程概览', 'Overview')}</h2>
              {course.description && <p>{course.description}</p>}
              {teacher && graph.studio ? (
                <p className="muted">
                  {t(
                    '拖动节点保存布局。教学内容和题目请在课程设计中编辑、预览并发布。',
                    'Drag lessons to save layout. Edit, preview and publish lessons and assessments in Course design.',
                  )}
                </p>
              ) : teacher ? (
                <p className="muted">
                  {t(
                    '点击节点编辑内容、设置先修关系和发布题目。可通过拖动右侧圆点建立依赖。',
                    'Select a lesson to edit, link prerequisites and publish assessments. Drag between connection points to add links.',
                  )}
                </p>
              ) : (
                <>
                  <div className="row spread">
                    <strong>{t('已掌握', 'Mastered')}</strong>
                    <b>
                      {mastered} / {graph.nodes.length}
                    </b>
                  </div>
                  {graph.treeType === 'personal' && (
                    <p className="callout">
                      {t(
                        '个人路径的完成记录仅供自己跟踪。',
                        'Personal completions do not count toward course grades.',
                      )}
                    </p>
                  )}
                  {goal && (
                    <button
                      onClick={() => select(goal.id)}
                      className="goal-link"
                    >
                      ◎ {goal.title} ·{' '}
                      {goal.reached
                        ? t('目标已完成', 'Goal reached')
                        : goal.remaining + t(' 个节点待学', ' to go')}
                    </button>
                  )}
                  <progress
                    aria-label={t('课程进度', 'Course progress')}
                    max={Math.max(graph.nodes.length, 1)}
                    value={mastered}
                  />
                  {nextLesson && (
                    <button
                      className="primary"
                      onClick={() => select(nextLesson.id)}
                    >
                      {t('继续学习', 'Continue')} → {nextLesson.title}
                    </button>
                  )}
                </>
              )}
              {!list && navigator}
            </>
          )}
        </aside>
      </div>
    </main>
  );
}
