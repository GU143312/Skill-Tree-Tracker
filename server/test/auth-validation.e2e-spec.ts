import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';

describe('Authentication request validation', () => {
  it('reserves display names case-insensitively across simultaneous registrations', async () => {
    const mod = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    const app = mod.createNestApplication();
    await app.init();
    try {
      const server = app.getHttpServer() as import('node:http').Server;
      const name = 'Reader-' + randomUUID().slice(0, 12);
      const register = (displayName: string) =>
        request(server)
          .post('/auth/register')
          .send({
            displayName,
            email: randomUUID() + '@example.test',
            role: 'student',
            password: randomUUID(),
          });
      const replies = await Promise.all([
        register(name),
        register(name.toUpperCase()),
      ]);
      expect(replies.map((r) => r.status).sort()).toEqual([201, 409]);
      await register(name.toLowerCase()).expect(409);
      await register(name + 'A').expect(201);
      await register(name + '_').expect(201);
      await register(name + '%').expect(201);
    } finally {
      await app.close();
    }
  });

  it('rejects malformed account fields through the real controller', async () => {
    const mod = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    const app = mod.createNestApplication();
    await app.init();
    try {
      const server = app.getHttpServer() as import('node:http').Server;
      await request(server)
        .post('/auth/register')
        .send({
          email: 45,
          displayName: 'A',
          password: 'abc123',
          role: 'student',
        })
        .expect(400);
      await request(server)
        .post('/auth/register')
        .send({
          email: 'a@example.com',
          displayName: 'A',
          password: 'abc123',
          role: 'other',
        })
        .expect(400);
      await request(server)
        .post('/auth/login')
        .send({ email: 'not-an-email', password: ['x'] })
        .expect(400);
    } finally {
      await app.close();
    }
  });
});
