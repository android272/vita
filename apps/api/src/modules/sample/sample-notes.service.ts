import { Injectable, Optional, type OnModuleInit } from '@nestjs/common';
import { AuditService } from '../../audit/audit.service.js';
import { recordChange } from '../../audit/record-change.js';
import { AuthorizationDeniedError } from '../../authorization/authorization-decision.js';
import { AuthorizationService } from '../../authorization/authorization.service.js';
import { filterHouseholdRecords } from '../../authorization/kitchen-record-access.js';
import { SensitivityService } from '../../sensitivity/sensitivity.service.js';
import { EventBus } from '../../events/event-bus.service.js';
import {
  FileAssetNotFoundError,
  FileAssetStateError,
} from '../../files/file-asset.repository.js';
import { FileAssetService } from '../../files/file-asset.service.js';
import { ModuleRegistryService } from '../../registry/module-registry.service.js';
import { ModuleNotRegisteredError } from '../../registry/module-errors.js';
import {
  useSampleDirectory,
  type SampleNote,
  type SampleNoteDraft,
} from './sample-directory.js';
import { sampleManifest } from './sample-manifest.js';
import { SampleNoteError } from './sample-note.error.js';
import { SampleNoteRepository } from './sample-note.repository.js';

@Injectable()
export class SampleNotesService implements OnModuleInit {
  constructor(
    private readonly notes: SampleNoteRepository,
    private readonly files: FileAssetService,
    private readonly events: EventBus,
    private readonly registry: ModuleRegistryService,
    @Optional() private readonly audit?: AuditService,
    @Optional() private readonly authorization?: AuthorizationService,
    @Optional() private readonly sensitivity?: SensitivityService,
  ) {}

  onModuleInit(): void {
    useSampleDirectory({
      list: (householdId) => this.notes.list(householdId),
      find: (householdId, id) => this.notes.find(householdId, id),
      create: (draft) => this.create(draft),
      remove: (householdId, id, updatedById) =>
        this.notes.remove(householdId, id, updatedById),
      moduleEnabled: (moduleId) => this.moduleEnabled(moduleId),
    });
  }

  async list(
    householdId: string,
    actorUserId?: string,
  ): Promise<readonly SampleNote[]> {
    const notes = await this.notes.list(householdId);
    if (this.authorization === undefined || actorUserId === undefined) {
      return notes;
    }
    return filterHouseholdRecords(this.authorization, {
      userId: actorUserId,
      householdId,
      moduleId: 'sample',
      permission: 'sample:read',
      resourceType: 'sample-note',
      records: notes.map((note) => ({
        ...note,
        createdById: note.createdById ?? null,
      })),
    });
  }

  find(householdId: string, id: string): Promise<SampleNote | null> {
    return this.notes.find(householdId, id);
  }

  async findVisible(
    householdId: string,
    id: string,
    actorUserId?: string,
  ): Promise<SampleNote | null> {
    const note = await this.notes.find(householdId, id);
    if (note === null) {
      return null;
    }
    if (this.authorization === undefined || actorUserId === undefined) {
      return note;
    }
    const visible = await filterHouseholdRecords(this.authorization, {
      userId: actorUserId,
      householdId,
      moduleId: 'sample',
      permission: 'sample:read',
      resourceType: 'sample-note',
      records: [{ ...note, createdById: note.createdById ?? null }],
    });
    return visible[0] ?? null;
  }

  async changeSensitivity(
    householdId: string,
    id: string,
    actorUserId: string,
    next: unknown,
  ): Promise<SampleNote> {
    const note = await this.findVisible(householdId, id, actorUserId);
    if (note === null) {
      throw new SampleNoteError('Note was not found.');
    }
    const sensitivity =
      this.sensitivity === undefined
        ? note.sensitivity
        : this.sensitivity.forChange('sample', note.sensitivity, next);
    return this.notes.setSensitivity(householdId, id, sensitivity, actorUserId);
  }

  async create(draft: SampleNoteDraft): Promise<SampleNote> {
    const title = draft.title.trim();
    if (title === '') {
      throw new SampleNoteError('Note title is required.');
    }
    if (title.length > 200) {
      throw new SampleNoteError('Note title must be 200 characters or fewer.');
    }
    if (draft.fileAssetId !== null) {
      await this.requireReadyFile(draft);
    }
    const note = await this.notes.create({ ...draft, title });
    await recordChange(this.audit, {
      actorUserId: draft.createdById,
      action: 'CREATED',
      resourceType: 'sample-note',
      resourceId: note.id,
      moduleId: 'sample',
      householdId: note.householdId,
    });
    const event = sampleManifest().events.publishes[0];
    if (event === undefined) {
      throw new Error('Sample note.saved is not declared.');
    }
    await this.events.publish({
      moduleId: 'sample',
      name: event.name,
      version: event.version,
      payload: {
        eventId: crypto.randomUUID(),
        householdId: note.householdId,
        noteId: note.id,
      },
      principal: {
        kind: 'user',
        userId: draft.createdById,
        householdId: note.householdId,
      },
    });
    return note;
  }

  async remove(
    householdId: string,
    id: string,
    updatedById: string,
  ): Promise<boolean> {
    const removed = await this.notes.remove(householdId, id, updatedById);
    if (removed) {
      await recordChange(this.audit, {
        actorUserId: updatedById,
        action: 'DELETED',
        resourceType: 'sample-note',
        resourceId: id,
        moduleId: 'sample',
        householdId,
      });
    }
    return removed;
  }

  private async moduleEnabled(moduleId: string): Promise<boolean> {
    try {
      const summary = await this.registry.get(moduleId);
      return summary.enabled;
    } catch (error: unknown) {
      if (error instanceof ModuleNotRegisteredError) {
        return false;
      }
      throw error;
    }
  }

  private async requireReadyFile(draft: SampleNoteDraft): Promise<void> {
    if (draft.fileAssetId === null) {
      return;
    }
    try {
      const asset = await this.files.get(
        { userId: draft.createdById, householdId: draft.householdId },
        draft.fileAssetId,
      );
      if (asset.status !== 'READY') {
        throw new SampleNoteError('That file is not ready.');
      }
    } catch (error: unknown) {
      if (error instanceof SampleNoteError) {
        throw error;
      }
      if (
        error instanceof FileAssetNotFoundError ||
        error instanceof FileAssetStateError ||
        error instanceof AuthorizationDeniedError
      ) {
        throw new SampleNoteError('File was not found.');
      }
      throw error;
    }
  }
}
