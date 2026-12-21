/** A sample note request that the caller can correct. */
export class SampleNoteError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SampleNoteError';
  }
}
