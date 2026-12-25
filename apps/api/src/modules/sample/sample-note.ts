import type { JsonObject } from '@vita/contracts';
import type { AuthorizationPrincipal } from '../../authorization/authorization.service.js';
import type {
  CommandContextDecision,
  CommandHandlerContext,
  CommandShellContext,
} from '../../commands/command-types.js';
import type { WidgetProviderResult } from '../../widgets/widget-types.js';
import type { SearchCandidate } from '../../search/search-types.js';
import {
  sampleDirectory,
  type SampleNote,
  type SampleNoteDirectory,
} from './sample-directory.js';

export const PANTRY_GAP =
  'Pantry is turned off, so this widget leaves out pantry counts.';

const OTHER_MODULE =
  'Open Sample to use this command. It does not change another module.';

export function sampleCommandContext(
  shell: CommandShellContext,
): CommandContextDecision {
  if (
    shell.moduleId !== null &&
    shell.moduleId !== 'sample' &&
    shell.scope !== 'global'
  ) {
    return { policy: 'unavailable', explanation: OTHER_MODULE };
  }
  return { policy: 'resolve' };
}

export async function openSampleNote(
  directory: SampleNoteDirectory,
  context: CommandHandlerContext,
): Promise<JsonObject> {
  const note = await requireNote(directory, context);
  if (note === null) {
    return { found: false, noteId: noteIdOf(context) };
  }
  return { found: true, noteId: note.id, title: note.title };
}

export async function removeSampleNote(
  directory: SampleNoteDirectory,
  context: CommandHandlerContext,
): Promise<JsonObject> {
  const noteId = noteIdOf(context);
  const householdId = requireHousehold(context.principal);
  const actorUserId = context.principal.userId;
  if (actorUserId === null || actorUserId.trim() === '') {
    throw new Error('Sample note removal requires a signed-in user.');
  }
  const removed = await directory.remove(householdId, noteId, actorUserId);
  return { removed, noteId };
}

export async function sampleWidgetRows(
  directory: SampleNoteDirectory,
  principal: AuthorizationPrincipal,
  config: JsonObject,
): Promise<WidgetProviderResult> {
  if (
    principal.activeHouseholdId === null ||
    principal.activeHouseholdId.trim() === ''
  ) {
    return { state: 'empty' };
  }
  const notes = await directory.list(principal.activeHouseholdId);
  const rows = notes.map((note) => ({
    id: note.id,
    title: note.title,
    householdId: note.householdId,
    resource: { type: 'sample-note', id: note.id },
    ownership: {
      scope: 'HOUSEHOLD' as const,
      householdId: note.householdId,
      visibility: note.visibility ?? 'HOUSEHOLD',
      ...(note.privacyControllerUserId === undefined ||
      note.privacyControllerUserId === null
        ? {}
        : { privacyControllerUserId: note.privacyControllerUserId }),
      sensitivity: note.sensitivity,
    },
    sensitivity: note.sensitivity,
  }));
  const gap =
    config.showPantry === true &&
    (await directory.moduleEnabled('pantry')) === false
      ? PANTRY_GAP
      : undefined;
  if (rows.length === 0) {
    return gap === undefined
      ? { state: 'empty' }
      : { state: 'empty', message: gap };
  }
  return gap === undefined
    ? { state: 'ready', rows }
    : { state: 'ready', rows, message: gap };
}

export async function searchSampleNotes(
  directory: SampleNoteDirectory,
  principal: AuthorizationPrincipal,
): Promise<readonly SearchCandidate[]> {
  if (
    principal.activeHouseholdId === null ||
    principal.activeHouseholdId.trim() === ''
  ) {
    return [];
  }
  const notes = await directory.list(principal.activeHouseholdId);
  return notes.map((note) => ({
    id: note.id,
    title: note.title,
    householdId: note.householdId,
    resource: { type: 'sample-note', id: note.id },
    ownership: {
      scope: 'HOUSEHOLD',
      householdId: note.householdId,
      visibility: note.visibility ?? 'HOUSEHOLD',
      ...(note.privacyControllerUserId === undefined ||
      note.privacyControllerUserId === null
        ? {}
        : { privacyControllerUserId: note.privacyControllerUserId }),
      sensitivity: note.sensitivity,
    },
    sensitivity: note.sensitivity,
    fields: { title: note.title },
  }));
}

export async function rememberSampleNote(
  directory: SampleNoteDirectory,
  householdId: string | null,
  noteId: string,
): Promise<void> {
  if (householdId === null || householdId.trim() === '') {
    return;
  }
  await directory.find(householdId, noteId);
}

function noteIdOf(context: CommandHandlerContext): string {
  const noteId = context.input.noteId;
  if (typeof noteId !== 'string' || noteId.trim() === '') {
    throw new Error(`Command ${context.command.id} is missing noteId.`);
  }
  return noteId;
}

function requireHousehold(principal: AuthorizationPrincipal): string {
  if (
    principal.activeHouseholdId === null ||
    principal.activeHouseholdId.trim() === ''
  ) {
    throw new Error('Sample notes require an active household.');
  }
  return principal.activeHouseholdId;
}

async function requireNote(
  directory: SampleNoteDirectory,
  context: CommandHandlerContext,
): Promise<SampleNote | null> {
  return directory.find(requireHousehold(context.principal), noteIdOf(context));
}

export function currentSampleDirectory(): SampleNoteDirectory {
  return sampleDirectory();
}
