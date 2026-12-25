import { Injectable } from '@nestjs/common';
import type { FoodRecord, FoodSearchPage } from '@vita/types';
import type { CreateFoodDraft, UpdateFoodDraft } from './food-body.js';
import { toFoodRecord } from './food-record.js';
import {
  parseFoodSearchParams,
  type FoodSearchParams,
} from './food-search-query.js';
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
    if (food === null) {
      throw new FoodNotFoundError(id);
    }
    return toFoodRecord(food);
  }

  async update(
    householdId: string,
    id: string,
    input: UpdateFoodDraft,
    updatedById: string,
  ): Promise<FoodRecord> {
    const food = await this.foods.update(id, householdId, input, updatedById);
    return toFoodRecord(food);
  }

  async delete(
    householdId: string,
    id: string,
    updatedById: string,
  ): Promise<FoodRecord> {
    const food = await this.foods.softDelete(id, householdId, updatedById);
    return toFoodRecord(food);
  }
}
