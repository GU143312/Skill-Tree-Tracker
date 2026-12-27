import { useState } from 'react';
import type {
  AuthUser,
  CourseSummary,
  StudentOfficialEditPermission,
} from '../types/app';
import { useI18n } from '../lib/i18n';

type Props = {
  user: AuthUser;
  courses: CourseSummary[];
  loading: boolean;
  error: string | null;
  permissionsCourseId: string | null;
  permissions: StudentOfficialEditPermission[];
  permissionsLoading: boolean;
  onRefresh: () => Promise<void>;
  onLogout: () => void;
  onOpenOfficialTree: (course: CourseSummary) => void;
  onCreateCourse: (params: {
    title: string;
    description?: string;
  }) => Promise<void>;
  onChangeStatus?: (
    course: CourseSummary,
    status: CourseSummary['status'],
  ) => Promise<void>;
  onDeleteCourse: (course: CourseSummary) => Promise<void>;
  onLoadPermissions: (course: CourseSummary) => Promise<void>;
  onSetOfficialEditPermission: (
    course: CourseSummary,
    studentUserId: string,
    canEditOfficialTree: boolean,
  ) => Promise<void>;
};

function CourseDashboard({
  user,
  courses,
  loading,
  error,
  permissionsCourseId,
  permissions,
  permissionsLoading,
  onRefresh,
  onLogout,
  onOpenOfficialTree,
  onCreateCourse,
  onDeleteCourse,
  onChangeStatus,
  onLoadPermissions,
  onSetOfficialEditPermission,
}: Props) {
  const { ts } = useI18n();
  const isTeacher = user.role === 'teacher';
  const isStudent = user.role === 'student';
  const userRoleLabel = user.role === 'teacher' ? ts('老师') : ts('学生');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [deletingCourseId, setDeletingCourseId] = useState<string | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<{
    courseId: string;
    message: string;
  } | null>(null);
  const [permissionError, setPermissionError] = useState<string | null>(null);

  return (
    <div
      style={{
        minHeight: '100vh',
        background:
          'radial-gradient(circle at 12% 14%, rgba(188, 209, 195, 0.28), rgba(242, 246, 240, 0) 40%), radial-gradient(circle at 88% 8%, rgba(176, 205, 191, 0.22), rgba(242, 246, 240, 0) 36%), #f2f6f0',
      }}
    >
      <header
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 10,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '16px',
          padding: '18px 24px',
          borderBottom: '1px solid #d9e3dc',
          background: 'rgba(250, 252, 249, 0.86)',
          boxShadow: '0 10px 26px rgba(88, 108, 99, 0.08)',
          backdropFilter: 'blur(8px)',
        }}
      >
        <div>
          <div
            style={{
              fontSize: '24px',
              fontWeight: 700,
              color: '#3f5349',
              letterSpacing: '0.01em',
            }}
          >
            Skill Tree Tracker
          </div>
          <div
            style={{
              marginTop: '6px',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              flexWrap: 'wrap',
              fontSize: '13px',
              color: '#6b7f75',
            }}
          >
            <span>{user.displayName}</span>
            <span style={{ color: '#9aaba1' }}>•</span>
            <span
              style={{
                borderRadius: '999px',
                border: '1px solid #d5e0d8',
                background: '#f6faf7',
                color: '#587062',
                padding: '3px 10px',
                fontWeight: 600,
              }}
            >
              {userRoleLabel}
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            onClick={() => void onRefresh()}
            style={{
              border: '1px solid #cfddd4',
              borderRadius: '12px',
              background: '#fbfdf9',
              padding: '9px 14px',
              cursor: 'pointer',
              color: '#4e645c',
              fontWeight: 600,
              boxShadow: '0 4px 10px rgba(96, 116, 107, 0.04)',
            }}
          >
            {ts('刷新课程')}
          </button>
          <button
            onClick={onLogout}
            style={{
              border: '1px solid #8ea399',
              borderRadius: '12px',
              background: '#8ea399',
              color: '#fbfdf9',
              padding: '9px 14px',
              cursor: 'pointer',
              fontWeight: 700,
              boxShadow: '0 6px 14px rgba(88, 108, 99, 0.10)',
            }}
          >
            {ts('退出登录')}
          </button>
        </div>
      </header>

      <main
        style={{
          width: 'min(1280px, 100%)',
          margin: '0 auto',
          padding: '28px 24px 36px',
          boxSizing: 'border-box',
        }}
      >
        <section
          style={{
            display: 'grid',
            gridTemplateColumns: isTeacher ? '320px 1fr' : '1fr',
            gap: '24px',
            alignItems: 'start',
          }}
        >
          {isTeacher && (
            <div
              style={{
                position: 'sticky',
                top: '92px',
                border: '1px solid #dbe5de',
                borderRadius: '20px',
                background: 'rgba(251, 253, 249, 0.92)',
                boxShadow: '0 16px 36px rgba(88, 108, 99, 0.07)',
                padding: '18px',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  inset: '0 auto auto 0',
                  width: '100%',
                  height: '72px',
                  background:
                    'radial-gradient(circle at top left, rgba(158, 190, 172, 0.18), rgba(158, 190, 172, 0) 60%)',
                  pointerEvents: 'none',
                }}
              />

              <div style={{ position: 'relative' }}>
                <div
                  style={{
                    fontSize: '18px',
                    fontWeight: 700,
                    color: '#40544a',
                  }}
                >
                  {ts('新建课程')}
                </div>
                <div
                  style={{
                    marginTop: '8px',
                    fontSize: '13px',
                    lineHeight: 1.65,
                    color: '#6d8378',
                  }}
                >
                  {ts('创建课程后会自动生成一棵官方技能树。')}
                </div>

                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    setSubmitting(true);
                    setCreateError(null);
                    void onCreateCourse({
                      title,
                      description: description.trim() || undefined,
                    })
                      .then(() => {
                        setTitle('');
                        setDescription('');
                      })
                      .catch((submitError) => {
                        setCreateError(
                          submitError instanceof Error
                            ? submitError.message
                            : String(submitError),
                        );
                      })
                      .finally(() => {
                        setSubmitting(false);
                      });
                  }}
                  style={{ marginTop: '16px', display: 'grid', gap: '12px' }}
                >
                  <input
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    placeholder={ts('课程名称')}
                    style={{
                      border: '1px solid #d0ddd4',
                      borderRadius: '12px',
                      padding: '11px 13px',
                      fontFamily: 'inherit',
                      fontSize: '14px',
                      background: '#fcfefb',
                      color: '#4e645c',
                      boxSizing: 'border-box',
                    }}
                  />
                  <textarea
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                    placeholder={ts('课程描述')}
                    rows={5}
                    style={{
                      border: '1px solid #d0ddd4',
                      borderRadius: '12px',
                      padding: '11px 13px',
                      fontFamily: 'inherit',
                      fontSize: '14px',
                      resize: 'vertical',
                      background: '#fcfefb',
                      color: '#4e645c',
                      boxSizing: 'border-box',
                    }}
                  />
                  <button
                    type="submit"
                    disabled={submitting}
                    style={{
                      border: '1px solid #8ea99a',
                      borderRadius: '12px',
                      padding: '11px 14px',
                      background: submitting ? '#bbcac0' : '#8ea99a',
                      color: '#fbfdf9',
                      fontWeight: 700,
                      cursor: submitting ? 'not-allowed' : 'pointer',
                      boxShadow: '0 8px 16px rgba(94, 121, 108, 0.12)',
                    }}
                  >
                    {submitting ? ts('创建中...') : ts('创建课程')}
                  </button>
                </form>

                {createError && (
                  <div
                    style={{
                      marginTop: '12px',
                      borderRadius: '12px',
                      border: '1px solid #e8c3c8',
                      background: '#fbf1f1',
                      color: '#b95d66',
                      padding: '10px 12px',
                      fontSize: '13px',
                    }}
                  >
                    {createError}
                  </div>
                )}
              </div>
            </div>
          )}

          <section>
            <div
              style={{
                border: '1px solid #dbe5de',
                borderRadius: '22px',
                background: 'rgba(251, 253, 249, 0.78)',
                boxShadow: '0 16px 36px rgba(88, 108, 99, 0.06)',
                padding: '22px',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  gap: '16px',
                  flexWrap: 'wrap',
                }}
              >
                <div>
                  <div
                    style={{
                      fontSize: '22px',
                      fontWeight: 700,
                      color: '#40544a',
                    }}
                  >
                    {isTeacher ? ts('我的课程') : ts('课程列表')}
                  </div>
                  <div
                    style={{
                      marginTop: '8px',
                      color: '#6d8378',
                      lineHeight: 1.7,
                      maxWidth: '720px',
                    }}
                  >
                    {isTeacher
                      ? ts(
                          '选择课程进入官方技能树，或为学生开放官方树编辑权限。',
                        )
                      : isStudent
                        ? ts(
                            '学生可查看官方树，并通过已解锁节点的题目推进学习进度。',
                          )
                        : ts('查看可用课程。')}
                  </div>
                </div>

                <div
                  style={{
                    minWidth: '170px',
                    borderRadius: '16px',
                    border: '1px solid #e0e8e2',
                    background: '#f7faf7',
                    padding: '12px 14px',
                  }}
                >
                  <div style={{ fontSize: '12px', color: '#7b8e84' }}>
                    {ts('课程数量')}
                  </div>
                  <div
                    style={{
                      marginTop: '4px',
                      fontSize: '24px',
                      fontWeight: 700,
                      color: '#446155',
                    }}
                  >
                    {courses.length}
                  </div>
                </div>
              </div>

              {error && (
                <div
                  style={{
                    marginTop: '16px',
                    borderRadius: '12px',
                    border: '1px solid #e8c3c8',
                    background: '#fbf1f1',
                    color: '#b95d66',
                    padding: '10px 12px',
                    fontSize: '13px',
                  }}
                >
                  {error}
                </div>
              )}

              <div style={{ marginTop: '20px', display: 'grid', gap: '14px' }}>
                {courses.length > 0 ? (
                  courses.map((course) => (
                    <div
                      key={course.id}
                      data-course-id={course.id}
                      style={{
                        border: '1px solid #dae4dc',
                        borderRadius: '18px',
                        background: '#fcfefb',
                        padding: '18px',
                        boxShadow: '0 10px 26px rgba(88, 108, 99, 0.05)',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'flex-start',
                          gap: '12px',
                          flexWrap: 'wrap',
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '8px',
                              flexWrap: 'wrap',
                            }}
                          >
                            <div
                              style={{
                                fontSize: '18px',
                                fontWeight: 700,
                                color: '#40544a',
                              }}
                            >
                              {course.title}
                            </div>
                            <span
                              style={{
                                borderRadius: '999px',
                                border: '1px solid #d7e2da',
                                background: '#f5faf6',
                                color: '#5d7467',
                                padding: '3px 10px',
                                fontSize: '11px',
                                fontWeight: 700,
                                textTransform: 'capitalize',
                              }}
                            >
                              {isTeacher && onChangeStatus ? (
                                <select
                                  aria-label="Course status"
                                  value={course.status}
                                  onChange={(e) =>
                                    void onChangeStatus(
                                      course,
                                      e.target.value as CourseSummary['status'],
                                    )
                                  }
                                >
                                  <option value="draft">Draft · 草稿</option>
                                  <option value="published">
                                    Publish · 发布
                                  </option>
                                  <option value="archived">
                                    Archive · 归档
                                  </option>
                                </select>
                              ) : (
                                course.status
                              )}
                            </span>
                          </div>
                          <div
                            style={{
                              marginTop: '8px',
                              fontSize: '13px',
                              color: '#6d8378',
                              lineHeight: 1.65,
                            }}
                          >
                            {course.description || ts('暂无描述')}
                          </div>
                        </div>

                        <div
                          style={{
                            minWidth: '220px',
                            borderRadius: '14px',
                            border: '1px solid #e0e8e2',
                            background: '#f7faf7',
                            padding: '10px 12px',
                            color: '#688075',
                            fontSize: '12px',
                            lineHeight: 1.7,
                          }}
                        >
                          <div>
                            {ts('官方树：')}
                            {course.officialTree.title}
                          </div>
                          <div>
                            {ts('教师：')}
                            {course.owner
                              ? course.owner.displayName
                              : ts('未分配')}
                          </div>
                          {isStudent && (
                            <div>
                              {ts('权限：')}
                              {course.canEditOfficialTree
                                ? ts('已授权编辑')
                                : ts('只读访问')}
                            </div>
                          )}
                        </div>
                      </div>

                      <div
                        style={{
                          marginTop: '16px',
                          display: 'flex',
                          gap: '10px',
                          flexWrap: 'wrap',
                        }}
                      >
                        <button
                          onClick={() => onOpenOfficialTree(course)}
                          style={{
                            border: '1px solid #8ea99a',
                            borderRadius: '12px',
                            background: '#8ea99a',
                            color: '#fbfdf9',
                            padding: '9px 14px',
                            cursor: 'pointer',
                            fontWeight: 700,
                            boxShadow: '0 8px 16px rgba(94, 121, 108, 0.10)',
                          }}
                        >
                          {isTeacher
                            ? ts('进入官方树')
                            : course.canEditOfficialTree
                              ? ts('编辑官方树')
                              : ts('查看官方树')}
                        </button>

                        {isTeacher && (
                          <button
                            onClick={() => {
                              setPermissionError(null);
                              void onLoadPermissions(course).catch(
                                (loadError) => {
                                  setPermissionError(
                                    loadError instanceof Error
                                      ? loadError.message
                                      : String(loadError),
                                  );
                                },
                              );
                            }}
                            style={{
                              border: '1px solid #cfddd4',
                              borderRadius: '12px',
                              background: '#fbfdf9',
                              color: '#4f655d',
                              padding: '9px 14px',
                              cursor: 'pointer',
                              fontWeight: 700,
                            }}
                          >
                            {ts('授权学生编辑')}
                          </button>
                        )}

                        {isTeacher && (
                          <button
                            onClick={() => {
                              const confirmed = window.confirm(
                                `确定删除课程「${course.title}」吗？这会同时删除官方树、个人分支、节点、连线和测评数据，无法撤销。`,
                              );
                              if (!confirmed) return;

                              setDeleteError(null);
                              setDeletingCourseId(course.id);
                              void onDeleteCourse(course)
                                .catch((deleteCourseError) => {
                                  setDeleteError({
                                    courseId: course.id,
                                    message:
                                      deleteCourseError instanceof Error
                                        ? deleteCourseError.message
                                        : String(deleteCourseError),
                                  });
                                })
                                .finally(() => {
                                  setDeletingCourseId(null);
                                });
                            }}
                            disabled={deletingCourseId === course.id}
                            style={{
                              border: '1px solid #e3c3c7',
                              borderRadius: '12px',
                              background: '#fffafa',
                              color: '#b95d66',
                              padding: '9px 14px',
                              cursor:
                                deletingCourseId === course.id
                                  ? 'not-allowed'
                                  : 'pointer',
                              fontWeight: 700,
                            }}
                          >
                            {deletingCourseId === course.id
                              ? ts('删除中...')
                              : ts('删除课程')}
                          </button>
                        )}
                      </div>

                      {deleteError?.courseId === course.id && (
                        <div
                          style={{
                            marginTop: '12px',
                            borderRadius: '12px',
                            border: '1px solid #e8c3c8',
                            background: '#fbf1f1',
                            color: '#b95d66',
                            padding: '10px 12px',
                            fontSize: '13px',
                          }}
                        >
                          {deleteError.message}
                        </div>
                      )}

                      {permissionsCourseId === course.id && isTeacher && (
                        <div
                          style={{
                            marginTop: '16px',
                            borderRadius: '16px',
                            border: '1px solid #dbe5de',
                            background: '#f7faf7',
                            padding: '14px',
                          }}
                        >
                          <div style={{ fontWeight: 700, color: '#43574f' }}>
                            {ts('官方树编辑授权')}
                          </div>
                          <div
                            style={{
                              marginTop: '4px',
                              fontSize: '12px',
                              color: '#7f9689',
                              lineHeight: 1.6,
                            }}
                          >
                            {ts('开启后，该学生可以直接编辑本课程官方树。')}
                          </div>

                          {permissionError && (
                            <div
                              style={{
                                marginTop: '10px',
                                borderRadius: '12px',
                                border: '1px solid #e8c3c8',
                                background: '#fbf1f1',
                                color: '#b95d66',
                                padding: '10px 12px',
                                fontSize: '13px',
                              }}
                            >
                              {permissionError}
                            </div>
                          )}

                          <div
                            style={{
                              marginTop: '12px',
                              display: 'grid',
                              gap: '10px',
                            }}
                          >
                            {permissionsLoading ? (
                              <div
                                style={{
                                  borderRadius: '12px',
                                  border: '1px dashed #d3ddd6',
                                  padding: '12px',
                                  color: '#7f9689',
                                  fontSize: '13px',
                                  background: '#fcfefb',
                                }}
                              >
                                {ts('正在加载学生列表...')}
                              </div>
                            ) : permissions.length > 0 ? (
                              permissions.map((permission) => (
                                <label
                                  key={permission.studentUserId}
                                  style={{
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'center',
                                    gap: '12px',
                                    border: '1px solid #dce5de',
                                    borderRadius: '14px',
                                    padding: '12px 14px',
                                    background: '#fcfefb',
                                  }}
                                >
                                  <span>
                                    <span
                                      style={{
                                        display: 'block',
                                        fontWeight: 700,
                                        color: '#43574f',
                                      }}
                                    >
                                      {permission.displayName}
                                    </span>
                                    <span
                                      style={{
                                        display: 'block',
                                        marginTop: '3px',
                                        fontSize: '12px',
                                        color: '#7f9689',
                                      }}
                                    >
                                      {permission.email}
                                    </span>
                                  </span>
                                  <input
                                    type="checkbox"
                                    checked={permission.canEditOfficialTree}
                                    onChange={(event) => {
                                      setPermissionError(null);
                                      void onSetOfficialEditPermission(
                                        course,
                                        permission.studentUserId,
                                        event.target.checked,
                                      ).catch((permissionUpdateError) => {
                                        setPermissionError(
                                          permissionUpdateError instanceof Error
                                            ? permissionUpdateError.message
                                            : String(permissionUpdateError),
                                        );
                                      });
                                    }}
                                    style={{ width: '16px', height: '16px' }}
                                  />
                                </label>
                              ))
                            ) : (
                              <div
                                style={{
                                  borderRadius: '12px',
                                  border: '1px dashed #d3ddd6',
                                  padding: '12px',
                                  color: '#7f9689',
                                  fontSize: '13px',
                                  background: '#fcfefb',
                                }}
                              >
                                {ts('暂无学生账号。')}
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  ))
                ) : (
                  <div
                    style={{
                      border: '1px dashed #d0ddd4',
                      borderRadius: '18px',
                      background: '#fbfdf9',
                      padding: '28px 20px',
                      color: '#7f9689',
                      textAlign: 'center',
                      lineHeight: 1.7,
                    }}
                  >
                    {loading
                      ? ts('正在加载课程...')
                      : ts('还没有可显示的课程。')}
                  </div>
                )}
              </div>
            </div>
          </section>
        </section>
      </main>
    </div>
  );
}

export default CourseDashboard;
