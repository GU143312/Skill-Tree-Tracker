import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { pgAdapter } from '../src/pg-adapter';
import { hashPassword } from '../src/auth/auth.utils';

const lessons = [
  [
    'React Basics',
    'Describe a UI using reusable components.',
    0,
    0,
    'What does a React component return?',
    'A description of the UI',
    'A database migration',
    'A web server',
    'A terminal command',
  ],
  [
    'React Hooks',
    'Remember a value between renders with useState.',
    1,
    0,
    'Which hook stores local state?',
    'useState',
    'useRefetch',
    'useRoute',
    'useActionList',
  ],
  [
    'React Router',
    'Map a path to a screen.',
    1,
    1,
    'Which concept maps a URL to a screen?',
    'A route',
    'A reducer',
    'A CSS class',
    'A compiler',
  ],
  [
    'Forms',
    'Build a small form with labels for every field.',
    2,
    0,
    'What identifies an input for screen readers?',
    'An associated label',
    'A background image',
    'An empty div',
    'A CSS reset',
  ],
  [
    'URL state',
    'Use search parameters for shareable filters.',
    2,
    1,
    'Where can a shareable filter be stored?',
    'The URL',
    'A local variable',
    'The mouse pointer',
    'A console message',
  ],
  [
    'Mini project',
    'Combine the lessons in a searchable catalogue.',
    3,
    0,
    'Which test exercises the integrated user flow?',
    'A browser test',
    'A colour palette',
    'A dependency list',
    'A type alias',
  ],
] as const;
export async function seedBase(prisma: PrismaClient) {
  await prisma.$transaction(async (tx) => {
    const teacher = await tx.user.upsert({
      where: { email: 'teacher@example.com' },
      update: {},
      create: {
        email: 'teacher@example.com',
        displayName: 'Demo Teacher',
        passwordHash: hashPassword('teacher123'),
        role: 'teacher',
      },
    });
    const student = await tx.user.upsert({
      where: { email: 'student@example.com' },
      update: {},
      create: {
        email: 'student@example.com',
        displayName: 'Demo Student',
        passwordHash: hashPassword('student123'),
        role: 'student',
      },
    });
    const id = 'course-web-dev',
      treeId = 'tree-web-dev-official';
    if (await tx.course.findUnique({ where: { id } })) return;
    await tx.tree.create({
      data: {
        id: treeId,
        title: 'Web development',
        ownerUserId: teacher.id,
        isPublic: true,
      },
    });
    await tx.course.create({
      data: {
        id,
        officialTreeId: treeId,
        title: 'Web Development Bootcamp',
        description: 'Learn React and build a searchable catalogue.',
        ownerUserId: teacher.id,
        status: 'published',
        studio: true,
      },
    });
    await tx.tree.update({ where: { id: treeId }, data: { courseId: id } });
    await tx.courseStudentPermission.create({
      data: {
        courseId: id,
        studentUserId: student.id,
        canEditOfficialTree: false,
      },
    });
    for (const [
      i,
      [title, description, col, row, prompt, correct, ...others],
    ] of lessons.entries()) {
      const nodeId = `demo-${i}`;
      const options: string[] = [...others];
      options.splice(i % 4, 0, correct);
      await tx.node.create({
        data: {
          id: nodeId,
          title,
          treeId,
          metadata: {
            label: title,
            subtitle: `Week ${col + 1}`,
            week: col + 1,
            description,
            position: {
              x: 40 + col * 340,
              y: 60 + (col === 0 || col === 3 ? 110 : row * 220),
            },
          },
        },
      });
      await tx.assessmentQuestion.create({
        data: {
          nodeId,
          prompt,
          options,
          correctOptionIndex: i % 4,
          difficulty: 'easy',
          status: 'approved',
          generationMode: 'manual',
          createdBy: teacher.id,
          approvedBy: teacher.id,
        },
      });
    }
    await tx.edge.createMany({
      data: [
        [0, 1],
        [0, 2],
        [1, 3],
        [2, 4],
        [3, 5],
        [4, 5],
      ].map(([a, b]) => ({
        treeId,
        sourceNodeId: `demo-${a}`,
        targetNodeId: `demo-${b}`,
      })),
    });
  });
  console.log(
    'Demo ready. Existing courses, attempts and accounts were preserved.',
  );
}
if (require.main === module) {
  if (!process.env.DATABASE_URL || process.env.NODE_ENV === 'production') {
    throw new Error(
      'Use a dedicated development or test database to seed the demo.',
    );
  }
  const prisma = new PrismaClient({
    adapter: pgAdapter({ connectionString: process.env.DATABASE_URL }),
  });
  seedBase(prisma)
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
