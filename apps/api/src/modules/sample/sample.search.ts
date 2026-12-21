import type { SearchProviderRegistration } from '../../search/search-types.js';
import { sampleManifest } from './sample-manifest.js';
import { currentSampleDirectory, searchSampleNotes } from './sample-note.js';

/** Search provider for the sample manifest. */
export function sampleSearchProviders(): readonly SearchProviderRegistration[] {
  const manifest = sampleManifest();
  return manifest.searchProviders.map((contract) => ({
    moduleId: 'sample',
    contract,
    search: (context) =>
      searchSampleNotes(currentSampleDirectory(), context.principal),
  }));
}
