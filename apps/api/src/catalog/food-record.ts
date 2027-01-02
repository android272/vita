import type { FoodRecord } from '@vita/types';
import { Prisma } from '../generated/prisma/client.js';

export function decimalToApi(value: Prisma.Decimal): string {
  return value.toString();
}

export interface StoredNutrientAmount {
  id: string;
  amountPer100g: Prisma.Decimal;
  nutrient: {
    code: string;
    name: string;
    unit: string;
    displayTier?: 'core' | 'vitamin_mineral' | 'detailed';
    parentCode?: string | null;
    displayOrder?: number;
  };
}

export interface StoredPortion {
  id: string;
  description: string;
  gramWeight: Prisma.Decimal;
  volumeAmount: Prisma.Decimal | null;
  volumeUnit: string | null;
}

export interface StoredFood {
  id: string;
  householdId: string | null;
  name: string;
  description: string | null;
  source: FoodRecord['source'];
  sourceId: string;
  category: string | null;
  brand: string | null;
  createdById: string | null;
  nutrients: StoredNutrientAmount[];
  portions: StoredPortion[];
  createdAt: Date;
  updatedAt: Date;
  scientificName?: string | null;
  isPackaged?: boolean;
  provenance?: FoodRecord['provenance'];
}

export function toFoodRecord(food: StoredFood): FoodRecord {
  return {
    id: food.id,
    householdId: food.householdId,
    name: food.name,
    description: food.description,
    source: food.source,
    sourceId: food.sourceId,
    category: food.category,
    brand: food.brand,
    createdById: food.createdById,
    nutrients: food.nutrients.map((row) => ({
      id: row.id,
      code: row.nutrient.code,
      name: row.nutrient.name,
      unit: row.nutrient.unit,
      amountPer100g: decimalToApi(row.amountPer100g),
      displayTier: row.nutrient.displayTier,
      parentCode: row.nutrient.parentCode ?? null,
      displayOrder: row.nutrient.displayOrder,
    })),
    portions: food.portions.map((row) => ({
      id: row.id,
      description: row.description,
      gramWeight: decimalToApi(row.gramWeight),
      volumeAmount:
        row.volumeAmount === null ? null : decimalToApi(row.volumeAmount),
      volumeUnit: row.volumeUnit,
    })),
    createdAt: food.createdAt.toISOString(),
    updatedAt: food.updatedAt.toISOString(),
    scientificName: food.scientificName ?? null,
    isPackaged: food.isPackaged === true,
    provenance: food.provenance ?? null,
  };
}
