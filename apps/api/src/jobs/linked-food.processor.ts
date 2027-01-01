import { Injectable } from '@nestjs/common';
import type { Job } from 'bullmq';
import { NutritionImportAuthorizer } from '../nutrition/nutrition-import.authorizer.js';
import { LinkedFoodService } from '../catalog/linked-food.service.js';
import {
  LINKED_FOOD_REBUILD_JOB_NAME,
  parseLinkedFoodRebuildJobData,
  type LinkedFoodRebuildJobData,
} from './linked-food-job.js';
import type { LinkedFoodRebuildResult } from '../catalog/linked-food.service.js';

@Injectable()
export class LinkedFoodProcessor {
  constructor(
    private readonly authorizer: NutritionImportAuthorizer,
    private readonly linkedFoods: LinkedFoodService,
  ) {}

  async process(
    job: Job<LinkedFoodRebuildJobData, LinkedFoodRebuildResult>,
  ): Promise<LinkedFoodRebuildResult> {
    if (job.name !== LINKED_FOOD_REBUILD_JOB_NAME) {
      throw new Error(`Unknown job "${job.name}" on the linked-food queue.`);
    }
    const data = parseLinkedFoodRebuildJobData(job.data);
    await this.authorizer.assertCanImport(
      data.requestedByUserId,
      data.activeHouseholdId,
    );
    return this.linkedFoods.rebuild(data.linkedFoodId, {
      actor: { userId: data.requestedByUserId, kind: 'USER' },
      context: 'ADMIN',
    });
  }
}
