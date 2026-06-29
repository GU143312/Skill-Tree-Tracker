import { PrismaClient } from '@prisma/client';
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import * as dotenv from 'dotenv';
import * as bcrypt from 'bcrypt';  // ✅ 添加

dotenv.config();

const connectionString = process.env.DATABASE_URL;
const pool = new Pool({ connectionString });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

async function main() {
  console.log('🌱 开始播种数据库...');

  // 定义测试用明文密码
  const TEACHER_PASSWORD = 'teacher123';
  const STUDENT_PASSWORD = 'student123';

  // 哈希密码
  const teacherHash = await bcrypt.hash(TEACHER_PASSWORD, 10);
  const studentHash = await bcrypt.hash(STUDENT_PASSWORD, 10);

  await prisma.user.updateMany({
    where: { role: 'designer' },
    data: { role: 'teacher' },
  });

  // 1. 教师
  const teacher = await prisma.user.upsert({
    where: { email: 'teacher@example.com' },
    update: { passwordHash: teacherHash },
    create: {
      email: 'teacher@example.com',
      passwordHash: teacherHash,
      displayName: 'Alice (Teacher)',
      role: 'teacher',
    },
  });

  // 2. 学生
  const student = await prisma.user.upsert({
    where: { email: 'student@example.com' },
    update: { passwordHash: studentHash },
    create: {
      email: 'student@example.com',
      passwordHash: studentHash,
      displayName: 'Bob (Student)',
      role: 'student',
    },
  });


  // 3. 先创建这门课程对应的官方技能树 (Official Tree)
  const officialTree = await prisma.tree.upsert({
    where: { id: 'tree-web-dev-official' },
    update: {},
    create: {
      id: 'tree-web-dev-official',
      title: 'Web Dev Official Path',
      ownerUserId: teacher.id,
      isPublic: true,
      treeType: 'official',
    },
  });

  // 4. 再创建官方课程，并填入真实的 officialTree ID
  const course = await prisma.course.upsert({
    where: { officialTreeId: officialTree.id },
    update: {},
    create: {
      id: 'course-web-dev',
      title: 'Web Development Bootcamp',
      description: 'Master React, Node.js, and modern web development.',
      ownerUserId: teacher.id,
      status: 'published',
      officialTreeId: officialTree.id, //  这里使用了数据库里真实存在的树 ID
    },
  });

  // 5. 修复 Tree 的外键指向，完成双向绑定
  await prisma.tree.update({
    where: { id: officialTree.id },
    data: { courseId: course.id },
  });

  // ==========================================

  // 6. 赋予学生编辑这棵官方树的权限
  await prisma.courseStudentPermission.upsert({
    where: {
      courseId_studentUserId: {
        courseId: course.id,
        studentUserId: student.id,
      },
    },
    update: {},
    create: {
      courseId: course.id,
      studentUserId: student.id,
      canEditOfficialTree: true,
    },
  });

  // 7. 清理旧节点数据，确保脚本可无限次重复运行 (Idempotent)
  await prisma.node.deleteMany({ where: { treeId: officialTree.id } });

  // 8. 创建拓扑节点 (Nodes)
  const nodeReact = await prisma.node.create({
    data: { title: 'React Basics', treeId: officialTree.id, metadata: { status: 'mastered' } },
  });
  const nodeHooks = await prisma.node.create({
    data: { title: 'React Hooks', treeId: officialTree.id, metadata: { status: 'available' } },
  });
  const nodeRouter = await prisma.node.create({
    data: { title: 'React Router', treeId: officialTree.id, metadata: { status: 'locked' } },
  });

  // 9. 创建有向边 (Edges)
  await prisma.edge.createMany({
    data: [
      { treeId: officialTree.id, sourceNodeId: nodeReact.id, targetNodeId: nodeHooks.id },
      { treeId: officialTree.id, sourceNodeId: nodeReact.id, targetNodeId: nodeRouter.id },
    ],
    skipDuplicates: true,
  });

  console.log(' 数据库播种完成！');
  console.log(` 教师账号: ${teacher.email}`);
  console.log(` 学生账号: ${student.email}`);
  console.log(` 创建了技能树: ${officialTree.title} (包含 3 个节点和 2 条关联边)`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
