import { ReferenceImportError } from './reference-import.error.js';
import type { ReferenceSourceAdapter } from './reference-source-adapter.js';

/** Adapters keyed by data-source string code. */
export class ReferenceSourceRegistry {
  private readonly adapters = new Map<string, ReferenceSourceAdapter>();

  register(adapter: ReferenceSourceAdapter): void {
    if (this.adapters.has(adapter.sourceCode)) {
      throw new ReferenceImportError(
        `Reference source ${adapter.sourceCode} is already registered.`,
      );
    }
    this.adapters.set(adapter.sourceCode, adapter);
  }

  get(source: string): ReferenceSourceAdapter {
    const adapter = this.adapters.get(source);
    if (adapter === undefined) {
      throw new ReferenceImportError(
        `Reference import source ${source} has no adapter.`,
      );
    }
    return adapter;
  }

  has(source: string): boolean {
    return this.adapters.has(source);
  }

  sources(): string[] {
    return [...this.adapters.keys()];
  }

  adaptersForDomain(domain: string): ReferenceSourceAdapter[] {
    return [...this.adapters.values()].filter(
      (adapter) => adapter.domain === domain,
    );
  }
}
