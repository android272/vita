import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import type { DataSource, Prisma } from '../generated/prisma/client.js';
import { AuditService } from '../audit/audit.service.js';
import { systemActor, userActor } from '../audit/audit-types.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  actorUserId,
  requireActor,
  type ReferenceDataActor,
} from './reference-data.actor.js';
import { ReferenceDataAuthorizer } from './reference-data.authorizer.js';
import { withReferenceTransaction } from './reference-data.db.js';
import { BUILTIN_DATA_SOURCE_DESCRIPTORS } from './data-source.descriptors.js';
import { DataSourceRepository } from './data-source.repository.js';
import { ReferenceDataNotFoundError } from './reference-data.errors.js';
import { ReferenceDataRegistry } from './reference-data.registry.js';
import type {
  DataSourceDescriptor,
  LicenseSnapshot,
} from './reference-data.types.js';
import { licenseSnapshotFrom } from './reference-data.types.js';

@Injectable()
export class DataSourceService implements OnModuleInit {
  private readonly logger = new Logger(DataSourceService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly sources: DataSourceRepository,
    private readonly registry: ReferenceDataRegistry,
    private readonly authorizer: ReferenceDataAuthorizer,
    private readonly audit: AuditService,
  ) {}

  async onModuleInit(): Promise<void> {
    for (const descriptor of BUILTIN_DATA_SOURCE_DESCRIPTORS) {
      this.registry.registerDescriptor(descriptor);
    }
    if (typeof this.prisma.$transaction !== 'function') {
      return;
    }
    try {
      await this.syncRegisteredDescriptors({
        kind: 'system',
        process: 'reference-data-startup',
      });
    } catch (error: unknown) {
      this.logger.error(
        error instanceof Error
          ? error.message
          : 'Data source synchronization failed.',
      );
    }
  }

  registerDescriptor(descriptor: DataSourceDescriptor): void {
    this.registry.registerDescriptor(descriptor);
  }

  async list(actor: ReferenceDataActor): Promise<DataSource[]> {
    const required = requireActor(actor);
    await this.authorizer.assertCanRead(required);
    return this.sources.list();
  }

  async get(actor: ReferenceDataActor, code: string): Promise<DataSource> {
    const required = requireActor(actor);
    await this.authorizer.assertCanRead(required);
    const source = await this.sources.findByCode(code);
    if (source === null) {
      throw new ReferenceDataNotFoundError(code, 'Data source was not found.');
    }
    return source;
  }

  /**
   * Idempotent copy of registered descriptors into DataSource.
   * Does not download a dataset.
   */
  async syncRegisteredDescriptors(
    actor: ReferenceDataActor,
    tx?: Prisma.TransactionClient,
  ): Promise<DataSource[]> {
    const required = requireActor(actor);
    await this.authorizer.assertCanAdminister(required);
    return withReferenceTransaction(this.prisma, tx, async (client) => {
      const synced: DataSource[] = [];
      for (const descriptor of this.registry.descriptorsToSync()) {
        synced.push(await this.sources.upsertDescriptor(descriptor, client));
      }
      await this.audit.record(
        {
          actor:
            required.kind === 'system'
              ? systemActor(required.process, actorUserId(required))
              : userActor(required.userId),
          action: 'ADMIN_ACTION',
          resourceType: 'data_source',
          moduleId: 'core',
          context: required.kind === 'system' ? 'AUTOMATED' : 'ADMIN',
          metadata: { adminAction: 'sync_descriptors' },
        },
        client,
      );
      return synced;
    });
  }

  /** Sync one source before an import. Does not download anything. */
  async syncBeforeImport(
    actor: ReferenceDataActor,
    code: string,
    tx?: Prisma.TransactionClient,
  ): Promise<LicenseSnapshot> {
    const required = requireActor(actor);
    await this.authorizer.assertCanAdminister(required);
    const descriptor = this.registry.descriptor(code);
    return withReferenceTransaction(this.prisma, tx, async (client) => {
      if (descriptor !== undefined) {
        await this.sources.upsertDescriptor(descriptor, client);
      }
      const source = await this.sources.findByCode(code, client);
      if (source === null) {
        throw new ReferenceDataNotFoundError(
          code,
          'Data source was not found.',
        );
      }
      await this.audit.record(
        {
          actor:
            required.kind === 'system'
              ? systemActor(required.process, actorUserId(required))
              : userActor(required.userId),
          action: 'ADMIN_ACTION',
          resourceType: 'data_source',
          resourceId: source.id,
          moduleId: 'core',
          context: required.kind === 'system' ? 'AUTOMATED' : 'ADMIN',
          metadata: { adminAction: 'sync_before_import' },
        },
        client,
      );
      return licenseSnapshotFrom(source);
    });
  }
}
