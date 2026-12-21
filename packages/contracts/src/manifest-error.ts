/** Thrown when a module.json value cannot be used. Startup must stop. */
export class ModuleManifestParseError extends Error {
  readonly source: string;
  readonly detail: string;

  constructor(source: string, detail: string) {
    super(`Invalid module manifest ${source}: ${detail}`);
    this.name = 'ModuleManifestParseError';
    this.source = source;
    this.detail = detail;
  }
}
