import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { HocuspocusProvider } from '@hocuspocus/provider';
import ReactFlow, {
  Background,
  Controls,
  MarkerType,
  applyEdgeChanges,
  applyNodeChanges,
} from 'reactflow';
import 'reactflow/dist/style.css';
import * as Y from 'yjs';
import type {
  Connection,
  Edge,
  EdgeChange,
  Node,
  NodeChange,
  NodeTypes,
} from 'reactflow';

import SkillNode, {
  type SkillNodeData,
  type SkillNodeStatus,
} from './SkillNode';
import AssessmentPanel from './AssessmentPanel';
import type { AuthUser, CourseSummary } from '../types/app';
import {
  createTreeEdge,
  createTreeNode,
  deleteTreeEdge,
  deleteTreeNode,
  importTreeDraft,
  updateTreeNode,
  type ApiTreeGraphRecord,
} from '../lib/treeApi';
import { ApiError, buildAuthHeaders, fetchJson } from '../lib/api';
import { useI18n } from '../lib/i18n';

type FlowSnapshot = {
  nodes: Node[];
  edges: Edge[];
};

type SelectedNodeInfo = {
  id: string;
  label: string;
  subtitle?: string;
  description?: string;
  status?: SkillNodeStatus;
};

type SelectedEdgeInfo = {
  id: string;
  source: string;
  target: string;
};

type NodeEditDraft = {
  label: string;
  subtitle: string;
  description: string;
  status: SkillNodeStatus;
};

type SkillTreeDraft = {
  id: string;
  topic: string;
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  durationWeeks: number;
  createdBy: string;
  nodes: Array<{ id: string; title: string; description: string }>;
  edges: Array<{ sourceId: string; targetId: string }>;
  generationMode: 'ai' | 'mock';
  warning?: string;
  createdAt: string;
  updatedAt: string;
};

type CollabConnectionStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'synced'
  | 'offline'
  | 'reconnecting'
  | 'disconnected'
  | 'error';

type PresenceStatus = 'online' | 'offline';

type PresenceMember = {
  clientId: number;
  userId: string;
  userName: string;
  userRole: string;
  status: PresenceStatus;
  lastSeenAt: string;
  isSelf: boolean;
};

type AwarenessState = {
  clientId: number;
  user?: Partial<{
    userId: string;
    userName: string;
    userRole: string;
  }>;
};

type CanvasFeedback = {
  tone: 'info' | 'success' | 'error';
  message: string;
};

type TranslateFn = (sourceText: string) => string;

type Props = {
  apiBaseUrl: string;
  collabUrl: string;
  token: string;
  user: AuthUser;
  course: CourseSummary;
  treeId: string;
  treeLabel: string;
  initialAccessMode: 'readonly' | 'editable';
  onBack: () => void;
  onAuthError: (message: string) => void;
};

const nodeTypes: NodeTypes = {
  skillNode: SkillNode,
};

const LOCAL_ORIGIN = 'react-flow-ui';
const BOOTSTRAP_ORIGIN = 'bootstrap';
const HISTORY_ORIGIN = 'history';
const MAX_HISTORY_ENTRIES = 50;
const emptySnapshot: FlowSnapshot = { nodes: [], edges: [] };
const initialSnapshot = JSON.stringify(emptySnapshot);
const MIN_SIDEBAR_WIDTH = 300;
const MAX_SIDEBAR_WIDTH = 560;

function toCollabUser(user: AuthUser) {
  return {
    userId: user.userId,
    userName: user.displayName,
    userRole: user.role,
  };
}

function createDefaultFlowEdge(edge: {
  id?: string;
  source: string;
  target: string;
}): Edge {
  return {
    id: edge.id ?? `edge-${edge.source}-${edge.target}`,
    source: edge.source,
    target: edge.target,
    style: {
      stroke: '#95ab9f',
      strokeWidth: 2.2,
      opacity: 0.92,
    },
    markerEnd: {
      type: MarkerType.ArrowClosed,
      color: '#95ab9f',
    },
    type: 'smoothstep',
  };
}

function normalizeNodes(nodes: Node[]): Node[] {
  return nodes.map((node, index) => {
    const rawData = (node.data ?? {}) as Partial<SkillNodeData> & {
      label?: string;
    };

    const defaultStatus: SkillNodeStatus =
      index === 0 ? 'mastered' : index === 1 ? 'available' : 'locked';

    return {
      ...node,
      type: 'skillNode',
      data: {
        label: rawData.label ?? 'Untitled Node',
        subtitle: rawData.subtitle ?? `Step ${index + 1}`,
        description: rawData.description,
        status: rawData.status ?? defaultStatus,
      } satisfies SkillNodeData,
    };
  });
}

function normalizeEdges(edges: Edge[]): Edge[] {
  return edges.map((edge) =>
    createDefaultFlowEdge({
      id: edge.id,
      source: edge.source,
      target: edge.target,
    }),
  );
}

function mapApiTreeToFlowSnapshot(tree: ApiTreeGraphRecord): FlowSnapshot {
  const mappedNodes: Node[] = tree.nodes.map((node, index) => ({
    id: node.id,
    type: 'skillNode',
    position: node.metadata?.position ?? {
      x: 80 + index * 220,
      y: 120 + (index % 2) * 140,
    },
    data: {
      label: node.metadata?.label ?? node.title,
      subtitle: node.metadata?.subtitle ?? `Step ${index + 1}`,
      description: node.metadata?.description,
      status:
        node.metadata?.status ??
        (index === 0 ? 'mastered' : index === 1 ? 'available' : 'locked'),
    } satisfies SkillNodeData,
  }));

  return {
    nodes: normalizeNodes(mappedNodes),
    edges: normalizeEdges(
      tree.edges.map((edge) => ({
        id: edge.id,
        source: edge.sourceNodeId,
        target: edge.targetNodeId,
      })),
    ),
  };
}

function parseSnapshot(snapshot: string): FlowSnapshot | null {
  try {
    return JSON.parse(snapshot) as FlowSnapshot;
  } catch {
    return null;
  }
}

function cloneSnapshot(snapshot: FlowSnapshot): FlowSnapshot {
  return JSON.parse(JSON.stringify(snapshot)) as FlowSnapshot;
}

function serializeSnapshot(snapshot: FlowSnapshot) {
  return JSON.stringify(snapshot);
}

function getCurrentSnapshot(nodes: Node[], edges: Edge[]): FlowSnapshot {
  return cloneSnapshot({ nodes, edges });
}

function isFormElement(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    !!target.closest('input, textarea, select, [contenteditable="true"]')
  );
}

function reconcileSnapshotWithBackend(
  incomingSnapshot: FlowSnapshot,
  backendSnapshot: FlowSnapshot,
) {
  const validNodeIds = new Set(backendSnapshot.nodes.map((node) => node.id));
  const incomingNodeIds = new Set(incomingSnapshot.nodes.map((node) => node.id));
  const sanitizedNodes = incomingSnapshot.nodes.filter((node) =>
    validNodeIds.has(node.id),
  );
  let repaired = sanitizedNodes.length !== incomingSnapshot.nodes.length;

  for (const backendNode of backendSnapshot.nodes) {
    if (!incomingNodeIds.has(backendNode.id)) {
      sanitizedNodes.push(backendNode);
      repaired = true;
    }
  }

  const sanitizedNodeIds = new Set(sanitizedNodes.map((node) => node.id));
  const sanitizedEdges = incomingSnapshot.edges.filter((edge) => {
    const isValid =
      sanitizedNodeIds.has(edge.source) && sanitizedNodeIds.has(edge.target);
    if (!isValid) repaired = true;
    return isValid;
  });

  const incomingEdgeKeys = new Set(
    sanitizedEdges.map((edge) => `${edge.source}:${edge.target}`),
  );
  for (const backendEdge of backendSnapshot.edges) {
    const edgeKey = `${backendEdge.source}:${backendEdge.target}`;
    if (!incomingEdgeKeys.has(edgeKey)) {
      sanitizedEdges.push(backendEdge);
      repaired = true;
    }
  }

  return {
    repaired,
    snapshot: {
      nodes: normalizeNodes(sanitizedNodes),
      edges: normalizeEdges(sanitizedEdges),
    },
  };
}

function hasUnknownNodesComparedToBackend(
  incomingSnapshot: FlowSnapshot,
  backendSnapshot: FlowSnapshot,
) {
  const validNodeIds = new Set(backendSnapshot.nodes.map((node) => node.id));
  return incomingSnapshot.nodes.some((node) => !validNodeIds.has(node.id));
}

function getNextManualNodePosition(currentNodes: Node[], anchorNodeId?: string) {
  const anchorNode = anchorNodeId
    ? currentNodes.find((node) => node.id === anchorNodeId)
    : null;

  if (anchorNode) {
    return {
      x: anchorNode.position.x + 260,
      y: anchorNode.position.y,
    };
  }

  const index = currentNodes.length;
  return {
    x: 120 + (index % 4) * 260,
    y: 100 + Math.floor(index / 4) * 180,
  };
}

function getSyncStatusLabel(status: CollabConnectionStatus, ts: TranslateFn) {
  switch (status) {
    case 'synced':
      return ts('已同步');
    case 'connected':
      return ts('已连接');
    case 'connecting':
      return ts('连接中');
    case 'reconnecting':
      return ts('重连中');
    case 'offline':
      return ts('离线');
    case 'disconnected':
      return ts('已断开');
    case 'error':
      return ts('连接异常');
    default:
      return ts('等待连接');
  }
}

function getConnectionFeedback(
  status: Exclude<CollabConnectionStatus, 'idle'>,
  ts: TranslateFn,
  reason?: string,
) {
  if (reason) return reason;

  switch (status) {
    case 'synced':
      return ts('已恢复同步');
    case 'connected':
      return ts('协作服务已连接');
    case 'connecting':
      return ts('正在连接协作服务');
    case 'reconnecting':
      return ts('正在重连协作服务');
    case 'offline':
      return ts('浏览器离线');
    case 'disconnected':
      return ts('协作连接已断开');
    case 'error':
      return ts('协作连接异常');
  }
}

function formatTimeLabel(value: string | null | undefined, ts: TranslateFn) {
  if (!value) return ts('暂无');
  return new Date(value).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function normalizeCollabUser(
  user: Partial<{ userId: string; userName: string; userRole: string }> | undefined,
  fallback: ReturnType<typeof toCollabUser>,
) {
  return {
    userId: user?.userId?.trim() || fallback.userId,
    userName: user?.userName?.trim() || fallback.userName,
    userRole: user?.userRole?.trim() || fallback.userRole,
  };
}

function presenceMemberKey(member: Pick<PresenceMember, 'clientId' | 'userId'>) {
  return `${member.clientId}:${member.userId}`;
}

function buildPresenceMembers({
  states,
  previousMembers,
  selfClientId,
  selfUser,
  at,
}: {
  states: AwarenessState[];
  previousMembers: PresenceMember[];
  selfClientId: number;
  selfUser: ReturnType<typeof toCollabUser>;
  at: string;
}) {
  const nextMembers = new Map<string, PresenceMember>();
  const seenOnlineKeys = new Set<string>();

  for (const state of states) {
    if (!state.user && state.clientId !== selfClientId) continue;

    const currentUser = normalizeCollabUser(state.user, selfUser);
    const member: PresenceMember = {
      clientId: state.clientId,
      userId: currentUser.userId,
      userName: currentUser.userName,
      userRole: currentUser.userRole,
      status: 'online',
      lastSeenAt: at,
      isSelf: state.clientId === selfClientId,
    };
    const key = presenceMemberKey(member);
    seenOnlineKeys.add(key);
    nextMembers.set(key, member);
  }

  const selfMember: PresenceMember = {
    clientId: selfClientId,
    userId: selfUser.userId,
    userName: selfUser.userName,
    userRole: selfUser.userRole,
    status: 'online',
    lastSeenAt: at,
    isSelf: true,
  };
  const selfKey = presenceMemberKey(selfMember);
  seenOnlineKeys.add(selfKey);
  nextMembers.set(selfKey, selfMember);

  for (const previousMember of previousMembers) {
    const key = presenceMemberKey(previousMember);
    if (seenOnlineKeys.has(key)) continue;

    nextMembers.set(key, {
      ...previousMember,
      status: 'offline',
      lastSeenAt:
        previousMember.status === 'online' ? at : previousMember.lastSeenAt,
      isSelf: previousMember.clientId === selfClientId,
    });
  }

  return Array.from(nextMembers.values()).sort((a, b) => {
    if (a.isSelf !== b.isSelf) return a.isSelf ? -1 : 1;
    if (a.status !== b.status) return a.status === 'online' ? -1 : 1;
    return a.userName.localeCompare(b.userName);
  });
}

function getCanvasFeedbackColors(tone: CanvasFeedback['tone']) {
  if (tone === 'success') {
    return { background: '#ecfdf3', border: '#b2dcc1', color: '#567c66' };
  }

  if (tone === 'error') {
    return { background: '#fbf1f1', border: '#dfb1b7', color: '#b95d66' };
  }

  return { background: '#edf4ef', border: '#bfd3c7', color: '#7f9b8f' };
}

function getNodeStatusMeta(status: SkillNodeStatus | undefined, ts: TranslateFn) {
  switch (status) {
    case 'mastered':
      return {
        label: ts('Mastered'),
        background: '#4f7f61',
        border: '#4f7f61',
        color: '#ffffff',
      };
    case 'available':
      return {
        label: ts('Available'),
        background: '#f3f9f4',
        border: '#bdd7c4',
        color: '#406a52',
      };
    case 'locked':
    default:
      return {
        label: ts('Locked'),
        background: '#dde5df',
        border: '#c2ccc4',
        color: '#5c6c63',
      };
  }
}

function getSyncStatusMeta(status: CollabConnectionStatus) {
  switch (status) {
    case 'synced':
      return {
        background: '#e8f6ed',
        border: '#b9d8c1',
        color: '#4d7a5c',
      };
    case 'connected':
    case 'connecting':
    case 'reconnecting':
      return {
        background: '#eef5f0',
        border: '#cad8cf',
        color: '#5d7568',
      };
    case 'offline':
    case 'disconnected':
    case 'error':
    case 'idle':
    default:
      return {
        background: '#f3f4f1',
        border: '#d8ddd9',
        color: '#6d7a73',
      };
  }
}

function toSelectedNodeInfo(node: Node): SelectedNodeInfo {
  const data = node.data as SkillNodeData;
  return {
    id: node.id,
    label: data.label,
    subtitle: data.subtitle,
    description: data.description,
    status: data.status,
  };
}

function toNodeEditDraft(node: Node): NodeEditDraft {
  const data = node.data as SkillNodeData;
  return {
    label: data.label,
    subtitle: data.subtitle ?? '',
    description: data.description ?? '',
    status: data.status ?? 'locked',
  };
}

function TreeWorkspace({
  apiBaseUrl,
  collabUrl,
  token,
  user,
  course,
  treeId,
  treeLabel,
  initialAccessMode,
  onBack,
  onAuthError,
}: Props) {
  const { ts } = useI18n();
  const [treeAccessMode, setTreeAccessMode] =
    useState<'readonly' | 'editable'>(initialAccessMode);
  const readonly = treeAccessMode !== 'editable';
  const isTeacher = user.role === 'teacher';
  const isStudent = user.role === 'student';
  const canUseAssessmentPanel = user.role === 'teacher' || user.role === 'student';
  const collabUser = useMemo(() => toCollabUser(user), [user]);
  const activeTreeId = treeId;
  const documentName = activeTreeId.startsWith('tree:')
    ? activeTreeId
    : `tree:${activeTreeId}`;

  const [nodes, setNodes] = useState<Node[]>(emptySnapshot.nodes);
  const [edges, setEdges] = useState<Edge[]>(emptySnapshot.edges);
  const [syncStatus, setSyncStatus] = useState<CollabConnectionStatus>('idle');
  const [treeStatus, setTreeStatus] = useState<'loading' | 'ready' | 'error'>(
    'loading',
  );
  const [treeError, setTreeError] = useState<string | null>(null);
  const [selectedNode, setSelectedNode] = useState<SelectedNodeInfo | null>(null);
  const [selectedEdge, setSelectedEdge] = useState<SelectedEdgeInfo | null>(null);
  const [nodeEditDraft, setNodeEditDraft] = useState<NodeEditDraft>({
    label: '',
    subtitle: '',
    description: '',
    status: 'locked',
  });
  const [presenceMembers, setPresenceMembers] = useState<PresenceMember[]>([]);
  const [lastConnectionFeedback, setLastConnectionFeedback] =
    useState(ts('等待连接协作服务'));
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [isCreatingEdge, setIsCreatingEdge] = useState(false);
  const [canvasFeedback, setCanvasFeedback] = useState<CanvasFeedback | null>(null);
  const [isMutatingNode, setIsMutatingNode] = useState(false);
  const [pendingDraftImport, setPendingDraftImport] =
    useState<SkillTreeDraft | null>(null);
  const [historyVersion, setHistoryVersion] = useState(0);
  const [sidebarWidth, setSidebarWidth] = useState(readonly ? 340 : 390);
  const [isResizingSidebar, setIsResizingSidebar] = useState(false);
  const visibleNodes = useMemo(() => nodes, [nodes]);
  const nodeLabelById = useMemo(() => {
    const labelMap = new Map<string, string>();
    for (const node of nodes) {
      const data = (node.data ?? {}) as Partial<SkillNodeData>;
      const label = typeof data.label === 'string' ? data.label : '';
      labelMap.set(node.id, label || node.id);
    }
    return labelMap;
  }, [nodes]);

  const sharedFlowRef = useRef<Y.Map<string> | null>(null);
  const nodesRef = useRef<Node[]>(emptySnapshot.nodes);
  const edgesRef = useRef<Edge[]>(emptySnapshot.edges);
  const backendSnapshotRef = useRef<FlowSnapshot>(emptySnapshot);
  const lastSnapshotRef = useRef(initialSnapshot);
  const syncStatusRef = useRef<CollabConnectionStatus>('idle');
  const presenceMembersRef = useRef<PresenceMember[]>([]);
  const historyPastRef = useRef<FlowSnapshot[]>([]);
  const historyFutureRef = useRef<FlowSnapshot[]>([]);
  const dragStartSnapshotRef = useRef<FlowSnapshot | null>(null);
  const nodePositionPersistVersionRef = useRef<Map<string, number>>(new Map());
  const sidebarDragStartRef = useRef<{ x: number; width: number } | null>(null);
  const workspaceLayoutRef = useRef<HTMLDivElement | null>(null);
  const canUseHistory = !readonly || isStudent;
  const historyCounts = useMemo(() => {
    void historyVersion;
    return {
      past: historyPastRef.current.length,
      future: historyFutureRef.current.length,
    };
  }, [historyVersion]);
  const canUndo = canUseHistory && historyCounts.past > 0;
  const canRedo = canUseHistory && historyCounts.future > 0;

  const bumpHistoryVersion = useCallback(() => {
    setHistoryVersion((version) => version + 1);
  }, []);

  const resetHistory = useCallback(() => {
    historyPastRef.current = [];
    historyFutureRef.current = [];
    dragStartSnapshotRef.current = null;
    bumpHistoryVersion();
  }, [bumpHistoryVersion]);

  const pushHistorySnapshot = useCallback(
    (previousSnapshot: FlowSnapshot) => {
      const currentSnapshot = getCurrentSnapshot(
        nodesRef.current,
        edgesRef.current,
      );

      if (
        serializeSnapshot(previousSnapshot) === serializeSnapshot(currentSnapshot)
      ) {
        return;
      }

      historyPastRef.current = [
        ...historyPastRef.current.slice(-(MAX_HISTORY_ENTRIES - 1)),
        cloneSnapshot(previousSnapshot),
      ];
      historyFutureRef.current = [];
      bumpHistoryVersion();
    },
    [bumpHistoryVersion],
  );

  const updateBackendSnapshot = useCallback(
    (nextNodes: Node[], nextEdges: Edge[]) => {
      backendSnapshotRef.current = getCurrentSnapshot(nextNodes, nextEdges);
    },
    [],
  );

  const fetchAuthoritativeTreeSnapshot = useCallback(async () => {
    const treeGraph = await fetchJson<ApiTreeGraphRecord>(
      `${apiBaseUrl}/trees/${activeTreeId}`,
      {
        headers: buildAuthHeaders(token),
      },
    );
    const nextSnapshot = mapApiTreeToFlowSnapshot(treeGraph);
    setTreeAccessMode(treeGraph.accessMode);
    updateBackendSnapshot(nextSnapshot.nodes, nextSnapshot.edges);
    return nextSnapshot;
  }, [activeTreeId, apiBaseUrl, token, updateBackendSnapshot]);

  useEffect(() => {
    setTreeAccessMode(initialAccessMode);
  }, [initialAccessMode, treeId]);

  const clampSidebarWidth = useCallback(
    (nextWidth: number) => {
      const containerWidth =
        workspaceLayoutRef.current?.clientWidth ?? window.innerWidth;
      const maxByContainer = Math.max(
        MIN_SIDEBAR_WIDTH,
        Math.min(MAX_SIDEBAR_WIDTH, containerWidth - 420),
      );
      return Math.min(maxByContainer, Math.max(MIN_SIDEBAR_WIDTH, nextWidth));
    },
    [],
  );

  useEffect(() => {
    setSidebarWidth((current) =>
      clampSidebarWidth(current || (readonly ? 340 : 390)),
    );
  }, [clampSidebarWidth, readonly]);

  const beginResizeSidebar = useCallback(
    (clientX: number) => {
      sidebarDragStartRef.current = { x: clientX, width: sidebarWidth };
      setIsResizingSidebar(true);
    },
    [sidebarWidth],
  );

  const handleSidebarResizeMouseDown = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      event.preventDefault();
      beginResizeSidebar(event.clientX);
    },
    [beginResizeSidebar],
  );

  const handleSidebarResizeTouchStart = useCallback(
    (event: React.TouchEvent<HTMLDivElement>) => {
      const touch = event.touches[0];
      if (!touch) return;
      beginResizeSidebar(touch.clientX);
    },
    [beginResizeSidebar],
  );

  useEffect(() => {
    if (!isResizingSidebar) return;

    const previousCursor = document.body.style.cursor;
    const previousUserSelect = document.body.style.userSelect;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const applyDrag = (clientX: number) => {
      const dragStart = sidebarDragStartRef.current;
      if (!dragStart) return;
      const deltaX = clientX - dragStart.x;
      setSidebarWidth(clampSidebarWidth(dragStart.width - deltaX));
    };

    const onMouseMove = (event: MouseEvent) => {
      applyDrag(event.clientX);
    };

    const onTouchMove = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (!touch) return;
      applyDrag(touch.clientX);
    };

    const stopResize = () => {
      sidebarDragStartRef.current = null;
      setIsResizingSidebar(false);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', stopResize);
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', stopResize);

    return () => {
      document.body.style.cursor = previousCursor;
      document.body.style.userSelect = previousUserSelect;
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', stopResize);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', stopResize);
    };
  }, [clampSidebarWidth, isResizingSidebar]);

  const applySnapshot = useCallback((snapshot: string) => {
    const parsedSnapshot = parseSnapshot(snapshot);
    if (!parsedSnapshot) return;

    const normalizedNodes = normalizeNodes(parsedSnapshot.nodes);
    const normalizedEdges = normalizeEdges(parsedSnapshot.edges);
    lastSnapshotRef.current = snapshot;
    nodesRef.current = normalizedNodes;
    edgesRef.current = normalizedEdges;
    setNodes(normalizedNodes);
    setEdges(normalizedEdges);
    resetHistory();
  }, [resetHistory]);

  const refreshCanvasFromBackend = useCallback(
    async (feedbackMessage?: string) => {
      const nextSnapshot = await fetchAuthoritativeTreeSnapshot();
      applySnapshot(JSON.stringify(nextSnapshot));
      if (feedbackMessage) {
        setCanvasFeedback({
          tone: 'info',
          message: feedbackMessage,
        });
      }
      return nextSnapshot;
    },
    [applySnapshot, fetchAuthoritativeTreeSnapshot],
  );

  const syncSnapshot = useCallback(
    (nextNodes: Node[], nextEdges: Edge[], origin = LOCAL_ORIGIN) => {
      const sharedFlow = sharedFlowRef.current;
      if (!sharedFlow) return;

      const snapshot = JSON.stringify({ nodes: nextNodes, edges: nextEdges });
      if (
        snapshot === lastSnapshotRef.current &&
        sharedFlow.get('snapshot') === snapshot
      ) {
        return;
      }

      lastSnapshotRef.current = snapshot;
      sharedFlow.doc?.transact(() => {
        sharedFlow.set('snapshot', snapshot);
      }, origin);
    },
    [],
  );

  const applyHistorySnapshot = useCallback(
    (snapshot: FlowSnapshot) => {
      const normalizedNodes = normalizeNodes(snapshot.nodes);
      const normalizedEdges = normalizeEdges(snapshot.edges);
      const serializedSnapshot = serializeSnapshot({
        nodes: normalizedNodes,
        edges: normalizedEdges,
      });

      nodesRef.current = normalizedNodes;
      edgesRef.current = normalizedEdges;
      lastSnapshotRef.current = serializedSnapshot;
      setNodes(normalizedNodes);
      setEdges(normalizedEdges);
      setSelectedNode(null);
      setSelectedEdge(null);

      if (!readonly) {
        syncSnapshot(normalizedNodes, normalizedEdges, HISTORY_ORIGIN);
      }
    },
    [readonly, syncSnapshot],
  );

  const handleUndo = useCallback(() => {
    if (!canUndo) return;

    const previousSnapshot = historyPastRef.current.at(-1);
    if (!previousSnapshot) return;

    historyPastRef.current = historyPastRef.current.slice(0, -1);
    historyFutureRef.current = [
      cloneSnapshot(getCurrentSnapshot(nodesRef.current, edgesRef.current)),
      ...historyFutureRef.current,
    ].slice(0, MAX_HISTORY_ENTRIES);
    applyHistorySnapshot(previousSnapshot);
    bumpHistoryVersion();
    setCanvasFeedback({
      tone: 'info',
      message: ts('已撤销画布变更。'),
    });
  }, [applyHistorySnapshot, bumpHistoryVersion, canUndo, ts]);

  const handleRedo = useCallback(() => {
    if (!canRedo) return;

    const nextSnapshot = historyFutureRef.current[0];
    if (!nextSnapshot) return;

    historyFutureRef.current = historyFutureRef.current.slice(1);
    historyPastRef.current = [
      ...historyPastRef.current.slice(-(MAX_HISTORY_ENTRIES - 1)),
      cloneSnapshot(getCurrentSnapshot(nodesRef.current, edgesRef.current)),
    ];
    applyHistorySnapshot(nextSnapshot);
    bumpHistoryVersion();
    setCanvasFeedback({
      tone: 'info',
      message: ts('已重做画布变更。'),
    });
  }, [applyHistorySnapshot, bumpHistoryVersion, canRedo, ts]);

  useEffect(() => {
    let cancelled = false;

    async function loadTree() {
      setTreeStatus('loading');
      setTreeError(null);

      try {
        const nextSnapshot = await fetchAuthoritativeTreeSnapshot();
        if (cancelled) return;

        applySnapshot(JSON.stringify(nextSnapshot));
        setTreeStatus('ready');
      } catch (error) {
        if (cancelled) return;
        if (error instanceof ApiError && error.status === 401) {
          onAuthError(ts('登录状态已失效，请重新登录。'));
          return;
        }

        setTreeStatus('error');
        setTreeError(error instanceof Error ? error.message : String(error));
      }
    }

    void loadTree();

    return () => {
      cancelled = true;
    };
  }, [
    applySnapshot,
    fetchAuthoritativeTreeSnapshot,
    onAuthError,
    ts,
  ]);

  useEffect(() => {
    if (treeStatus !== 'ready') return;

    const updateConnectionStatus = (
      status: Exclude<CollabConnectionStatus, 'idle'>,
      reason?: string,
    ) => {
      syncStatusRef.current = status;
      setSyncStatus(status);
      setLastConnectionFeedback(getConnectionFeedback(status, ts, reason));
      if (status === 'synced') {
        setLastSyncedAt(new Date().toISOString());
      }
    };

    const doc = new Y.Doc();
    const provider = new HocuspocusProvider({
      url: collabUrl,
      name: documentName,
      document: doc,
      token: JSON.stringify(collabUser),
    });

    provider.setAwarenessField('user', collabUser);
    provider.setAwarenessField('lastSeenAt', new Date().toISOString());

    const sharedFlow = doc.getMap<string>('skill-tree');
    sharedFlowRef.current = sharedFlow;

    const updatePresenceMembers = (states: AwarenessState[]) => {
      const at = new Date().toISOString();
      const members = buildPresenceMembers({
        states,
        previousMembers: presenceMembersRef.current,
        selfClientId: doc.clientID,
        selfUser: collabUser,
        at,
      });

      presenceMembersRef.current = members;
      setPresenceMembers(members);
    };

    const hydrateFromDocument = async () => {
      const backendSnapshot = backendSnapshotRef.current;
      const snapshot = sharedFlow.get('snapshot');
      if (typeof snapshot === 'string' && snapshot.length > 0) {
        const parsedSnapshot = parseSnapshot(snapshot);
        if (parsedSnapshot) {
          let currentBackendSnapshot = backendSnapshot;
          if (
            hasUnknownNodesComparedToBackend(
              parsedSnapshot,
              currentBackendSnapshot,
            )
          ) {
            try {
              currentBackendSnapshot = await fetchAuthoritativeTreeSnapshot();
            } catch {
              // keep existing baseline if refresh fails
            }
          }
          const reconciled = reconcileSnapshotWithBackend(
            parsedSnapshot,
            currentBackendSnapshot,
          );
          const nextSnapshot = JSON.stringify(reconciled.snapshot);
          applySnapshot(nextSnapshot);

          if (reconciled.repaired) {
            syncSnapshot(
              reconciled.snapshot.nodes,
              reconciled.snapshot.edges,
              BOOTSTRAP_ORIGIN,
            );
            setCanvasFeedback({
              tone: 'info',
              message:
                ts('已清理协作文档中的旧临时节点，并恢复为后端持久化技能树。'),
            });
          }
        }
        return;
      }

      syncSnapshot(
        backendSnapshot.nodes,
        backendSnapshot.edges,
        BOOTSTRAP_ORIGIN,
      );
    };

    const handleStatus = (event: { status: string }) => {
      if (event.status === 'connected') {
        updateConnectionStatus('connected');
        return;
      }

      if (event.status === 'connecting') {
        const nextStatus =
          syncStatusRef.current === 'disconnected' ||
          syncStatusRef.current === 'offline'
            ? 'reconnecting'
            : 'connecting';
        updateConnectionStatus(nextStatus);
        return;
      }

      if (event.status === 'disconnected') {
        updateConnectionStatus(
          navigator.onLine ? 'disconnected' : 'offline',
          navigator.onLine ? undefined : 'browser offline',
        );
        return;
      }

      updateConnectionStatus('error', `unknown provider status: ${event.status}`);
    };

    const handleSynced = () => {
      updateConnectionStatus('synced');
      void hydrateFromDocument();
    };

    const handleDisconnect = (event: { event?: CloseEvent }) => {
      updateConnectionStatus(
        navigator.onLine ? 'disconnected' : 'offline',
        event.event?.reason || (navigator.onLine ? undefined : 'browser offline'),
      );
    };

    const handleOffline = () => {
      updateConnectionStatus('offline', 'browser offline');
    };

    const handleOnline = () => {
      updateConnectionStatus('reconnecting', 'browser online');
    };

    const handleAwarenessChange = (event: { states: AwarenessState[] }) => {
      updatePresenceMembers(event.states);
    };

    const handleSharedFlowChange = (event: Y.YMapEvent<string>) => {
      if (
        event.transaction.origin === LOCAL_ORIGIN ||
        event.transaction.origin === BOOTSTRAP_ORIGIN ||
        event.transaction.origin === HISTORY_ORIGIN
      ) {
        return;
      }

      const snapshot = sharedFlow.get('snapshot');
      if (typeof snapshot === 'string' && snapshot !== lastSnapshotRef.current) {
        void (async () => {
          const parsedSnapshot = parseSnapshot(snapshot);
          if (!parsedSnapshot) return;

          let backendSnapshot = backendSnapshotRef.current;
          if (
            hasUnknownNodesComparedToBackend(parsedSnapshot, backendSnapshot)
          ) {
            try {
              backendSnapshot = await fetchAuthoritativeTreeSnapshot();
            } catch {
              // keep existing baseline if refresh fails
            }
          }

          const reconciled = reconcileSnapshotWithBackend(
            parsedSnapshot,
            backendSnapshot,
          );
          const nextSnapshot = JSON.stringify(reconciled.snapshot);
          applySnapshot(nextSnapshot);

          if (reconciled.repaired) {
            syncSnapshot(
              reconciled.snapshot.nodes,
              reconciled.snapshot.edges,
              BOOTSTRAP_ORIGIN,
            );
            setCanvasFeedback({
              tone: 'info',
              message:
                ts('已清理协作文档中的旧临时节点，并恢复为后端持久化技能树。'),
            });
          }
        })();
      }
    };

    provider.on('status', handleStatus);
    provider.on('synced', handleSynced);
    provider.on('disconnect', handleDisconnect);
    provider.on('awarenessChange', handleAwarenessChange);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    sharedFlow.observe(handleSharedFlowChange);
    updatePresenceMembers([{ clientId: doc.clientID, user: collabUser }]);

    return () => {
      sharedFlow.unobserve(handleSharedFlowChange);
      provider.off('status', handleStatus);
      provider.off('synced', handleSynced);
      provider.off('disconnect', handleDisconnect);
      provider.off('awarenessChange', handleAwarenessChange);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      provider.destroy();
      doc.destroy();
      sharedFlowRef.current = null;
    };
  }, [
    collabUrl,
    collabUser,
    documentName,
    applySnapshot,
    fetchAuthoritativeTreeSnapshot,
    syncSnapshot,
    treeStatus,
    ts,
  ]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (isFormElement(event.target)) return;
      if (!(event.ctrlKey || event.metaKey)) return;

      const key = event.key.toLowerCase();
      if (key === 'z' && event.shiftKey) {
        event.preventDefault();
        handleRedo();
        return;
      }

      if (key === 'z') {
        event.preventDefault();
        handleUndo();
        return;
      }

      if (key === 'y') {
        event.preventDefault();
        handleRedo();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleRedo, handleUndo]);

  const handleNodeDragStart = useCallback(() => {
    if (!canUseHistory) return;
    dragStartSnapshotRef.current = getCurrentSnapshot(
      nodesRef.current,
      edgesRef.current,
    );
  }, [canUseHistory]);

  const persistNodePosition = useCallback(
    async (
      nodeId: string,
      position: { x: number; y: number },
      persistVersion: number,
    ) => {
      const targetNode = nodesRef.current.find((node) => node.id === nodeId);
      if (!targetNode) return;

      const nodeData = targetNode.data as SkillNodeData;
      const nextLabel = nodeData.label?.trim() || targetNode.id;
      const nextSubtitle = nodeData.subtitle?.trim() || undefined;
      const nextDescription = nodeData.description?.trim() || undefined;
      const nextStatus = nodeData.status ?? 'locked';

      try {
        const updatedNode = await updateTreeNode({
          apiBaseUrl,
          token,
          treeId: activeTreeId,
          nodeId,
          title: nextLabel,
          metadata: {
            label: nextLabel,
            subtitle: nextSubtitle,
            description: nextDescription,
            status: nextStatus,
            position,
          },
        });

        if (
          nodePositionPersistVersionRef.current.get(nodeId) !== persistVersion
        ) {
          return;
        }

        setNodes((currentNodes) => {
          const nextNodes = currentNodes.map((node) => {
            if (node.id !== nodeId) return node;
            const currentData = node.data as SkillNodeData;
            return {
              ...node,
              // Keep the latest local drag position to avoid stale server echo snap-back.
              position: node.position,
              data: {
                ...currentData,
                label: updatedNode.metadata?.label ?? updatedNode.title,
                subtitle: updatedNode.metadata?.subtitle,
                description: updatedNode.metadata?.description,
                status: updatedNode.metadata?.status ?? nextStatus,
              } satisfies SkillNodeData,
            };
          });
          nodesRef.current = nextNodes;
          updateBackendSnapshot(nextNodes, edgesRef.current);
          syncSnapshot(nextNodes, edgesRef.current);
          return nextNodes;
        });
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          onAuthError(ts('登录状态已失效，请重新登录。'));
          return;
        }
      }
    },
    [
      activeTreeId,
      apiBaseUrl,
      onAuthError,
      syncSnapshot,
      token,
      ts,
      updateBackendSnapshot,
    ],
  );

  const handleNodeDragStop = useCallback((_event: unknown, node: Node) => {
    const previousSnapshot = dragStartSnapshotRef.current;
    dragStartSnapshotRef.current = null;
    if (!previousSnapshot) return;

    if (!readonly) {
      const nextPersistVersion =
        (nodePositionPersistVersionRef.current.get(node.id) ?? 0) + 1;
      nodePositionPersistVersionRef.current.set(node.id, nextPersistVersion);
      setNodes((currentNodes) => {
        const nextNodes = currentNodes.map((currentNode) =>
          currentNode.id === node.id
            ? { ...currentNode, position: node.position }
            : currentNode,
        );
        nodesRef.current = nextNodes;
        syncSnapshot(nextNodes, edgesRef.current);
        return nextNodes;
      });
      void persistNodePosition(node.id, node.position, nextPersistVersion);
    }
    pushHistorySnapshot(previousSnapshot);
  }, [persistNodePosition, pushHistorySnapshot, readonly, syncSnapshot]);

  const onNodesChange = useCallback(
    (changes: NodeChange[]) => {
      const stableChanges = changes.filter(
        (change) => !(change.type === 'position' && change.dragging === false),
      );
      if (stableChanges.length === 0) return;
      const hasDraggingPositionChange = changes.some(
        (change) => change.type === 'position' && change.dragging === true,
      );
      if (readonly) {
        if (!isStudent) return;
        // Student drag is local-view only: no Yjs sync, no backend mutation.
        setNodes((currentNodes) => {
          const nextNodes = normalizeNodes(
            applyNodeChanges(stableChanges, currentNodes),
          );
          nodesRef.current = nextNodes;
          return nextNodes;
        });
        return;
      }
      setNodes((currentNodes) => {
        const nextNodes = normalizeNodes(
          applyNodeChanges(stableChanges, currentNodes),
        );
        nodesRef.current = nextNodes;
        // Avoid syncing every drag frame to keep canvas smooth; sync at drag end.
        if (!hasDraggingPositionChange) {
          syncSnapshot(nextNodes, edgesRef.current);
        }
        return nextNodes;
      });
    },
    [isStudent, readonly, syncSnapshot],
  );

  const onEdgesChange = useCallback(
    (changes: EdgeChange[]) => {
      if (readonly) return;
      setEdges((currentEdges) => {
        const nextEdges = applyEdgeChanges(changes, currentEdges);
        edgesRef.current = nextEdges;
        setSelectedEdge((currentSelected) => {
          if (
            currentSelected &&
            !nextEdges.some((edge) => edge.id === currentSelected.id)
          ) {
            return null;
          }
          return currentSelected;
        });
        syncSnapshot(nodesRef.current, nextEdges);
        return nextEdges;
      });
    },
    [readonly, syncSnapshot],
  );

  const onConnect = useCallback(
    async (connection: Connection) => {
      if (readonly) return;
      const { source, target } = connection;
      if (!source || !target) return;

      if (source === target) {
        setCanvasFeedback({ tone: 'error', message: ts('不允许将节点连接到自身。') });
        return;
      }

      const duplicateEdge = edgesRef.current.some(
        (edge) => edge.source === source && edge.target === target,
      );
      if (duplicateEdge) {
        setCanvasFeedback({
          tone: 'info',
          message: ts('这条依赖边已经存在，无需重复创建。'),
        });
        return;
      }

      setIsCreatingEdge(true);
      setCanvasFeedback({
        tone: 'info',
        message: ts('正在请求后端执行 DAG 校验...'),
      });

      try {
        const createdEdge = await createTreeEdge({
          apiBaseUrl,
          token,
          treeId: activeTreeId,
          sourceNodeId: source,
          targetNodeId: target,
        });

        const nextEdge = createDefaultFlowEdge({
          id: createdEdge.id,
          source: createdEdge.sourceNodeId,
          target: createdEdge.targetNodeId,
        });

        setEdges((currentEdges) => {
          const alreadyExists = currentEdges.some(
            (edge) =>
              edge.id === nextEdge.id ||
              (edge.source === source && edge.target === target),
          );
          if (alreadyExists) return currentEdges;

          const nextEdges = [...currentEdges, nextEdge];
          edgesRef.current = nextEdges;
          updateBackendSnapshot(nodesRef.current, nextEdges);
          syncSnapshot(nodesRef.current, nextEdges);
          return nextEdges;
        });

        setCanvasFeedback({
          tone: 'success',
          message: ts('连线已通过后端 DAG 校验并同步到画布。'),
        });
      } catch (error) {
        const message =
          error instanceof Error ? error.message : ts('创建依赖边失败，请稍后重试。');
        if (error instanceof ApiError && error.status === 401) {
          onAuthError(ts('登录状态已失效，请重新登录。'));
          return;
        }
        setCanvasFeedback({ tone: 'error', message });
      } finally {
        setIsCreatingEdge(false);
      }
    },
    [
      activeTreeId,
      apiBaseUrl,
      onAuthError,
      readonly,
      syncSnapshot,
      token,
      ts,
      updateBackendSnapshot,
    ],
  );

  const onNodeClick = useCallback((_event: React.MouseEvent, node: Node) => {
    setSelectedEdge(null);
    setSelectedNode(toSelectedNodeInfo(node));
    setNodeEditDraft(toNodeEditDraft(node));
  }, []);

  const onEdgeClick = useCallback((_event: React.MouseEvent, edge: Edge) => {
    setSelectedNode(null);
    setNodeEditDraft({
      label: '',
      subtitle: '',
      description: '',
      status: 'locked',
    });
    setSelectedEdge({
      id: edge.id,
      source: edge.source,
      target: edge.target,
    });
  }, []);

  const onPaneClick = useCallback(() => {
    setSelectedNode(null);
    setSelectedEdge(null);
    setNodeEditDraft({
      label: '',
      subtitle: '',
      description: '',
      status: 'locked',
    });
  }, []);

  const handleAssessmentApplied = useCallback(
    ({
      nodeId,
      nodeStatus,
      unlockedNodeIds,
    }: {
      nodeId: string;
      nodeStatus: SkillNodeStatus;
      unlockedNodeIds: string[];
    }) => {
      setNodes((currentNodes) => {
        const unlockedSet = new Set(unlockedNodeIds);
        const nextNodes = currentNodes.map((node) => {
          if (node.id === nodeId || unlockedSet.has(node.id)) {
            const data = node.data as SkillNodeData;
            return {
              ...node,
              data: {
                ...data,
                status: node.id === nodeId ? nodeStatus : 'available',
              } as SkillNodeData,
            };
          }

          return node;
        });

        nodesRef.current = nextNodes;
        syncSnapshot(nextNodes, edgesRef.current);
        return nextNodes;
      });
    },
    [syncSnapshot],
  );

  const handleAddNode = useCallback(async () => {
    if (readonly || treeStatus !== 'ready' || isMutatingNode) return;

    setIsMutatingNode(true);
    const nextIndex = nodesRef.current.length + 1;
    const position = getNextManualNodePosition(nodesRef.current, selectedNode?.id);

    try {
      const createdNode = await createTreeNode({
        apiBaseUrl,
        token,
        treeId: activeTreeId,
        title: `New Node ${nextIndex}`,
        metadata: {
          label: `New Node ${nextIndex}`,
          subtitle: `Step ${nextIndex}`,
          description: 'This node was added manually from the course workspace.',
          status: 'locked',
          position,
        },
      });

      const nextNode: Node = {
        id: createdNode.id,
        type: 'skillNode',
        position: createdNode.metadata?.position ?? position,
        data: {
          label: createdNode.metadata?.label ?? createdNode.title,
          subtitle: createdNode.metadata?.subtitle ?? `Step ${nextIndex}`,
          description:
            createdNode.metadata?.description ??
            'This node was added manually from the course workspace.',
          status: createdNode.metadata?.status ?? 'locked',
        } satisfies SkillNodeData,
      };

      setNodes((currentNodes) => {
        const nextNodes = normalizeNodes([...currentNodes, nextNode]);
        nodesRef.current = nextNodes;
        updateBackendSnapshot(nextNodes, edgesRef.current);
        syncSnapshot(nextNodes, edgesRef.current);
        return nextNodes;
      });

      setSelectedNode(toSelectedNodeInfo(nextNode));
      setNodeEditDraft(toNodeEditDraft(nextNode));
      setCanvasFeedback({
        tone: 'success',
        message: ts('节点已创建，并同步到官方技能树。'),
      });
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        onAuthError(ts('登录状态已失效，请重新登录。'));
        return;
      }
      setCanvasFeedback({
        tone: 'error',
        message: error instanceof Error ? error.message : ts('创建节点失败。'),
      });
    } finally {
      setIsMutatingNode(false);
    }
  }, [
    activeTreeId,
    apiBaseUrl,
    isMutatingNode,
    onAuthError,
    readonly,
    selectedNode?.id,
    syncSnapshot,
    updateBackendSnapshot,
    token,
    treeStatus,
    ts,
  ]);

  const handleSaveSelectedNode = useCallback(async () => {
    if (readonly) return;
    if (!selectedNode) {
      setCanvasFeedback({
        tone: 'info',
        message: ts('请先选择一个节点，再执行保存。'),
      });
      return;
    }
    if (isMutatingNode) return;

    const targetNode = nodesRef.current.find((node) => node.id === selectedNode.id);
    if (!targetNode) {
      setCanvasFeedback({
        tone: 'error',
        message: ts('当前选中节点不存在，请重新选择后再试。'),
      });
      return;
    }

    const currentData = targetNode.data as SkillNodeData;
    const nextLabel = nodeEditDraft.label.trim() || currentData.label || 'Untitled Node';
    const nextSubtitle = nodeEditDraft.subtitle.trim();
    const nextDescription = nodeEditDraft.description.trim();
    const nextStatus = nodeEditDraft.status;

    setIsMutatingNode(true);
    try {
      const updatedNode = await updateTreeNode({
        apiBaseUrl,
        token,
        treeId: activeTreeId,
        nodeId: targetNode.id,
        title: nextLabel,
        metadata: {
          label: nextLabel,
          subtitle: nextSubtitle || undefined,
          description: nextDescription || undefined,
          status: nextStatus,
          position: targetNode.position,
        },
      });

      const nextSelected: SelectedNodeInfo = {
        id: targetNode.id,
        label: updatedNode.metadata?.label ?? updatedNode.title,
        subtitle: updatedNode.metadata?.subtitle,
        description: updatedNode.metadata?.description,
        status: updatedNode.metadata?.status ?? nextStatus,
      };

      setNodes((currentNodes) => {
        const nextNodes = currentNodes.map((node) => {
          if (node.id !== targetNode.id) return node;
          const data = node.data as SkillNodeData;
          return {
            ...node,
            position: updatedNode.metadata?.position ?? node.position,
            data: {
              ...data,
              label: nextSelected.label,
              subtitle: nextSelected.subtitle,
              description: nextSelected.description,
              status: nextSelected.status,
            } satisfies SkillNodeData,
          };
        });
        nodesRef.current = nextNodes;
        updateBackendSnapshot(nextNodes, edgesRef.current);
        syncSnapshot(nextNodes, edgesRef.current);
        return nextNodes;
      });

      setSelectedNode(nextSelected);
      setNodeEditDraft({
        label: nextSelected.label,
        subtitle: nextSelected.subtitle ?? '',
        description: nextSelected.description ?? '',
        status: nextSelected.status ?? 'locked',
      });
      setCanvasFeedback({
        tone: 'success',
        message: ts('节点信息已更新并同步。'),
      });
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        onAuthError(ts('登录状态已失效，请重新登录。'));
        return;
      }
      setCanvasFeedback({
        tone: 'error',
        message: error instanceof Error ? error.message : ts('保存节点失败。'),
      });
    } finally {
      setIsMutatingNode(false);
    }
  }, [
    activeTreeId,
    apiBaseUrl,
    isMutatingNode,
    nodeEditDraft.description,
    nodeEditDraft.label,
    nodeEditDraft.status,
    nodeEditDraft.subtitle,
    onAuthError,
    readonly,
    selectedNode,
    syncSnapshot,
    updateBackendSnapshot,
    token,
    ts,
  ]);

  const handleDeleteSelectedNode = useCallback(async () => {
    if (readonly) return;
    if (!selectedNode) {
      setCanvasFeedback({
        tone: 'info',
        message: ts('请先选择一个节点，再执行删除操作。'),
      });
      return;
    }
    if (isMutatingNode) return;

    setIsMutatingNode(true);
    try {
      await deleteTreeNode({
        apiBaseUrl,
        token,
        treeId: activeTreeId,
        nodeId: selectedNode.id,
      });

      const deletingNodeId = selectedNode.id;
      setNodes((currentNodes) => {
        const nextNodes = currentNodes.filter((node) => node.id !== deletingNodeId);
        nodesRef.current = nextNodes;
        setEdges((currentEdges) => {
          const nextEdges = currentEdges.filter(
            (edge) => edge.source !== deletingNodeId && edge.target !== deletingNodeId,
          );
          edgesRef.current = nextEdges;
          updateBackendSnapshot(nextNodes, nextEdges);
          syncSnapshot(nextNodes, nextEdges);
          return nextEdges;
        });
        return nextNodes;
      });

      setSelectedNode(null);
      setSelectedEdge(null);
      setNodeEditDraft({
        label: '',
        subtitle: '',
        description: '',
        status: 'locked',
      });
      setCanvasFeedback({
        tone: 'success',
        message: ts('节点已删除，并清理相关连线。'),
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '';
      if (error instanceof ApiError && error.status === 401) {
        onAuthError(ts('登录状态已失效，请重新登录。'));
        return;
      }
      if (
        errorMessage.includes(
          'Cannot proceed because one or more nodes do not exist in this tree.',
        )
      ) {
        try {
          await refreshCanvasFromBackend(
            ts('检测到节点与后端不一致，已刷新为最新持久化技能树。'),
          );
          return;
        } catch {
          // fall through to generic error feedback
        }
      }
      setCanvasFeedback({
        tone: 'error',
        message: errorMessage || ts('删除节点失败。'),
      });
    } finally {
      setIsMutatingNode(false);
    }
  }, [
    activeTreeId,
    apiBaseUrl,
    isMutatingNode,
    onAuthError,
    readonly,
    refreshCanvasFromBackend,
    selectedNode,
    syncSnapshot,
    updateBackendSnapshot,
    token,
    ts,
  ]);

  const handleDeleteSelectedEdge = useCallback(async () => {
    if (readonly) return;
    if (!selectedEdge) {
      setCanvasFeedback({
        tone: 'info',
        message: ts('请先选择一条连线，再执行删除操作。'),
      });
      return;
    }
    if (isMutatingNode) return;

    setIsMutatingNode(true);
    try {
      await deleteTreeEdge({
        apiBaseUrl,
        token,
        treeId: activeTreeId,
        edgeId: selectedEdge.id,
      });

      const deletingEdgeId = selectedEdge.id;
      setEdges((currentEdges) => {
        const nextEdges = currentEdges.filter((edge) => edge.id !== deletingEdgeId);
        edgesRef.current = nextEdges;
        updateBackendSnapshot(nodesRef.current, nextEdges);
        syncSnapshot(nodesRef.current, nextEdges);
        return nextEdges;
      });

      setSelectedEdge(null);
      setCanvasFeedback({
        tone: 'success',
        message: ts('连线已删除，并同步到协作画布。'),
      });
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        onAuthError(ts('登录状态已失效，请重新登录。'));
        return;
      }
      setCanvasFeedback({
        tone: 'error',
        message: error instanceof Error ? error.message : ts('删除连线失败。'),
      });
    } finally {
      setIsMutatingNode(false);
    }
  }, [
    activeTreeId,
    apiBaseUrl,
    isMutatingNode,
    onAuthError,
    readonly,
    selectedEdge,
    syncSnapshot,
    updateBackendSnapshot,
    token,
    ts,
  ]);

  const handleApplyDraft = useCallback(
    (draft: SkillTreeDraft) => {
      if (readonly || treeStatus !== 'ready' || isMutatingNode) return;
      setPendingDraftImport(draft);
      setCanvasFeedback({
        tone: 'info',
        message: ts('请选择导入方式：保留原树并追加，或覆盖原树。'),
      });
    },
    [isMutatingNode, readonly, treeStatus, ts],
  );

  const handleImportDraft = useCallback(
    async (mode: 'append' | 'replace') => {
      if (readonly || treeStatus !== 'ready' || isMutatingNode) return;
      if (!pendingDraftImport) return;

      setIsMutatingNode(true);
      setSelectedNode(null);
      setSelectedEdge(null);
      setNodeEditDraft({
        label: '',
        subtitle: '',
        description: '',
        status: 'locked',
      });
      setCanvasFeedback({
        tone: 'info',
        message:
          mode === 'replace'
            ? ts('正在覆盖原树并写入课程大纲...')
            : ts('正在保留原树并追加课程大纲...'),
      });

      try {
        const importedTree = await importTreeDraft({
          apiBaseUrl,
          token,
          treeId: activeTreeId,
          draftId: pendingDraftImport.id,
          mode,
        });
        const nextSnapshot = mapApiTreeToFlowSnapshot(importedTree);
        setTreeAccessMode(importedTree.accessMode);
        updateBackendSnapshot(nextSnapshot.nodes, nextSnapshot.edges);
        nodesRef.current = nextSnapshot.nodes;
        edgesRef.current = nextSnapshot.edges;
        setNodes(nextSnapshot.nodes);
        setEdges(nextSnapshot.edges);
        syncSnapshot(nextSnapshot.nodes, nextSnapshot.edges);
        setPendingDraftImport(null);

        setCanvasFeedback({
          tone: 'success',
          message:
            mode === 'replace'
              ? ts('课程大纲已覆盖写入数据库，新节点现在可以正常连线。')
              : ts('课程大纲已追加写入数据库，新节点现在可以正常连线。'),
        });
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          onAuthError(ts('登录状态已失效，请重新登录。'));
          return;
        }
        setCanvasFeedback({
          tone: 'error',
          message:
            error instanceof Error ? error.message : ts('导入课程大纲失败。'),
        });
      } finally {
        setIsMutatingNode(false);
      }
    },
    [
      activeTreeId,
      apiBaseUrl,
      isMutatingNode,
      onAuthError,
      pendingDraftImport,
      readonly,
      syncSnapshot,
      updateBackendSnapshot,
      token,
      treeStatus,
      ts,
    ],
  );

  const selectedNodeStatusMeta = selectedNode
    ? getNodeStatusMeta(selectedNode.status, ts)
    : null;
  const syncStatusMeta = getSyncStatusMeta(syncStatus);
  const onlineCount = presenceMembers.filter(
    (member) => member.status === 'online',
  ).length;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100vh',
        width: '100vw',
        background:
          'radial-gradient(circle at 14% 12%, rgba(187, 208, 196, 0.22), rgba(242, 246, 240, 0) 36%), radial-gradient(circle at 86% 10%, rgba(176, 203, 189, 0.24), rgba(242, 246, 240, 0) 38%), radial-gradient(circle at 74% 88%, rgba(198, 214, 204, 0.18), rgba(242, 246, 240, 0) 34%), #f2f6f0',
      }}
    >
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '20px',
          padding: '16px 24px',
          borderBottom: '1px solid #dce5de',
          background: 'rgba(252, 253, 250, 0.9)',
          boxShadow: '0 8px 24px rgba(92, 108, 131, 0.08)',
          backdropFilter: 'blur(6px)',
          zIndex: 2,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <button
            onClick={onBack}
            style={{
              border: '1px solid #cfddd4',
              borderRadius: '12px',
              background: '#fbfdf9',
              padding: '8px 12px',
              cursor: 'pointer',
              color: '#4e645c',
              fontWeight: 600,
              boxShadow: '0 4px 12px rgba(92, 108, 131, 0.06)',
            }}
          >
            {ts('返回课程')}
          </button>

          <div>
            <h2
              style={{
                margin: 0,
                fontSize: '22px',
                fontWeight: 700,
                color: '#43574f',
                letterSpacing: '-0.01em',
              }}
            >
              {course.title}
            </h2>
            <div
              style={{
                marginTop: '4px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                flexWrap: 'wrap',
                fontSize: '12px',
                color: '#70867b',
              }}
            >
              <span>{treeLabel}</span>
              <span>·</span>
              <span>{readonly ? ts('只读模式') : ts('可编辑模式')}</span>
              <span>·</span>
              <span>{course.status}</span>
            </div>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            gap: '10px',
            alignItems: 'center',
            flexWrap: 'wrap',
            justifyContent: 'flex-end',
          }}
        >
          {!readonly && (
            <button
              onClick={() => void handleAddNode()}
              disabled={treeStatus !== 'ready' || isMutatingNode}
              style={{
                padding: '9px 14px',
                background:
                  treeStatus !== 'ready' || isMutatingNode ? '#c7d4cb' : '#7ea190',
                color: '#ffffff',
                border: 'none',
                borderRadius: '12px',
                cursor:
                  treeStatus !== 'ready' || isMutatingNode ? 'not-allowed' : 'pointer',
                fontWeight: 700,
                boxShadow:
                  treeStatus !== 'ready' || isMutatingNode
                    ? 'none'
                    : '0 10px 18px rgba(101, 142, 118, 0.18)',
              }}
            >
              {ts('Add Node')}
            </button>
          )}

          {canUseHistory && (
            <>
              <button
                onClick={handleUndo}
                disabled={!canUndo || treeStatus !== 'ready'}
                title={ts('撤销画布移动（Ctrl+Z）')}
                style={{
                  padding: '9px 14px',
                  background:
                    canUndo && treeStatus === 'ready' ? '#fbfdf9' : '#eef2ef',
                  color:
                    canUndo && treeStatus === 'ready' ? '#4e645c' : '#9aa8a0',
                  border: '1px solid #cfddd4',
                  borderRadius: '12px',
                  cursor:
                    canUndo && treeStatus === 'ready' ? 'pointer' : 'not-allowed',
                  fontWeight: 600,
                }}
              >
                {ts('Undo')}
              </button>
              <button
                onClick={handleRedo}
                disabled={!canRedo || treeStatus !== 'ready'}
                title={ts('重做画布移动（Ctrl+Y / Ctrl+Shift+Z）')}
                style={{
                  padding: '9px 14px',
                  background:
                    canRedo && treeStatus === 'ready' ? '#fbfdf9' : '#eef2ef',
                  color:
                    canRedo && treeStatus === 'ready' ? '#4e645c' : '#9aa8a0',
                  border: '1px solid #cfddd4',
                  borderRadius: '12px',
                  cursor:
                    canRedo && treeStatus === 'ready' ? 'pointer' : 'not-allowed',
                  fontWeight: 600,
                }}
              >
                {ts('Redo')}
              </button>
            </>
          )}

          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              padding: '8px 12px',
              borderRadius: '999px',
              border: `1px solid ${syncStatusMeta.border}`,
              background: syncStatusMeta.background,
              color: syncStatusMeta.color,
              fontSize: '12px',
              fontWeight: 700,
            }}
          >
            <span
              style={{
                width: '8px',
                height: '8px',
                borderRadius: '999px',
                background: syncStatusMeta.color,
                opacity: 0.9,
              }}
            />
            {getSyncStatusLabel(syncStatus, ts)}
          </div>

          {isCreatingEdge && (
            <span
              style={{
                color: '#6f8579',
                fontSize: '13px',
                fontWeight: 600,
              }}
            >
              {ts('连线校验中...')}
            </span>
          )}
          {treeError && (
            <span style={{ color: '#b95d66', fontSize: '13px', fontWeight: 600 }}>
              {treeError}
            </span>
          )}
        </div>
      </header>

      <div
        ref={workspaceLayoutRef}
        style={{
          display: 'grid',
          gridTemplateColumns: `minmax(0, 1fr) 14px ${sidebarWidth}px`,
          gap: '10px',
          flex: 1,
          minHeight: 0,
          padding: '18px',
        }}
      >
        <section
          style={{
            position: 'relative',
            minWidth: 0,
            minHeight: 0,
            borderRadius: '26px',
            border: '1px solid rgba(214, 225, 217, 0.92)',
            background: 'rgba(252, 253, 250, 0.72)',
            boxShadow: '0 18px 42px rgba(92, 108, 131, 0.08)',
            overflow: 'hidden',
            backdropFilter: 'blur(6px)',
          }}
        >
          <div
            style={{
              position: 'absolute',
              inset: '0 auto auto 0',
              width: '100%',
              height: '140px',
              background:
                'linear-gradient(180deg, rgba(230, 239, 233, 0.7) 0%, rgba(230, 239, 233, 0) 100%)',
              pointerEvents: 'none',
              zIndex: 0,
            }}
          />

          <div
            style={{
              position: 'absolute',
              top: '18px',
              left: '18px',
              zIndex: 3,
              display: 'flex',
              gap: '10px',
              flexWrap: 'wrap',
            }}
          >
            <div
              style={{
                borderRadius: '16px',
                border: '1px solid #d8e2db',
                background: 'rgba(251, 253, 249, 0.88)',
                padding: '10px 12px',
                boxShadow: '0 8px 20px rgba(92, 108, 131, 0.06)',
              }}
            >
              <div style={{ fontSize: '11px', color: '#7b9085', fontWeight: 700 }}>
                {ts('画布')}
              </div>
              <div style={{ marginTop: '4px', color: '#456055', fontWeight: 700 }}>
                {ts('{{nodeCount}} 个节点 · {{edgeCount}} 条连线', {
                  nodeCount: visibleNodes.length,
                  edgeCount: edges.length,
                })}
              </div>
            </div>

            <div
              style={{
                borderRadius: '16px',
                border: '1px solid #d8e2db',
                background: 'rgba(251, 253, 249, 0.88)',
                padding: '10px 12px',
                boxShadow: '0 8px 20px rgba(92, 108, 131, 0.06)',
              }}
            >
              <div style={{ fontSize: '11px', color: '#7b9085', fontWeight: 700 }}>
                {ts('协作')}
              </div>
              <div style={{ marginTop: '4px', color: '#456055', fontWeight: 700 }}>
                {ts('在线 {{count}} 人', { count: onlineCount })}
              </div>
            </div>
          </div>

          <div style={{ position: 'absolute', inset: 0, zIndex: 1 }}>
            <ReactFlow
              nodes={visibleNodes}
              edges={edges}
              nodeTypes={nodeTypes}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={(connection) => {
                void onConnect(connection);
              }}
              onNodeClick={onNodeClick}
              onEdgeClick={onEdgeClick}
              onPaneClick={onPaneClick}
              onNodeDragStart={handleNodeDragStart}
              onNodeDragStop={handleNodeDragStop}
              fitView
              nodesDraggable={!readonly || isStudent}
              nodesConnectable={!readonly}
              elementsSelectable={!readonly}
              panOnDrag
              deleteKeyCode={null}
              fitViewOptions={{ padding: 0.18 }}
            >
              <Background color="#d7e1da" gap={22} size={1.25} />
              <Controls
                style={{
                  border: '1px solid #d8e2db',
                  borderRadius: '14px',
                  overflow: 'hidden',
                  boxShadow: '0 10px 24px rgba(92, 108, 131, 0.10)',
                  background: 'rgba(251, 253, 249, 0.95)',
                }}
              />
            </ReactFlow>
          </div>

          {treeStatus !== 'ready' && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                zIndex: 4,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'rgba(247, 250, 247, 0.72)',
                backdropFilter: 'blur(4px)',
              }}
            >
              <div
                style={{
                  minWidth: '220px',
                  borderRadius: '18px',
                  border: '1px solid #d8e2db',
                  background: '#fbfdf9',
                  padding: '18px 20px',
                  boxShadow: '0 14px 32px rgba(92, 108, 131, 0.10)',
                  textAlign: 'center',
                }}
              >
                <div style={{ color: '#476055', fontWeight: 700, fontSize: '16px' }}>
                  {treeStatus === 'loading'
                    ? ts('正在加载技能树…')
                    : ts('无法加载当前技能树')}
                </div>
                <div
                  style={{
                    marginTop: '8px',
                    color: '#70867b',
                    fontSize: '13px',
                    lineHeight: 1.6,
                  }}
                >
                  {treeStatus === 'loading'
                    ? ts('正在同步后端数据与协作状态。')
                    : treeError ?? ts('请稍后刷新后重试。')}
                </div>
              </div>
            </div>
          )}
        </section>

        <div
          role="separator"
          aria-orientation="vertical"
          aria-label={ts('调整右侧面板宽度')}
          onMouseDown={handleSidebarResizeMouseDown}
          onTouchStart={handleSidebarResizeTouchStart}
          style={{
            minHeight: 0,
            cursor: 'col-resize',
            borderRadius: '999px',
            background: isResizingSidebar
              ? 'rgba(124, 154, 140, 0.18)'
              : 'rgba(196, 211, 202, 0.2)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            transition: 'background 120ms ease',
          }}
        >
          <span
            style={{
              width: '4px',
              height: '72px',
              borderRadius: '999px',
              background: isResizingSidebar ? '#739686' : '#a5bab0',
              boxShadow: '0 4px 12px rgba(92, 108, 131, 0.12)',
            }}
          />
        </div>

        <aside
          style={{
            minHeight: 0,
            overflowY: 'auto',
            paddingRight: '4px',
            minWidth: 0,
          }}
        >
          <div style={{ display: 'grid', gap: '16px' }}>
            <section
              style={{
                borderRadius: '22px',
                border: '1px solid #dce5de',
                background: 'rgba(252, 253, 250, 0.9)',
                padding: '18px',
                boxShadow: '0 12px 28px rgba(92, 108, 131, 0.08)',
                backdropFilter: 'blur(4px)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: '12px',
                }}
              >
                <div>
                  <div style={{ fontSize: '17px', fontWeight: 700, color: '#43574f' }}>
                    {ts('协作成员')}
                  </div>
                  <div style={{ marginTop: '4px', fontSize: '12px', color: '#7a8f84' }}>
                    {ts('实时协作与同步状态')}
                  </div>
                </div>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    borderRadius: '999px',
                    border: `1px solid ${syncStatusMeta.border}`,
                    background: syncStatusMeta.background,
                    color: syncStatusMeta.color,
                    padding: '6px 10px',
                    fontSize: '12px',
                    fontWeight: 700,
                  }}
                >
                  {getSyncStatusLabel(syncStatus, ts)}
                </span>
              </div>

              <div
                style={{
                  display: 'grid',
                  gap: '10px',
                  marginBottom: '14px',
                }}
              >
                <div
                  style={{
                    borderRadius: '14px',
                    background: '#f6faf7',
                    border: '1px solid #e1e9e3',
                    padding: '12px',
                  }}
                >
                  <div style={{ fontSize: '11px', color: '#7c9186', fontWeight: 700 }}>
                    {ts('连接反馈')}
                  </div>
                  <div style={{ marginTop: '4px', color: '#51675c', lineHeight: 1.6 }}>
                    {lastConnectionFeedback}
                  </div>
                </div>

                <div
                  style={{
                    borderRadius: '14px',
                    background: '#f6faf7',
                    border: '1px solid #e1e9e3',
                    padding: '12px',
                  }}
                >
                  <div style={{ fontSize: '11px', color: '#7c9186', fontWeight: 700 }}>
                    {ts('最近同步')}
                  </div>
                  <div style={{ marginTop: '4px', color: '#51675c' }}>
                    {formatTimeLabel(lastSyncedAt, ts)}
                  </div>
                </div>
              </div>

              <div style={{ display: 'grid', gap: '8px' }}>
                {presenceMembers.length > 0 ? (
                  presenceMembers.map((member) => (
                    <div
                      key={`${member.clientId}:${member.userId}`}
                      style={{
                        border: '1px solid #dce5de',
                        borderRadius: '14px',
                        padding: '10px 12px',
                        background:
                          member.status === 'online' ? '#f5faf6' : '#f3f5f3',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          gap: '8px',
                          alignItems: 'center',
                        }}
                      >
                        <strong style={{ color: '#43574f' }}>
                          {member.userName}
                          {member.isSelf ? `（${ts('我')}）` : ''}
                        </strong>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            fontSize: '12px',
                            fontWeight: 700,
                            color:
                              member.status === 'online' ? '#5e8a77' : '#7b8593',
                          }}
                        >
                          <span
                            style={{
                              width: '7px',
                              height: '7px',
                              borderRadius: '999px',
                              background:
                                member.status === 'online' ? '#6c9e83' : '#a2adb7',
                            }}
                          />
                          {member.status === 'online' ? ts('在线') : ts('离线')}
                        </span>
                      </div>
                      <div style={{ marginTop: '4px', color: '#7b8593', fontSize: '12px' }}>
                        {member.userRole} · {ts('最近出现')} {formatTimeLabel(member.lastSeenAt, ts)}
                      </div>
                    </div>
                  ))
                ) : (
                  <div style={{ color: '#7b8593', fontSize: '13px', lineHeight: 1.6 }}>
                    {ts('正在等待协作成员加入。')}
                  </div>
                )}
              </div>
            </section>

            {canvasFeedback && (
              <section
                style={{
                  borderRadius: '22px',
                  border: '1px solid #dce5de',
                  background: 'rgba(252, 253, 250, 0.9)',
                  padding: '18px',
                  boxShadow: '0 12px 28px rgba(92, 108, 131, 0.08)',
                }}
              >
                <div style={{ fontSize: '17px', fontWeight: 700, color: '#43574f' }}>
                  {ts('画布反馈')}
                </div>
                <div
                  style={{
                    marginTop: '12px',
                    borderRadius: '14px',
                    padding: '12px 14px',
                    border: `1px solid ${getCanvasFeedbackColors(canvasFeedback.tone).border}`,
                    background: getCanvasFeedbackColors(canvasFeedback.tone).background,
                    color: getCanvasFeedbackColors(canvasFeedback.tone).color,
                    fontSize: '13px',
                    lineHeight: 1.7,
                    fontWeight: 600,
                  }}
                >
                  {canvasFeedback.message}
                </div>
              </section>
            )}

            <section
              style={{
                borderRadius: '22px',
                border: '1px solid #dce5de',
                background: 'rgba(252, 253, 250, 0.92)',
                padding: '18px',
                boxShadow: '0 12px 28px rgba(92, 108, 131, 0.08)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                  marginBottom: '14px',
                }}
              >
                <div>
                  <div style={{ fontSize: '17px', fontWeight: 700, color: '#43574f' }}>
                    {selectedEdge ? ts('连线详情') : ts('节点详情')}
                  </div>
                  <div style={{ marginTop: '4px', fontSize: '12px', color: '#7a8f84' }}>
                    {selectedEdge
                      ? ts('查看当前依赖关系')
                      : selectedNode
                        ? ts('查看或编辑当前节点')
                        : ts('选择节点后可查看详情')}
                  </div>
                </div>

                {selectedNodeStatusMeta && (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      borderRadius: '999px',
                      border: `1px solid ${selectedNodeStatusMeta.border}`,
                      background: selectedNodeStatusMeta.background,
                      color: selectedNodeStatusMeta.color,
                      padding: '6px 10px',
                      fontSize: '12px',
                      fontWeight: 700,
                    }}
                  >
                    {selectedNodeStatusMeta.label}
                  </span>
                )}
              </div>

              {selectedEdge ? (
                <div style={{ color: '#4e645c', lineHeight: 1.7 }}>
                  <div
                    style={{
                      display: 'grid',
                      gap: '10px',
                    }}
                  >
                    <div
                      style={{
                        borderRadius: '14px',
                        background: '#f6faf7',
                        border: '1px solid #e1e9e3',
                        padding: '12px',
                      }}
                    >
                      <div style={{ fontSize: '11px', color: '#7c9186', fontWeight: 700 }}>
                        {ts('起点')}
                      </div>
                      <div style={{ marginTop: '4px', color: '#4d6358', fontWeight: 700 }}>
                        {nodeLabelById.get(selectedEdge.source) ?? selectedEdge.source}
                      </div>
                    </div>

                    <div
                      style={{
                        borderRadius: '14px',
                        background: '#f6faf7',
                        border: '1px solid #e1e9e3',
                        padding: '12px',
                      }}
                    >
                      <div style={{ fontSize: '11px', color: '#7c9186', fontWeight: 700 }}>
                        {ts('终点')}
                      </div>
                      <div style={{ marginTop: '4px', color: '#4d6358', fontWeight: 700 }}>
                        {nodeLabelById.get(selectedEdge.target) ?? selectedEdge.target}
                      </div>
                    </div>
                  </div>

                  {!readonly && (
                    <button
                      onClick={() => void handleDeleteSelectedEdge()}
                      style={{
                        marginTop: '14px',
                        width: '100%',
                        padding: '10px 14px',
                        borderRadius: '12px',
                        border: 'none',
                        background: '#c36f76',
                        color: '#ffffff',
                        cursor: 'pointer',
                        fontWeight: 700,
                      }}
                    >
                      {ts('删除当前连线')}
                    </button>
                  )}
                </div>
              ) : selectedNode ? (
                <div style={{ color: '#4e645c', lineHeight: 1.7 }}>
                  {!readonly ? (
                    <div style={{ display: 'grid', gap: 10 }}>
                      <label style={{ fontSize: 12, color: '#7f9689', fontWeight: 700 }}>
                        {ts('标题')}
                      </label>
                      <input
                        value={nodeEditDraft.label}
                        onChange={(event) =>
                          setNodeEditDraft((current) => ({
                            ...current,
                            label: event.target.value,
                          }))
                        }
                        placeholder={ts('请输入节点标题')}
                        style={{
                          width: '100%',
                          borderRadius: 12,
                          border: '1px solid #cfddd4',
                          background: '#fbfdf9',
                          padding: '11px 12px',
                          fontFamily: 'inherit',
                          color: '#4e645c',
                        }}
                      />

                      <label style={{ fontSize: 12, color: '#7f9689', fontWeight: 700 }}>
                        {ts('副标题')}
                      </label>
                      <input
                        value={nodeEditDraft.subtitle}
                        onChange={(event) =>
                          setNodeEditDraft((current) => ({
                            ...current,
                            subtitle: event.target.value,
                          }))
                        }
                        placeholder={ts('请输入副标题')}
                        style={{
                          width: '100%',
                          borderRadius: 12,
                          border: '1px solid #cfddd4',
                          background: '#fbfdf9',
                          padding: '11px 12px',
                          fontFamily: 'inherit',
                          color: '#4e645c',
                        }}
                      />

                      <label style={{ fontSize: 12, color: '#7f9689', fontWeight: 700 }}>
                        {ts('描述')}
                      </label>
                      <textarea
                        value={nodeEditDraft.description}
                        onChange={(event) =>
                          setNodeEditDraft((current) => ({
                            ...current,
                            description: event.target.value,
                          }))
                        }
                        rows={4}
                        placeholder={ts('请输入节点描述')}
                        style={{
                          width: '100%',
                          borderRadius: 12,
                          border: '1px solid #cfddd4',
                          background: '#fbfdf9',
                          padding: '11px 12px',
                          fontFamily: 'inherit',
                          resize: 'vertical',
                          color: '#4e645c',
                        }}
                      />

                      {isTeacher ? (
                        <>
                          <label
                            style={{ fontSize: 12, color: '#7f9689', fontWeight: 700 }}
                          >
                            {ts('状态')}
                          </label>
                          <select
                            value={nodeEditDraft.status}
                            onChange={(event) =>
                              setNodeEditDraft((current) => ({
                                ...current,
                                status: event.target.value as SkillNodeStatus,
                              }))
                            }
                            style={{
                              width: '100%',
                              borderRadius: 12,
                              border: '1px solid #cfddd4',
                              padding: '11px 12px',
                              fontFamily: 'inherit',
                              backgroundColor: '#fbfdf9',
                              color: '#4e645c',
                            }}
                          >
                            <option value="locked">{ts('locked（上锁）')}</option>
                            <option value="available">{ts('available（可用）')}</option>
                            <option value="mastered">{ts('mastered（已掌握）')}</option>
                          </select>
                        </>
                      ) : (
                        <div
                          style={{
                            borderRadius: '14px',
                            border: '1px solid #e1e9e3',
                            background: '#f6faf7',
                            padding: '12px',
                          }}
                        >
                          <div style={{ fontSize: '11px', color: '#7c9186', fontWeight: 700 }}>
                            {ts('当前状态')}
                          </div>
                          <div style={{ marginTop: '4px', color: '#4d6358', fontWeight: 700 }}>
                            {selectedNodeStatusMeta?.label ?? ts('Locked')}
                          </div>
                        </div>
                      )}

                      <button
                        onClick={() => void handleSaveSelectedNode()}
                        disabled={isMutatingNode}
                        style={{
                          marginTop: '8px',
                          width: '100%',
                          padding: '10px 14px',
                          borderRadius: '12px',
                          border: 'none',
                          background: isMutatingNode ? '#c7d4cb' : '#7ea190',
                          color: '#ffffff',
                          cursor: isMutatingNode ? 'not-allowed' : 'pointer',
                          fontWeight: 700,
                        }}
                      >
                        {ts('保存节点信息')}
                      </button>
                      <button
                        onClick={() => void handleDeleteSelectedNode()}
                        disabled={isMutatingNode}
                        style={{
                          width: '100%',
                          padding: '10px 14px',
                          borderRadius: '12px',
                          border: 'none',
                          background: '#c36f76',
                          color: '#ffffff',
                          cursor: isMutatingNode ? 'not-allowed' : 'pointer',
                          fontWeight: 700,
                        }}
                      >
                        {ts('删除当前节点')}
                      </button>
                    </div>
                  ) : (
                    <div style={{ display: 'grid', gap: '10px' }}>
                      <div
                        style={{
                          borderRadius: '14px',
                          background: '#f6faf7',
                          border: '1px solid #e1e9e3',
                          padding: '12px',
                        }}
                      >
                        <div style={{ fontSize: '11px', color: '#7c9186', fontWeight: 700 }}>
                          {ts('标题')}
                        </div>
                        <div style={{ marginTop: '4px', color: '#4d6358', fontWeight: 700 }}>
                          {selectedNode.label}
                        </div>
                      </div>
                      <div
                        style={{
                          borderRadius: '14px',
                          background: '#f6faf7',
                          border: '1px solid #e1e9e3',
                          padding: '12px',
                        }}
                      >
                        <div style={{ fontSize: '11px', color: '#7c9186', fontWeight: 700 }}>
                          {ts('副标题')}
                        </div>
                        <div style={{ marginTop: '4px', color: '#4d6358' }}>
                          {selectedNode.subtitle ?? ts('无')}
                        </div>
                      </div>
                      <div
                        style={{
                          borderRadius: '14px',
                          background: '#f6faf7',
                          border: '1px solid #e1e9e3',
                          padding: '12px',
                        }}
                      >
                        <div style={{ fontSize: '11px', color: '#7c9186', fontWeight: 700 }}>
                          {ts('状态')}
                        </div>
                        <div style={{ marginTop: '4px', color: '#4d6358', fontWeight: 700 }}>
                          {selectedNodeStatusMeta?.label ?? ts('Locked')}
                        </div>
                      </div>
                      <div
                        style={{
                          borderRadius: '14px',
                          background: '#f6faf7',
                          border: '1px solid #e1e9e3',
                          padding: '12px',
                        }}
                      >
                        <div style={{ fontSize: '11px', color: '#7c9186', fontWeight: 700 }}>
                          {ts('描述')}
                        </div>
                        <div style={{ marginTop: '4px', color: '#4d6358', lineHeight: 1.7 }}>
                          {selectedNode.description ?? ts('无')}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div style={{ color: '#7b8593', lineHeight: 1.7 }}>
                  <p style={{ marginTop: 0 }}>{ts('点击节点查看信息。')}</p>
                  <p style={{ marginBottom: 0 }}>
                    {readonly
                      ? ts('学生端当前为只读模式。')
                      : ts('教师端可继续新增节点、建立依赖并编辑节点内容。')}
                  </p>
                </div>
              )}
            </section>

            {canUseAssessmentPanel && (
              <AssessmentPanel
                apiBaseUrl={apiBaseUrl}
                authToken={token}
                currentUser={user}
                node={selectedNode}
                onAssessmentApplied={handleAssessmentApplied}
                onApplyDraft={handleApplyDraft}
                onAuthError={onAuthError}
              />
            )}
          </div>
        </aside>
      </div>

      {pendingDraftImport && !readonly && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="draft-import-title"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 50,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px',
            background: 'rgba(52, 64, 86, 0.28)',
          }}
        >
          <div
            style={{
              width: 'min(420px, 100%)',
              borderRadius: '18px',
              border: '1px solid #cfddd4',
              background: '#fbfdf9',
              boxShadow: '0 24px 48px rgba(52, 64, 86, 0.16)',
              padding: '20px',
            }}
          >
            <h3
              id="draft-import-title"
              style={{ margin: 0, color: '#43574f', fontSize: '18px' }}
            >
              {ts('导入课程大纲')}
            </h3>
            <p style={{ margin: '10px 0 0', color: '#6d8378', lineHeight: 1.6 }}>
              {pendingDraftImport.topic} ·{' '}
              {ts('{{count}} 个节点', { count: pendingDraftImport.nodes.length })} ·{' '}
              {ts('{{count}} 条连线', { count: pendingDraftImport.edges.length })}
            </p>
            <div style={{ display: 'grid', gap: '10px', marginTop: '18px' }}>
              <button
                onClick={() => void handleImportDraft('append')}
                disabled={isMutatingNode}
                style={{
                  padding: '10px 12px',
                  borderRadius: '18px',
                  border: 'none',
                  background: isMutatingNode ? '#d2d9e0' : '#6e9b8e',
                  color: 'white',
                  cursor: isMutatingNode ? 'not-allowed' : 'pointer',
                  fontWeight: 700,
                }}
              >
                {ts('保留原树并追加')}
              </button>
              <button
                onClick={() => void handleImportDraft('replace')}
                disabled={isMutatingNode}
                style={{
                  padding: '10px 12px',
                  borderRadius: '18px',
                  border: '1px solid #c36f76',
                  background: '#fbfdf9',
                  color: '#c36f76',
                  cursor: isMutatingNode ? 'not-allowed' : 'pointer',
                  fontWeight: 700,
                }}
              >
                {ts('覆盖原树')}
              </button>
              <button
                onClick={() => setPendingDraftImport(null)}
                disabled={isMutatingNode}
                style={{
                  padding: '10px 12px',
                  borderRadius: '18px',
                  border: '1px solid #cfddd4',
                  background: '#fbfdf9',
                  color: '#4f655d',
                  cursor: isMutatingNode ? 'not-allowed' : 'pointer',
                  fontWeight: 700,
                }}
              >
                {ts('取消')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default TreeWorkspace;
