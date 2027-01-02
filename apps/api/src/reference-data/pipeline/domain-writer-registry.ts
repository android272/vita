import { ReferenceImportError } from './reference-import.error.js';
import type { DomainTranslationWriter } from './domain-translation-writer.js';

/** One writer per domain. */
export class DomainWriterRegistry {
  private readonly writers = new Map<string, DomainTranslationWriter>();

  register(writer: DomainTranslationWriter): void {
    if (this.writers.has(writer.domain)) {
      throw new ReferenceImportError(
        `Domain writer ${writer.domain} is already registered.`,
      );
    }
    this.writers.set(writer.domain, writer);
  }

  get(domain: string): DomainTranslationWriter {
    const writer = this.writers.get(domain);
    if (writer === undefined) {
      throw new ReferenceImportError(
        `Reference import domain ${domain} has no writer.`,
      );
    }
    return writer;
  }

  has(domain: string): boolean {
    return this.writers.has(domain);
  }

  domains(): string[] {
    return [...this.writers.keys()];
  }
}
