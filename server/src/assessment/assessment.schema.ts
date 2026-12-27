import { z } from 'zod';
import { answerChoices } from './quiz-integrity';

export const questionDifficultySchema = z.enum(['easy', 'medium', 'hard']);
export const assessmentLanguageSchema = z.enum(['en', 'zh']);
export const skillTreeDifficultySchema = z.enum([
  'beginner',
  'intermediate',
  'advanced',
]);

export const assessmentQuestionPayloadSchema = z
  .object({
    prompt: z.string().trim().min(1),
    options: answerChoices,
    correctOptionIndex: z.number().int().min(0).max(3),
    difficulty: questionDifficultySchema,
  })
  .strict();

export const assessmentGenerationPayloadSchema = z
  .object({
    questions: z.array(assessmentQuestionPayloadSchema).min(1).max(10),
  })
  .strict();

export const skillTreeDraftNodeSchema = z
  .object({
    id: z.string().trim().min(1),
    title: z.string().trim().min(1),
    description: z.string().trim().min(1),
  })
  .strict();

export const skillTreeDraftEdgeSchema = z
  .object({
    sourceId: z.string().trim().min(1),
    targetId: z.string().trim().min(1),
  })
  .strict();

export const skillTreeDraftPayloadSchema = z
  .object({
    topic: z.string().trim().min(1),
    difficulty: skillTreeDifficultySchema,
    durationWeeks: z.number().int().min(1).max(52),
    nodes: z.array(skillTreeDraftNodeSchema).min(1).max(30),
    edges: z.array(skillTreeDraftEdgeSchema).max(60),
  })
  .strict();

const editionOptions = {
  requestId: z.string().min(1).max(100).optional(),
  keepMastery: z.boolean().optional(),
  expectedVersion: z.number().int().min(1).optional(),
};
export const generateAssessmentBodySchema = z
  .object({
    ...editionOptions,
    difficulty: questionDifficultySchema.optional(),
    count: z.number().int().min(1).max(10).optional(),
    fallbackCount: z.number().int().min(1).max(10).optional(),
    createdBy: z.string().trim().min(1).optional(),
    language: assessmentLanguageSchema.optional(),
    nodeTitle: z.string().trim().min(1).optional(),
    nodeDescription: z.string().trim().min(1).optional(),
    tags: z.array(z.string().trim().min(1)).max(10).optional(),
  })
  .strict();

export const generateSkillTreeBodySchema = z
  .object({
    topic: z.string().trim().min(1),
    difficulty: skillTreeDifficultySchema,
    durationWeeks: z.number().int().min(1).max(52),
    targetNodeCount: z.number().int().min(1).max(30).optional(),
    targetEdgeCount: z.number().int().min(0).max(60).optional(),
    extraConstraints: z.string().trim().min(1).optional(),
    createdBy: z.string().trim().min(1).optional(),
  })
  .strict();

const details = {
  hint: z.string().trim().max(1000).optional(),
  explanation: z.string().trim().max(3000).optional(),
};
export const editDraftSchema = assessmentQuestionPayloadSchema.extend({
  ...details,
  expectedUpdatedAt: z.iso.datetime(),
});
export const approveSchema = z
  .object({ expectedUpdatedAt: z.iso.datetime().optional() })
  .strict();
export const manualAssessmentBodySchema = z
  .object({
    ...editionOptions,
    ...details,
    prompt: z.string().trim().min(1),
    options: answerChoices,
    correctOptionIndex: z.number().int().min(0).max(3),
    difficulty: questionDifficultySchema.optional(),
    createdBy: z.string().trim().min(1).optional(),
  })
  .strict();

export const manualBatchBodySchema = z
  .object({
    ...editionOptions,
    requestId: z.string().min(1).max(100),
    replace: z.boolean().optional(),
    questions: z
      .array(assessmentQuestionPayloadSchema.extend(details))
      .min(1)
      .max(40),
  })
  .strict();

export const answerBodySchema = z
  .object({
    requestId: z.string().trim().min(1).max(100).optional(),
    questionId: z.string().trim().min(1),
    correctOptionIndex: z.number().int().min(0).max(3).optional(),
    selectedOptionIndex: z.number().int().min(0).max(3),
    userId: z.string().trim().min(1).optional(),
  })
  .strict();

export const geminiAssessmentResponseJsonSchema = {
  type: 'object',
  required: ['questions'],
  additionalProperties: false,
  properties: {
    questions: {
      type: 'array',
      minItems: 1,
      maxItems: 10,
      items: {
        type: 'object',
        required: ['prompt', 'options', 'correctOptionIndex', 'difficulty'],
        additionalProperties: false,
        properties: {
          prompt: { type: 'string' },
          options: {
            type: 'array',
            minItems: 4,
            maxItems: 4,
            items: { type: 'string' },
          },
          correctOptionIndex: { type: 'integer', minimum: 0, maximum: 3 },
          difficulty: {
            type: 'string',
            enum: ['easy', 'medium', 'hard'],
          },
        },
      },
    },
  },
} as const;

export const geminiSkillTreeResponseJsonSchema = {
  type: 'object',
  required: ['topic', 'difficulty', 'durationWeeks', 'nodes', 'edges'],
  additionalProperties: false,
  properties: {
    topic: { type: 'string' },
    difficulty: {
      type: 'string',
      enum: ['beginner', 'intermediate', 'advanced'],
    },
    durationWeeks: { type: 'integer', minimum: 1, maximum: 52 },
    nodes: {
      type: 'array',
      minItems: 1,
      maxItems: 30,
      items: {
        type: 'object',
        required: ['id', 'title', 'description'],
        additionalProperties: false,
        properties: {
          id: { type: 'string' },
          title: { type: 'string' },
          description: { type: 'string' },
        },
      },
    },
    edges: {
      type: 'array',
      maxItems: 60,
      items: {
        type: 'object',
        required: ['sourceId', 'targetId'],
        additionalProperties: false,
        properties: {
          sourceId: { type: 'string' },
          targetId: { type: 'string' },
        },
      },
    },
  },
} as const;
