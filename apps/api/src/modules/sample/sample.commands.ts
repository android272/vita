import type { CommandRegistration } from '../../commands/command-types.js';
import { sampleManifest } from './sample-manifest.js';
import {
  currentSampleDirectory,
  openSampleNote,
  removeSampleNote,
  sampleCommandContext,
} from './sample-note.js';

const OPEN = 'sample.open-note';
const REMOVE = 'sample.remove-note';

/**
 * Command handlers for the sample manifest.
 * The catalog lists this array. It does not branch on the module id.
 */
export function sampleCommands(): readonly CommandRegistration[] {
  const manifest = sampleManifest();
  return manifest.commands.map((contract) => {
    if (contract.id === OPEN) {
      return {
        moduleId: 'sample',
        contract,
        resolveContext: sampleCommandContext,
        handle: (context) => openSampleNote(currentSampleDirectory(), context),
      };
    }
    if (contract.id === REMOVE) {
      return {
        moduleId: 'sample',
        contract,
        resolveContext: sampleCommandContext,
        handle: (context) =>
          removeSampleNote(currentSampleDirectory(), context),
      };
    }
    throw new Error(`Sample command ${contract.id} has no handler.`);
  });
}
