import { BadRequestException, NotFoundException } from '@nestjs/common';
import { readClientHouseholdId } from '../../authorization/client-household.js';
import {
  isRecord,
  rethrowPlatform,
  unknownKeys,
} from '../../platform/platform-http.js';
import { SampleNoteError } from './sample-note.error.js';

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const CREATE_KEYS = ['title', 'fileAssetId', 'householdId'] as const;

export interface CreateSampleNoteInput {
  title: string;
  fileAssetId: string | null;
  clientHouseholdId?: string;
}

export function parseCreateSampleNote(body: unknown): CreateSampleNoteInput {
  if (!isRecord(body)) {
    throw new SampleNoteError('Note body must be a JSON object.');
  }
  const extras = unknownKeys(body, CREATE_KEYS);
  if (extras.length > 0) {
    throw new SampleNoteError(
      `Note body includes fields outside the request: ${extras.join(', ')}.`,
    );
  }
  if (typeof body.title !== 'string') {
    throw new SampleNoteError('Note title is required.');
  }
  const title = body.title.trim();
  if (title === '') {
    throw new SampleNoteError('Note title is required.');
  }
  if (title.length > 200) {
    throw new SampleNoteError('Note title must be 200 characters or fewer.');
  }
  let fileAssetId: string | null = null;
  if (Object.hasOwn(body, 'fileAssetId') && body.fileAssetId !== null) {
    if (typeof body.fileAssetId !== 'string' || !UUID.test(body.fileAssetId)) {
      throw new SampleNoteError('File asset id must be a UUID.');
    }
    fileAssetId = body.fileAssetId;
  }
  const claim = readClientHouseholdId(body);
  return {
    title,
    fileAssetId,
    ...(claim.supplied ? { clientHouseholdId: claim.householdId } : {}),
  };
}

export function parseNoteId(id: string): string {
  if (!UUID.test(id)) {
    throw new SampleNoteError('Note id must be a UUID.');
  }
  return id;
}

export function rethrowSample(error: unknown): never {
  if (error instanceof SampleNoteError) {
    throw new BadRequestException(error.message);
  }
  rethrowPlatform(error);
}

export function noteNotFound(): never {
  throw new NotFoundException('Note was not found.');
}
