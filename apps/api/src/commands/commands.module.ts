import { Module } from '@nestjs/common';
import { AuthorizationModule } from '../authorization/authorization.module.js';
import { COMMAND_CATALOG, MonorepoCommandCatalog } from './command-catalog.js';
import { CommandRegistry } from './command-registry.service.js';
import { CommandService } from './command-service.js';
import { CommandsController } from './commands.controller.js';

@Module({
  imports: [AuthorizationModule],
  controllers: [CommandsController],
  providers: [
    MonorepoCommandCatalog,
    {
      provide: COMMAND_CATALOG,
      useExisting: MonorepoCommandCatalog,
    },
    CommandRegistry,
    CommandService,
  ],
})
export class CommandsModule {}
