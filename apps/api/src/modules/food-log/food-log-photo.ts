import type { FileAssetRecord, FoodLogPhoto } from '@vita/types';

/** Metadata and Core file URLs for one ready or pending food log photo. */
export function toFoodLogPhoto(asset: FileAssetRecord): FoodLogPhoto {
  return {
    id: asset.id,
    mimeType: asset.mimeType,
    byteSize: asset.byteSize,
    status: asset.status,
    hasThumbnail: asset.hasThumbnail,
    contentUrl: `/files/${asset.id}/content`,
    thumbnailUrl: asset.hasThumbnail ? `/files/${asset.id}/thumbnail` : null,
  };
}
