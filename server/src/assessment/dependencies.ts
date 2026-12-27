import type {
  SkillTreeDraftEdge,
  SkillTreeDraftNode,
} from './assessment.types';

// Prefer the teacher/model's directions and branches. Only fill gaps after
// selecting a spanning forest, so a tight edge budget still connects the graph.
export function normalizeDependencies(
  nodes: SkillTreeDraftNode[],
  proposed: SkillTreeDraftEdge[],
  limit: number,
) {
  const links = new Map(nodes.map((n) => [n.id, new Set<string>()]));
  const connected = new Map(nodes.map((n) => [n.id, n.id]));
  const accepted: SkillTreeDraftEdge[] = [];
  const reaches = (from: string, to: string): boolean => {
    const stack = [from],
      seen = new Set<string>();
    while (stack.length) {
      const n = stack.pop()!;
      if (n === to) return true;
      if (seen.has(n)) continue;
      seen.add(n);
      stack.push(...links.get(n)!);
    }
    return false;
  };
  function tryAdd(edge: SkillTreeDraftEdge, forest = false) {
    const sourceId = edge.sourceId.trim(),
      targetId = edge.targetId.trim();
    if (
      accepted.length >= limit ||
      !links.has(sourceId) ||
      !links.has(targetId) ||
      links.get(sourceId)!.has(targetId)
    )
      return;
    const from = connected.get(sourceId),
      to = connected.get(targetId);
    if ((forest && from === to) || reaches(targetId, sourceId)) return;
    accepted.push({ sourceId, targetId });
    links.get(sourceId)!.add(targetId);
    if (from !== to)
      for (const [id, group] of connected)
        if (group === to) connected.set(id, from!);
  }
  for (const e of proposed) tryAdd(e, true);
  for (let i = 1; i < nodes.length; i++)
    tryAdd({ sourceId: nodes[i - 1].id, targetId: nodes[i].id }, true);
  for (const e of proposed) tryAdd(e);
  for (let gap = 1; gap < nodes.length && accepted.length < limit; gap++) {
    for (let i = gap; i < nodes.length; i++) {
      const a = nodes[i - gap].id,
        b = nodes[i].id;
      tryAdd(
        reaches(b, a)
          ? { sourceId: b, targetId: a }
          : { sourceId: a, targetId: b },
      );
    }
  }
  return accepted;
}
