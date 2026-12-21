import { Injectable } from '@nestjs/common';
import type { FoodRecord } from '@vita/types';
import type { CreateFoodDraft, UpdateFoodDraft } from './food-body.js';
import { toFoodRecord } from './food-record.js';
import { FoodNotFoundError, FoodRepository } from './food.repository.js';

export interface CatalogActor {
  userId: string;
  householdId: string;
}

@Injectable()
export class FoodService {
  constructor(private readonly foods: FoodRepository) {}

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
    return toFoodRecord(food);
  }

  async get(householdId: string, id: string): Promise<FoodRecord> {
    const food = await this.foods.findVisible(id, householdId);
    if (food === null) {
      throw new FoodNotFoundError(id);
    }
    return toFoodRecord(food);
  }

  async update(
    householdId: string,
    id: string,
    input: UpdateFoodDraft,
  ): Promise<FoodRecord> {
    const food = await this.foods.update(id, householdId, input);
    return toFoodRecord(food);
  }

  async delete(householdId: string, id: string): Promise<FoodRecord> {
    const food = await this.foods.softDelete(id, householdId);
    return toFoodRecord(food);
  }
}
