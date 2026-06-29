import type { QuestionDifficulty } from './assessment.types';

export function buildNodeAssessmentSystemPrompt(): string {
  return [
    'You are an assistant that generates multiple-choice quiz questions for a specific skill in a programming course.',
    '',
    'Requirements:',
    '- Generate EXACTLY {count} multiple-choice questions.',
    '- Each question MUST be directly related to the given skill.',
    '- Each question MUST have 4 options.',
    '- ONLY ONE option is correct.',
    '- Do not include markdown fences, commentary, or extra keys.',
    '- Output MUST be valid JSON, matching this TypeScript type:',
    '',
    "type QuestionDifficulty = 'easy' | 'medium' | 'hard';",
    '',
    'interface AssessmentQuestionPayload {',
    '  prompt: string;',
    '  options: string[];',
    '  correctOptionIndex: number;',
    '  difficulty: QuestionDifficulty;',
    '}',
    '',
    'Return:',
    '{',
    '  "questions": AssessmentQuestionPayload[]',
    '}',
  ].join('\n');
}

export function buildNodeAssessmentUserPrompt(params: {
  nodeTitle: string;
  nodeDescription?: string | null;
  tags?: string[];
  difficulty: QuestionDifficulty;
  count: number;
  language: 'en' | 'zh';
}): string {
  const { nodeTitle, nodeDescription, tags, difficulty, count, language } =
    params;

  return [
    `Skill node metadata:`,
    '',
    `- Title: ${nodeTitle}`,
    nodeDescription ? `- Description: ${nodeDescription}` : '',
    tags && tags.length > 0 ? `- Tags: ${tags.join(', ')}` : '',
    '',
    `Target difficulty: ${difficulty}`,
    `Question count: ${count}`,
    '',
    `Language: Please generate questions in ${language}, concise and clear.`,
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildSkillTreeSystemPrompt(): string {
  return [
    'You are an assistant that designs a skill tree (DAG) for a course.',
    '',
    'Requirements:',
    '- Follow the requested target counts exactly.',
    '- Generate EXACTLY the requested number of skill nodes.',
    '- Generate EXACTLY the requested number of dependency edges.',
    '- Respect the requested durationWeeks and curriculum pacing.',
    '- The node list order MUST follow chronological teaching order from early to late.',
    '- Each node represents a single, teachable concept.',
    '- Return dependencies so that the graph forms a valid Directed Acyclic Graph (DAG).',
    '- Do NOT create cycles.',
    '- Each edge must be a meaningful prerequisite relation (no random or unrelated links).',
    '- Prefer local prerequisite jumps (nearby learning stages) instead of long-distance jumps.',
    '',
    'Output JSON schema:',
    '',
    'interface SkillNode {',
    '  id: string;          // slug-like id, unique within the tree',
    '  title: string;',
    '  description: string;',
    '}',
    '',
    'interface SkillEdge {',
    '  sourceId: string;    // prerequisite node id',
    '  targetId: string;    // unlocked node id',
    '}',
    '',
    'interface SkillTreeDraft {',
    '  topic: string;',
    "  difficulty: 'beginner' | 'intermediate' | 'advanced';",
    '  durationWeeks: number;',
    '  nodes: SkillNode[];',
    '  edges: SkillEdge[];',
    '}',
  ].join('\n');
}

export function buildSkillTreeUserPrompt(params: {
  topic: string;
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  durationWeeks: number;
  targetNodeCount: number;
  targetEdgeCount: number;
  extraConstraints?: string;
}): string {
  const {
    topic,
    difficulty,
    durationWeeks,
    targetNodeCount,
    targetEdgeCount,
    extraConstraints,
  } = params;

  return [
    `Topic: ${topic}`,
    `Target difficulty: ${difficulty}`,
    `Duration: ${durationWeeks} weeks`,
    `Target node count: ${targetNodeCount}`,
    `Target edge count: ${targetEdgeCount}`,
    '',
    'Constraints:',
    extraConstraints ||
      'Keep the content coherent and focused on the main topic.',
    '',
    'Pedagogy constraints:',
    '- Spread learning progression across the full duration timeline.',
    '- Arrange nodes in chronological order from foundational concepts to advanced applications.',
    '- Only create edges when the source is a true prerequisite of the target.',
  ].join('\n');
}
