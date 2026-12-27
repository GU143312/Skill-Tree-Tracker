export type UserRole = 'teacher' | 'student';

export type AuthUser = {
  userId: string;
  email: string;
  displayName: string;
  role: UserRole;
};

export type CourseSummary = {
  studio?: boolean;
  hasDraft?: boolean;
  sourceKey?: string | null;
  sourceVersion?: string | null;
  timeZone?: string;
  id: string;
  title: string;
  description?: string | null;
  ownerUserId: string;
  status: 'draft' | 'published' | 'archived';
  myPersonalTreeId?: string | null;
  audience?: 'open' | 'enrolled';
  updatedAt?: string;
  isEnrolled?: boolean;
  myGroup?: { id: string; name: string; targetDate: string | null } | null;
  _count?: { groups: number; studentPermissions: number };
  officialTreeId: string;
  officialTree: {
    id: string;
    title: string;
    description?: string | null;
    isPublic: boolean;
    treeType: string;
    revision?: number;
    _count?: { nodes: number };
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
