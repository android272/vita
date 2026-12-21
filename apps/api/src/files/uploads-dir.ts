import path from 'node:path';

/** Production image directory. Development compose overrides this. */
export const DEFAULT_UPLOADS_DIR = '/app/uploads';

/**
 * Directory for photo bytes.
 * An empty `UPLOADS_DIR` uses the production default.
 * A relative value is resolved from the process working directory.
 */
export function readUploadsDir(env: NodeJS.ProcessEnv = process.env): string {
  const raw = env.UPLOADS_DIR;
  if (raw === undefined || raw.trim() === '') {
    return DEFAULT_UPLOADS_DIR;
  }
  if (raw.includes('\0')) {
    throw new Error('UPLOADS_DIR contains a null byte.');
  }
  return path.resolve(raw.trim());
}
