/* eslint-disable @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return */

import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma.service';

describe('Skill Tree Workflow (E2E)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let studentToken: string;
  let teacherToken: string;
  let studentUserId: string;

  const courseId = 'course-web-dev';
  const officialTreeId = 'tree-web-dev-official';

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();

    prisma = app.get<PrismaService>(PrismaService);

    const loginRes = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'student@example.com', password: 'student123' });
    if (loginRes.status !== 200 && loginRes.status !== 201) {
      throw new Error(`Student login failed: ${JSON.stringify(loginRes.body)}`);
    }
    studentToken = loginRes.body.accessToken;
    studentUserId = loginRes.body.user.userId;

    const tLoginRes = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'teacher@example.com', password: 'teacher123' });
    if (tLoginRes.status !== 200 && tLoginRes.status !== 201) {
      throw new Error(
        `Teacher login failed: ${JSON.stringify(tLoginRes.body)}`,
      );
    }
    teacherToken = tLoginRes.body.accessToken;
  });

  describe('Scenario: Student Personalization (UR-3 & FR-2)', () => {
    let personalTreeId: string;

    it('Step 1: Student should be able to fork an official course tree', async () => {
      const res = await request(app.getHttpServer())
        .post(`/courses/${courseId}/fork`)
        .set('Authorization', `Bearer ${studentToken}`)
        .expect(201);
      personalTreeId = res.body.id;
      expect(personalTreeId).toBeDefined();
      expect(res.body.treeType).toBe('personal');
      expect(res.body.ownerUserId).toBeDefined();
    });

    it('Step 2: Student should be able to add a personal node to the fork', async () => {
      const res = await request(app.getHttpServer())
        .post(`/trees/${personalTreeId}/nodes`)
        .set('Authorization', `Bearer ${studentToken}`)
        .send({ title: 'My Personal Project: To-Do App' })
        .expect(201);
      expect(res.body.title).toBe('My Personal Project: To-Do App');
    });

    it('Step 3: Data Isolation - Teacher should NOT be able to see student nodes in the official tree', async () => {
      const courseRes = await request(app.getHttpServer())
        .get(`/courses/${courseId}`)
        .set('Authorization', `Bearer ${teacherToken}`)
        .expect(200);
      expect(courseRes.body.officialTree.id).toBe(officialTreeId);

      const treeRes = await request(app.getHttpServer())
        .get(`/trees/${officialTreeId}`)
        .set('Authorization', `Bearer ${teacherToken}`)
        .expect(200);
      const nodeTitles = treeRes.body.nodes.map((n: any) => n.title);
      expect(nodeTitles).not.toContain('My Personal Project: To-Do App');
    });
  });

  describe('Scenario: DAG Integrity & Cycle Detection (NFR-2)', () => {
    it('Should block creating a circular dependency at the API level', async () => {
      // The seeded course can be using staged editing after an upgrade.
      // Exercise direct graph validation on a fresh, editable tree.
      const create = async (path: string, data: Record<string, string>) => {
        const res = await request(app.getHttpServer())
          .post(path)
          .set('Authorization', `Bearer ${teacherToken}`)
          .send(data)
          .expect(201);
        return res.body.id as string;
      };
      const treeId = await create('/trees', {
        title: 'DAG test ' + Date.now(),
      });
      const base = '/trees/' + treeId;
      const nodeA = await create(base + '/nodes', { title: 'React Basics' });
      const nodeB = await create(base + '/nodes', { title: 'React Hooks' });
      await create(base + '/edges', {
        sourceNodeId: nodeA,
        targetNodeId: nodeB,
      });
      await request(app.getHttpServer())
        .post(base + '/edges')
        .set('Authorization', `Bearer ${teacherToken}`)
        .send({ sourceNodeId: nodeB, targetNodeId: nodeA })
        .expect(400)
        .then((res) => {
          expect(res.body.message).toContain('Circular dependency detected');
        });
    });

    it('Should keep the graph acyclic when opposite edges are created concurrently', async () => {
      const treeRes = await request(app.getHttpServer())
        .post('/trees')
        .set('Authorization', `Bearer ${teacherToken}`)
        .send({ title: `Concurrent DAG ${Date.now()}` })
        .expect(201);
      const treeId = treeRes.body.id as string;

      const nodeARes = await request(app.getHttpServer())
        .post(`/trees/${treeId}/nodes`)
        .set('Authorization', `Bearer ${teacherToken}`)
        .send({ title: 'Concurrent Node A' })
        .expect(201);
      const nodeBRes = await request(app.getHttpServer())
        .post(`/trees/${treeId}/nodes`)
        .set('Authorization', `Bearer ${teacherToken}`)
        .send({ title: 'Concurrent Node B' })
        .expect(201);

      const nodeAId = nodeARes.body.id as string;
      const nodeBId = nodeBRes.body.id as string;

      const [forwardRes, backwardRes] = await Promise.all([
        request(app.getHttpServer())
          .post(`/trees/${treeId}/edges`)
          .set('Authorization', `Bearer ${teacherToken}`)
          .send({ sourceNodeId: nodeAId, targetNodeId: nodeBId }),
        request(app.getHttpServer())
          .post(`/trees/${treeId}/edges`)
          .set('Authorization', `Bearer ${teacherToken}`)
          .send({ sourceNodeId: nodeBId, targetNodeId: nodeAId }),
      ]);

      const statuses = [forwardRes.status, backwardRes.status].sort(
        (left, right) => left - right,
      );
      expect(statuses).toEqual([201, 400]);

      const finalTreeRes = await request(app.getHttpServer())
        .get(`/trees/${treeId}`)
        .set('Authorization', `Bearer ${teacherToken}`)
        .expect(200);

      expect(finalTreeRes.body.edges).toHaveLength(1);
      const onlyEdge = finalTreeRes.body.edges[0];
      expect(new Set([onlyEdge.sourceNodeId, onlyEdge.targetNodeId])).toEqual(
        new Set([nodeAId, nodeBId]),
      );
    });
  });

  describe('Scenario: Teacher Course Deletion', () => {
    it('deletes the course, related trees, permissions, and collaboration snapshots', async () => {
      const uniqueSuffix = Date.now().toString();
      const createCourseRes = await request(app.getHttpServer())
        .post('/courses')
        .set('Authorization', `Bearer ${teacherToken}`)
        .send({ title: `Delete Flow ${uniqueSuffix}` })
        .expect(201);

      const createdCourseId = createCourseRes.body.id as string;
      const createdOfficialTreeId = createCourseRes.body.officialTree
        .id as string;

      const nodeRes = await request(app.getHttpServer())
        .post(`/trees/${createdOfficialTreeId}/nodes`)
        .set('Authorization', `Bearer ${teacherToken}`)
        .send({ title: `Disposable Node ${uniqueSuffix}` })
        .expect(201);
      const createdNodeId = nodeRes.body.id as string;

      await request(app.getHttpServer())
        .patch(`/courses/${createdCourseId}/status`)
        .set('Authorization', `Bearer ${teacherToken}`)
        .send({ status: 'published' })
        .expect(200);
      const forkRes = await request(app.getHttpServer())
        .post(`/courses/${createdCourseId}/fork`)
        .set('Authorization', `Bearer ${studentToken}`)
        .expect(201);
      const personalTreeId = forkRes.body.id as string;

      await request(app.getHttpServer())
        .patch(
          `/courses/${createdCourseId}/students/${studentUserId}/official-edit`,
        )
        .set('Authorization', `Bearer ${teacherToken}`)
        .send({ canEditOfficialTree: true })
        .expect(200);

      await prisma.document.createMany({
        data: [
          {
            name: `tree:${createdOfficialTreeId}`,
            data: Buffer.from('official snapshot'),
          },
          {
            name: `tree:${personalTreeId}`,
            data: Buffer.from('personal snapshot'),
          },
        ],
        skipDuplicates: true,
      });

      await request(app.getHttpServer())
        .delete(`/courses/${createdCourseId}`)
        .set('Authorization', `Bearer ${studentToken}`)
        .expect(403);

      const deleteRes = await request(app.getHttpServer())
        .delete(`/courses/${createdCourseId}`)
        .set('Authorization', `Bearer ${teacherToken}`)
        .expect(200);

      expect(deleteRes.body).toMatchObject({
        deletedCourseId: createdCourseId,
      });
      expect(deleteRes.body.deletedTreeIds).toEqual(
        expect.arrayContaining([createdOfficialTreeId, personalTreeId]),
      );

      await request(app.getHttpServer())
        .get(`/courses/${createdCourseId}`)
        .set('Authorization', `Bearer ${teacherToken}`)
        .expect(404);

      await expect(
        prisma.tree.count({
          where: { id: { in: [createdOfficialTreeId, personalTreeId] } },
        }),
      ).resolves.toBe(0);
      await expect(
        prisma.node.count({ where: { id: createdNodeId } }),
      ).resolves.toBe(0);
      await expect(
        prisma.courseStudentPermission.count({
          where: { courseId: createdCourseId },
        }),
      ).resolves.toBe(0);
      await expect(
        prisma.document.count({
          where: {
            name: {
              in: [`tree:${createdOfficialTreeId}`, `tree:${personalTreeId}`],
            },
          },
        }),
      ).resolves.toBe(0);
    });
  });

  afterAll(async () => {
    if (app) {
      await app.close();
      if (prisma) {
        await prisma.$disconnect();
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  });
});
