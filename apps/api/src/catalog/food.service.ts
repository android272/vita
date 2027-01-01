import { Injectable, Optional } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { recordChange } from '../audit/record-change.js';
import type { FoodRecord, FoodSearchPage } from '@vita/types';
import type { CreateFoodDraft, UpdateFoodDraft } from './food-body.js';
import { toFoodRecord } from './food-record.js';
import {
  parseFoodSearchParams,
  type FoodSearchParams,
} from './food-search-query.js';
import { FoodNotFoundError, FoodRepository } from './food.repository.js';
import { LinkedFoodService } from './linked-food.service.js';
import { LinkedFoodError } from './linked-food.errors.js';

export interface CatalogActor {
  userId: string;
  householdId: string;
}

@Injectable()
export class FoodService {
  constructor(
    private readonly foods: FoodRepository,
    private readonly linkedFoods: LinkedFoodService,
    @Optional() private readonly audit?: AuditService,
  ) {}

  async create(
    actor: CatalogActor,
    input: CreateFoodDraft,
  ): Promise<FoodRecord> {
    const food = await this.foods.create({
      ...input,
      householdId: actor.householdId,
      createdById: actor.userId,
      sourceId: crypto.randomUUID(),
    });
    await recordChange(this.audit, {
      actorUserId: actor.userId,
      action: 'CREATED',
      resourceType: 'food',
      resourceId: food.id,
      moduleId: 'core',
      householdId: actor.householdId,
    });
    return toFoodRecord(food);
  }

  async search(
    actor: CatalogActor,
    params: FoodSearchParams,
  ): Promise<FoodSearchPage> {
    const parsed = parseFoodSearchParams(params);
    const page = await this.foods.searchVisible(actor.householdId, parsed);
    return {
      query: parsed.query,
      source: parsed.source,
      limit: parsed.limit,
      offset: parsed.offset,
      total: page.total,
      foods: page.foods.map(toFoodRecord),
    };
  }

  async get(householdId: string, id: string): Promise<FoodRecord> {
    const food = await this.foods.findVisible(id, householdId);
    if (food !== null) {
      return toFoodRecord(food);
    }
    const linked = await this.linkedFoods.getFoodRecord(id);
    if (linked === null) {
      throw new FoodNotFoundError(id);
    }
    return linked;
  }

  async update(
    householdId: string,
    id: string,
    input: UpdateFoodDraft,
    updatedById: string,
  ): Promise<FoodRecord> {
    await this.rejectLinkedFoodWrite(id);
    const food = await this.foods.update(id, householdId, input, updatedById);
    await recordChange(this.audit, {
      actorUserId: updatedById,
      action: 'UPDATED',
      resourceType: 'food',
      resourceId: food.id,
      moduleId: 'core',
      householdId,
    });
    return toFoodRecord(food);
  }

  async delete(
    householdId: string,
    id: string,
    updatedById: string,
  ): Promise<FoodRecord> {
    await this.rejectLinkedFoodWrite(id);
    const food = await this.foods.softDelete(id, householdId, updatedById);
    await recordChange(this.audit, {
      actorUserId: updatedById,
      action: 'DELETED',
      resourceType: 'food',
      resourceId: food.id,
      moduleId: 'core',
      householdId,
    });
    return toFoodRecord(food);
  }

  private async rejectLinkedFoodWrite(id: string): Promise<void> {
    if (await this.linkedFoods.isLinkedFoodId(id)) {
      throw new LinkedFoodError('Combined foods cannot be changed.');
    }
  }
}
