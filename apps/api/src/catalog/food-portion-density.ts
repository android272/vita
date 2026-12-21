import { convert, density, quantity, type Density } from '@vita/units';
import type { VolumeUnitId } from '@vita/units';

/** Mass and volume already validated as positive decimals. */
export interface PortionVolume {
  gramWeight: string;
  volumeAmount: string;
  volumeUnit: VolumeUnitId;
}

/**
 * Density for this portion. Vita does not assume a density of its own.
 * Callers pass this to `@vita/units` `convert` when turning volume into mass.
 */
export function portionDensity(portion: PortionVolume): Density {
  return density(
    quantity(Number(portion.gramWeight), 'g'),
    quantity(Number(portion.volumeAmount), portion.volumeUnit),
  );
}

/** Grams for `amount` of `unit`, using the portion as the density. */
export function portionMassGrams(
  portion: PortionVolume,
  amount: number,
  unit: VolumeUnitId,
): number {
  return convert(quantity(amount, unit), 'g', {
    density: portionDensity(portion),
  }).amount;
}
