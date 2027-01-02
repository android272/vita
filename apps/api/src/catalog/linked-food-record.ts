import type { FoodRecord } from '@vita/types';
import { Prisma } from '../generated/prisma/client.js';
import { decimalToApi } from './food-record.js';

export interface StoredLinkedFood {
  id: string;
  name: string;
  description: string | null;
  category: string | null;
  createdAt: Date;
  updatedAt: Date;
  nutrients: {
    id: string;
    amountPer100g: Prisma.Decimal;
    suppliedSource: string;
    suppliedFoodId: string;
    nutrient: {
      code: string;
      name: string;
      unit: string;
      displayTier?: 'core' | 'vitamin_mineral' | 'detailed';
      parentCode?: string | null;
      displayOrder?: number;
    };
  }[];
  portions: {
    id: string;
    description: string;
    gramWeight: Prisma.Decimal;
    volumeAmount: Prisma.Decimal | null;
    volumeUnit: string | null;
    suppliedSource: string;
    suppliedFoodId: string;
  }[];
}

export function toLinkedFoodRecord(food: StoredLinkedFood): FoodRecord {
  return {
    id: food.id,
    householdId: null,
    name: food.name,
    description: food.description,
    source: 'LINKED',
    sourceId: food.id,
    category: food.category,
    brand: null,
    createdById: null,
    nutrients: food.nutrients.map((row) => ({
      id: row.id,
      code: row.nutrient.code,
      name: row.nutrient.name,
      unit: row.nutrient.unit,
      amountPer100g: decimalToApi(row.amountPer100g),
      displayTier: row.nutrient.displayTier,
      parentCode: row.nutrient.parentCode ?? null,
      displayOrder: row.nutrient.displayOrder,
      suppliedBySource: row.suppliedSource as FoodRecord['source'],
      suppliedByFoodId: row.suppliedFoodId,
    })),
    portions: food.portions.map((row) => ({
      id: row.id,
      description: row.description,
      gramWeight: decimalToApi(row.gramWeight),
      volumeAmount:
        row.volumeAmount === null ? null : decimalToApi(row.volumeAmount),
      volumeUnit: row.volumeUnit,
      suppliedBySource: row.suppliedSource as FoodRecord['source'],
      suppliedByFoodId: row.suppliedFoodId,
    })),
    createdAt: food.createdAt.toISOString(),
    updatedAt: food.updatedAt.toISOString(),
  };
}
