import { Module, type OnModuleInit } from '@nestjs/common';
import { AuthorizationModule } from '../authorization/authorization.module.js';
import { AssociationRepository } from './association.repository.js';
import {
  EntityAliasService,
  EntityIdentifierService,
} from './association.service.js';
import { ClassificationRepository } from './classification.repository.js';
import { ClassificationService } from './classification.service.js';
import { EntityClaimService } from './claim.service.js';
import { BUILTIN_REFERENCE_DOMAINS } from './data-source.descriptors.js';
import { DataSourceRepository } from './data-source.repository.js';
import { DataSourceService } from './data-source.service.js';
import { ProvenanceService } from './provenance.service.js';
import { ReferenceDataAuthorizer } from './reference-data.authorizer.js';
import { ReferenceDataRegistry } from './reference-data.registry.js';
import { ReferenceEntityRepository } from './reference-entity.repository.js';
import { ReferenceEntityService } from './reference-entity.service.js';
import { ReferenceSearchService } from './reference-search.service.js';
import { ReferenceWriteService } from './reference-write.service.js';
import { EntityRelationshipService } from './relationship.service.js';
import { SourceRecordRepository } from './source-record.repository.js';
import { SourceRecordService } from './source-record.service.js';

/**
 * Core reference-data services. Apps read and write through these services.
 * Nutrition catalog code stays on Food until later issues switch it over.
 */
@Module({
  imports: [AuthorizationModule],
  providers: [
    ReferenceDataRegistry,
    ReferenceDataAuthorizer,
    DataSourceRepository,
    DataSourceService,
    ReferenceEntityRepository,
    ReferenceEntityService,
    SourceRecordRepository,
    SourceRecordService,
    ClassificationRepository,
    ClassificationService,
    AssociationRepository,
    EntityIdentifierService,
    EntityAliasService,
    EntityRelationshipService,
    EntityClaimService,
    ProvenanceService,
    ReferenceSearchService,
    ReferenceWriteService,
  ],
  exports: [
    ReferenceDataRegistry,
    DataSourceService,
    ReferenceEntityService,
    SourceRecordService,
    ClassificationService,
    EntityIdentifierService,
    EntityAliasService,
    EntityRelationshipService,
    EntityClaimService,
    ProvenanceService,
    ReferenceSearchService,
    ReferenceWriteService,
  ],
})
export class ReferenceDataModule implements OnModuleInit {
  constructor(private readonly registry: ReferenceDataRegistry) {}

  onModuleInit(): void {
    for (const domain of BUILTIN_REFERENCE_DOMAINS) {
      this.registry.registerDomain(domain);
    }
  }
}
