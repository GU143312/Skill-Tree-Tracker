import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CourseDashboard from './CourseDashboard';
import type {
  AuthUser,
  CourseSummary,
  StudentOfficialEditPermission,
} from '../types/app';

function buildCourse(): CourseSummary {
  return {
    id: 'course-1',
    title: 'Web Development',
    description: 'Core web course',
    ownerUserId: 'teacher-1',
    status: 'draft',
    officialTreeId: 'tree-1',
    officialTree: {
      id: 'tree-1',
      title: 'Official Tree',
      description: 'Official',
      isPublic: true,
      treeType: 'official',
    },
    owner: {
      id: 'teacher-1',
      displayName: 'Teacher',
      email: 'teacher@example.com',
    },
  };
}

function renderDashboard(user: AuthUser) {
  const course = buildCourse();
  const permissions: StudentOfficialEditPermission[] = [
    {
      studentUserId: 'student-1',
      displayName: 'Student A',
      email: 'student@example.com',
      canEditOfficialTree: false,
    },
  ];

  const handlers = {
    onRefresh: vi.fn().mockResolvedValue(undefined),
    onLogout: vi.fn(),
    onOpenOfficialTree: vi.fn(),
    onCreateCourse: vi.fn().mockResolvedValue(undefined),
    onDeleteCourse: vi.fn().mockResolvedValue(undefined),
    onLoadPermissions: vi.fn().mockResolvedValue(undefined),
    onSetOfficialEditPermission: vi.fn().mockResolvedValue(undefined),
  };

  render(
    <CourseDashboard
      user={user}
      courses={[course]}
      loading={false}
      error={null}
      permissionsCourseId={null}
      permissions={permissions}
      permissionsLoading={false}
      {...handlers}
    />,
  );

  return handlers;
}

describe('CourseDashboard role flows', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('shows teacher management actions for teacher users', () => {
    const handlers = renderDashboard({
      userId: 'teacher-1',
      email: 'teacher@example.com',
      displayName: 'Teacher',
      role: 'teacher',
    });

    expect(screen.getByText('新建课程')).not.toBeNull();
    const permissionButton = screen.getByText('授权学生编辑');
    fireEvent.click(permissionButton);
    expect(handlers.onLoadPermissions).toHaveBeenCalledTimes(1);
  });

  it('lets students open the official tree and hides teacher-only permission action', () => {
    const handlers = renderDashboard({
      userId: 'student-1',
      email: 'student@example.com',
      displayName: 'Student',
      role: 'student',
    });

    expect(screen.getByText('查看官方树')).not.toBeNull();
    fireEvent.click(screen.getByText('查看官方树'));
    expect(handlers.onOpenOfficialTree).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('授权学生编辑')).toBeNull();
    expect(screen.queryByText('删除课程')).toBeNull();
  });

  it('lets teachers delete a course after confirmation', () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const handlers = renderDashboard({
      userId: 'teacher-1',
      email: 'teacher@example.com',
      displayName: 'Teacher',
      role: 'teacher',
    });

    fireEvent.click(screen.getByText('删除课程'));

    expect(confirmSpy).toHaveBeenCalledWith(
      expect.stringContaining('官方树、个人分支、节点、连线和测评数据'),
    );
    expect(handlers.onDeleteCourse).toHaveBeenCalledTimes(1);
  });

  it('does not delete a course when the teacher cancels confirmation', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    const handlers = renderDashboard({
      userId: 'teacher-1',
      email: 'teacher@example.com',
      displayName: 'Teacher',
      role: 'teacher',
    });

    fireEvent.click(screen.getByText('删除课程'));

    expect(handlers.onDeleteCourse).not.toHaveBeenCalled();
  });

});
