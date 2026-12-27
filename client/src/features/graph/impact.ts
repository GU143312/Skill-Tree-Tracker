import type { Impact } from '../../lib/treeApi';

export function impactSummary(
  data: Impact,
  t: (zh: string, en: string) => string,
) {
  return (
    t(
      `涉及 ${data.nodes} 个节点、${data.questions} 道题、${data.attempts} 次作答、${data.completions} 条完成记录。系统会保存当前版本并保留历史记录。`,
      `Affected: ${data.nodes} nodes, ${data.questions} questions, ${data.attempts} attempts and ${data.completions} completions. The current version and history will be saved.`,
    ) +
    (data.mayHideStudyData
      ? t(
          ' 退役课节的笔记、收藏和目标将移至学生自己的历史资料。',
          ' Retired notes, bookmarks and goals will move to the learner’s private archive.',
        )
      : '')
  );
}
export type Run = (action: () => Promise<void>) => void;
