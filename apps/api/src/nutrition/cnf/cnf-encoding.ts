import { NutritionIngestionError } from '../nutrition-ingestion.error.js';

export const CNF_ENCODINGS = ['utf-8', 'windows-1252'] as const;

export type CnfEncoding = (typeof CNF_ENCODINGS)[number];

export function isCnfEncoding(value: string): value is CnfEncoding {
  return (CNF_ENCODINGS as readonly string[]).includes(value);
}

export function readCnfEncoding(value: string | undefined): CnfEncoding {
  if (value === undefined || value.trim() === '') {
    return 'utf-8';
  }
  const normalized = value.trim().toLowerCase();
  if (normalized === 'utf8') {
    return 'utf-8';
  }
  if (normalized === 'windows-1252' || normalized === 'cp1252') {
    return 'windows-1252';
  }
  throw new NutritionIngestionError(
    `CNF encoding "${value}" is not supported. Use utf-8 or windows-1252.`,
  );
}

/**
 * Decode one CNF CSV. UTF-8 is the published encoding. A leading BOM is
 * stripped. Invalid bytes fail instead of becoming replacement characters.
 */
export function decodeCnfBytes(
  bytes: Buffer,
  encoding: CnfEncoding,
  fileName: string,
): string {
  const decoder = new TextDecoder(encoding, { fatal: true });
  let text: string;
  try {
    text = decoder.decode(bytes);
  } catch {
    throw new NutritionIngestionError(
      `CNF file "${fileName}" is not valid ${encoding} text.`,
    );
  }
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}
