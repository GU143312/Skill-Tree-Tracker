import { ApiError } from './api';

export type ApiEdgeRecord = {
  id: string;
  sourceNodeId: string;
  targetNodeId: string;
};

export type ApiNodeRecord = {
  id: string;
  title: string;
  metadata?: {
    position?: { x: number; y: number };
    label?: string;
    subtitle?: string;
    description?: string;
    status?: 'locked' | 'available' | 'mastered';
  } | null;
};

export type ApiTreeGraphRecord = {
  id: string;
  title: string;
  description?: string | null;
  treeType: string;
  accessMode: 'readonly' | 'editable';
  nodes: ApiNodeRecord[];
  edges: ApiEdgeRecord[];
};

type CreateTreeEdgeParams = {
  apiBaseUrl: string;
  token: string;
  treeId: string;
  sourceNodeId: string;
  targetNodeId: string;
};

type CreateTreeNodeParams = {
  apiBaseUrl: string;
  token: string;
  treeId: string;
  title: string;
  metadata?: Record<string, unknown>;
};

type DeleteTreeNodeParams = {
  apiBaseUrl: string;
  token: string;
  treeId: string;
  nodeId: string;
};

type UpdateTreeNodeParams = {
  apiBaseUrl: string;
  token: string;
  treeId: string;
  nodeId: string;
  title: string;
  metadata?: Record<string, unknown>;
};

type DeleteTreeEdgeParams = {
  apiBaseUrl: string;
  token: string;
  treeId: string;
  edgeId: string;
};

type ImportTreeDraftParams = {
  apiBaseUrl: string;
  token: string;
  treeId: string;
  draftId: string;
  mode: 'append' | 'replace';
};

async function readErrorMessage(response: Response) {
  try {
    const payload = (await response.json()) as {
      message?: string | string[];
      error?: string;
    };

    if (Array.isArray(payload.message)) {
      return payload.message.join(' | ');
    }

    if (typeof payload.message === 'string' && payload.message.trim()) {
      return payload.message;
    }

    if (typeof payload.error === 'string' && payload.error.trim()) {
      return payload.error;
    }
  } catch {
    // ignore json parse failure and fall back to status text
  }

  return response.statusText || `HTTP ${response.status}`;
}

export async function createTreeEdge({
  apiBaseUrl,
  token,
  treeId,
  sourceNodeId,
  targetNodeId,
}: CreateTreeEdgeParams): Promise<ApiEdgeRecord> {
  const response = await fetch(`${apiBaseUrl}/trees/${treeId}/edges`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ sourceNodeId, targetNodeId }),
  });

  if (!response.ok) {
    const message = await readErrorMessage(response);
    throw new ApiError(response.status, message || '创建依赖边失败');
  }

  return (await response.json()) as ApiEdgeRecord;
}

export async function createTreeNode({
  apiBaseUrl,
  token,
  treeId,
  title,
  metadata,
}: CreateTreeNodeParams): Promise<ApiNodeRecord> {
  const response = await fetch(`${apiBaseUrl}/trees/${treeId}/nodes`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ title, metadata }),
  });

  if (!response.ok) {
    const message = await readErrorMessage(response);
    throw new ApiError(response.status, message || '创建节点失败');
  }

  return (await response.json()) as ApiNodeRecord;
}

export async function deleteTreeNode({
  apiBaseUrl,
  token,
  treeId,
  nodeId,
}: DeleteTreeNodeParams): Promise<{ deletedNodeId: string }> {
  const response = await fetch(`${apiBaseUrl}/trees/${treeId}/nodes/${nodeId}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    const message = await readErrorMessage(response);
    throw new ApiError(response.status, message || '删除节点失败');
  }

  return (await response.json()) as { deletedNodeId: string };
}

export async function updateTreeNode({
  apiBaseUrl,
  token,
  treeId,
  nodeId,
  title,
  metadata,
}: UpdateTreeNodeParams): Promise<ApiNodeRecord> {
  const response = await fetch(`${apiBaseUrl}/trees/${treeId}/nodes/${nodeId}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ title, metadata }),
  });

  if (!response.ok) {
    const message = await readErrorMessage(response);
    throw new ApiError(response.status, message || '更新节点失败');
  }

  return (await response.json()) as ApiNodeRecord;
}

export async function deleteTreeEdge({
  apiBaseUrl,
  token,
  treeId,
  edgeId,
}: DeleteTreeEdgeParams): Promise<{ deletedEdgeId: string }> {
  const response = await fetch(`${apiBaseUrl}/trees/${treeId}/edges/${edgeId}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    const message = await readErrorMessage(response);
    throw new ApiError(response.status, message || '删除连线失败');
  }

  return (await response.json()) as { deletedEdgeId: string };
}

export async function importTreeDraft({
  apiBaseUrl,
  token,
  treeId,
  draftId,
  mode,
}: ImportTreeDraftParams): Promise<ApiTreeGraphRecord> {
  const response = await fetch(`${apiBaseUrl}/trees/${treeId}/drafts/import`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ draftId, mode }),
  });

  if (!response.ok) {
    const message = await readErrorMessage(response);
    throw new ApiError(response.status, message || '导入课程大纲失败');
  }

  return (await response.json()) as ApiTreeGraphRecord;
}
