import { BadRequestException, ConflictException } from '@nestjs/common';
import { z } from 'zod';
import type {
  ProjectSubmission,
  ProjectReview,
  ProjectDraft,
} from '@prisma/client';

const identifier = z.string().min(1).max(120);
const revision = z.number().int().min(0).max(2147483647);
const text = z.string().max(1600);
// Keep incomplete amounts as typed while drafting. Only freeze valid decimal
// amounts at submission. No floating-point sums and no execution of learner text.
export const content = z
  .object({
    basis: text,
    validRows: z.string().max(10),
    regions: z
      .array(
        z
          .object({ name: z.string().max(50), amount: z.string().max(14) })
          .strict(),
      )
      .max(12),
    explanation: text,
    conclusion: text,
  })
  .strict();
const target = z
  .object({ nodeId: identifier, taskKey: identifier, revision })
  .strict();
export const draftInput = target.extend({ content });
export const submitInput = target.extend({
  requestId: z.uuid(),
  previousVersion: revision,
});
export const reviewInput = z
  .object({
    requestId: z.uuid(),
    outcome: z.enum(['approved', 'revise']),
    scores: z.array(z.number().int().min(0).max(100)).min(1).max(10),
    feedback: z.string().trim().max(1200),
    checkedInClass: z.boolean(),
  })
  .strict();
export const queueInput = z
  .object({
    groupId: identifier.optional(),
    status: z.enum(['pending', 'revise', 'approved']).optional(),
    edition: z.enum(['current', 'previous']).optional(),
  })
  .strict();

export type ReviewInput = z.infer<typeof reviewInput>;
export type DraftInput = z.infer<typeof draftInput>;
export type SubmitInput = z.infer<typeof submitInput>;
export type QueueInput = z.infer<typeof queueInput>;

export const specSchema = z.object({
  title: z.string(),
  task: z.string(),
  checks: z.array(z.string()),
  rubric: z.array(
    z.object({
      label: z.string(),
      points: z.number().int(),
      inClass: z.boolean(),
    }),
  ),
});
export type Task = {
  nodeId: string;
  taskKey: string;
  spec: z.infer<typeof specSchema>;
  enabled: boolean;
};
export type Target = Pick<Task, 'nodeId' | 'taskKey'>;
export function sameTask(a: Target | null, b: Target) {
  return !!a && a.nodeId === b.nodeId && a.taskKey === b.taskKey;
}
export function requireTask(
  current: Task | null,
  target: Target,
): asserts current is Task {
  if (!current?.enabled || !sameTask(current, target))
    throw new ConflictException(
      '作品入口已关闭或任务已更新，请刷新。 · Submissions paused or task changed. Refresh this lesson.',
    );
}
export function sumBrief(data: z.infer<typeof content>) {
  if (
    !data.basis.trim() ||
    !data.explanation.trim() ||
    !data.conclusion.trim() ||
    !/^\d{1,9}$/.test(data.validRows) ||
    !data.regions.length
  )
    throw new BadRequestException(
      '请填写统计口径、有效行数、地区金额、异常处理和结论。 · Complete the scope, valid row count, amounts, exceptions and conclusion.',
    );
  const names = new Set<string>();
  let totalCents = 0;
  for (const row of data.regions) {
    const key = row.name.trim().toLowerCase();
    if (!key || names.has(key) || !/^\d{1,10}(?:\.\d{1,2})?$/.test(row.amount))
      throw new BadRequestException(
        '请使用不同的地区名称和最多两位小数的非负金额。 · Supply distinct regions and non-negative amounts with up to two decimals.',
      );
    names.add(key);
    const [yuan, part = ''] = row.amount.split('.');
    totalCents += Number(yuan) * 100 + Number(part.padEnd(2, '0'));
  }
  return totalCents;
}
export function validateReview(input: ReviewInput, spec: Task['spec']) {
  if (
    input.scores.length !== spec.rubric.length ||
    input.scores.some((v, i) => v > spec.rubric[i].points)
  )
    throw new BadRequestException(
      '分数超出该版量表。 · Check each score against this rubric.',
    );
  if (input.outcome === 'revise' && !input.feedback)
    throw new BadRequestException(
      '退回时请写明修改建议。 · Include a revision suggestion.',
    );
  if (
    input.outcome === 'approved' &&
    spec.rubric.some((c) => c.inClass) &&
    !input.checkedInClass
  )
    throw new BadRequestException(
      '请先核验标注的课堂项目。 · Check the marked items in class first.',
    );
}
export function decision(r: ProjectReview | null) {
  if (!r) return null;
  const { outcome, scores, feedback, checkedInClass, reviewedAt } = r;
  return {
    outcome,
    scores,
    feedback,
    checkedInClass,
    reviewedAt,
    total: scores.reduce((a, b) => a + b, 0),
  };
}
export function receipt(s: ProjectSubmission) {
  const { id, nodeId, taskKey, version, draftRevision, submittedAt } = s;
  return { id, nodeId, taskKey, version, draftRevision, submittedAt };
}
export function submitted(
  s: ProjectSubmission & { review: ProjectReview | null },
) {
  const data = content.parse(s.content);
  return {
    ...receipt(s),
    spec: specSchema.parse(s.spec),
    content: data,
    totalCents: sumBrief(data),
    review: decision(s.review),
  };
}
export function privateDraft(d: ProjectDraft) {
  const { nodeId, taskKey, revision, updatedAt } = d;
  return {
    nodeId,
    taskKey,
    revision,
    updatedAt,
    content: content.parse(d.content),
    spec: specSchema.parse(d.spec),
  };
}
