import { SetMetadata, type CustomDecorator } from '@nestjs/common';
import { MODULE_ID } from './module-manifest.js';

export const REQUIRE_MODULE = 'vita:require-module';

export function RequireModule(moduleId: string): CustomDecorator {
  if (!MODULE_ID.test(moduleId)) {
    throw new Error(
      `RequireModule id "${moduleId}" must be lowercase kebab-case.`,
    );
  }
  return SetMetadata(REQUIRE_MODULE, moduleId);
}
