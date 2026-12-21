import type { FileAssetRecord, RecipePhoto } from '@vita/types';

/** Metadata and Core file URLs for one ready or pending recipe photo. */
export function toRecipePhoto(asset: FileAssetRecord): RecipePhoto {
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
