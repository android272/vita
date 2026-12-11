import { Global, Module } from '@nestjs/common';
import { UserDataRecordRepository } from '../repository/user-data-record.repository.js';
import { PrismaService } from './prisma.service.js';

@Global()
@Module({
  providers: [PrismaService, UserDataRecordRepository],
  exports: [PrismaService, UserDataRecordRepository],
})
export class PrismaModule {}
