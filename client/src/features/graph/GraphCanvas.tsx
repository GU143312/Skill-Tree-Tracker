import { useCallback, useEffect, useState } from 'react';
import ReactFlow, {
  Background,
  Controls,
  MarkerType,
  type ReactFlowInstance,
  type NodeChange,
  type Node,
} from 'reactflow';
import 'reactflow/dist/style.css';
import SkillNode, { type SkillNodeData } from '../../components/SkillNode';
import type { Graph } from '../../lib/treeApi';
import { useText } from '../../lib/i18n';
import type { useMovement } from './useMovement';

const nodeTypes = { skillNode: SkillNode };
const bounds = { padding: 0.18, maxZoom: 1.1 };
type Props = {
  graph: Graph;
  motion: ReturnType<typeof useMovement>;
  active?: string;
  edge?: string;
  disabled: boolean;
  select: (id?: string) => void;
  selectEdge: (id: string) => void;
  connect: (a: string, b: string) => void;
};

export default function GraphCanvas({
  graph,
  motion,
  active,
  edge,
  disabled,
  select,
  selectEdge,
  connect,
}: Props) {
  const t = useText();
  const [instance, setInstance] = useState<ReactFlowInstance>();
  // React Flow v11 expects a controlled canvas to keep measured dimensions.
  // Rebuilding from just REST positions can otherwise hide every node on redraw.
  const [sizes, setSizes] = useState<
    Record<string, { width: number; height: number }>
  >({});
  const measured = useCallback((changes: NodeChange[]) => {
    const updates: Record<string, { width: number; height: number }> = {};
    for (const change of changes) {
      if (change.type === 'dimensions' && change.dimensions)
        updates[change.id] = change.dimensions;
    }
    if (Object.keys(updates).length)
      setSizes((old) => ({ ...old, ...updates }));
  }, []);
  const initialized = graph.nodes.every((n) => sizes[n.id]);
  const nodes: Node<SkillNodeData>[] = graph.nodes.map((n) => ({
    id: n.id,
    type: 'skillNode',
    position: motion.position(n.id),
    selected: n.id === active,
    className: graph.guidance?.goal?.id === n.id ? 'goal-node' : undefined,
    data: {
      label: n.title,
      subtitle: n.metadata.subtitle,
      description: n.metadata.description,
      status: n.status,
    },
    ...sizes[n.id],
    ariaLabel: n.title,
  }));
  const edges = graph.edges.map((e) => ({
    id: e.id,
    source: e.sourceNodeId,
    target: e.targetNodeId,
    type: 'smoothstep',
    selected: e.id === edge,
    className: graph.guidance?.path.includes(e.targetNodeId)
      ? 'goal-edge'
      : undefined,
    interactionWidth: 26,
    style: {
      strokeWidth: e.id === edge ? 3 : 2,
      stroke: e.id === edge ? '#ce7335' : '#77a294',
    },
    markerEnd: {
      type: MarkerType.ArrowClosed,
      color: e.id === edge ? '#ce7335' : '#77a294',
    },
  }));
  useEffect(() => {
    if (!initialized || !instance || !graph.nodes.length) return;
    const frame = requestAnimationFrame(() => instance.fitView(bounds));
    return () => cancelAnimationFrame(frame);
  }, [graph.nodes.length, initialized, instance]);
  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      onInit={setInstance}
      onNodesChange={measured}
      fitView
      fitViewOptions={bounds}
      minZoom={0.1}
      maxZoom={2}
      nodesDraggable={!motion.busy && !disabled}
      nodesConnectable={
        graph.accessMode === 'editable' && !graph.studio && !disabled
      }
      deleteKeyCode={null}
      selectNodesOnDrag={false}
      onNodeClick={(_, n) => select(n.id)}
      onEdgeClick={(_, e) => selectEdge(e.id)}
      onPaneClick={() => select()}
      onNodeDragStart={(_, n) => motion.begin(n.id)}
      onNodeDrag={(_, n) => motion.drag(n.id, n.position)}
      onNodeDragStop={(_, n) => motion.end(n.id, n.position)}
      onConnect={(e) => {
        if (e.source && e.target) connect(e.source, e.target);
      }}
      onNodeDoubleClick={(_, n) =>
        instance?.fitView({
          nodes: [n],
          padding: 0.5,
          duration: 200,
          maxZoom: 1.25,
        })
      }
    >
      <Background gap={22} color="#acbfb6" size={1.2} />
      <Controls showInteractive={false} />
      {!nodes.length && (
        <div className="empty-canvas">
          <h2>{t('还没有节点', 'No lessons yet')}</h2>
          <p>
            {graph.studio && graph.accessMode === 'editable'
              ? t('请前往课程设计添加课节。', 'Add lessons in Course design.')
              : graph.accessMode === 'editable'
                ? t(
                    '添加第一个学习节点，开始搭建路径。',
                    'Add your first lesson to start a learning path.',
                  )
                : t('课程内容即将上线。', 'Lessons will appear here.')}
          </p>
        </div>
      )}
    </ReactFlow>
  );
}
