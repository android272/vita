const CONNECTION_URL = /(postgres(?:ql)?|redis):\/\/\S+/gi;

export class InvalidModuleManifestError extends Error {
  readonly source: string;

  constructor(source: string, detail: string) {
    super(`Invalid module manifest ${source}: ${detail}`);
    this.name = 'InvalidModuleManifestError';
    this.source = source;
  }
}

export class InvalidModuleIdError extends Error {
  readonly moduleId: string;

  constructor(moduleId: string) {
    super(`Module id "${moduleId}" must be lowercase kebab-case.`);
    this.name = 'InvalidModuleIdError';
    this.moduleId = moduleId;
  }
}

export class InvalidModuleUpdateError extends Error {
  constructor(detail: string) {
    super(detail);
    this.name = 'InvalidModuleUpdateError';
  }
}

export class ModuleNotRegisteredError extends Error {
  readonly moduleId: string;

  constructor(moduleId: string) {
    super(`Module ${moduleId} is not registered.`);
    this.name = 'ModuleNotRegisteredError';
    this.moduleId = moduleId;
  }
}

export class ModuleDisabledError extends Error {
  readonly moduleId: string;

  constructor(moduleId: string) {
    super(`Module ${moduleId} is disabled.`);
    this.name = 'ModuleDisabledError';
    this.moduleId = moduleId;
  }
}

export class InstanceModuleAlreadyExistsError extends Error {
  readonly moduleId: string;

  constructor(moduleId: string) {
    super(`Instance module ${moduleId} already exists.`);
    this.name = 'InstanceModuleAlreadyExistsError';
    this.moduleId = moduleId;
  }
}

export class InstanceModuleNotFoundError extends Error {
  readonly moduleId: string;

  constructor(moduleId: string) {
    super(`Enabled state for module ${moduleId} is not in the database.`);
    this.name = 'InstanceModuleNotFoundError';
    this.moduleId = moduleId;
  }
}

export class ModuleRegistryUnavailableError extends Error {
  constructor(cause: unknown) {
    super(
      `Module registry could not read enabled state: ${describeCause(cause)}`,
    );
    this.name = 'ModuleRegistryUnavailableError';
  }
}

function describeCause(cause: unknown): string {
  const message = cause instanceof Error ? cause.message.trim() : '';
  const redacted = message
    .replace(CONNECTION_URL, (_match, scheme: string) => {
      return `${scheme.toLowerCase()}://***`;
    })
    .trim();
  return redacted === '' ? 'Unknown database error' : redacted;
}
