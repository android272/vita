import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { AuthorizationModule } from '../authorization/authorization.module.js';
import { HouseholdMembersController } from './household-members.controller.js';
import { HouseholdMembersService } from './household-members.service.js';
import { IdentityService } from './identity.service.js';
import { UsersController } from './users.controller.js';
import { UsersService } from './users.service.js';

@Module({
  imports: [AuthModule, AuthorizationModule],
  controllers: [UsersController, HouseholdMembersController],
  providers: [UsersService, HouseholdMembersService, IdentityService],
  exports: [IdentityService],
})
export class UsersModule {}
