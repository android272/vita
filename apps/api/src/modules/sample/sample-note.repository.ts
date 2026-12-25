import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { whereNotDeleted } from '../../repository/where-active.js';
import type { SampleNote, SampleNoteDraft } from './sample-directory.js';

const LIST_LIMIT = 50;

@Injectable()
export class SampleNoteRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(householdId: string): Promise<SampleNote[]> {
    const rows = await this.prisma.sampleNote.findMany({
      where: whereNotDeleted({ householdId: requireHousehold(householdId) }),
      orderBy: { createdAt: 'desc' },
      take: LIST_LIMIT,
    });
    return rows.map(toNote);
  }

  async find(householdId: string, id: string): Promise<SampleNote | null> {
    const row = await this.prisma.sampleNote.findFirst({
      where: whereNotDeleted({
        id,
        householdId: requireHousehold(householdId),
      }),
    });
    return row === null ? null : toNote(row);
  }

  async create(draft: SampleNoteDraft): Promise<SampleNote> {
    const title = draft.title.trim();
    if (title === '') {
      throw new Error('Sample note title is empty.');
    }
    const row = await this.prisma.sampleNote.create({
      data: {
        householdId: requireHousehold(draft.householdId),
        title,
        fileAssetId: draft.fileAssetId,
        createdById: draft.createdById,
        updatedById: draft.createdById,
        ownershipScope: 'HOUSEHOLD',
        visibility: 'HOUSEHOLD',
        privacyControllerUserId: draft.createdById,
        sensitivity: draft.sensitivity ?? 'STANDARD',
      },
    });
    return toNote(row);
  }

  async setSensitivity(
    householdId: string,
    id: string,
    sensitivity: SampleNote['sensitivity'],
    updatedById: string,
  ): Promise<SampleNote> {
    const existing = await this.find(householdId, id);
    if (existing === null) {
      throw new Error('Sample note was not found.');
    }
    const row = await this.prisma.sampleNote.update({
      where: { id: existing.id },
      data: { sensitivity, updatedById },
    });
    return toNote(row);
  }

  async remove(
    householdId: string,
    id: string,
    updatedById: string,
  ): Promise<boolean> {
    const existing = await this.find(householdId, id);
    if (existing === null) {
      return false;
    }
    await this.prisma.sampleNote.update({
      where: { id: existing.id },
      data: { deletedAt: new Date(), updatedById },
    });
    return true;
  }
}

function requireHousehold(householdId: string): string {
  const trimmed = householdId.trim();
  if (trimmed === '') {
    throw new Error('Sample note household id is empty.');
  }
  return trimmed;
}

function toNote(row: {
  id: string;
  householdId: string;
  title: string;
  fileAssetId: string | null;
  createdById: string | null;
  visibility: 'HOUSEHOLD' | 'PRIVATE' | 'SELECTED_USERS';
  privacyControllerUserId: string | null;
  sensitivity: 'STANDARD' | 'SENSITIVE';
}): SampleNote {
  return {
    id: row.id,
    householdId: row.householdId,
    title: row.title,
    fileAssetId: row.fileAssetId,
    createdById: row.createdById,
    visibility: row.visibility,
    privacyControllerUserId: row.privacyControllerUserId,
    sensitivity: row.sensitivity,
  };
}
