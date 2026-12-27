import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';

describe('Authentication request validation', () => {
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
