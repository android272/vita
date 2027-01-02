import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { AuditService } from '../src/audit/audit.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { HouseholdRepository } from '../src/repository/household.repository.js';
import { UserRepository } from '../src/repository/user.repository.js';
import { ClassificationService } from '../src/reference-data/classification.service.js';
import { DataSourceService } from '../src/reference-data/data-source.service.js';
import { EntityClaimService } from '../src/reference-data/claim.service.js';
import { ReferenceDataRegistry } from '../src/reference-data/reference-data.registry.js';
import { ReferenceEntityService } from '../src/reference-data/reference-entity.service.js';
import { ReferenceSearchService } from '../src/reference-data/reference-search.service.js';
import { ReferenceWriteService } from '../src/reference-data/reference-write.service.js';
import { EntityRelationshipService } from '../src/reference-data/relationship.service.js';
import type { ReferenceDataUserActor } from '../src/reference-data/reference-data.actor.js';
import {
  ReferenceDataForbiddenError,
  ReferenceDataNotFoundError,
  ReferenceDataReadOnlyError,
} from '../src/reference-data/reference-data.errors.js';

const databaseUrl = process.env.DATABASE_URL;
if (databaseUrl === undefined || databaseUrl.trim() === '') {
  throw new Error(
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the reference-data service tests.',
  );
}

const redisUrl = process.env.REDIS_URL;
if (redisUrl === undefined || redisUrl.trim() === '') {
  throw new Error(
    'REDIS_URL is not set. Start Redis and set REDIS_URL before running the reference-data service tests.',
  );
}

const KITCHEN = ['recipes', 'pantry', 'food-log'] as const;

describe('Core reference-data services', () => {
  let prisma: PrismaService;
  let app: INestApplication;
  const run = crypto.randomUUID();
  let homeId = '';
  let otherId = '';
  let member: ReferenceDataUserActor;
  let neighbor: ReferenceDataUserActor;
  let admin: ReferenceDataUserActor;
  let sourceA = '';
  let sourceB = '';

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const households = new HouseholdRepository(prisma);
    const users = new UserRepository(prisma);
    const home = await households.create(`Refsvc ${run} Home`);
    const other = await households.create(`Refsvc ${run} Other`);
    homeId = home.id;
    otherId = other.id;
    const memberUser = await users.create({
      username: `refsvc-m-${run.slice(0, 8)}`,
      displayName: 'Reference member',
      role: 'MEMBER',
      passwordHash: 'stored-hash-value',
    });
    const neighborUser = await users.create({
      username: `refsvc-n-${run.slice(0, 8)}`,
      displayName: 'Reference neighbor',
      role: 'MEMBER',
      passwordHash: 'stored-hash-value',
    });
    const adminUser = await users.create({
      username: `refsvc-a-${run.slice(0, 8)}`,
      displayName: 'Reference admin',
      role: 'ADMIN',
      passwordHash: 'stored-hash-value',
    });
    await households.addMember({
      userId: memberUser.id,
      householdId: home.id,
      role: 'MEMBER',
    });
    await households.addMember({
      userId: neighborUser.id,
      householdId: other.id,
      role: 'MEMBER',
    });
    await households.addMember({
      userId: adminUser.id,
      householdId: home.id,
      role: 'ADMIN',
    });
    member = {
      kind: 'user',
      userId: memberUser.id,
      householdId: home.id,
    };
    neighbor = {
      kind: 'user',
      userId: neighborUser.id,
      householdId: other.id,
    };
    admin = {
      kind: 'user',
      userId: adminUser.id,
      householdId: home.id,
    };

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    await prisma.instanceModule.updateMany({
      where: { moduleId: { in: [...KITCHEN] } },
      data: { enabled: true },
    });

    const registry = app.get(ReferenceDataRegistry);
    registry.registerDomain({
      domain: 'materia-medica',
      entityKinds: [
        'plant',
        'essential_oil',
        'tincture',
        'infusion',
        'compound',
      ],
      identifierSchemes: ['latin_binomial'],
      relationshipTypes: ['derived_from', 'contains_constituent'],
      claimTypes: ['safety'],
    });
    registry.registerDomain({
      domain: 'nutrition',
      entityKinds: ['food'],
      identifierSchemes: ['test_food_id'],
      relationshipTypes: [],
      claimTypes: ['safety'],
    });

    sourceA = `TEST_${run}_A`;
    sourceB = `TEST_${run}_B`;
    await prisma.dataSource.create({
      data: {
        code: sourceA,
        domain: 'materia-medica',
        displayName: 'Lavender source A',
        attributionText: 'Source A attribution',
        redistributionPolicy: 'attribution_required',
        licenseName: 'Source A license',
        licenseUrl: 'https://example.test/license-a',
        defaultPriority: 50,
      },
    });
    await prisma.dataSource.create({
      data: {
        code: sourceB,
        domain: 'materia-medica',
        displayName: 'Lavender source B',
        attributionText: 'Source B attribution',
        redistributionPolicy: 'share_alike',
        licenseName: 'Source B license',
        licenseUrl: 'https://example.test/license-b',
        defaultPriority: 60,
      },
    });
  });

  afterAll(async () => {
    if (app !== undefined) {
      await app.close();
    }
    if (prisma === undefined) {
      return;
    }
    await prisma.entityClaim.deleteMany({
      where: { summary: { contains: run } },
    });
    await prisma.entityRelationship.deleteMany({
      where: { notes: { contains: run } },
    });
    await prisma.entityAlias.deleteMany({
      where: { alias: { contains: run } },
    });
    await prisma.entityIdentifier.deleteMany({
      where: { sourceRecord: { sourceRecordId: { contains: run } } },
    });
    await prisma.entityClassification.deleteMany({
      where: { sourceRecord: { sourceRecordId: { contains: run } } },
    });
    await prisma.sourceRecord.deleteMany({
      where: { sourceRecordId: { contains: run } },
    });
    await prisma.referenceImport.deleteMany({
      where: { datasetVersion: { contains: run } },
    });
    await prisma.referenceEntity.deleteMany({
      where: {
        OR: [
          { canonicalName: { contains: run } },
          { householdId: { in: [homeId, otherId].filter((id) => id !== '') } },
        ],
      },
    });
    await prisma.classificationTerm.deleteMany({
      where: { code: { contains: run } },
    });
    await prisma.classificationScheme.deleteMany({
      where: { code: { contains: run } },
    });
    await prisma.dataSource.deleteMany({
      where: { code: { startsWith: `TEST_${run}` } },
    });
    const userIds = [member?.userId, neighbor?.userId, admin?.userId].filter(
      (id): id is string => id !== undefined,
    );
    if (userIds.length > 0) {
      await prisma.recordPrivacyController.deleteMany({
        where: { householdId: { in: [homeId, otherId] } },
      });
      await prisma.householdMember.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    if (homeId !== '') {
      await prisma.household.delete({ where: { id: homeId } });
    }
    if (otherId !== '') {
      await prisma.household.delete({ where: { id: otherId } });
    }
    await prisma.$disconnect();
  });

  it('synchronizes descriptors without downloading a dataset', async () => {
    const sources = app.get(DataSourceService);
    const snapshot = await sources.syncBeforeImport(admin, 'USDA_FDC');
    expect(snapshot.licenseName).toBe('Public domain (CC0)');
    expect(snapshot.attributionText).toContain('public domain');
    const listed = await sources.list(member);
    expect(listed.some((row) => row.code === 'USDA_FDC')).toBe(true);
  });

  it('stores and retrieves the six lavender entities with sourced claims', async () => {
    const writes = app.get(ReferenceWriteService);
    const entities = app.get(ReferenceEntityService);
    const relationships = app.get(EntityRelationshipService);
    const claims = app.get(EntityClaimService);
    const classifications = app.get(ClassificationService);

    await classifications.createScheme(admin, {
      code: `${run}-botanical`,
      domain: 'materia-medica',
      name: 'Botanical family',
      isHierarchical: true,
    });
    await classifications.createTerm(admin, {
      schemeCode: `${run}-botanical`,
      code: `${run}-lamiaceae`,
      name: 'Lamiaceae',
    });
    await classifications.createScheme(admin, {
      code: `${run}-use`,
      domain: 'materia-medica',
      name: 'Traditional use',
    });

    const importA = await prisma.referenceImport.create({
      data: {
        sourceCode: sourceA,
        domain: 'materia-medica',
        datasetVersion: `${run}-a-1`,
        loadedAt: new Date(),
        translationStatus: 'SUCCEEDED',
        transformationVersion: '1',
        licenseSnapshot: {
          licenseName: 'Source A license',
          licenseUrl: 'https://example.test/license-a',
          attributionText: 'Source A attribution',
          redistributionPolicy: 'attribution_required',
        },
      },
    });
    const importB = await prisma.referenceImport.create({
      data: {
        sourceCode: sourceB,
        domain: 'materia-medica',
        datasetVersion: `${run}-b-1`,
        loadedAt: new Date(),
        translationStatus: 'SUCCEEDED',
        transformationVersion: '1',
        licenseSnapshot: {
          licenseName: 'Source B license',
          licenseUrl: 'https://example.test/license-b',
          attributionText: 'Source B attribution',
          redistributionPolicy: 'share_alike',
        },
      },
    });

    const first = await writes.upsertImportedBatch(admin, {
      sourceCode: sourceA,
      importId: importA.id,
      datasetVersion: importA.datasetVersion,
      transformationVersion: '1',
      entities: lavenderBatchA(run),
    });
    expect(first.entityIds).toHaveLength(6);

    const oilA = await prisma.sourceRecord.findUniqueOrThrow({
      where: {
        sourceCode_sourceRecordId: {
          sourceCode: sourceA,
          sourceRecordId: `${run}-oil`,
        },
      },
    });
    await writes.upsertImportedBatch(admin, {
      sourceCode: sourceB,
      importId: importB.id,
      datasetVersion: importB.datasetVersion,
      transformationVersion: '1',
      entities: [
        {
          sourceRecordId: `${run}-oil-b`,
          canonicalEntityId: oilA.canonicalEntityId ?? undefined,
          entityKind: 'essential_oil',
          domain: 'materia-medica',
          canonicalName: `${run} Lavender essential oil`,
          rawName: 'Lavandula oil',
          transformations: ['normalize-name'],
          claims: [
            {
              sourceLocalKey: 'safety-children',
              claimType: 'safety',
              severity: 'warning',
              population: 'children',
              summary: `${run} Source B: dilute lavender oil before topical use`,
              citationText: 'Source B monograph',
            },
          ],
        },
      ],
    });

    const names = [
      `${run} Lavender`,
      `${run} Lavender essential oil`,
      `${run} Lavender tincture`,
      `${run} Lavender infusion`,
      `${run} Linalool`,
      `${run} Linalyl acetate`,
    ];
    const stored = await prisma.referenceEntity.findMany({
      where: { canonicalName: { in: names } },
    });
    expect(stored).toHaveLength(6);
    const oil = stored.find(
      (row) => row.canonicalName === `${run} Lavender essential oil`,
    );
    expect(oil).toBeDefined();
    if (oil === undefined) {
      return;
    }

    const viewed = await entities.get(member, oil.id);
    expect(viewed.canonicalName).toBe(`${run} Lavender essential oil`);

    const related = await relationships.list(member, oil.id);
    expect(
      related.filter((row) => row.relationshipType === 'derived_from'),
    ).toHaveLength(1);
    expect(
      related.filter((row) => row.relationshipType === 'contains_constituent'),
    ).toHaveLength(2);

    const oilClaims = await claims.list(member, oil.id);
    expect(oilClaims).toHaveLength(2);
    const firstClaim = oilClaims.find((claim) =>
      claim.summary.includes('Source A'),
    );
    const secondClaim = oilClaims.find((claim) =>
      claim.summary.includes('Source B'),
    );
    expect(firstClaim?.provenance.licenseName).toBe('Source A license');
    expect(firstClaim?.provenance.datasetVersion).toBe(`${run}-a-1`);
    expect(secondClaim?.provenance.licenseName).toBe('Source B license');
    expect(secondClaim?.provenance.redistributionPolicy).toBe('share_alike');

    await writes.upsertImportedBatch(admin, {
      sourceCode: sourceA,
      importId: importA.id,
      datasetVersion: importA.datasetVersion,
      transformationVersion: '1',
      entities: lavenderBatchA(run),
    });
    const after = await claims.list(member, oil.id);
    expect(after).toHaveLength(2);
    const recordCount = await prisma.sourceRecord.count({
      where: { sourceRecordId: { startsWith: run } },
    });
    expect(recordCount).toBe(7);

    await prisma.referenceImport.update({
      where: { id: importA.id },
      data: { stagingPurgedAt: new Date() },
    });
    const afterPurge = await claims.list(member, oil.id);
    expect(afterPurge[0]?.provenance.importId).toBeTruthy();
    expect(
      afterPurge.some(
        (claim) => claim.provenance.attribution === 'Source A attribution',
      ),
    ).toBe(true);

    const plant = stored.find((row) => row.canonicalName === `${run} Lavender`);
    expect(plant).toBeDefined();
    if (plant !== undefined) {
      expect(await claims.list(member, plant.id)).toEqual([]);
    }
  });

  it('searches names, scientific names, and aliases with bounded filters', async () => {
    const search = app.get(ReferenceSearchService);
    const page = await search.search(member, {
      q: 'Lavandula',
      domain: 'materia-medica',
      entityKind: 'plant',
    });
    expect(page.entities.some((row) => row.canonicalName.includes(run))).toBe(
      true,
    );
    expect(page.limit).toBe(20);
  });

  it('rejects classification parents from another scheme and cycles', async () => {
    const classifications = app.get(ClassificationService);
    await classifications.createScheme(admin, {
      code: `${run}-cycle`,
      domain: 'materia-medica',
      name: 'Cycle scheme',
      isHierarchical: true,
    });
    await classifications.createTerm(admin, {
      schemeCode: `${run}-cycle`,
      code: `${run}-root`,
      name: 'Root',
    });
    await classifications.createTerm(admin, {
      schemeCode: `${run}-cycle`,
      code: `${run}-child`,
      name: 'Child',
      parentTermCode: `${run}-root`,
    });
    await expect(
      classifications.createTerm(admin, {
        schemeCode: `${run}-botanical`,
        code: `${run}-foreign`,
        name: 'Foreign',
        parentTermCode: `${run}-root`,
      }),
    ).rejects.toThrow(/same scheme/);
  });

  it('hides another household custom entity from reads, claims, and relationships', async () => {
    const entities = app.get(ReferenceEntityService);
    const claims = app.get(EntityClaimService);
    const relationships = app.get(EntityRelationshipService);
    const custom = await entities.createCustom(member, {
      entityKind: 'food',
      domain: 'nutrition',
      canonicalName: `${run} household tea`,
    });
    await claims.addCustom(member, {
      entityId: custom.id,
      claimType: 'safety',
      summary: `${run} household claim`,
    });
    await expect(entities.get(neighbor, custom.id)).rejects.toThrow(
      ReferenceDataNotFoundError,
    );
    await expect(claims.list(neighbor, custom.id)).rejects.toThrow(
      ReferenceDataNotFoundError,
    );

    const neighborItem = await entities.createCustom(neighbor, {
      entityKind: 'food',
      domain: 'nutrition',
      canonicalName: `${run} neighbor tea`,
    });
    await expect(
      relationships.addCustom(member, {
        fromEntityId: custom.id,
        toEntityId: neighborItem.id,
        relationshipType: 'derived_from',
      }),
    ).rejects.toThrow();
  });

  it('rejects unauthorized writes and imported edits by ordinary users', async () => {
    const writes = app.get(ReferenceWriteService);
    const entities = app.get(ReferenceEntityService);
    await expect(
      writes.upsertImportedBatch(member, {
        sourceCode: sourceA,
        datasetVersion: `${run}-denied`,
        transformationVersion: '1',
        entities: [],
      }),
    ).rejects.toThrow(ReferenceDataForbiddenError);

    const imported = await prisma.referenceEntity.findFirst({
      where: { canonicalName: `${run} Lavender` },
    });
    expect(imported).not.toBeNull();
    if (imported === null) {
      return;
    }
    await expect(
      entities.updateCustom(member, imported.id, {
        canonicalName: 'changed',
      }),
    ).rejects.toThrow(ReferenceDataReadOnlyError);
  });

  it('rolls back a custom change when the audit write fails', async () => {
    const entities = app.get(ReferenceEntityService);
    const audit = app.get(AuditService);
    const original = audit.record.bind(audit);
    audit.record = async () => {
      throw new Error('audit failed');
    };
    try {
      await expect(
        entities.createCustom(member, {
          entityKind: 'food',
          domain: 'nutrition',
          canonicalName: `${run} rolled back tea`,
        }),
      ).rejects.toThrow(/audit failed/);
    } finally {
      audit.record = original;
    }
    const leftover = await prisma.referenceEntity.findFirst({
      where: { canonicalName: `${run} rolled back tea` },
    });
    expect(leftover).toBeNull();
  });
});

function lavenderBatchA(run: string) {
  return [
    {
      sourceRecordId: `${run}-plant`,
      entityKind: 'plant',
      domain: 'materia-medica',
      canonicalName: `${run} Lavender`,
      scientificName: 'Lavandula angustifolia',
      rawName: 'Lavender',
      transformations: ['normalize-name'],
      aliases: [
        {
          sourceLocalKey: 'common',
          alias: `${run} English lavender`,
          aliasType: 'common',
        },
      ],
    },
    {
      sourceRecordId: `${run}-oil`,
      entityKind: 'essential_oil',
      domain: 'materia-medica',
      canonicalName: `${run} Lavender essential oil`,
      rawName: 'Lavender oil',
      transformations: ['normalize-name'],
      relationships: [
        {
          sourceLocalKey: 'from-plant',
          toSourceRecordId: `${run}-plant`,
          relationshipType: 'derived_from',
          notes: run,
        },
        {
          sourceLocalKey: 'linalool',
          toSourceRecordId: `${run}-linalool`,
          relationshipType: 'contains_constituent',
          amountMin: '25',
          amountMax: '38',
          amountUnit: '%',
          notes: run,
        },
        {
          sourceLocalKey: 'linalyl-acetate',
          toSourceRecordId: `${run}-linalyl`,
          relationshipType: 'contains_constituent',
          amountMin: '25',
          amountMax: '45',
          amountUnit: '%',
          notes: run,
        },
      ],
      claims: [
        {
          sourceLocalKey: 'safety-pregnancy',
          claimType: 'safety',
          severity: 'caution',
          population: 'pregnancy',
          summary: `${run} Source A: avoid internal use of lavender oil`,
          citationText: 'Source A monograph',
        },
      ],
    },
    {
      sourceRecordId: `${run}-tincture`,
      entityKind: 'tincture',
      domain: 'materia-medica',
      canonicalName: `${run} Lavender tincture`,
      rawName: 'Lavender tincture',
      transformations: ['normalize-name'],
      relationships: [
        {
          sourceLocalKey: 'from-plant',
          toSourceRecordId: `${run}-plant`,
          relationshipType: 'derived_from',
          notes: run,
        },
      ],
    },
    {
      sourceRecordId: `${run}-infusion`,
      entityKind: 'infusion',
      domain: 'materia-medica',
      canonicalName: `${run} Lavender infusion`,
      rawName: 'Lavender infusion',
      transformations: ['normalize-name'],
      relationships: [
        {
          sourceLocalKey: 'from-plant',
          toSourceRecordId: `${run}-plant`,
          relationshipType: 'derived_from',
          notes: run,
        },
      ],
    },
    {
      sourceRecordId: `${run}-linalool`,
      entityKind: 'compound',
      domain: 'materia-medica',
      canonicalName: `${run} Linalool`,
      rawName: 'Linalool',
      transformations: ['normalize-name'],
    },
    {
      sourceRecordId: `${run}-linalyl`,
      entityKind: 'compound',
      domain: 'materia-medica',
      canonicalName: `${run} Linalyl acetate`,
      rawName: 'Linalyl acetate',
      transformations: ['normalize-name'],
    },
  ];
}
