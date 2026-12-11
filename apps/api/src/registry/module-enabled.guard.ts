import { CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { rethrowAsHttp } from './http-errors.js';
import { ModuleRegistryService } from './module-registry.service.js';
import { REQUIRE_MODULE } from './require-module.js';

@Injectable()
export class ModuleEnabledGuard implements CanActivate {
  constructor(
    private readonly registry: ModuleRegistryService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const moduleId = this.reflector.getAllAndOverride<string | undefined>(
      REQUIRE_MODULE,
      [context.getHandler(), context.getClass()],
    );
    if (moduleId === undefined) {
      return true;
    }

    try {
      await this.registry.requireEnabled(moduleId);
    } catch (error: unknown) {
      rethrowAsHttp(error);
    }
    return true;
  }
}
