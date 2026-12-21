import type { WidgetProviderRegistration } from '../../widgets/widget-types.js';
import { sampleManifest } from './sample-manifest.js';
import { currentSampleDirectory, sampleWidgetRows } from './sample-note.js';

/** Widget provider for the sample manifest. */
export function sampleWidgets(): readonly WidgetProviderRegistration[] {
  const manifest = sampleManifest();
  return manifest.widgets.map((contract) => ({
    moduleId: 'sample',
    contract,
    provide: (context) =>
      sampleWidgetRows(
        currentSampleDirectory(),
        context.principal,
        context.config,
      ),
  }));
}
