import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import type { FileAssetRecord } from '@vita/types';
import { AuthGuard } from '../auth/auth.guard.js';
import { requireAuthenticatedUser } from '../auth/auth-user.js';
import type { FileActor } from './file-asset.service.js';
import { FileAssetService } from './file-asset.service.js';
import {
  claimFromHouseholdQuery,
  declaredMime,
  parseFileAssetId,
  parseUploadRequest,
  rethrowFile,
} from './file-asset-http.js';
import { FileAssetInputError } from './file-asset-http.js';
import { ImageUploadInterceptor, readUpload } from './file-upload.js';

/**
 * Photo upload and download.
 * The user and active household come from the session.
 * A missing session is 401. Bytes are not served without that session.
 */
@Controller('files')
@UseGuards(AuthGuard)
export class FilesController {
  constructor(private readonly files: FileAssetService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(ImageUploadInterceptor)
  async upload(
    @Req() request: { user?: unknown },
    @UploadedFile() file: unknown,
    @Body() body: unknown,
  ): Promise<FileAssetRecord> {
    try {
      const parsed = parseUploadRequest(body);
      const upload = requireUpload(file);
      return await this.files.upload(actorFrom(request), upload.buffer, {
        personal: parsed.personal,
        declaredMime: declaredMime(upload.mimetype),
        ...(parsed.claim.supplied
          ? { clientHouseholdId: parsed.claim.householdId }
          : {}),
      });
    } catch (error: unknown) {
      rethrowFile(error);
    }
  }

  @Post('uploads')
  @HttpCode(HttpStatus.CREATED)
  async createUpload(
    @Req() request: { user?: unknown },
    @Body() body: unknown,
  ): Promise<FileAssetRecord> {
    try {
      const parsed = parseUploadRequest(body ?? {});
      return await this.files.createUpload(actorFrom(request), {
        personal: parsed.personal,
        ...(parsed.claim.supplied
          ? { clientHouseholdId: parsed.claim.householdId }
          : {}),
      });
    } catch (error: unknown) {
      rethrowFile(error);
    }
  }

  @Post(':id/content')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(ImageUploadInterceptor)
  async completeUpload(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @UploadedFile() file: unknown,
    @Body() body: unknown,
  ): Promise<FileAssetRecord> {
    try {
      const parsed = parseUploadRequest(body);
      const upload = requireUpload(file);
      return await this.files.completeUpload(
        actorFrom(request),
        parseFileAssetId(id),
        upload.buffer,
        {
          declaredMime: declaredMime(upload.mimetype),
          ...(parsed.claim.supplied
            ? { clientHouseholdId: parsed.claim.householdId }
            : {}),
        },
      );
    } catch (error: unknown) {
      rethrowFile(error);
    }
  }

  @Get(':id')
  async get(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Query('householdId') householdId?: string | string[],
  ): Promise<FileAssetRecord> {
    try {
      const claim = claimFromHouseholdQuery(householdId);
      return await this.files.get(
        actorFrom(request),
        parseFileAssetId(id),
        claim.supplied ? claim.householdId : undefined,
      );
    } catch (error: unknown) {
      rethrowFile(error);
    }
  }

  @Get(':id/content')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async content(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Query('householdId') householdId?: string | string[],
  ): Promise<StreamableFile> {
    return this.download(request, id, 'original', householdId);
  }

  @Get(':id/thumbnail')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async thumbnail(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Query('householdId') householdId?: string | string[],
  ): Promise<StreamableFile> {
    return this.download(request, id, 'thumbnail', householdId);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  async remove(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Query('householdId') householdId?: string | string[],
  ): Promise<FileAssetRecord> {
    try {
      const claim = claimFromHouseholdQuery(householdId);
      return await this.files.delete(
        actorFrom(request),
        parseFileAssetId(id),
        claim.supplied ? claim.householdId : undefined,
      );
    } catch (error: unknown) {
      rethrowFile(error);
    }
  }

  private async download(
    request: { user?: unknown },
    id: string,
    variant: 'original' | 'thumbnail',
    householdId: string | string[] | undefined,
  ): Promise<StreamableFile> {
    try {
      const claim = claimFromHouseholdQuery(householdId);
      const opened = await this.files.open(
        actorFrom(request),
        parseFileAssetId(id),
        variant,
        claim.supplied ? claim.householdId : undefined,
      );
      return new StreamableFile(opened.bytes, {
        type: opened.mimeType,
        disposition: `inline; filename="${opened.filename}"`,
        length: opened.bytes.length,
      });
    } catch (error: unknown) {
      rethrowFile(error);
    }
  }
}

function actorFrom(request: { user?: unknown }): FileActor {
  const user = requireAuthenticatedUser(request);
  return {
    userId: user.id,
    householdId: user.activeHousehold?.id ?? null,
  };
}

function requireUpload(file: unknown): { buffer: Buffer; mimetype: string } {
  try {
    return readUpload(file);
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : 'Choose a JPEG, PNG, or WebP image.';
    throw new FileAssetInputError(message);
  }
}
