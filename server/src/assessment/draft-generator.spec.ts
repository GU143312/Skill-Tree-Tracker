import { DraftGenerator } from './draft-generator';

type MockRecord = Record<string, unknown>;

function readString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function readNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' ? value : fallback;
}

describe('DraftGenerator', () => {
  type MockDraftRecord = {
    id: string;
    topic: string;
    difficulty: string;
    durationWeeks: number;
    createdBy: string;
    nodes: unknown;
    edges: unknown;
    generationMode: string;
    warning: string | null | undefined;
    createdAt: Date;
    updatedAt: Date;
  };

  const prisma = {
    node: {
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    skillTreeDraft: {
      create: jest.fn(
        ({ data }: { data: MockRecord }): MockDraftRecord => ({
          id: 'draft-1',
          topic: readString(data.topic),
          difficulty: readString(data.difficulty),
          durationWeeks: readNumber(data.durationWeeks),
          createdBy: readString(data.createdBy),
          nodes: data.nodes,
          edges: data.edges,
          generationMode: readString(data.generationMode),
          warning: typeof data.warning === 'string' ? data.warning : null,
          createdAt: new Date('2026-04-11T00:00:00.000Z'),
          updatedAt: new Date('2026-04-11T00:00:00.000Z'),
        }),
      ),
    },
  };

  const originalFetch = global.fetch;

  let service: DraftGenerator;

  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env.AI_PROVIDER;
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.ANTHROPIC_MODEL;
    delete process.env.ANTHROPIC_BASE_URL;
    delete process.env.AI_REQUEST_TIMEOUT_MS;
    delete process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_MODEL;
    service = new DraftGenerator(prisma as never);
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  it('uses Gemini when an API key is configured and the response passes schema validation', async () => {
    process.env.GEMINI_API_KEY = 'test-key';

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      questions: [
                        {
                          prompt: 'What is the main purpose of useEffect?',
                          options: [
                            'Handle side effects after render.',
                            'Compile TypeScript files.',
                            'Create database tables.',
                            'Open WebSocket rooms automatically.',
                          ],
                          correctOptionIndex: 0,
                          difficulty: 'medium',
                        },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
    }) as typeof fetch;

    const result = await service.generateQuestions({
      nodeId: 'node-1',
      nodeTitle: 'React Hooks',
      nodeDescription: 'Understand effect and state updates.',
      tags: ['react', 'hooks'],
      difficulty: 'medium',
      count: 1,
      createdBy: 'teacher-1',
      language: 'en',
    });

    expect(result.generationMode).toBe('ai');
    expect(result.warning).toBeUndefined();
    expect(result.questions).toHaveLength(1);
    expect(result.questions[0]).toMatchObject({
      nodeId: 'node-1',
      createdBy: 'teacher-1',
      difficulty: 'medium',
      status: 'draft',
      prompt: 'What is the main purpose of useEffect?',
    });
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(prisma.node.findUnique).not.toHaveBeenCalled();
  });

  it('uses Claude when AI_PROVIDER=claude and ANTHROPIC_API_KEY is configured', async () => {
    process.env.AI_PROVIDER = 'claude';
    process.env.ANTHROPIC_API_KEY = 'anthropic-test-key';

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                questions: [
                  {
                    prompt: 'Claude generated question',
                    options: ['A', 'B', 'C', 'D'],
                    correctOptionIndex: 2,
                    difficulty: 'medium',
                  },
                ],
              }),
            },
          ],
        }),
    }) as typeof fetch;

    const result = await service.generateQuestions({
      nodeId: 'node-claude-1',
      nodeTitle: 'Claude Node',
      difficulty: 'medium',
      count: 1,
      createdBy: 'teacher-claude',
      language: 'en',
    });

    expect(result.generationMode).toBe('ai');
    expect(result.questions).toHaveLength(1);
    expect(result.questions[0].prompt).toContain('Claude generated question');
    expect(global.fetch).toHaveBeenCalledWith(
      'https://api.anthropic.com/v1/messages',
      expect.objectContaining({
        method: 'POST',
      }),
    );
  });

  it('falls back to Gemini when Claude fails but GEMINI_API_KEY is available', async () => {
    process.env.AI_PROVIDER = 'claude';
    process.env.ANTHROPIC_API_KEY = 'anthropic-test-key';
    process.env.GEMINI_API_KEY = 'gemini-test-key';

    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 503,
        text: () =>
          Promise.resolve('{"error":{"message":"claude overloaded"}}'),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        questions: [
                          {
                            prompt: 'Gemini backup question',
                            options: ['A', 'B', 'C', 'D'],
                            correctOptionIndex: 1,
                            difficulty: 'medium',
                          },
                        ],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
      }) as typeof fetch;

    const result = await service.generateQuestions({
      nodeId: 'node-backup-1',
      nodeTitle: 'Backup Node',
      difficulty: 'medium',
      count: 1,
      createdBy: 'teacher-backup',
      language: 'en',
    });

    expect(result.generationMode).toBe('ai');
    expect(result.questions).toHaveLength(1);
    expect(result.questions[0].prompt).toContain('Gemini backup question');
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  it('falls back to Gemini when Claude returns 401 auth error and GEMINI_API_KEY is available', async () => {
    process.env.AI_PROVIDER = 'claude';
    process.env.ANTHROPIC_API_KEY = 'anthropic-invalid-key';
    process.env.GEMINI_API_KEY = 'gemini-test-key';

    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        text: () =>
          Promise.resolve(
            '{"error":{"type":"authentication_error","message":"invalid x-api-key"}}',
          ),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        questions: [
                          {
                            prompt: 'Gemini auth fallback question',
                            options: ['A', 'B', 'C', 'D'],
                            correctOptionIndex: 1,
                            difficulty: 'medium',
                          },
                        ],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
      }) as typeof fetch;

    const result = await service.generateQuestions({
      nodeId: 'node-auth-fallback-1',
      nodeTitle: 'Auth Fallback Node',
      difficulty: 'medium',
      count: 1,
      createdBy: 'teacher-auth-fallback',
      language: 'en',
    });

    expect(result.generationMode).toBe('ai');
    expect(result.questions).toHaveLength(1);
    expect(result.questions[0].prompt).toContain(
      'Gemini auth fallback question',
    );
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  it('returns manual fallback when Claude request times out and no backup key is available', async () => {
    process.env.AI_PROVIDER = 'claude';
    process.env.ANTHROPIC_API_KEY = 'anthropic-test-key';
    process.env.AI_REQUEST_TIMEOUT_MS = '5';

    global.fetch = jest.fn().mockImplementation((_url, init?: RequestInit) => {
      return new Promise((_resolve, reject) => {
        const signal = (init as { signal?: AbortSignal } | undefined)?.signal;
        if (!signal) return;

        signal.addEventListener('abort', () => {
          const abortError = new Error('request aborted') as Error & {
            name: string;
          };
          abortError.name = 'AbortError';
          reject(abortError);
        });
      });
    }) as typeof fetch;

    const result = await service.generateQuestions({
      nodeId: 'node-timeout-fallback-1',
      nodeTitle: 'Timeout Fallback Node',
      difficulty: 'medium',
      count: 1,
      createdBy: 'teacher-timeout-fallback',
      language: 'en',
    });

    expect(result.generationMode).toBe('manual-fallback');
    expect(result.questions).toHaveLength(1);
    expect(result.warning).toContain('manual');
  });

  it('returns manual fallback when Gemini returns invalid JSON payload', async () => {
    process.env.GEMINI_API_KEY = 'test-key';

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      questions: [
                        {
                          prompt: 'Broken question',
                          options: ['A', 'B'],
                          correctOptionIndex: 0,
                          difficulty: 'medium',
                        },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
    }) as typeof fetch;

    const result = await service.generateQuestions({
      nodeId: 'node-2',
      nodeTitle: 'Node Validation',
      difficulty: 'medium',
      count: 1,
      createdBy: 'teacher-2',
      language: 'en',
    });

    expect(result.generationMode).toBe('manual-fallback');
    expect(result.questions).toHaveLength(1);
    expect(result.warning).toContain('manual');
  });

  it('returns contextual mock questions when no AI provider key is configured', async () => {
    const result = await service.generateQuestions({
      nodeId: 'node-3',
      nodeTitle: 'React Hooks',
      difficulty: 'easy',
      count: 2,
      createdBy: 'teacher-3',
      language: 'zh',
    });

    expect(result.generationMode).toBe('mock');
    expect(result.questions).toHaveLength(2);
    expect(result.questions[0].prompt).toContain('React Hooks');
    expect(result.warning).toContain('No AI provider key configured');
  });

  it('uses fallbackCount when AI is unavailable', async () => {
    const result = await service.generateQuestions({
      nodeId: 'node-fallback-count-1',
      nodeTitle: 'Fallback Count Node',
      difficulty: 'medium',
      count: 1,
      fallbackCount: 4,
      createdBy: 'teacher-1',
      language: 'zh',
    });

    expect(result.generationMode).toBe('mock');
    expect(result.questions).toHaveLength(3);
    expect(new Set(result.questions.map((q) => q.prompt)).size).toBe(3);
    expect(result.warning).toContain('requested 4');
    const smaller = await service.generateQuestions({
      nodeId: 'node-fallback-count-1',
      nodeTitle: 'Fallback Count Node',
      difficulty: 'medium',
      count: 6,
      fallbackCount: 2,
      createdBy: 'teacher-1',
    });
    expect(smaller.questions).toHaveLength(2);
  });

  it('keeps skill tree duration and creates a connected prerequisite backbone', async () => {
    const result = await service.generateSkillTreeDraft({
      topic: 'Physics',
      difficulty: 'beginner',
      durationWeeks: 13,
      targetNodeCount: 8,
      targetEdgeCount: 5,
      createdBy: 'teacher-1',
    });

    expect(result.durationWeeks).toBe(13);
    expect(result.nodes).toHaveLength(8);
    // Backend enforces minimum connected DAG edges: nodeCount - 1
    expect(result.edges).toHaveLength(7);

    const edgeSet = new Set(
      result.edges.map((edge) => `${edge.sourceId}->${edge.targetId}`),
    );
    for (let index = 0; index < result.nodes.length - 1; index += 1) {
      const sourceId = result.nodes[index].id;
      const targetId = result.nodes[index + 1].id;
      expect(edgeSet.has(`${sourceId}->${targetId}`)).toBe(true);
    }
  });
});
