import { Controller, Get, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { applyWebCors } from './cors.js';

@Controller('modules')
class ProbeController {
  @Get()
  list(): { ok: true } {
    return { ok: true };
  }
}

@Module({ controllers: [ProbeController] })
class ProbeModule {}

describe('web CORS', () => {
  let app: INestApplication | undefined;

  afterEach(async () => {
    if (app !== undefined) {
      await app.close();
      app = undefined;
    }
  });

  async function listen(): Promise<INestApplication> {
    const moduleRef = await Test.createTestingModule({
      imports: [ProbeModule],
    }).compile();
    const nest = moduleRef.createNestApplication();
    applyWebCors(nest, 'http://localhost:3000');
    await nest.init();
    app = nest;
    return nest;
  }

  it('lets the web origin read GET /modules', async () => {
    const nest = await listen();
    const response = await request(nest.getHttpServer())
      .get('/modules')
      .set('Origin', 'http://localhost:3000');

    expect(response.status).toBe(200);
    expect(response.headers['access-control-allow-origin']).toBe(
      'http://localhost:3000',
    );
    expect(response.headers['access-control-allow-credentials']).toBe('true');
  });

  it('does not grant a different origin access', async () => {
    const nest = await listen();
    const response = await request(nest.getHttpServer())
      .get('/modules')
      .set('Origin', 'http://evil.example');

    expect(response.status).toBe(200);
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('answers a preflight from the web origin', async () => {
    const nest = await listen();
    const response = await request(nest.getHttpServer())
      .options('/modules')
      .set('Origin', 'http://localhost:3000')
      .set('Access-Control-Request-Method', 'GET');

    expect(response.status).toBeLessThan(300);
    expect(response.headers['access-control-allow-origin']).toBe(
      'http://localhost:3000',
    );
    expect(response.headers['access-control-allow-methods']).toMatch(/GET/);
    expect(response.headers['access-control-allow-credentials']).toBe('true');
  });

  it.each(['/settings/values/core.theme', '/workspace/sample'])(
    'allows a PUT preflight for %s',
    async (path) => {
      const nest = await listen();
      const response = await request(nest.getHttpServer())
        .options(path)
        .set('Origin', 'http://localhost:3000')
        .set('Access-Control-Request-Method', 'PUT');

      expect(response.status).toBeLessThan(300);
      expect(response.headers['access-control-allow-origin']).toBe(
        'http://localhost:3000',
      );
      expect(response.headers['access-control-allow-methods']).toMatch(/PUT/);
      expect(response.headers['access-control-allow-credentials']).toBe('true');
    },
  );
});
