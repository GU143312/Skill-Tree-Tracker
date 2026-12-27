import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { PrismaClient, type Prisma } from '@prisma/client';
import { pgAdapter } from '../src/pg-adapter';
import { hashPassword } from '../src/auth/auth.utils';
import { captureGraph } from '../src/tree/snapshots';

// Optional local walkthrough. Only the two dedicated demonstration courses
// receive records. Rerunning never rewrites, grades or reassigns existing work.
const zh = process.argv.includes('--zh');
function tr<T>(cn: T, en: T) {
  return zh ? cn : en;
}
const labels = tr(
  ['读取表格', '清洗缺失值', '数据筛选', '分组统计', '图表设计', '销售报告'],
  [
    'Read a table',
    'Missing values',
    'Filter rows',
    'Group & aggregate',
    'Chart design',
    'Sales report',
  ],
);
const prompts = tr(
  [
    '哪种文件通常用逗号分隔字段？',
    '哪个操作会删除含缺失值的记录？',
    '要保留订单金额大于 100 的记录，应该使用什么？',
    '如何计算每个地区的销售额合计？',
    '哪种图适合比较三个类别的数量？',
    '一份可复核的报告应当提供什么？',
  ],
  [
    'Which format is comma-separated?',
    'Which method removes incomplete rows?',
    'How would you keep orders over $100?',
    'How do you find total sales by region?',
    'Which chart compares counts across categories?',
    'What makes a report reproducible?',
  ],
);
const notes = tr(
  [
    '将订单记录载入数据表，检查列名和类型。',
    '区分真实的零和缺失值，记录处理规则。',
    '用条件表达式筛选订单，验证保留的记录。',
    '按地区分组，对每组的订单金额求和。比较各地区的总销售额，检查结果是否与原表合计一致。',
    '选取合适的图形，为坐标轴标注单位。',
    '用图表和文字解释销售变化，标明数据来源。',
  ],
  [
    'Load the orders and inspect column types.',
    'Distinguish a missing value from zero.',
    'Use a condition to select matching orders.',
    'Group orders by region and sum their amounts. Check that the regional totals add up to the original sales total.',
    'Choose a chart and label the axes.',
    'Explain sales patterns with charts and written observations.',
  ],
);
const options = [
  ['CSV', 'JSON', 'HTML', 'XML'],
  ['dropna()', 'fillna()', 'head()', 'sample()'],
  ['df[df["amount"] > 100]', 'sort_values()', 'reset_index()', 'count()'],
  tr(
    [
      '按地区分组后求和',
      '按金额从小到大排序',
      '删除重复的地区名',
      '对所有订单求平均',
    ],
    [
      'Group by region, then sum',
      'Sort by order value',
      'Drop duplicate region names',
      'Average all orders',
    ],
  ),
  tr(
    ['条形图', '折线图', '散点图', '地图'],
    ['Bar chart', 'Line chart', 'Scatterplot', 'Map'],
  ),
  tr(
    ['数据来源和处理步骤', '最长的标题', '更多颜色', '更多字体'],
    ['Data sources and steps', 'A long title', 'More colours', 'More fonts'],
  ),
];
const title = tr('Python 数据分析', 'Data analysis with Python');

const courseId = 'sample-python';
const treeId = 'sample-python-tree';
const at = (offset: number) => new Date(Date.now() - offset * 60000);
const day = (days: number) =>
  new Date(
    new Date(Date.now() + days * 86400000).toISOString().slice(0, 10) +
      'T00:00:00Z',
  );
type Tx = Prisma.TransactionClient;

async function newCourse(
  tx: Tx,
  id: string,
  tree: string,
  name: string,
  description: string,
  teacher: string,
  age: number,
) {
  const details = {
    title: name,
    description,
    ownerUserId: teacher,
    createdAt: at(age),
  };
  await tx.tree.create({ data: { ...details, id: tree, isPublic: true } });
  await tx.course.create({
    data: {
      ...details,
      id,
      officialTreeId: tree,
      status: 'published',
      studio: true,
      audience: 'enrolled',
    },
  });
  await tx.tree.update({ where: { id: tree }, data: { courseId: id } });
}

async function selfStudy(tx: Tx, teacher: string, student: string) {
  const tree = 'sample-database-tree';
  await newCourse(
    tx,
    'sample-database',
    tree,
    tr('数据库设计', 'Database design'),
    tr(
      '设计一个图书借阅系统，练习建模和 SQL 查询。',
      'Model a library catalogue and practise SQL queries against borrowing records.',
    ),
    teacher,
    1,
  );
  await tx.courseStudentPermission.create({
    data: { courseId: 'sample-database', studentUserId: student },
  });
  const topics = tr(
    ['实体与属性', '主键', '外键', '表连接', '聚合函数'],
    ['Entities', 'Primary keys', 'Foreign keys', 'Joins', 'Aggregates'],
  );
  const tasks = tr(
    [
      '标出图书、读者和借阅记录各自的属性。',
      '为每本书设计一个不会重复的编号。',
      '用借阅记录关联图书与读者。',
      '联结两张表，列出每本借出的书及其读者。',
      '按月份统计借阅总数。',
    ],
    [
      'Identify the fields on books, members and loans.',
      'Give each book a unique identifier.',
      'Connect loans to books and members.',
      'Join records to show borrowed books and member names.',
      'Count loans by month.',
    ],
  );
  let prev = '';
  for (const [i, label] of topics.entries()) {
    const n = await tx.node.create({
      data: {
        title: label,
        treeId: tree,
        metadata: { description: tasks[i], position: { x: i * 325, y: 100 } },
        createdAt: at(50 - i),
      },
    });
    if (prev)
      await tx.edge.create({
        data: { treeId: tree, sourceNodeId: prev, targetNodeId: n.id },
      });
    if (i < 2)
      await tx.learningCompletion.create({
        data: {
          nodeId: n.id,
          userId: student,
          version: 1,
          reason: 'self',
          completedAt: at(30 - i),
        },
      });
    prev = n.id;
  }
}

export async function seedClassroom(tx: Tx) {
  if (await tx.course.findUnique({ where: { id: courseId } })) return false;
  const teacher = await tx.user.findUnique({
    where: { email: 'teacher@example.com' },
  });
  const learner = await tx.user.findUnique({
    where: { email: 'student@example.com' },
  });
  const demo = await tx.course.findUnique({ where: { id: 'course-web-dev' } });
  if (
    !teacher ||
    !learner ||
    teacher.role !== 'teacher' ||
    learner.role !== 'student' ||
    demo?.ownerUserId !== teacher.id
  )
    throw new Error('Run npm run db:seed in a new local demo database first.');
  await selfStudy(tx, teacher.id, learner.id);
  await newCourse(
    tx,
    courseId,
    treeId,
    title,
    tr(
      '从原始订单到销售报告，练习用 pandas 清洗、汇总和展示数据。',
      'Clean, group and visualise order data in pandas, then present a sales report.',
    ),
    teacher.id,
    0,
  );
  const a = await tx.courseGroup.create({
    data: {
      courseId,
      name: tr('周三班', 'Wednesday class'),
      targetDate: day(28),
    },
  });
  const b = await tx.courseGroup.create({
    data: { courseId, name: tr('周五班', 'Friday class'), targetDate: day(35) },
  });
  const members = [learner.id];
  for (let i = 1; i <= 7; i++) {
    const person = await tx.user.create({
      data: {
        email: 'sample-' + i + '@example.test',
        role: 'student',
        passwordHash: hashPassword(randomUUID()),
        displayName:
          tr('示例学员 ', 'Sample student ') + String(i).padStart(2, '0'),
      },
    });
    members.push(person.id);
  }
  await tx.courseStudentPermission.createMany({
    data: members.map((studentUserId, i) => ({
      courseId,
      studentUserId,
      groupId: i < 4 ? a.id : b.id,
    })),
  });
  const nodes: string[] = [];
  const questions: string[] = [];
  for (const [i, label] of labels.entries()) {
    const [x, y] = [
      [0, 130],
      [335, 0],
      [335, 260],
      [670, 0],
      [670, 260],
      [1005, 130],
    ][i];
    const week = [1, 2, 2, 3, 3, 4][i];
    const node = await tx.node.create({
      data: {
        treeId,
        title: label,
        createdAt: at(50 - i),
        metadata: {
          label,
          subtitle: tr('第 ' + week + ' 周', 'Week ' + week),
          week,
          description: notes[i],
          position: { x, y },
        },
      },
    });
    nodes.push(node.id);
    const answers = options[i].slice(1);
    answers.splice(i % 4, 0, options[i][0]);
    const q = await tx.assessmentQuestion.create({
      data: {
        nodeId: node.id,
        prompt: prompts[i],
        options: answers,
        correctOptionIndex: i % 4,
        createdBy: teacher.id,
        approvedBy: teacher.id,
        status: 'approved',
        difficulty: 'easy',
        generationMode: 'manual',
        hint:
          i === 3
            ? tr(
                '先确定分组依据，再选择聚合函数。',
                'Identify the grouping column before choosing an aggregation.',
              )
            : undefined,
        explanation: notes[i],
      },
    });
    questions.push(q.id);
  }
  await tx.edge.createMany({
    data: [
      [0, 1],
      [0, 2],
      [1, 3],
      [2, 4],
      [3, 5],
      [4, 5],
    ].map(([i, j]) => ({
      treeId,
      sourceNodeId: nodes[i],
      targetNodeId: nodes[j],
    })),
  });
  await captureGraph(tx, treeId, teacher.id, tr('第一版', 'First edition'), 0);
  // 8 learners, 7 started, 2 finished, 22 of 31 first tries correct.
  for (const [i, userId] of members.entries()) {
    const count = [3, 6, 6, 4, 4, 3, 2, 0][i];
    for (const [k, nodeId] of nodes.entries()) {
      const attempt = (isCorrect: boolean) =>
        tx.assessmentAttempt.create({
          data: {
            userId,
            nodeId,
            questionId: questions[k],
            isCorrect,
            status: isCorrect ? 'passed' : 'failed',
            selectedOptionIndex: isCorrect ? k % 4 : (k + 1) % 4,
            createdAt: at(20 - k * 2 + (isCorrect ? 0 : 1)),
          },
        });
      if (
        (k === 3 && [0, 1, 2, 5].includes(i)) ||
        (k === 0 && i === 1) ||
        (k === 1 && [3, 6].includes(i)) ||
        (k === 4 && [1, 4].includes(i))
      )
        await attempt(false);
      if (k < count) {
        await attempt(true);
        await tx.learningCompletion.create({
          data: {
            userId,
            nodeId,
            version: 1,
            reason: 'assessment',
            completedAt: at(20 - k * 2),
          },
        });
      }
    }
  }
  await tx.studyGoal.create({
    data: { userId: learner.id, treeId, nodeId: nodes[5] },
  });
  await tx.lessonStudy.create({
    data: {
      nodeId: nodes[3],
      userId: learner.id,
      note: tr(
        '各组金额之和应当等于原表的总金额。',
        'Check that regional subtotals add up to the original total.',
      ),
      bookmarked: true,
      revision: 1,
    },
  });
  return true;
}
if (require.main === module) {
  const url = process.env.DATABASE_URL;
  if (
    !url ||
    process.env.NODE_ENV === 'production' ||
    !['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname)
  )
    throw new Error(
      'Use a local development or test database for the sample classroom.',
    );
  const prisma = new PrismaClient({
    adapter: pgAdapter({ connectionString: url }),
  });
  prisma
    .$transaction(seedClassroom, { timeout: 30000 })
    .then((created) =>
      console.log(
        created
          ? 'Sample classroom ready. Use the two demo accounts.'
          : 'Sample classroom already exists. No changes.',
      ),
    )
    .catch((e) => {
      console.error(e.message);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
