import {
  BadRequestException,
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
  PayloadTooLargeException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { catchError, from, mergeAll, type Observable } from 'rxjs';
import {
  NUTRITION_ZIP_MAX_COMPRESSED_BYTES,
  NUTRITION_ZIP_MAX_COMPRESSED_LABEL,
} from '../nutrition-zip.js';
import { createUsdaTempDir } from '../usda-temp.js';
import type { UsdaReceivedZip } from '../usda-upload.js';

export type CnfReceivedZip = UsdaReceivedZip;

/** Multipart field `file`, written to a managed temp directory. */
@Injectable()
export class CnfZipUploadInterceptor implements NestInterceptor {
  private readonly upload = new (FileInterceptor('file', {
    storage: diskStorage({
      destination: (_req, _file, callback) => {
        createUsdaTempDir()
          .then((directory) => {
            callback(null, directory);
          })
          .catch((error: unknown) => {
            callback(
              error instanceof Error ? error : new Error('upload failed'),
              '',
            );
          });
      },
      filename: (_req, _file, callback) => {
        callback(null, 'upload.zip');
      },
    }),
    limits: {
      fileSize: NUTRITION_ZIP_MAX_COMPRESSED_BYTES,
      files: 1,
      fields: 4,
      parts: 6,
      fieldSize: 1024,
    },
  }))();

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return from(this.upload.intercept(context, next)).pipe(
      mergeAll(),
      catchError((error: unknown) => {
        throw uploadHttpError(error);
      }),
    );
  }
}

export function readCnfZipUpload(file: unknown): CnfReceivedZip {
  if (!isReceivedZip(file)) {
    throw new BadRequestException('Choose a CNF CSV zip file.');
  }
  return {
    path: file.path,
    workDir: file.destination,
    originalname: file.originalname,
    size: file.size,
  };
}

function isReceivedZip(file: unknown): file is {
  path: string;
  destination: string;
  originalname: string;
  size: number;
} {
  if (typeof file !== 'object' || file === null) {
    return false;
  }
  const record = file as {
    path?: unknown;
    destination?: unknown;
    originalname?: unknown;
    size?: unknown;
  };
  return (
    typeof record.path === 'string' &&
    typeof record.destination === 'string' &&
    typeof record.originalname === 'string' &&
    typeof record.size === 'number'
  );
}

function uploadHttpError(error: unknown): unknown {
  const code = limitCode(error);
  if (error instanceof PayloadTooLargeException || code === 'LIMIT_FILE_SIZE') {
    return new PayloadTooLargeException(
      `CNF zip is larger than the ${NUTRITION_ZIP_MAX_COMPRESSED_LABEL} limit.`,
    );
  }
  if (code !== null && code.startsWith('LIMIT_')) {
    return new BadRequestException('The CNF zip upload could not be read.');
  }
  return error;
}

function limitCode(error: unknown): string | null {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return null;
  }
  return typeof error.code === 'string' ? error.code : null;
}
