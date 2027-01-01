import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard.js';
import { requireAuthenticatedUser } from '../auth/auth-user.js';
import { AdminGuard } from '../registry/admin.guard.js';
import { NutritionImportAuthorizer } from '../nutrition/nutrition-import.authorizer.js';
import { LinkedFoodQueueService } from '../jobs/linked-food-queue.service.js';
import {
  LinkedFoodBusyError,
  LinkedFoodError,
  LinkedFoodNotFoundError,
} from './linked-food.errors.js';
import {
  LinkedFoodService,
  type LinkedFoodStatus,
} from './linked-food.service.js';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';

@Controller('nutrition/linked-foods')
@UseGuards(AuthGuard, AdminGuard)
export class LinkedFoodController {
  constructor(
    private readonly authorizer: NutritionImportAuthorizer,
    private readonly linkedFoods: LinkedFoodService,
    private readonly queue: LinkedFoodQueueService,
  ) {}

  @Get()
  async status(@Req() request: { user?: unknown }): Promise<LinkedFoodStatus> {
    await this.assertAdmin(request);
    return this.linkedFoods.status();
  }

  @Post('rebuild')
  @HttpCode(HttpStatus.ACCEPTED)
  async rebuild(
    @Req() request: { user?: unknown },
    @Body() body: { linkedFoodId?: unknown },
  ): Promise<{ jobId: string; state: 'queued' }> {
    const user = await this.assertAdmin(request);
    const linkedFoodId =
      typeof body?.linkedFoodId === 'string' ? body.linkedFoodId : null;
    try {
      return await this.queue.enqueueRebuild({
        linkedFoodId,
        requestedByUserId: user.id,
        activeHouseholdId: user.activeHousehold?.id ?? null,
      });
    } catch (error: unknown) {
      rethrowLinkedFood(error);
    }
  }

  @Get('rebuild/:jobId')
  async rebuildStatus(
    @Req() request: { user?: unknown },
    @Param('jobId') jobId: string,
  ) {
    await this.assertAdmin(request);
    return this.queue.getJob(jobId);
  }

  @Put('priority')
  async setPriority(
    @Req() request: { user?: unknown },
    @Body() body: { priority?: unknown },
  ): Promise<LinkedFoodStatus> {
    const user = await this.assertAdmin(request);
    if (!Array.isArray(body?.priority)) {
      throw new BadRequestException('priority must be a list of sources.');
    }
    try {
      return await this.linkedFoods.setPriority(
        body.priority.map((entry) => String(entry)),
        {
          actor: { userId: user.id, kind: 'USER' },
          context: 'ADMIN',
        },
      );
    } catch (error: unknown) {
      rethrowLinkedFood(error);
    }
  }

  @Post('remove-source')
  async removeSource(
    @Req() request: { user?: unknown },
    @Body() body: { source?: unknown },
  ): Promise<LinkedFoodStatus> {
    const user = await this.assertAdmin(request);
    if (typeof body?.source !== 'string') {
      throw new BadRequestException('source is required.');
    }
    try {
      return await this.linkedFoods.withdrawSource(body.source, {
        actor: { userId: user.id, kind: 'USER' },
        context: 'ADMIN',
      });
    } catch (error: unknown) {
      rethrowLinkedFood(error);
    }
  }

  @Post('restore-source')
  async restoreSource(
    @Req() request: { user?: unknown },
    @Body() body: { source?: unknown },
  ): Promise<LinkedFoodStatus> {
    const user = await this.assertAdmin(request);
    if (typeof body?.source !== 'string') {
      throw new BadRequestException('source is required.');
    }
    try {
      return await this.linkedFoods.restoreSource(body.source, {
        actor: { userId: user.id, kind: 'USER' },
        context: 'ADMIN',
      });
    } catch (error: unknown) {
      rethrowLinkedFood(error);
    }
  }

  private async assertAdmin(request: { user?: unknown }) {
    const user = requireAuthenticatedUser(request);
    await this.authorizer.assertCanImport(
      user.id,
      user.activeHousehold?.id ?? null,
    );
    return user;
  }
}

function rethrowLinkedFood(error: unknown): never {
  if (error instanceof LinkedFoodBusyError) {
    throw new ConflictException(error.message);
  }
  if (error instanceof LinkedFoodNotFoundError) {
    throw new NotFoundException(error.message);
  }
  if (error instanceof LinkedFoodError) {
    throw new BadRequestException(error.message);
  }
  throw error;
}
