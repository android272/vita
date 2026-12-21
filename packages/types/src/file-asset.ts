/**
 * A Core file upload.
 * `userId` is set when the file is personal and null when the household shares it.
 * Pending uploads have no mime type, size, or checksum yet.
 * Storage keys are not part of this type.
 */

export const FILE_ASSET_STATUSES = ['PENDING', 'READY'] as const;

export type FileAssetStatus = (typeof FILE_ASSET_STATUSES)[number];

export function isFileAssetStatus(value: string): value is FileAssetStatus {
  return (FILE_ASSET_STATUSES as readonly string[]).includes(value);
}

export interface FileAssetRecord {
  id: string;
  householdId: string;
  userId: string | null;
  mimeType: string | null;
  byteSize: number | null;
  /** SHA-256 hex of the stored original bytes. */
  checksum: string | null;
  status: FileAssetStatus;
  hasThumbnail: boolean;
  createdById: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * `POST /files/uploads`.
 * `personal` defaults to false. `householdId`, when present, must match the session.
 */
export interface CreateFileUploadInput {
  personal?: boolean;
  householdId?: string;
}
