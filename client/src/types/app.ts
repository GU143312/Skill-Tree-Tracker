export type UserRole = 'teacher' | 'student';

export type AuthUser = {
  userId: string;
  email: string;
  displayName: string;
  role: UserRole;
};

export type CourseSummary = {
  id: string;
  title: string;
  description?: string | null;
  ownerUserId: string;
  status: 'draft' | 'published' | 'archived';
  myPersonalTreeId?: string | null;
  officialTreeId: string;
  officialTree: {
    id: string;
    title: string;
    description?: string | null;
    isPublic: boolean;
    treeType: string;
  };
  owner?: {
    id: string;
    displayName: string;
    email?: string;
  };
  canEditOfficialTree?: boolean;
};

export type StudentOfficialEditPermission = {
  studentUserId: string;
  displayName: string;
  email: string;
  canEditOfficialTree: boolean;
};
