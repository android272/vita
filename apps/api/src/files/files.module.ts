import { Module } from '@nestjs/common';
import { AuthorizationModule } from '../authorization/authorization.module.js';
import { FileAssetRepository } from './file-asset.repository.js';
import { FileAssetService } from './file-asset.service.js';
import { FILE_STORAGE, LocalDiskStorage } from './file-storage.js';
import { FilesController } from './files.controller.js';
import { readUploadsDir } from './uploads-dir.js';

/**
 * Core file storage. Modules store asset ids and call FileAssetService.
 * They do not write this table or the uploads directory.
 */
@Module({
  imports: [AuthorizationModule],
  controllers: [FilesController],
  providers: [
    FileAssetRepository,
    FileAssetService,
    {
      provide: FILE_STORAGE,
      useFactory: (): LocalDiskStorage =>
        new LocalDiskStorage(readUploadsDir()),
    },
  ],
  exports: [FileAssetService],
})
export class FilesModule {}
