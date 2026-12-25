import { Inject, Injectable, Optional } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { auditRecorder, recordChange } from '../audit/record-change.js';
import { userActor } from '../audit/audit-types.js';
import type { FileAssetRecord } from '@vita/types';
import { isFileAssetStatus } from '@vita/types';
import {
  AuthorizationDeniedError,
  denyAuthorization,
} from '../authorization/authorization-decision.js';
import {
  AuthorizationService,
  type AuthorizationPrincipal,
} from '../authorization/authorization.service.js';
import {
  FILE_NOT_FOUND_MESSAGE,
  FILE_READ_PERMISSION,
  FILE_WRITE_PERMISSION,
  fileCompleteOutsideScope,
  sameScopeId,
  type CoreFilePermission,
  type FileAssetScope,
} from '../authorization/file-access.js';
import type { FileAsset } from '../generated/prisma/client.js';
import { extensionForMime } from './file-asset-limits.js';
import {
  FileAssetNotFoundError,
  FileAssetRepository,
  FileAssetStateError,
  type FileOwnerBinding,
} from './file-asset.repository.js';
import { PrivacyControllerService } from '../authorization/privacy-controller.service.js';
import { isSensitive } from '../sensitivity/sensitivity-rule.js';
import {
  FILE_STORAGE,
  fileStorageKey,
  type FileStorageBackend,
} from './file-storage.js';
import { inspectImage, renderThumbnail, sha256Hex } from './image-bytes.js';

export interface FileActor {
  userId: string;
  /** Active household on the server session. Null when the session has none. */
  householdId: string | null;
}

export interface UploadOptions {
  personal: boolean;
  /**
   * Personal owner. Defaults to the uploading actor. Food Log sets this to
   * the entry's user so a household editor can attach a photo the subject owns.
   */
  ownerUserId?: string;
  owner?: FileOwnerBinding;
  /** Set only when the client sent a household id. */
  clientHouseholdId?: string;
  /** Content-Type the client declared. Null when the client did not send one. */
  declaredMime: string | null;
}

export interface OpenedFile {
  bytes: Buffer;
  mimeType: string;
  filename: string;
}

export type FileVariant = 'original' | 'thumbnail';

/**
 * Core photo storage.
 * Create and complete are separate so a direct upload and a two-step upload
 * share one path. Download and delete call AuthorizationService, then the
 * asset scope: another household is denied, and a personal file is denied
 * for every other user.
 */
@Injectable()
export class FileAssetService {
  constructor(
    private readonly assets: FileAssetRepository,
    private readonly authorization: AuthorizationService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorageBackend,
    @Optional() private readonly audit?: AuditService,
    @Optional() private readonly privacy?: PrivacyControllerService,
  ) {}

  async createUpload(
    actor: FileActor,
    options: Pick<
      UploadOptions,
      'personal' | 'clientHouseholdId' | 'ownerUserId' | 'owner'
    >,
  ): Promise<FileAssetRecord> {
    const owner = await this.authorize(
      actor,
      FILE_WRITE_PERMISSION,
      undefined,
      options.clientHouseholdId,
    );
    const personalOwnerId = await this.personalOwnerId(owner, options);
    const id = crypto.randomUUID();
    const row = await this.assets.create({
      id,
      householdId: owner.householdId,
      userId: personalOwnerId,
      storageKey: fileStorageKey(owner.householdId, id, 'original'),
      createdById: owner.userId,
      ...(options.owner === undefined ? {} : { owner: options.owner }),
    });
    await recordChange(this.audit, {
      actorUserId: owner.userId,
      action: 'CREATED',
      resourceType: 'file',
      resourceId: row.id,
      moduleId: 'core',
      householdId: owner.householdId,
      ownerUserId: row.userId,
    });
    return toRecord(row);
  }

  async completeUpload(
    actor: FileActor,
    id: string,
    bytes: Buffer,
    options: Pick<UploadOptions, 'declaredMime' | 'clientHouseholdId'>,
  ): Promise<FileAssetRecord> {
    const row = await this.requireRow(id);
    await this.authorizeComplete(actor, row, options.clientHouseholdId);
    if (row.status !== 'PENDING') {
      throw new FileAssetStateError('This upload is already complete.');
    }
    const inspected = await inspectImage(bytes, options.declaredMime);
    const thumbnail = await renderThumbnail(bytes);
    const checksum = sha256Hex(bytes);
    const thumbnailKey = fileStorageKey(row.householdId, row.id, 'thumbnail');
    await this.storeOriginalAndThumbnail(
      row.storageKey,
      thumbnailKey,
      bytes,
      thumbnail,
    );
    try {
      const completed = await this.assets.complete(
        row.id,
        {
          mimeType: inspected.mimeType,
          byteSize: bytes.length,
          checksum,
          thumbnailKey,
        },
        actor.userId,
      );
      return toRecord(completed);
    } catch (error: unknown) {
      if (!(error instanceof FileAssetStateError)) {
        await this.removeStored(row.storageKey, thumbnailKey);
      }
      throw error;
    }
  }

  /**
   * Single-step upload. It creates a pending row and completes it.
   * A failure discards that pending row.
   */
  async upload(
    actor: FileActor,
    bytes: Buffer,
    options: UploadOptions,
  ): Promise<FileAssetRecord> {
    const created = await this.createUpload(actor, options);
    try {
      return await this.completeUpload(actor, created.id, bytes, options);
    } catch (error: unknown) {
      return await this.discardFailedUpload(created.id, actor.userId, error);
    }
  }

  async get(
    actor: FileActor,
    id: string,
    clientHouseholdId?: string,
  ): Promise<FileAssetRecord> {
    const row = await this.requireAuthorized(
      actor,
      id,
      FILE_READ_PERMISSION,
      clientHouseholdId,
    );
    await this.recordSensitiveFileRead(actor, row);
    return toRecord(row);
  }

  async open(
    actor: FileActor,
    id: string,
    variant: FileVariant,
    clientHouseholdId?: string,
  ): Promise<OpenedFile> {
    const row = await this.requireAuthorized(
      actor,
      id,
      FILE_READ_PERMISSION,
      clientHouseholdId,
    );
    if (
      row.status !== 'READY' ||
      row.mimeType === null ||
      row.checksum === null
    ) {
      throw new FileAssetStateError('This upload is not complete.');
    }
    if (variant === 'thumbnail') {
      if (row.thumbnailKey === null) {
        throw new FileAssetStateError('This file has no thumbnail.');
      }
      const bytes = await this.storage.read(row.thumbnailKey);
      await this.recordFileDownload(actor, row, variant);
      return {
        bytes,
        mimeType: 'image/webp',
        filename: `${row.id}.webp`,
      };
    }
    const bytes = await this.storage.read(row.storageKey);
    const checksum = sha256Hex(bytes);
    if (checksum !== row.checksum) {
      throw new Error(
        'Stored file checksum does not match the FileAsset record.',
      );
    }
    await this.recordFileDownload(actor, row, variant);
    return {
      bytes,
      mimeType: row.mimeType,
      filename: `${row.id}.${extensionForMime(row.mimeType)}`,
    };
  }

  private async recordFileDownload(
    actor: FileActor,
    row: FileAsset,
    variant: FileVariant,
  ): Promise<void> {
    await auditRecorder(this.audit).recordDownload({
      actor: userActor(actor.userId),
      resourceType: 'file',
      resourceId: row.id,
      moduleId: 'core',
      householdId: row.householdId,
      ownerUserId: row.userId,
      personal: row.userId !== null,
      sensitivity: row.sensitivity,
      metadata: { variant, personal: row.userId !== null },
    });
  }

  async bindOwner(
    actor: FileActor,
    id: string,
    owner: FileOwnerBinding,
  ): Promise<FileAssetRecord> {
    await this.requireAuthorized(actor, id, FILE_WRITE_PERMISSION, undefined);
    return toRecord(await this.assets.bindOwner(id, owner, actor.userId));
  }

  private async recordSensitiveFileRead(
    actor: FileActor,
    row: FileAsset,
  ): Promise<void> {
    if (!isSensitive(row.sensitivity) || actor.userId.trim() === '') {
      return;
    }
    await auditRecorder(this.audit).recordRead({
      actor: userActor(actor.userId),
      resourceType: 'file',
      resourceId: row.id,
      moduleId: row.ownerModuleId ?? 'core',
      householdId: row.householdId,
      ownerUserId: row.userId,
      sensitivity: 'SENSITIVE',
      readKind: 'sensitive',
    });
  }

  async delete(
    actor: FileActor,
    id: string,
    clientHouseholdId?: string,
  ): Promise<FileAssetRecord> {
    const row = await this.requireAuthorized(
      actor,
      id,
      FILE_WRITE_PERMISSION,
      clientHouseholdId,
    );
    return this.removeAuthorized(actor, row);
  }

  /**
   * Deletes a household attachment after the calling module has authorized
   * its own write. Personal read stays owner-only. Same-household members
   * with `files:write` may remove the bytes so Phase 1 food-log editors can
   * replace or clear a photo they cannot download.
   */
  async deleteManaged(
    actor: FileActor,
    id: string,
    clientHouseholdId?: string,
  ): Promise<FileAssetRecord> {
    const owner = await this.authorize(
      actor,
      FILE_WRITE_PERMISSION,
      undefined,
      clientHouseholdId,
    );
    const row = await this.requireRow(id);
    if (!sameScopeId(row.householdId, owner.householdId)) {
      throw new AuthorizationDeniedError(
        denyAuthorization({
          reason: 'file-asset-hidden',
          message: FILE_NOT_FOUND_MESSAGE,
          moduleId: 'core',
          permission: FILE_WRITE_PERMISSION,
        }),
      );
    }
    return this.removeAuthorized(actor, row);
  }

  /**
   * Moves a personal file to the food-log subject when the entry's user changes.
   */
  async setPersonalOwner(
    actor: FileActor,
    id: string,
    ownerUserId: string,
  ): Promise<FileAssetRecord> {
    const household = await this.authorize(
      actor,
      FILE_WRITE_PERMISSION,
      undefined,
      undefined,
    );
    const row = await this.requireRow(id);
    if (!sameScopeId(row.householdId, household.householdId)) {
      throw new AuthorizationDeniedError(
        denyAuthorization({
          reason: 'file-asset-hidden',
          message: FILE_NOT_FOUND_MESSAGE,
          moduleId: 'core',
          permission: FILE_WRITE_PERMISSION,
        }),
      );
    }
    const member = await this.assets.isHouseholdMember(
      ownerUserId,
      household.householdId,
    );
    if (!member) {
      throw new Error('A personal file owner must belong to the household.');
    }
    return toRecord(
      await this.assets.setPersonalOwner(row.id, ownerUserId, actor.userId),
    );
  }

  private async removeAuthorized(
    actor: FileActor,
    row: FileAsset,
  ): Promise<FileAssetRecord> {
    const keys = [row.storageKey];
    if (row.thumbnailKey !== null) {
      keys.push(row.thumbnailKey);
    }
    for (const key of keys) {
      await this.storage.delete(key);
    }
    const deleted = await this.assets.softDelete(row.id, actor.userId);
    await recordChange(this.audit, {
      actorUserId: actor.userId,
      action: 'DELETED',
      resourceType: 'file',
      resourceId: deleted.id,
      moduleId: 'core',
      householdId: deleted.householdId,
      ownerUserId: deleted.userId,
    });
    return toRecord(deleted);
  }

  private async requireAuthorized(
    actor: FileActor,
    id: string,
    permission: CoreFilePermission,
    clientHouseholdId: string | undefined,
  ): Promise<FileAsset> {
    const row = await this.requireRow(id);
    await this.authorize(actor, permission, scopeOf(row), clientHouseholdId);
    await this.assertOwnerRecord(actor, row);
    return row;
  }

  /**
   * A file attached to a private or Sensitive record follows that record.
   * Household file scope alone is not enough.
   */
  private async assertOwnerRecord(
    actor: FileActor,
    row: FileAsset,
  ): Promise<void> {
    if (
      row.ownerModuleId === null ||
      row.ownerResourceType === null ||
      row.ownerResourceId === null ||
      actor.householdId === null
    ) {
      return;
    }
    const privacy = await this.privacy?.read({
      moduleId: row.ownerModuleId,
      resourceType: row.ownerResourceType,
      resourceId: row.ownerResourceId,
    });
    const permission = `${permissionPrefix(row.ownerModuleId)}:read`;
    const decision = await this.authorization.authorize(
      {
        userId: actor.userId,
        householdId: actor.householdId,
        moduleId: row.ownerModuleId,
        permission,
        resource: {
          type: row.ownerResourceType,
          id: row.ownerResourceId,
        },
        ownership: {
          scope: row.userId === null ? 'HOUSEHOLD' : 'PERSONAL',
          householdId: row.householdId,
          ...(row.userId === null ? {} : { ownerUserId: row.userId }),
          visibility: privacy?.visibility ?? 'HOUSEHOLD',
          ...(privacy === undefined || privacy === null
            ? {}
            : {
                privacyControllerUserId: privacy.privacyControllerUserId,
                selectedUserIds: privacy.selectedUserIds,
              }),
          sensitivity: row.sensitivity,
        },
        sensitivity: row.sensitivity,
      },
      { activeHouseholdId: actor.householdId },
    );
    if (!decision.allowed) {
      throw new AuthorizationDeniedError(
        denyAuthorization({
          reason: 'file-asset-hidden',
          message: FILE_NOT_FOUND_MESSAGE,
          moduleId: 'core',
          permission: FILE_READ_PERMISSION,
        }),
      );
    }
  }

  private async requireRow(id: string): Promise<FileAsset> {
    const row = await this.assets.findActive(id);
    if (row === null) {
      throw new FileAssetNotFoundError();
    }
    return row;
  }

  private async personalOwnerId(
    actor: { userId: string; householdId: string },
    options: Pick<UploadOptions, 'personal' | 'ownerUserId'>,
  ): Promise<string | null> {
    if (!options.personal) {
      if (options.ownerUserId !== undefined) {
        throw new Error('A household file cannot set a personal owner.');
      }
      return null;
    }
    const ownerUserId = options.ownerUserId ?? actor.userId;
    if (ownerUserId.trim() === '') {
      throw new Error('A personal file owner id is empty.');
    }
    if (!sameScopeId(ownerUserId, actor.userId)) {
      const member = await this.assets.isHouseholdMember(
        ownerUserId,
        actor.householdId,
      );
      if (!member) {
        throw new Error('A personal file owner must belong to the household.');
      }
    }
    return ownerUserId;
  }

  private async authorizeComplete(
    actor: FileActor,
    row: FileAsset,
    clientHouseholdId: string | undefined,
  ): Promise<void> {
    const household = await this.authorize(
      actor,
      FILE_WRITE_PERMISSION,
      undefined,
      clientHouseholdId,
    );
    if (
      fileCompleteOutsideScope(
        scopeOf(row),
        household.userId,
        household.householdId,
        row.createdById,
      )
    ) {
      throw new AuthorizationDeniedError(
        denyAuthorization({
          reason: 'file-asset-hidden',
          message: FILE_NOT_FOUND_MESSAGE,
          moduleId: 'core',
          permission: FILE_WRITE_PERMISSION,
        }),
      );
    }
  }

  private async authorize(
    actor: FileActor,
    permission: CoreFilePermission,
    asset: FileAssetScope | undefined,
    clientHouseholdId: string | undefined,
  ): Promise<{ userId: string; householdId: string }> {
    const principal: AuthorizationPrincipal = {
      userId: actor.userId,
      activeHouseholdId: actor.householdId,
    };
    const decision = await this.authorization.authorizeFileAccess(principal, {
      permission,
      ...(asset === undefined ? {} : { asset }),
      ...(clientHouseholdId === undefined ? {} : { clientHouseholdId }),
    });
    if (!decision.allowed) {
      throw new AuthorizationDeniedError(decision);
    }
    const householdId = decision.request.householdId;
    if (householdId === null || householdId.trim() === '') {
      throw new Error('File access was allowed without a household.');
    }
    return { userId: decision.request.userId, householdId };
  }

  private async storeOriginalAndThumbnail(
    storageKey: string,
    thumbnailKey: string,
    bytes: Buffer,
    thumbnail: Buffer,
  ): Promise<void> {
    await this.storage.write(storageKey, bytes);
    try {
      await this.storage.write(thumbnailKey, thumbnail);
    } catch (error: unknown) {
      await this.removeStored(storageKey);
      throw error;
    }
  }

  private async removeStored(...keys: string[]): Promise<void> {
    const failures: unknown[] = [];
    for (const key of keys) {
      try {
        await this.storage.delete(key);
      } catch (error: unknown) {
        failures.push(error);
      }
    }
    if (failures.length > 0) {
      const first = failures[0];
      const detail = first instanceof Error ? first.message : 'Cleanup failed.';
      throw new Error(`Could not remove stored bytes: ${detail}`, {
        cause: first,
      });
    }
  }

  private async discardFailedUpload(
    id: string,
    updatedById: string,
    error: unknown,
  ): Promise<never> {
    try {
      await this.assets.discardPending(id, updatedById);
    } catch (cleanup: unknown) {
      const reason = error instanceof Error ? error.message : 'Upload failed.';
      const extra =
        cleanup instanceof Error ? cleanup.message : 'Cleanup failed.';
      throw new Error(
        `${reason} The incomplete upload could not be discarded: ${extra}`,
        { cause: cleanup },
      );
    }
    throw error;
  }
}

function permissionPrefix(moduleId: string): string {
  if (moduleId === 'food-log') {
    return 'food_log';
  }
  if (moduleId === 'meal-planning') {
    return 'meal_plan';
  }
  return moduleId;
}

function scopeOf(row: FileAsset): FileAssetScope {
  return {
    assetId: row.id,
    householdId: row.householdId,
    userId: row.userId,
  };
}

export function toRecord(row: FileAsset): FileAssetRecord {
  if (!isFileAssetStatus(row.status)) {
    throw new Error(`FileAsset ${row.id} has an unknown status.`);
  }
  return {
    id: row.id,
    householdId: row.householdId,
    userId: row.userId,
    mimeType: row.mimeType,
    byteSize: row.byteSize,
    checksum: row.checksum,
    status: row.status,
    hasThumbnail: row.thumbnailKey !== null,
    createdById: row.createdById,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
