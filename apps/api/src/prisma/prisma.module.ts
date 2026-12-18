import { Global, Module } from '@nestjs/common';
import { HouseholdRepository } from '../repository/household.repository.js';
import { InstanceSettingRepository } from '../repository/instance-setting.repository.js';
import { UserDataRecordRepository } from '../repository/user-data-record.repository.js';
import { UserRepository } from '../repository/user.repository.js';
import { PrismaService } from './prisma.service.js';

@Global()
@Module({
  providers: [
    PrismaService,
    UserDataRecordRepository,
    UserRepository,
    HouseholdRepository,
    InstanceSettingRepository,
  ],
  exports: [
    PrismaService,
    UserDataRecordRepository,
    UserRepository,
    HouseholdRepository,
    InstanceSettingRepository,
  ],
})
export class PrismaModule {}
