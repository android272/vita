import { Injectable } from '@nestjs/common';
import type { FileAsset } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { whereNotDeleted } from '../repository/where-active.js';
import { FILE_NOT_FOUND_MESSAGE } from '../authorization/file-access.js';
import type { ImageMimeType } from './file-asset-limits.js';

export class FileAssetNotFoundError extends Error {
  constructor() {
    super(FILE_NOT_FOUND_MESSAGE);
    this.name = 'FileAssetNotFoundError';
  }
}

export class FileAssetStateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FileAssetStateError';
  }
}

export interface FileOwnerBinding {
  ownerModuleId: string;
  ownerResourceType: string;
  ownerResourceId: string;
  sensitivity: 'STANDARD' | 'SENSITIVE';
}

export interface NewFileAsset {
  id: string;
  householdId: string;
  userId: string | null;
  storageKey: string;
  createdById: string;
  owner?: FileOwnerBinding;
}

export interface CompletedFileAsset {
  mimeType: ImageMimeType;
  byteSize: number;
  checksum: string;
  thumbnailKey: string;
}

@Injectable()
export class FileAssetRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: NewFileAsset): Promise<FileAsset> {
    return this.prisma.fileAsset.create({
      data: {
        id: input.id,
        householdId: input.householdId,
        userId: input.userId,
        storageKey: input.storageKey,
        createdById: input.createdById,
        updatedById: input.createdById,
        status: 'PENDING',
        sensitivity: input.owner?.sensitivity ?? 'STANDARD',
        ownerModuleId: input.owner?.ownerModuleId ?? null,
        ownerResourceType: input.owner?.ownerResourceType ?? null,
        ownerResourceId: input.owner?.ownerResourceId ?? null,
      },
    });
  }

  /** Active row, including one owned by another household. Scope is checked by the caller. */
  async findActive(id: string): Promise<FileAsset | null> {
    return this.prisma.fileAsset.findFirst({
      where: whereNotDeleted({ id }),
    });
  }

  async complete(
    id: string,
    input: CompletedFileAsset,
    updatedById: string,
  ): Promise<FileAsset> {
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.fileAsset.updateMany({
        where: {
          ...whereNotDeleted({ id }),
          status: 'PENDING',
        },
        data: {
          mimeType: input.mimeType,
          byteSize: input.byteSize,
          checksum: input.checksum,
          thumbnailKey: input.thumbnailKey,
          status: 'READY',
          updatedById,
        },
      });
      if (updated.count === 1) {
        const row = await tx.fileAsset.findFirst({
          where: whereNotDeleted({ id }),
        });
        if (row === null) {
          throw new FileAssetNotFoundError();
        }
        return row;
      }
      const current = await tx.fileAsset.findUnique({ where: { id } });
      if (current === null || current.deletedAt !== null) {
        throw new FileAssetNotFoundError();
      }
      throw new FileAssetStateError('This upload is already complete.');
    });
  }

  async softDelete(id: string, updatedById: string): Promise<FileAsset> {
    const updated = await this.prisma.fileAsset.updateMany({
      where: whereNotDeleted({ id }),
      data: { deletedAt: new Date(), updatedById },
    });
    if (updated.count !== 1) {
      throw new FileAssetNotFoundError();
    }
    const row = await this.prisma.fileAsset.findUnique({ where: { id } });
    if (row === null) {
      throw new FileAssetNotFoundError();
    }
    return row;
  }

  async isHouseholdMember(
    userId: string,
    householdId: string,
  ): Promise<boolean> {
    const membership = await this.prisma.householdMember.findUnique({
      where: {
        userId_householdId: { userId, householdId },
      },
    });
    return membership !== null;
  }

  async setPersonalOwner(
    id: string,
    ownerUserId: string,
    updatedById: string,
  ): Promise<FileAsset> {
    const updated = await this.prisma.fileAsset.updateMany({
      where: whereNotDeleted({ id }),
      data: { userId: ownerUserId, updatedById },
    });
    if (updated.count !== 1) {
      throw new FileAssetNotFoundError();
    }
    const row = await this.prisma.fileAsset.findUnique({ where: { id } });
    if (row === null) {
      throw new FileAssetNotFoundError();
    }
    return row;
  }

  async bindOwner(
    id: string,
    owner: FileOwnerBinding,
    updatedById: string,
  ): Promise<FileAsset> {
    const updated = await this.prisma.fileAsset.updateMany({
      where: whereNotDeleted({ id }),
      data: {
        ownerModuleId: owner.ownerModuleId,
        ownerResourceType: owner.ownerResourceType,
        ownerResourceId: owner.ownerResourceId,
        sensitivity: owner.sensitivity,
        updatedById,
      },
    });
    if (updated.count !== 1) {
      throw new FileAssetNotFoundError();
    }
    const row = await this.prisma.fileAsset.findUnique({ where: { id } });
    if (row === null) {
      throw new FileAssetNotFoundError();
    }
    return row;
  }

  /** Marks a still-pending upload deleted. A completed row is left as it is. */
  async discardPending(id: string, updatedById: string): Promise<void> {
    await this.prisma.fileAsset.updateMany({
      where: {
        ...whereNotDeleted({ id }),
        status: 'PENDING',
      },
      data: { deletedAt: new Date(), updatedById },
    });
  }
}
