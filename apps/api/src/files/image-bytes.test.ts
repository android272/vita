import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import {
  MAX_FILE_ASSET_BYTES,
  THUMBNAIL_MAX_EDGE,
} from './file-asset-limits.js';
import {
  FileAssetRejectedError,
  inspectImage,
  renderThumbnail,
  sha256Hex,
} from './image-bytes.js';

describe('inspectImage', () => {
  it('accepts JPEG, PNG, and WebP and rejects a spoofed type', async () => {
    const jpeg = await sample('jpeg');
    const png = await sample('png');
    const webp = await sample('webp');

    await expect(inspectImage(jpeg, 'image/jpeg')).resolves.toMatchObject({
      format: 'jpeg',
      mimeType: 'image/jpeg',
    });
    await expect(inspectImage(png, 'image/png')).resolves.toMatchObject({
      format: 'png',
    });
    await expect(
      inspectImage(webp, 'image/webp; charset=binary'),
    ).resolves.toMatchObject({
      format: 'webp',
      mimeType: 'image/webp',
    });
    await expect(inspectImage(jpeg, null)).resolves.toMatchObject({
      format: 'jpeg',
    });

    await expect(inspectImage(png, 'image/jpeg')).rejects.toThrow(
      FileAssetRejectedError,
    );
    await expect(inspectImage(png, 'image/jpeg')).rejects.toThrow(
      'The file is a PNG image, but the declared type is image/jpeg.',
    );
  });

  it('rejects empty files, other types, truncated images, and files over 10 MiB', async () => {
    await expect(inspectImage(Buffer.alloc(0), 'image/jpeg')).rejects.toThrow(
      'The file is empty.',
    );

    const text = Buffer.from('not an image');
    await expect(inspectImage(text, 'image/jpeg')).rejects.toThrow(
      'The file is not a JPEG image.',
    );
    await expect(
      inspectImage(Buffer.from('GIF89a'), 'image/gif'),
    ).rejects.toThrow('Only JPEG, PNG, and WebP images are allowed.');

    const truncated = Buffer.from([0xff, 0xd8, 0xff, 0x00, 0x01]);
    await expect(inspectImage(truncated, 'image/jpeg')).rejects.toThrow(
      'The file is not a valid JPEG, PNG, or WebP image.',
    );

    const oversized = Buffer.alloc(MAX_FILE_ASSET_BYTES + 1);
    oversized[0] = 0xff;
    oversized[1] = 0xd8;
    oversized[2] = 0xff;
    await expect(inspectImage(oversized, 'image/jpeg')).rejects.toThrow(
      /larger than the 10 MiB limit/,
    );
  });
});

describe('renderThumbnail', () => {
  it('writes a WebP thumbnail no larger than the longest edge', async () => {
    const jpeg = await sharp({
      create: {
        width: 800,
        height: 200,
        channels: 3,
        background: { r: 10, g: 20, b: 30 },
      },
    })
      .jpeg()
      .toBuffer();
    const thumbnail = await renderThumbnail(jpeg);
    const metadata = await sharp(thumbnail).metadata();
    expect(metadata.format).toBe('webp');
    expect(metadata.width).toBeLessThanOrEqual(THUMBNAIL_MAX_EDGE);
    expect(metadata.height).toBeLessThanOrEqual(THUMBNAIL_MAX_EDGE);
    expect(metadata.width).toBe(THUMBNAIL_MAX_EDGE);
    expect(sha256Hex(jpeg)).toHaveLength(64);
    expect(sha256Hex(thumbnail)).not.toBe(sha256Hex(jpeg));
  });
});

async function sample(format: 'jpeg' | 'png' | 'webp'): Promise<Buffer> {
  const image = sharp({
    create: {
      width: 4,
      height: 3,
      channels: 3,
      background: { r: 200, g: 10, b: 10 },
    },
  });
  if (format === 'jpeg') {
    return image.jpeg().toBuffer();
  }
  if (format === 'png') {
    return image.png().toBuffer();
  }
  return image.webp().toBuffer();
}
