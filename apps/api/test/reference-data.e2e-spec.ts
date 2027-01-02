import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { UserRepository } from '../src/repository/user.repository.js';

const databaseUrl = process.env.DATABASE_URL;
if (databaseUrl === undefined || databaseUrl.trim() === '') {
  throw new Error(
    'DATABASE_URL is not set. Start PostgreSQL and set DATABASE_URL before running the reference-data tests.',
  );
}

describe('Core reference-data schema', () => {
  let prisma: PrismaService;
  const run = crypto.randomUUID();
  let householdId = '';
  let otherHouseholdId = '';
  let userId = '';

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const users = new UserRepository(prisma);
    const household = await prisma.household.create({
      data: { name: `Reference ${run}` },
    });
    const other = await prisma.household.create({
      data: { name: `Other ${run}` },
    });
    householdId = household.id;
    otherHouseholdId = other.id;
    const user = await users.create({
      username: `ref-${run}`,
      displayName: 'Reference tester',
      role: 'MEMBER',
      passwordHash: 'stored-hash-value',
    });
    userId = user.id;
  });

  afterAll(async () => {
    if (prisma === undefined) {
      return;
    }
    await prisma.entityClaim.deleteMany({
      where: { summary: { contains: run } },
    });
    await prisma.entityRelationship.deleteMany({
      where: { notes: { contains: run } },
    });
    await prisma.entityMatchMember.deleteMany({
      where: { sourceRecord: { sourceRecordId: { contains: run } } },
    });
    await prisma.entityMatch.deleteMany({
      where: { entity: { canonicalName: { contains: run } } },
    });
    await prisma.sourceRecord.deleteMany({
      where: { sourceRecordId: { contains: run } },
    });
    await prisma.referenceImport.deleteMany({
      where: { datasetVersion: { contains: run } },
    });
    await prisma.foodProfile.deleteMany({
      where: { entity: { canonicalName: { contains: run } } },
    });
    await prisma.referenceEntity.deleteMany({
      where: { canonicalName: { contains: run } },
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
    if (userId !== '') {
      await prisma.session.deleteMany({ where: { userId } });
      await prisma.user.delete({ where: { id: userId } });
    }
    if (householdId !== '') {
      await prisma.household.delete({ where: { id: householdId } });
    }
    if (otherHouseholdId !== '') {
      await prisma.household.delete({ where: { id: otherHouseholdId } });
    }
    await prisma.$disconnect();
  });

  it('seeds the existing data sources without bundling a dataset', async () => {
    const sources = await prisma.dataSource.findMany({
      where: {
        code: { in: ['USDA_FDC', 'CNF', 'OPEN_FOOD_FACTS', 'VITA', 'USER'] },
      },
      orderBy: { defaultPriority: 'asc' },
    });
    expect(sources.map((row) => row.code)).toEqual([
      'USDA_FDC',
      'CNF',
      'OPEN_FOOD_FACTS',
      'VITA',
      'USER',
    ]);
    const usda = sources.find((row) => row.code === 'USDA_FDC');
    expect(usda?.licenseName).toBe('Public domain (CC0)');
    expect(usda?.attributionText).toBe(
      'USDA FoodData Central is in the public domain (CC0).',
    );
    const off = sources.find((row) => row.code === 'OPEN_FOOD_FACTS');
    expect(off?.extraLicenseName).toBe('Database Contents License 1.0');
    expect(
      await prisma.referenceEntity.count({
        where: { canonicalName: { contains: run } },
      }),
    ).toBe(0);
  });

  it('stores the lavender plant, oil, tincture, infusion, and constituents as separate entities', async () => {
    const sourceA = await prisma.dataSource.create({
      data: {
        code: `TEST_${run}_A`,
        domain: 'materia-medica',
        displayName: 'Lavender source A',
        attributionText: 'Source A attribution',
        redistributionPolicy: 'attribution_required',
        licenseName: 'Source A license',
        licenseUrl: 'https://example.test/license-a',
        defaultPriority: 50,
      },
    });
    const sourceB = await prisma.dataSource.create({
      data: {
        code: `TEST_${run}_B`,
        domain: 'materia-medica',
        displayName: 'Lavender source B',
        attributionText: 'Source B attribution',
        redistributionPolicy: 'share_alike',
        licenseName: 'Source B license',
        licenseUrl: 'https://example.test/license-b',
        defaultPriority: 60,
      },
    });

    const importA = await prisma.referenceImport.create({
      data: {
        sourceCode: sourceA.code,
        domain: 'materia-medica',
        datasetVersion: `${run}-a-1`,
        loadedAt: new Date(),
        translationStatus: 'SUCCEEDED',
        transformationVersion: '1',
        licenseSnapshot: {
          licenseName: sourceA.licenseName,
          licenseUrl: sourceA.licenseUrl,
          attributionText: sourceA.attributionText,
          redistributionPolicy: sourceA.redistributionPolicy,
        },
      },
    });
    const importB = await prisma.referenceImport.create({
      data: {
        sourceCode: sourceB.code,
        domain: 'materia-medica',
        datasetVersion: `${run}-b-1`,
        loadedAt: new Date(),
        translationStatus: 'SUCCEEDED',
        transformationVersion: '1',
        licenseSnapshot: {
          licenseName: sourceB.licenseName,
          licenseUrl: sourceB.licenseUrl,
          attributionText: sourceB.attributionText,
          redistributionPolicy: sourceB.redistributionPolicy,
        },
      },
    });

    const plant = await createEntity(
      'plant',
      `${run} Lavender`,
      'Lavandula angustifolia',
    );
    const oil = await createEntity(
      'essential_oil',
      `${run} Lavender essential oil`,
    );
    const tincture = await createEntity('tincture', `${run} Lavender tincture`);
    const infusion = await createEntity('infusion', `${run} Lavender infusion`);
    const linalool = await createEntity('compound', `${run} Linalool`);
    const linalyl = await createEntity('compound', `${run} Linalyl acetate`);

    const ids = [
      plant.id,
      oil.id,
      tincture.id,
      infusion.id,
      linalool.id,
      linalyl.id,
    ];
    expect(new Set(ids).size).toBe(6);
    const profiles = await prisma.foodProfile.findMany({
      where: { entityId: { in: ids } },
    });
    expect(profiles).toEqual([]);

    const recordA = await prisma.sourceRecord.create({
      data: {
        sourceCode: sourceA.code,
        sourceRecordId: `${run}-oil-a`,
        sourceDataset: 'lavender-a',
        entityKind: 'essential_oil',
        canonicalEntityId: oil.id,
        importId: importA.id,
        datasetVersion: importA.datasetVersion,
        rawName: 'Lavender oil',
        rawPayloadHash: 'a'.repeat(64),
        transformationVersion: '1',
        transformations: ['normalize-name'],
        importedAt: new Date(),
      },
    });
    const recordB = await prisma.sourceRecord.create({
      data: {
        sourceCode: sourceB.code,
        sourceRecordId: `${run}-oil-b`,
        sourceDataset: 'lavender-b',
        entityKind: 'essential_oil',
        canonicalEntityId: oil.id,
        importId: importB.id,
        datasetVersion: importB.datasetVersion,
        rawName: 'Lavandula angustifolia oil',
        rawPayloadHash: 'b'.repeat(64),
        transformationVersion: '1',
        transformations: ['normalize-name'],
        importedAt: new Date(),
      },
    });

    await prisma.entityRelationship.createMany({
      data: [
        {
          fromEntityId: oil.id,
          toEntityId: plant.id,
          relationshipType: 'derived_from',
          notes: run,
        },
        {
          fromEntityId: tincture.id,
          toEntityId: plant.id,
          relationshipType: 'derived_from',
          notes: run,
        },
        {
          fromEntityId: infusion.id,
          toEntityId: plant.id,
          relationshipType: 'derived_from',
          notes: run,
        },
        {
          fromEntityId: oil.id,
          toEntityId: linalool.id,
          relationshipType: 'contains_constituent',
          amountMin: '25',
          amountMax: '38',
          amountUnit: '%',
          notes: run,
          sourceRecordId: recordA.id,
          importId: importA.id,
          sourceLocalKey: 'linalool',
        },
        {
          fromEntityId: oil.id,
          toEntityId: linalyl.id,
          relationshipType: 'contains_constituent',
          amountMin: '25',
          amountMax: '45',
          amountUnit: '%',
          notes: run,
          sourceRecordId: recordA.id,
          importId: importA.id,
          sourceLocalKey: 'linalyl-acetate',
        },
      ],
    });

    const derived = await prisma.entityRelationship.findMany({
      where: { relationshipType: 'derived_from', notes: run },
    });
    expect(derived).toHaveLength(3);
    expect(derived.every((row) => row.toEntityId === plant.id)).toBe(true);

    const constituents = await prisma.entityRelationship.findMany({
      where: {
        fromEntityId: oil.id,
        relationshipType: 'contains_constituent',
      },
    });
    expect(constituents).toHaveLength(2);
    expect(
      constituents.map((row) => row.amountUnit).every((unit) => unit === '%'),
    ).toBe(true);

    await prisma.entityClaim.create({
      data: {
        entityId: oil.id,
        claimType: 'safety',
        severity: 'caution',
        population: 'pregnancy',
        summary: `${run} Source A: avoid internal use of lavender oil`,
        citationText: 'Source A monograph',
        sourceRecordId: recordA.id,
        importId: importA.id,
        sourceLocalKey: 'safety-pregnancy',
      },
    });
    await prisma.entityClaim.create({
      data: {
        entityId: oil.id,
        claimType: 'safety',
        severity: 'warning',
        population: 'children',
        summary: `${run} Source B: dilute lavender oil before topical use`,
        citationText: 'Source B monograph',
        sourceRecordId: recordB.id,
        importId: importB.id,
        sourceLocalKey: 'safety-children',
      },
    });

    const claims = await prisma.entityClaim.findMany({
      where: { summary: { contains: run } },
      include: {
        sourceRecord: {
          include: {
            source: true,
            import: true,
          },
        },
      },
      orderBy: { summary: 'asc' },
    });
    expect(claims).toHaveLength(2);
    expect(claims.every((claim) => claim.entityId === oil.id)).toBe(true);
    expect(claims.some((claim) => claim.entityId === plant.id)).toBe(false);
    const plantClaims = await prisma.entityClaim.count({
      where: { entityId: { in: [plant.id, tincture.id, infusion.id] } },
    });
    expect(plantClaims).toBe(0);

    const first = claims.find((claim) => claim.summary.includes('Source A'));
    const second = claims.find((claim) => claim.summary.includes('Source B'));
    expect(first?.sourceRecord?.source.code).toBe(sourceA.code);
    expect(first?.sourceRecord?.datasetVersion).toBe(`${run}-a-1`);
    expect(first?.sourceRecord?.source.licenseName).toBe('Source A license');
    expect(first?.sourceRecord?.source.attributionText).toBe(
      'Source A attribution',
    );
    expect(first?.sourceRecord?.import?.licenseSnapshot).toMatchObject({
      licenseName: 'Source A license',
      attributionText: 'Source A attribution',
    });
    expect(second?.sourceRecord?.source.code).toBe(sourceB.code);
    expect(second?.sourceRecord?.datasetVersion).toBe(`${run}-b-1`);
    expect(second?.sourceRecord?.source.licenseName).toBe('Source B license');
    expect(second?.sourceRecord?.import?.licenseSnapshot).toMatchObject({
      redistributionPolicy: 'share_alike',
    });
  });

  it('lets two classification schemes describe different taxonomies and accepts a new kind and source', async () => {
    const botanical = await prisma.classificationScheme.create({
      data: {
        code: `${run}-botanical`,
        domain: 'materia-medica',
        name: 'Botanical family',
        isHierarchical: true,
      },
    });
    const use = await prisma.classificationScheme.create({
      data: {
        code: `${run}-use`,
        domain: 'materia-medica',
        name: 'Traditional use',
        isHierarchical: false,
      },
    });
    const lamiaceae = await prisma.classificationTerm.create({
      data: {
        schemeId: botanical.id,
        code: `${run}-lamiaceae`,
        name: 'Lamiaceae',
      },
    });
    const calming = await prisma.classificationTerm.create({
      data: {
        schemeId: use.id,
        code: `${run}-calming`,
        name: 'Calming',
      },
    });
    const plant = await createEntity(
      'aromatic_hydrosol',
      `${run} Lavender hydrosol`,
    );
    await prisma.entityClassification.create({
      data: { entityId: plant.id, termId: lamiaceae.id },
    });
    await prisma.entityClassification.create({
      data: { entityId: plant.id, termId: calming.id },
    });
    await expect(
      prisma.entityClassification.create({
        data: { entityId: plant.id, termId: lamiaceae.id },
      }),
    ).rejects.toThrow();

    await prisma.dataSource.create({
      data: {
        code: `TEST_${run}_NEW`,
        domain: 'materia-medica',
        displayName: 'New herb source',
        attributionText: 'New source',
        redistributionPolicy: 'unknown',
        defaultPriority: 70,
      },
    });
    const stored = await prisma.referenceEntity.findUniqueOrThrow({
      where: { id: plant.id },
    });
    expect(stored.entityKind).toBe('aromatic_hydrosol');
  });

  it('rejects invalid ranges, duplicate source records, and imported household ids', async () => {
    const from = await createEntity('compound', `${run} Range from`);
    const to = await createEntity('compound', `${run} Range to`);
    await expect(
      prisma.entityRelationship.create({
        data: {
          fromEntityId: from.id,
          toEntityId: to.id,
          relationshipType: 'contains_constituent',
          amountMin: '10',
          amountMax: '1',
          amountUnit: '%',
          notes: run,
        },
      }),
    ).rejects.toThrow();

    await prisma.sourceRecord.create({
      data: {
        sourceCode: 'USDA_FDC',
        sourceRecordId: `${run}-dup`,
        entityKind: 'food',
        datasetVersion: 'test',
        rawName: 'Duplicate food',
        transformationVersion: '1',
        transformations: [],
        importedAt: new Date(),
      },
    });
    await expect(
      prisma.sourceRecord.create({
        data: {
          sourceCode: 'USDA_FDC',
          sourceRecordId: `${run}-dup`,
          entityKind: 'food',
          datasetVersion: 'test',
          rawName: 'Duplicate food again',
          transformationVersion: '1',
          transformations: [],
          importedAt: new Date(),
        },
      }),
    ).rejects.toThrow();

    await expect(
      prisma.$executeRaw`
        INSERT INTO "ReferenceEntity" (
          "id", "entityKind", "domain", "householdId", "canonicalName",
          "createdAt", "updatedAt", "deletedAt"
        ) VALUES (
          gen_random_uuid(), 'plant', 'materia-medica', NULL, ${`${run} imported deleted`},
          CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
        )
      `,
    ).rejects.toThrow();
  });

  it('keeps custom household entities scoped and hides another household row from a household query', async () => {
    const custom = await prisma.referenceEntity.create({
      data: {
        entityKind: 'food',
        domain: 'nutrition',
        householdId,
        canonicalName: `${run} household tea`,
        createdById: userId,
      },
    });
    const visible = await prisma.referenceEntity.findMany({
      where: {
        canonicalName: `${run} household tea`,
        OR: [{ householdId: null }, { householdId }],
        deletedAt: null,
      },
    });
    expect(visible.map((row) => row.id)).toEqual([custom.id]);
    const hidden = await prisma.referenceEntity.findMany({
      where: {
        canonicalName: `${run} household tea`,
        OR: [{ householdId: null }, { householdId: otherHouseholdId }],
        deletedAt: null,
      },
    });
    expect(hidden).toEqual([]);
  });

  it('allows one confirmed match per source record', async () => {
    const first = await createEntity('food', `${run} combined apple`);
    const second = await createEntity('food', `${run} other apple`);
    const record = await prisma.sourceRecord.create({
      data: {
        sourceCode: 'CNF',
        sourceRecordId: `${run}-match`,
        entityKind: 'food',
        datasetVersion: 'cnf-test',
        rawName: 'Apple',
        transformationVersion: '1',
        transformations: [],
        importedAt: new Date(),
      },
    });
    const matchA = await prisma.entityMatch.create({
      data: { entityId: first.id },
    });
    const matchB = await prisma.entityMatch.create({
      data: { entityId: second.id },
    });
    await prisma.entityMatchMember.create({
      data: {
        matchId: matchA.id,
        sourceRecordId: record.id,
        sourceCode: 'CNF',
        matchStatus: 'confirmed',
        matchMethod: 'manual',
      },
    });
    await expect(
      prisma.entityMatchMember.create({
        data: {
          matchId: matchB.id,
          sourceRecordId: record.id,
          sourceCode: 'CNF',
          matchStatus: 'confirmed',
          matchMethod: 'manual',
        },
      }),
    ).rejects.toThrow();
  });

  async function createEntity(
    entityKind: string,
    canonicalName: string,
    scientificName?: string,
  ) {
    return prisma.referenceEntity.create({
      data: {
        entityKind,
        domain: 'materia-medica',
        canonicalName,
        scientificName,
      },
    });
  }
});
