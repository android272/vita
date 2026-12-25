/**
 * Notes the sample handlers read and write.
 * The Nest service binds the Prisma directory at startup.
 * Tests bind a memory directory. Core does not branch on the module id.
 */

export interface SampleNote {
  id: string;
  householdId: string;
  title: string;
  fileAssetId: string | null;
  createdById?: string | null;
  ownershipScope?: 'HOUSEHOLD' | 'PERSONAL';
  visibility?: 'HOUSEHOLD' | 'PRIVATE' | 'SELECTED_USERS';
  privacyControllerUserId?: string | null;
  sensitivity: 'STANDARD' | 'SENSITIVE';
}

export interface SampleNoteDraft {
  householdId: string;
  title: string;
  fileAssetId: string | null;
  createdById: string;
  sensitivity?: 'STANDARD' | 'SENSITIVE';
}

export interface SampleNoteDirectory {
  list(householdId: string): Promise<readonly SampleNote[]>;
  find(householdId: string, id: string): Promise<SampleNote | null>;
  create(draft: SampleNoteDraft): Promise<SampleNote>;
  remove(
    householdId: string,
    id: string,
    updatedById: string,
  ): Promise<boolean>;
  moduleEnabled(moduleId: string): Promise<boolean>;
}

const EMPTY_DIRECTORY: SampleNoteDirectory = {
  list(): Promise<readonly SampleNote[]> {
    return Promise.resolve([]);
  },
  find(): Promise<SampleNote | null> {
    return Promise.resolve(null);
  },
  create(): Promise<SampleNote> {
    return Promise.reject(new Error('Sample notes are not ready.'));
  },
  remove(): Promise<boolean> {
    return Promise.resolve(false);
  },
  moduleEnabled(): Promise<boolean> {
    return Promise.resolve(false);
  },
};

let current: SampleNoteDirectory = EMPTY_DIRECTORY;

export function sampleDirectory(): SampleNoteDirectory {
  return current;
}

export function useSampleDirectory(next: SampleNoteDirectory): void {
  current = next;
}

export function resetSampleDirectory(): void {
  current = EMPTY_DIRECTORY;
}
