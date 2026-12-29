/**
 * Global destinations. The phone bar uses this list and nothing else.
 * It does not grow when a module is enabled.
 */

export const PHONE_DESTINATION_LIMIT = 5;

export type ShellDestinationId =
  'home' | 'apps' | 'switcher' | 'search' | 'settings';

export interface ShellDestination {
  id: ShellDestinationId;
  label: string;
  /** Null when the destination opens a sheet instead of a route. */
  href: string | null;
  icon: string;
}

export function globalDestinations(options: {
  showSettings: boolean;
  /** Settings destination. Members open Units; admins open the settings home. */
  settingsHref?: string;
}): ShellDestination[] {
  const destinations: ShellDestination[] = [
    { id: 'home', label: 'Home', href: '/', icon: 'home' },
    { id: 'apps', label: 'Apps', href: null, icon: 'layout-grid' },
    {
      id: 'switcher',
      label: 'Switcher',
      href: null,
      icon: 'gallery-horizontal-end',
    },
    { id: 'search', label: 'Search', href: null, icon: 'search' },
  ];
  if (options.showSettings) {
    destinations.push({
      id: 'settings',
      label: 'Settings',
      href: options.settingsHref ?? '/settings',
      icon: 'settings',
    });
  }
  if (destinations.length > PHONE_DESTINATION_LIMIT) {
    throw new Error(
      `The phone bar has ${destinations.length} destinations. The limit is ${PHONE_DESTINATION_LIMIT}.`,
    );
  }
  return destinations;
}
