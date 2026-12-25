import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import { requireAuthenticatedUser } from '../../auth/auth-user.js';
import { AuthorizationService } from '../../authorization/authorization.service.js';
import { RequireModule } from '../../registry/require-module.js';
import {
  noteNotFound,
  parseCreateSampleNote,
  parseNoteId,
  rethrowSample,
} from './sample-http.js';
import type { SampleNote } from './sample-directory.js';
import { SampleNotesService } from './sample-notes.service.js';

export interface SampleNoteBody {
  id: string;
  title: string;
  fileAssetId: string | null;
}

/**
 * Household notes for the reference module.
 * Enablement is `@RequireModule`. Permission is `AuthorizationService`.
 * The household id comes from the session.
 */
@Controller('sample/notes')
@RequireModule('sample')
export class SampleNotesController {
  constructor(
    private readonly notes: SampleNotesService,
    private readonly authorization: AuthorizationService,
  ) {}

  @Get()
  async list(
    @Req() request: { user?: unknown },
  ): Promise<{ notes: SampleNoteBody[] }> {
    try {
      const householdId = await this.allow(request, 'sample:read');
      const user = requireAuthenticatedUser(request);
      const notes = await this.notes.list(householdId, user.id);
      return { notes: notes.map(toBody) };
    } catch (error: unknown) {
      rethrowSample(error);
    }
  }

  @Post()
  async create(
    @Req() request: { user?: unknown },
    @Body() body: unknown,
  ): Promise<SampleNoteBody> {
    try {
      const parsed = parseCreateSampleNote(body);
      const householdId = await this.allow(
        request,
        'sample:write',
        parsed.clientHouseholdId,
      );
      const user = requireAuthenticatedUser(request);
      const note = await this.notes.create({
        householdId,
        title: parsed.title,
        fileAssetId: parsed.fileAssetId,
        createdById: user.id,
      });
      return toBody(note);
    } catch (error: unknown) {
      rethrowSample(error);
    }
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
  ): Promise<void> {
    try {
      const noteId = parseNoteId(id);
      const householdId = await this.allow(request, 'sample:write');
      const user = requireAuthenticatedUser(request);
      const removed = await this.notes.remove(householdId, noteId, user.id);
      if (!removed) {
        noteNotFound();
      }
    } catch (error: unknown) {
      rethrowSample(error);
    }
  }

  private async allow(
    request: { user?: unknown },
    permission: 'sample:read' | 'sample:write',
    clientHouseholdId?: string,
  ): Promise<string> {
    await this.authorization.authorizeHandler(request, {
      moduleId: 'sample',
      permission,
      ...(clientHouseholdId === undefined ? {} : { clientHouseholdId }),
    });
    const user = requireAuthenticatedUser(request);
    const householdId = user.activeHousehold?.id;
    if (householdId === undefined || householdId.trim() === '') {
      throw new Error('Sample notes require an active household.');
    }
    return householdId;
  }
}

function toBody(note: SampleNote): SampleNoteBody {
  return {
    id: note.id,
    title: note.title,
    fileAssetId: note.fileAssetId,
  };
}
