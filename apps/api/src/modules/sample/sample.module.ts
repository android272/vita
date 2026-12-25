import { Module, type OnModuleInit } from '@nestjs/common';
import { AuthorizationModule } from '../../authorization/authorization.module.js';
import { EventsModule } from '../../events/events.module.js';
import { FilesModule } from '../../files/files.module.js';
import { RegistryModule } from '../../registry/registry.module.js';
import { SensitivityModule } from '../../sensitivity/sensitivity.module.js';
import { bindKitchenSurfaces } from '../kitchen-surfaces.js';
import { SampleController } from './sample.controller.js';
import { SampleNoteRepository } from './sample-note.repository.js';
import { SampleNotesController } from './sample-notes.controller.js';
import { SampleNotesService } from './sample-notes.service.js';

/**
 * Reference module. AppModule imports this the same way it imports other modules.
 * Core catalogs list the exported registrations. They do not branch on `sample`.
 */
@Module({
  imports: [
    AuthorizationModule,
    EventsModule,
    FilesModule,
    RegistryModule,
    SensitivityModule,
  ],
  controllers: [SampleController, SampleNotesController],
  providers: [SampleNoteRepository, SampleNotesService],
  exports: [SampleNotesService],
})
export class SampleModule implements OnModuleInit {
  constructor(private readonly notes: SampleNotesService) {}

  onModuleInit(): void {
    bindKitchenSurfaces({ sample: this.notes });
  }
}
