import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { RecipeNutritionResponse, RecipeResponse } from '@vita/types';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { PasswordHasher } from '../src/auth/password-hasher.js';
import { SESSION_COOKIE_NAME } from '../src/auth/session-cookie.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { HouseholdRepository } from '../src/repository/household.repository.js';
import { UserRepository } from '../src/repository/user.repository.js';
import { deleteCatalogFoods } from './catalog-food.js';

const databaseUrl = process.env.DATABASE_URL;
if (databaseUrl === undefined || databaseUrl.trim() === '') {
  throw new Error(
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the recipe photo database tests.',
  );
}

const redisUrl = process.env.REDIS_URL;
if (redisUrl === undefined || redisUrl.trim() === '') {
  throw new Error(
    'REDIS_URL is not set. Start Redis and set REDIS_URL before running the recipe photo database tests.',
  );
}

const PASSWORD = 'recipe-photo-password';

describe('recipe photos and nutrition', () => {
  let prisma: PrismaService;
  let app: INestApplication;
  let uploadsDir = '';
  const run = crypto.randomUUID().slice(0, 8);
  const nutrientCode = `E${run.toUpperCase()}`;
  let homeId = '';
  let otherId = '';
  let memberId = '';
  let cookId = '';
  let neighborId = '';
  let outsiderId = '';
  let adminId = '';
  let memberCookie = '';
  let cookCookie = '';
  let neighborCookie = '';
  let outsiderCookie = '';
  let adminCookie = '';

  beforeAll(async () => {
    uploadsDir = mkdtempSync(join(tmpdir(), 'vita-recipe-photos-'));
    process.env.UPLOADS_DIR = uploadsDir;

    prisma = new PrismaService();
    await prisma.$connect();
    const households = new HouseholdRepository(prisma);
    const users = new UserRepository(prisma);
    const hasher = new PasswordHasher();
    const passwordHash = await hasher.hash(PASSWORD);
    const home = await households.create(`Recipe photos ${run} Home`);
    const other = await households.create(`Recipe photos ${run} Other`);
    homeId = home.id;
    otherId = other.id;

    const member = await users.create({
      username: `rphoto-a-${run}`,
      displayName: 'Photo member',
      role: 'MEMBER',
      passwordHash,
    });
    const cook = await users.create({
      username: `rphoto-b-${run}`,
      displayName: 'Photo cook',
      role: 'MEMBER',
      passwordHash,
    });
    const neighbor = await users.create({
      username: `rphoto-n-${run}`,
      displayName: 'Photo neighbor',
      role: 'MEMBER',
      passwordHash,
    });
    const outsider = await users.create({
      username: `rphoto-o-${run}`,
      displayName: 'Photo outsider',
      role: 'MEMBER',
      passwordHash,
    });
    const admin = await users.create({
      username: `rphoto-admin-${run}`,
      displayName: 'Photo admin',
      role: 'ADMIN',
      passwordHash,
    });
    memberId = member.id;
    cookId = cook.id;
    neighborId = neighbor.id;
    outsiderId = outsider.id;
    adminId = admin.id;
    await households.addMember({
      userId: member.id,
      householdId: home.id,
      role: 'MEMBER',
    });
    await households.addMember({
      userId: cook.id,
      householdId: home.id,
      role: 'MEMBER',
    });
    await households.addMember({
      userId: admin.id,
      householdId: home.id,
      role: 'ADMIN',
    });
    await households.addMember({
      userId: neighbor.id,
      householdId: other.id,
      role: 'MEMBER',
    });

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    await prisma.instanceModule.updateMany({
      where: { moduleId: 'recipes' },
      data: { enabled: true },
    });
    memberCookie = await login(app, member.username ?? '', PASSWORD);
    cookCookie = await login(app, cook.username ?? '', PASSWORD);
    neighborCookie = await login(app, neighbor.username ?? '', PASSWORD);
    outsiderCookie = await login(app, outsider.username ?? '', PASSWORD);
    adminCookie = await login(app, admin.username ?? '', PASSWORD);
  });

  afterAll(async () => {
    if (app !== undefined && adminCookie !== '') {
      await request(app.getHttpServer())
        .patch('/modules/recipes')
        .set('Cookie', adminCookie)
        .send({ enabled: true });
    }
    if (prisma !== undefined) {
      const householdIds = [homeId, otherId].filter((id) => id !== '');
      if (householdIds.length > 0) {
        await prisma.recipe.deleteMany({
          where: { householdId: { in: householdIds } },
        });
        await deleteCatalogFoods(prisma, {
          where: { householdId: { in: householdIds } },
        });
        await prisma.fileAsset.deleteMany({
          where: { householdId: { in: householdIds } },
        });
      }
      const userIds = [
        memberId,
        cookId,
        neighborId,
        outsiderId,
        adminId,
      ].filter((id) => id !== '');
      if (userIds.length > 0) {
        await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
        await prisma.householdMember.deleteMany({
          where: { userId: { in: userIds } },
        });
        await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      }
      if (householdIds.length > 0) {
        await prisma.household.deleteMany({
          where: { id: { in: householdIds } },
        });
      }
      await prisma.instanceModule.updateMany({
        where: { moduleId: 'recipes' },
        data: { enabled: true },
      });
      await prisma.$disconnect();
    }
    if (uploadsDir !== '') {
      rmSync(uploadsDir, { recursive: true, force: true });
    }
    if (app !== undefined) {
      await app.close();
    }
  });

  it('attaches, replaces, serves, and removes a recipe photo', async () => {
    const server = app.getHttpServer();
    const created = await createRecipe(server, memberCookie, {
      title: `${run} photographed loaf`,
      servings: 4,
    });
    expect(created.photo).toBeNull();

    const png = await sample('png');
    const attached = await request(server)
      .post(`/recipes/${created.id}/photo`)
      .set('Cookie', memberCookie)
      .attach('file', png, { filename: 'loaf.png', contentType: 'image/png' });
    expect(attached.status, JSON.stringify(attached.body)).toBe(200);
    const withPhoto = attached.body as RecipeResponse;
    expect(withPhoto.photo).toMatchObject({
      mimeType: 'image/png',
      status: 'READY',
      hasThumbnail: true,
      contentUrl: `/files/${withPhoto.photo?.id}/content`,
      thumbnailUrl: `/files/${withPhoto.photo?.id}/thumbnail`,
    });
    const photoId = withPhoto.photo?.id;
    if (photoId === undefined) {
      throw new Error('Recipe photo id was not returned.');
    }

    const content = await readBytes(
      server,
      withPhoto.photo?.contentUrl ?? '',
      cookCookie,
    );
    expect(content.status).toBe(200);
    expect(content.type).toBe('image/png');
    expect(sha256(content.bytes)).toBe(sha256(png));
    const thumbnail = await readBytes(
      server,
      withPhoto.photo?.thumbnailUrl ?? '',
      cookCookie,
    );
    expect(thumbnail.status).toBe(200);
    expect(thumbnail.type).toBe('image/webp');
    expect(thumbnail.bytes.length).toBeGreaterThan(0);

    const listed = await request(server)
      .get('/recipes')
      .query({ q: `${run} photographed` })
      .set('Cookie', memberCookie);
    expect(listed.status).toBe(200);
    expect(listed.body.recipes[0].photo.id).toBe(photoId);

    const jpeg = await sample('jpeg');
    const replaced = await request(server)
      .post(`/recipes/${created.id}/photo`)
      .set('Cookie', cookCookie)
      .attach('file', jpeg, {
        filename: 'loaf.jpg',
        contentType: 'image/jpeg',
      });
    expect(replaced.status).toBe(200);
    const next = replaced.body as RecipeResponse;
    expect(next.photo?.id).not.toBe(photoId);
    expect(next.photo?.mimeType).toBe('image/jpeg');
    const oldFile = await request(server)
      .get(`/files/${photoId}`)
      .set('Cookie', memberCookie);
    expect(oldFile.status).toBe(404);
    const nextBytes = await readBytes(
      server,
      next.photo?.contentUrl ?? '',
      memberCookie,
    );
    expect(sha256(nextBytes.bytes)).toBe(sha256(jpeg));

    const neighbor = await request(server)
      .post(`/recipes/${created.id}/photo`)
      .set('Cookie', neighborCookie)
      .attach('file', png, { filename: 'loaf.png', contentType: 'image/png' });
    expect(neighbor.status).toBe(404);
    expect(neighbor.body.message).toBe('Recipe was not found.');
    const still = await request(server)
      .get(`/recipes/${created.id}`)
      .set('Cookie', memberCookie);
    expect(still.body.photo.id).toBe(next.photo?.id);

    const removed = await request(server)
      .delete(`/recipes/${created.id}/photo`)
      .set('Cookie', memberCookie);
    expect(removed.status).toBe(200);
    expect(removed.body.photo).toBeNull();
    const gone = await request(server)
      .get(`/files/${next.photo?.id}`)
      .set('Cookie', memberCookie);
    expect(gone.status).toBe(404);
    const missing = await request(server)
      .delete(`/recipes/${created.id}/photo`)
      .set('Cookie', memberCookie);
    expect(missing.status).toBe(404);
    expect(missing.body.message).toBe('Recipe photo was not found.');
  });

  it('deletes the photo when the recipe is deleted', async () => {
    const server = app.getHttpServer();
    const created = await createRecipe(server, memberCookie, {
      title: `${run} temporary photo`,
      servings: 1,
    });
    const png = await sample('png');
    const attached = await request(server)
      .post(`/recipes/${created.id}/photo`)
      .set('Cookie', memberCookie)
      .attach('file', png, { filename: 'temp.png', contentType: 'image/png' });
    expect(attached.status).toBe(200);
    const photoId = (attached.body as RecipeResponse).photo?.id;
    if (photoId === undefined) {
      throw new Error('Recipe photo id was not returned.');
    }

    const removed = await request(server)
      .delete(`/recipes/${created.id}`)
      .set('Cookie', cookCookie);
    expect(removed.status).toBe(204);
    const file = await request(server)
      .get(`/files/${photoId}`)
      .set('Cookie', memberCookie);
    expect(file.status).toBe(404);
    const row = await prisma.fileAsset.findUniqueOrThrow({
      where: { id: photoId },
    });
    expect(row.deletedAt).toBeInstanceOf(Date);
  });

  it('returns complete nutrition and adjusts per-serving values when servings change', async () => {
    const server = app.getHttpServer();
    const flour = await createEnergyFood(server, memberCookie, `${run} flour`);
    const created = await createRecipe(server, memberCookie, {
      title: `${run} measured loaf`,
      servings: '4',
      ingredients: [
        { quantity: '200', unit: 'g', name: 'flour', foodId: flour },
      ],
    });

    const first = await request(server)
      .get(`/recipes/${created.id}/nutrition`)
      .set('Cookie', memberCookie);
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    const stored = first.body as RecipeNutritionResponse;
    expect(stored).toMatchObject({
      recipeId: created.id,
      storedServings: '4',
      servings: '4',
      servingsSource: 'stored',
      status: 'complete',
      issues: [],
    });
    expect(stored.perRecipe[0]).toMatchObject({
      code: nutrientCode,
      amount: 200,
      status: 'complete',
      excludedIngredientIds: [],
    });
    expect(stored.perServing?.[0]?.amount).toBe(50);

    const edited = await request(server)
      .patch(`/recipes/${created.id}`)
      .set('Cookie', cookCookie)
      .send({ servings: '2' });
    expect(edited.status).toBe(200);
    expect(edited.body.ingredients[0].quantity).toBe('200');
    expect(edited.body.servings).toBe('2');

    const next = await request(server)
      .get(`/recipes/${created.id}/nutrition`)
      .set('Cookie', memberCookie);
    expect(next.status).toBe(200);
    const halved = next.body as RecipeNutritionResponse;
    expect(halved.servingsSource).toBe('stored');
    expect(halved.servings).toBe('2');
    expect(halved.perRecipe[0]?.amount).toBe(200);
    expect(halved.perServing?.[0]?.amount).toBe(100);

    const override = await request(server)
      .get(`/recipes/${created.id}/nutrition`)
      .query({ servings: '8' })
      .set('Cookie', memberCookie);
    expect(override.status).toBe(200);
    const queried = override.body as RecipeNutritionResponse;
    expect(queried).toMatchObject({
      storedServings: '2',
      servings: '8',
      servingsSource: 'query',
      status: 'complete',
    });
    expect(queried.perRecipe[0]?.amount).toBe(200);
    expect(queried.perServing?.[0]?.amount).toBe(25);
    const unchanged = await request(server)
      .get(`/recipes/${created.id}`)
      .set('Cookie', memberCookie);
    expect(unchanged.body.servings).toBe('2');
    expect(unchanged.body.ingredients[0].quantity).toBe('200');

    const bad = await request(server)
      .get(`/recipes/${created.id}/nutrition`)
      .query({ servings: '0' })
      .set('Cookie', memberCookie);
    expect(bad.status).toBe(400);
  });

  it('reports a missing Food link and a volume line with no portion', async () => {
    const server = app.getHttpServer();
    const flour = await createEnergyFood(
      server,
      memberCookie,
      `${run} partial flour`,
    );
    const oil = await createEnergyFood(
      server,
      memberCookie,
      `${run} partial oil`,
    );
    const created = await createRecipe(server, memberCookie, {
      title: `${run} partial loaf`,
      servings: 2,
      ingredients: [
        { quantity: '100', unit: 'g', name: 'flour', foodId: flour },
        { quantity: '1', unit: 'tsp', name: 'salt' },
        { quantity: '1', unit: 'cup', name: 'oil', foodId: oil },
      ],
    });

    const response = await request(server)
      .get(`/recipes/${created.id}/nutrition`)
      .set('Cookie', cookCookie);
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    const body = response.body as RecipeNutritionResponse;
    expect(body.status).toBe('partial');
    expect(body.perRecipe[0]).toMatchObject({
      amount: 100,
      status: 'partial',
    });
    expect(body.perRecipe[0]?.excludedIngredientIds).toEqual([
      created.ingredients[1]?.id,
      created.ingredients[2]?.id,
    ]);
    expect(body.perServing?.[0]?.amount).toBe(50);
    expect(body.ingredients.map((ingredient) => ingredient.status)).toEqual([
      'calculated',
      'uncalculated',
      'uncalculated',
    ]);
    expect(body.issues.map((issue) => issue.code)).toEqual([
      'MISSING_FOOD',
      'MISSING_VOLUME_CONVERSION',
    ]);
    expect(body.issues[0]).toMatchObject({
      ingredientName: 'salt',
      foodId: null,
      message: 'Ingredient "salt" has no Food link, so it was not calculated.',
    });
    expect(body.issues[1]).toMatchObject({
      ingredientName: 'oil',
      foodId: oil,
      code: 'MISSING_VOLUME_CONVERSION',
    });
  });

  it('hides another household and another moduleId, and stays off while disabled', async () => {
    const server = app.getHttpServer();
    const flour = await createEnergyFood(
      server,
      memberCookie,
      `${run} isolated flour`,
    );
    const created = await createRecipe(server, memberCookie, {
      title: `${run} isolated loaf`,
      servings: 1,
      ingredients: [
        { quantity: '100', unit: 'g', name: 'flour', foodId: flour },
      ],
    });
    const png = await sample('png');
    const attached = await request(server)
      .post(`/recipes/${created.id}/photo`)
      .set('Cookie', memberCookie)
      .attach('file', png, {
        filename: 'isolated.png',
        contentType: 'image/png',
      });
    expect(attached.status).toBe(200);
    const photoId = (attached.body as RecipeResponse).photo?.id;
    if (photoId === undefined) {
      throw new Error('Recipe photo id was not returned.');
    }
    const formula = await prisma.recipe.create({
      data: {
        householdId: homeId,
        moduleId: 'apothecary',
        title: `${run} salve`,
        servings: '1',
        ingredients: {
          create: [{ position: 0, quantity: '100', unit: 'g', name: 'wax' }],
        },
      },
    });
    const neighborRecipe = await createRecipe(server, neighborCookie, {
      title: `${run} neighbor loaf`,
      servings: 1,
    });

    for (const id of [formula.id, neighborRecipe.id]) {
      const nutrition = await request(server)
        .get(`/recipes/${id}/nutrition`)
        .set('Cookie', memberCookie);
      expect(nutrition.status).toBe(404);
      const photo = await request(server)
        .post(`/recipes/${id}/photo`)
        .set('Cookie', memberCookie)
        .attach('file', png, {
          filename: 'nope.png',
          contentType: 'image/png',
        });
      expect(photo.status).toBe(404);
    }
    const storedFormula = await prisma.recipe.findUniqueOrThrow({
      where: { id: formula.id },
    });
    expect(storedFormula.deletedAt).toBeNull();
    expect(storedFormula.moduleId).toBe('apothecary');
    expect(storedFormula.photoFileAssetId).toBeNull();

    const mismatch = await request(server)
      .get(`/recipes/${created.id}/nutrition`)
      .query({ householdId: otherId })
      .set('Cookie', memberCookie);
    expect(mismatch.status).toBe(403);
    const anonymous = await request(server).get(
      `/recipes/${created.id}/nutrition`,
    );
    expect(anonymous.status).toBe(401);
    const outsider = await request(server)
      .get(`/recipes/${created.id}/nutrition`)
      .set('Cookie', outsiderCookie);
    expect(outsider.status).toBe(403);

    const disable = await request(server)
      .patch('/modules/recipes')
      .set('Cookie', adminCookie)
      .send({ enabled: false });
    expect(disable.status).toBe(200);
    try {
      const closedNutrition = await request(server)
        .get(`/recipes/${created.id}/nutrition`)
        .set('Cookie', memberCookie);
      expect(closedNutrition.status).toBe(404);
      expect(closedNutrition.body.message).toBe('Module recipes is disabled.');
      const closedPhoto = await request(server)
        .post(`/recipes/${created.id}/photo`)
        .set('Cookie', memberCookie)
        .attach('file', png, {
          filename: 'closed.png',
          contentType: 'image/png',
        });
      expect(closedPhoto.status).toBe(404);
      expect(closedPhoto.body.message).toBe('Module recipes is disabled.');
      const recipeRow = await prisma.recipe.findUniqueOrThrow({
        where: { id: created.id },
      });
      expect(recipeRow.deletedAt).toBeNull();
      expect(recipeRow.photoFileAssetId).toBe(photoId);
      const fileRow = await prisma.fileAsset.findUniqueOrThrow({
        where: { id: photoId },
      });
      expect(fileRow.deletedAt).toBeNull();
    } finally {
      const enable = await request(server)
        .patch('/modules/recipes')
        .set('Cookie', adminCookie)
        .send({ enabled: true });
      expect(enable.status).toBe(200);
    }

    const open = await request(server)
      .get(`/recipes/${created.id}/nutrition`)
      .set('Cookie', memberCookie);
    expect(open.status).toBe(200);
    expect(open.body.status).toBe('complete');
  });
});

async function createEnergyFood(
  server: ReturnType<INestApplication['getHttpServer']>,
  cookie: string,
  name: string,
): Promise<string> {
  const response = await request(server)
    .post('/foods')
    .set('Cookie', cookie)
    .send({
      name,
      nutrients: [
        {
          code: nutrientCodeFrom(name),
          name: 'Energy',
          unit: 'kcal',
          amountPer100g: '100',
        },
      ],
    });
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return (response.body as { id: string }).id;
}

function nutrientCodeFrom(name: string): string {
  const run = name.split(' ')[0] ?? '';
  return `E${run.toUpperCase()}`;
}

async function createRecipe(
  server: ReturnType<INestApplication['getHttpServer']>,
  cookie: string,
  body: Record<string, unknown>,
): Promise<RecipeResponse> {
  const response = await request(server)
    .post('/recipes')
    .set('Cookie', cookie)
    .send(body);
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return response.body as RecipeResponse;
}

async function readBytes(
  server: ReturnType<INestApplication['getHttpServer']>,
  path: string,
  cookie: string,
): Promise<{ status: number; type: string | undefined; bytes: Buffer }> {
  const response = await request(server)
    .get(path)
    .set('Cookie', cookie)
    .buffer(true)
    .parse((parser, callback) => {
      const chunks: Buffer[] = [];
      parser.on('data', (chunk: Buffer | string) => {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      });
      parser.on('end', () => {
        callback(null, Buffer.concat(chunks));
      });
    });
  return {
    status: response.status,
    type: response.headers['content-type'],
    bytes: response.body as Buffer,
  };
}

function sha256(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

async function sample(format: 'jpeg' | 'png'): Promise<Buffer> {
  const image = sharp({
    create: {
      width: 8,
      height: 6,
      channels: 3,
      background:
        format === 'png' ? { r: 20, g: 40, b: 60 } : { r: 200, g: 10, b: 10 },
    },
  });
  if (format === 'jpeg') {
    return image.jpeg().toBuffer();
  }
  return image.png().toBuffer();
}

async function login(
  app: INestApplication,
  username: string,
  password: string,
): Promise<string> {
  const response = await request(app.getHttpServer())
    .post('/auth/login')
    .send({ identifier: username, password });
  expect(response.status).toBe(200);
  return sessionCookie(response.headers['set-cookie']);
}

function sessionCookie(setCookie: string | string[] | undefined): string {
  const headers = Array.isArray(setCookie)
    ? setCookie
    : setCookie === undefined
      ? []
      : [setCookie];
  const match = headers.find((value) =>
    value.startsWith(`${SESSION_COOKIE_NAME}=`),
  );
  if (match === undefined) {
    throw new Error('Login did not set a session cookie.');
  }
  const separator = match.indexOf(';');
  return separator === -1 ? match : match.slice(0, separator);
}
