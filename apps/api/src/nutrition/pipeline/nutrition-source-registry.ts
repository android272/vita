import {
  isNutritionImportSource,
  type NutritionImportSource,
} from '@vita/types';
import { NutritionIngestionError } from '../nutrition-ingestion.error.js';
import type { NutritionSourceAdapter } from './nutrition-source-adapter.js';

/** Adapters keyed by `NutritionImportSource`. */
export class NutritionSourceRegistry {
  private readonly adapters = new Map<
    NutritionImportSource,
    NutritionSourceAdapter
  >();

  register(adapter: NutritionSourceAdapter): void {
    if (this.adapters.has(adapter.importSource)) {
      throw new NutritionIngestionError(
        `Nutrition source ${adapter.importSource} is already registered.`,
      );
    }
    this.adapters.set(adapter.importSource, adapter);
  }

  get(source: string): NutritionSourceAdapter {
    if (!isNutritionImportSource(source)) {
      throw new NutritionIngestionError(
        `Nutrition import source ${source} is not supported.`,
      );
    }
    const adapter = this.adapters.get(source);
    if (adapter === undefined) {
      throw new NutritionIngestionError(
        `Nutrition import source ${source} has no adapter.`,
      );
    }
    return adapter;
  }

  has(source: string): boolean {
    return isNutritionImportSource(source) && this.adapters.has(source);
  }

  sources(): NutritionImportSource[] {
    return [...this.adapters.keys()];
  }
}
