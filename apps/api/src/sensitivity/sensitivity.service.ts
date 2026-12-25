import { Injectable } from '@nestjs/common';
import type { RecordSensitivity } from '@vita/contracts';
import { ModuleRegistryService } from '../registry/module-registry.service.js';
import {
  parseRecordSensitivity,
  sensitivityForChange,
  sensitivityForCreate,
  type ModuleSensitivity,
} from './sensitivity-rule.js';

/**
 * Module-declared default and mandatory sensitivity.
 * AuthorizationModule does not import this service, so job workers stay
 * independent of session secrets.
 */
@Injectable()
export class SensitivityService {
  constructor(private readonly registry: ModuleRegistryService) {}

  moduleSensitivity(moduleId: string): ModuleSensitivity {
    const manifest = this.registry.manifestOf(moduleId);
    return {
      defaultSensitivity: manifest.defaultSensitivity,
      mandatorySensitivity: manifest.mandatorySensitivity,
    };
  }

  forCreate(
    moduleId: string,
    requested?: RecordSensitivity,
  ): RecordSensitivity {
    return sensitivityForCreate(this.moduleSensitivity(moduleId), requested);
  }

  forChange(
    moduleId: string,
    current: RecordSensitivity,
    next: unknown,
  ): RecordSensitivity {
    return sensitivityForChange(
      this.moduleSensitivity(moduleId),
      current,
      parseRecordSensitivity(next),
    );
  }
}
