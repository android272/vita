import {
  canonicalNutrientByCode,
  type CanonicalNutrient,
} from '../canonical-nutrients.js';
import { NutritionIngestionError } from '../nutrition-ingestion.error.js';

/**
 * Explicit CNF 2026 nutrient-code map.
 * A code is mapped only when the CNF compound and unit match Vita's canonical
 * nutrient. Distinct compounds stay separate. Unmapped codes become CNF-<code>.
 */
export interface CnfNutrientMapping {
  readonly cnfCode: string;
  readonly canonicalCode: string;
  readonly cnfUnit: string;
}

const CNF_NUTRIENT_MAPPINGS: readonly CnfNutrientMapping[] = [
  map('203', 'protein', 'Gram'),
  map('204', 'total_fat', 'Gram'),
  map('205', 'total_carbohydrates', 'Gram'),
  map('207', 'ash', 'Gram'),
  map('208', 'calories', 'kilocalorie'),
  map('210', 'sucrose', 'Gram'),
  map('211', 'glucose', 'Gram'),
  map('212', 'fructose', 'Gram'),
  map('213', 'lactose', 'Gram'),
  map('214', 'maltose', 'Gram'),
  map('221', 'alcohol', 'Gram'),
  map('255', 'water', 'Gram'),
  map('262', 'caffeine', 'Milligram'),
  map('263', 'theobromine', 'Milligram'),
  map('268', 'energy_kj', 'kilojoule'),
  map('269', 'total_sugars', 'Gram'),
  map('287', 'galactose', 'Gram'),
  map('291', 'dietary_fiber', 'Gram'),
  map('301', 'calcium', 'Milligram'),
  map('303', 'iron', 'Milligram'),
  map('304', 'magnesium', 'Milligram'),
  map('305', 'phosphorus', 'Milligram'),
  map('306', 'potassium', 'Milligram'),
  map('307', 'sodium', 'Milligram'),
  map('309', 'zinc', 'Milligram'),
  map('312', 'copper', 'Milligram'),
  map('315', 'manganese', 'Milligram'),
  map('317', 'selenium', 'Microgram'),
  map('319', 'retinol', 'Microgram'),
  map('320', 'vitamin_a_rae', 'Microgram'),
  map('321', 'beta_carotene', 'Microgram'),
  map('322', 'alpha_carotene', 'Microgram'),
  map('323', 'vitamin_e', 'Milligram'),
  map('324', 'vitamin_d_iu', 'International Unit'),
  map('325', 'vitamin_d2', 'Microgram'),
  map('326', 'vitamin_d3', 'Microgram'),
  map('328', 'vitamin_d', 'Microgram'),
  map('334', 'beta_cryptoxanthin', 'Microgram'),
  map('337', 'lycopene', 'Microgram'),
  map('338', 'lutein_zeaxanthin', 'Microgram'),
  map('401', 'vitamin_c', 'Milligram'),
  map('404', 'thiamin', 'Milligram'),
  map('405', 'riboflavin', 'Milligram'),
  map('406', 'niacin', 'Milligram'),
  map('410', 'pantothenic_acid', 'Milligram'),
  map('415', 'vitamin_b6', 'Milligram'),
  map('417', 'folate_total', 'Microgram'),
  map('418', 'vitamin_b12', 'Microgram'),
  map('421', 'choline', 'Milligram'),
  map('428', 'vitamin_k2', 'Microgram'),
  map('429', 'vitamin_k_dihydro', 'Microgram'),
  map('430', 'vitamin_k1', 'Microgram'),
  map('431', 'folic_acid', 'Microgram'),
  map('432', 'food_folate', 'Microgram'),
  map('435', 'folate_dfe', 'Microgram'),
  map('501', 'tryptophan', 'Gram'),
  map('502', 'threonine', 'Gram'),
  map('503', 'isoleucine', 'Gram'),
  map('504', 'leucine', 'Gram'),
  map('505', 'lysine', 'Gram'),
  map('506', 'methionine', 'Gram'),
  map('507', 'cystine', 'Gram'),
  map('508', 'phenylalanine', 'Gram'),
  map('509', 'tyrosine', 'Gram'),
  map('510', 'valine', 'Gram'),
  map('511', 'arginine', 'Gram'),
  map('512', 'histidine', 'Gram'),
  map('513', 'alanine', 'Gram'),
  map('514', 'aspartic_acid', 'Gram'),
  map('515', 'glutamic_acid', 'Gram'),
  map('516', 'glycine', 'Gram'),
  map('517', 'proline', 'Gram'),
  map('518', 'serine', 'Gram'),
  map('521', 'hydroxyproline', 'Gram'),
  map('601', 'cholesterol', 'Milligram'),
  map('605', 'trans_fat', 'Gram'),
  map('606', 'saturated_fat', 'Gram'),
  map('621', 'dha', 'Gram'),
  map('629', 'epa', 'Gram'),
  map('631', 'dpa', 'Gram'),
  map('645', 'monounsaturated_fat', 'Gram'),
  map('646', 'polyunsaturated_fat', 'Gram'),
  map('851', 'ala', 'Gram'),
];

const BY_CNF_CODE = new Map<string, CnfNutrientMapping>();
for (const mapping of CNF_NUTRIENT_MAPPINGS) {
  if (BY_CNF_CODE.has(mapping.cnfCode)) {
    throw new Error(
      `CNF nutrient ${mapping.cnfCode} is mapped more than once.`,
    );
  }
  if (canonicalNutrientByCode(mapping.canonicalCode) === undefined) {
    throw new Error(
      `CNF nutrient ${mapping.cnfCode} maps to unknown canonical nutrient ${mapping.canonicalCode}.`,
    );
  }
  BY_CNF_CODE.set(mapping.cnfCode, mapping);
}

export const CNF_CALORIE_CODE = '208';
export const CNF_KILOJOULE_CODE = '268';
export const CNF_VITAMIN_D_MCG_CODE = '328';
export const CNF_VITAMIN_D_IU_CODE = '324';

/** 1 kcal = 4.184 kJ, from the CNF 2026 metric equivalents table. */
export const CNF_KJ_PER_KCAL = { numerator: 4184n, denominator: 1000n };

/** 1 µg vitamin D = 40 IU. */
export const CNF_IU_PER_VITAMIN_D_MCG = 40n;

export function cnfNutrientMappings(): readonly CnfNutrientMapping[] {
  return CNF_NUTRIENT_MAPPINGS;
}

export function cnfNutrientMapping(
  cnfCode: string,
): CnfNutrientMapping | undefined {
  return BY_CNF_CODE.get(cnfCode);
}

export function canonicalNutrientForCnf(
  cnfCode: string,
  cnfUnit: string,
): CanonicalNutrient | undefined {
  const mapping = BY_CNF_CODE.get(cnfCode);
  if (mapping === undefined) {
    return undefined;
  }
  if (mapping.cnfUnit !== cnfUnit) {
    throw new NutritionIngestionError(
      `CNF nutrient ${cnfCode} has unit "${cnfUnit}", expected "${mapping.cnfUnit}".`,
    );
  }
  const canonical = canonicalNutrientByCode(mapping.canonicalCode);
  if (canonical === undefined) {
    throw new NutritionIngestionError(
      `CNF nutrient ${cnfCode} maps to unknown canonical nutrient ${mapping.canonicalCode}.`,
    );
  }
  return canonical;
}

export function unmappedCnfNutrientCode(cnfCode: string): string {
  return `CNF-${cnfCode}`;
}

export function normalizeCnfNutrientUnit(unit: string): string {
  switch (unit.trim()) {
    case 'Gram':
      return 'g';
    case 'Milligram':
      return 'mg';
    case 'Microgram':
      return 'mcg';
    case 'kilocalorie':
      return 'kcal';
    case 'kilojoule':
      return 'kJ';
    case 'International Unit':
      return 'IU';
    default:
      return unit.trim();
  }
}

function map(
  cnfCode: string,
  canonicalCode: string,
  cnfUnit: string,
): CnfNutrientMapping {
  return { cnfCode, canonicalCode, cnfUnit };
}
