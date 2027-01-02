import { Injectable } from '@nestjs/common';
import type { DataSource, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { ReferenceStore } from './reference-data.db.js';
import type { DataSourceDescriptor } from './reference-data.types.js';

@Injectable()
export class DataSourceRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByCode(
    code: string,
    db: ReferenceStore = this.prisma,
  ): Promise<DataSource | null> {
    return db.dataSource.findUnique({ where: { code } });
  }

  list(db: ReferenceStore = this.prisma): Promise<DataSource[]> {
    return db.dataSource.findMany({
      orderBy: [{ defaultPriority: 'asc' }, { code: 'asc' }],
    });
  }

  async upsertDescriptor(
    descriptor: DataSourceDescriptor,
    db: ReferenceStore = this.prisma,
  ): Promise<DataSource> {
    const data = descriptorData(descriptor);
    return db.dataSource.upsert({
      where: { code: descriptor.code },
      create: data,
      update: {
        domain: data.domain,
        displayName: data.displayName,
        datasetUrl: data.datasetUrl,
        licenseName: data.licenseName,
        licenseUrl: data.licenseUrl,
        extraLicenseName: data.extraLicenseName,
        extraLicenseUrl: data.extraLicenseUrl,
        attributionText: data.attributionText,
        redistributionPolicy: data.redistributionPolicy,
        notes: data.notes,
        defaultPriority: data.defaultPriority,
        metadata: data.metadata,
      },
    });
  }
}

function descriptorData(
  descriptor: DataSourceDescriptor,
): Prisma.DataSourceCreateInput {
  return {
    code: descriptor.code,
    domain: descriptor.domain,
    displayName: descriptor.displayName,
    datasetUrl: descriptor.datasetUrl ?? null,
    licenseName: descriptor.licenseName ?? null,
    licenseUrl: descriptor.licenseUrl ?? null,
    extraLicenseName: descriptor.extraLicenseName ?? null,
    extraLicenseUrl: descriptor.extraLicenseUrl ?? null,
    attributionText: descriptor.attributionText,
    redistributionPolicy: descriptor.redistributionPolicy,
    notes: descriptor.notes ?? null,
    defaultPriority: descriptor.defaultPriority,
    ...(descriptor.metadata === undefined
      ? {}
      : { metadata: descriptor.metadata }),
  };
}
