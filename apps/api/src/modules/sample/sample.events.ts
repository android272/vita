import type {
  EventPublishRegistration,
  EventSubscribeRegistration,
} from '../../events/event-types.js';
import { sampleManifest } from './sample-manifest.js';
import { currentSampleDirectory, rememberSampleNote } from './sample-note.js';

/** Publishers declared on the sample manifest. */
export function sampleEventPublishers(): readonly EventPublishRegistration[] {
  return sampleManifest().events.publishes.map((contract) => ({
    moduleId: 'sample',
    contract,
  }));
}

/**
 * Subscriber for `sample.note.saved`.
 * It reloads the note through the sample directory and does not grant access.
 */
export function sampleEventSubscribers(): readonly EventSubscribeRegistration[] {
  return sampleManifest().events.subscribes.map((contract) => ({
    moduleId: 'sample',
    contract,
    operation: 'sample.note.saved',
    delivery: 'inline',
    permission: 'sample:read',
    handle: async (context) => {
      const noteId = context.payload.noteId;
      if (typeof noteId !== 'string') {
        throw new Error('sample.note.saved is missing noteId.');
      }
      await rememberSampleNote(
        currentSampleDirectory(),
        context.householdId,
        noteId,
      );
    },
  }));
}
