import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma.service';
import type { AuthUser } from '../src/auth/auth.types';

export type Account = { accessToken: string; user: AuthUser };
export type Entity = { id: string };
export type Item = Entity & {
  quizVersion: number;
  manualLocked: boolean;
  title: string;
  metadata: {
    status: string;
    position: { x: number; y: number };
    subtitle: string;
    description: string;
  };
};
export type Graph = Entity & {
  nodes: Item[];
  revision: number;
  edges: Entity[];
  accessMode: string;
};
export type Course = Entity & { officialTreeId: string; status: string };
export async function fixture() {
  const mod = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = mod.createNestApplication();
  await app.init();
  const prisma = app.get(PrismaService);
  const server = app.getHttpServer() as import('node:http').Server;
  async function register(role: 'student' | 'teacher') {
    const key = randomUUID();
    const res = await request(server)
      .post('/auth/register')
      .send({
        displayName: 'Tester-' + key,
        role,
        email: key + '@example.test',
        password: randomUUID(),
      })
      .expect(201);
    return res.body as Account;
  }
  async function api<T = Entity>(
    actor: Account,
    method: 'get' | 'post' | 'patch' | 'delete',
    path: string,
    data?: object,
    status = method === 'post' ? 201 : 200,
  ): Promise<T> {
    const r = request(server)
      [method](path)
      .set('Authorization', `Bearer ${actor.accessToken}`);
    if (data) r.send(data);
    const res = await r.expect(status);
    return res.body as T;
  }
  const teacher = await register('teacher');
  const alice = await register('student');
  const bob = await register('student');
  async function course(status = 'published') {
    const created = await api<Course>(teacher, 'post', '/courses', {
      title: 'Test ' + randomUUID(),
    });
    if (status === 'draft') return created;
    // Pre-v1.3 fixture: these tests add lessons to a legacy live course.
    // Going through status publication now requires at least one lesson.
    if (status === 'published') {
      await prisma.tree.update({
        where: { id: created.officialTreeId },
        data: { isPublic: true },
      });
      return prisma.course.update({
        where: { id: created.id },
        data: { status },
      });
    }
    return api<Course>(teacher, 'patch', `/courses/${created.id}/status`, {
      status,
    });
  }
  const c = await course();
  const base = '/trees/' + c.officialTreeId;
  const preview = (node?: Entity) =>
    api<{ revision: number; impactToken: string }>(
      teacher,
      'get',
      base + '/impact' + (node ? '?nodeId=' + node.id : ''),
    );
  const restorePreview = async (version: Entity) =>
    (
      await api<{ impact: { revision: number; impactToken: string } }>(
        teacher,
        'get',
        base + '/versions/' + version.id + '/preview',
      )
    ).impact;
  const retire = async (node: Entity) => {
    const impact = await preview(node);
    return api(
      teacher,
      'delete',
      base +
        '/nodes/' +
        node.id +
        '?revision=' +
        impact.revision +
        '&impactToken=' +
        impact.impactToken,
    );
  };
  const add = (title: string, manualLocked = false) =>
    api<Item>(teacher, 'post', base + '/nodes', {
      title,
      manualLocked,
      metadata: { description: 'Test ' + title },
    });
  const edge = (a: Entity, b: Entity) =>
    api(teacher, 'post', base + '/edges', {
      sourceNodeId: a.id,
      targetNodeId: b.id,
    });
  const graph = (who: Account = alice) => api<Graph>(who, 'get', base);
  const questions = (n: Entity) => '/nodes/' + n.id + '/assessments';
  const item = {
    prompt: 'Select A',
    options: ['A', 'B', 'C', 'D'],
    correctOptionIndex: 0,
    difficulty: 'medium',
  };
  const manual = (node: Entity, prompt = 'Select A') =>
    api<Entity & typeof item>(teacher, 'post', questions(node) + '/manual', {
      ...item,
      prompt,
    });
  const answer = (
    actor: Account,
    node: Entity,
    q: Entity,
    selectedOptionIndex = 0,
    status = 201,
  ) =>
    api<{
      nodeStatus: string;
      nextAction: string;
      unlockedNodeIds: string[];
      preview: boolean;
      isCorrect: boolean;
    }>(
      actor,
      'post',
      questions(node) + '/answer',
      { questionId: q.id, selectedOptionIndex },
      status,
    );
  return {
    app,
    prisma,
    register,
    api,
    teacher,
    alice,
    bob,
    course,
    c,
    base,
    preview,
    retire,
    restorePreview,
    add,
    edge,
    graph,
    questions,
    manual,
    answer,
    item,
  };
}
export type Classroom = Awaited<ReturnType<typeof fixture>>;
