'use client';

import { PageHeader } from '@vita/ui';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type KeyboardEvent, type ReactElement, type ReactNode } from 'react';
import { useSession } from './vita-context';

export type SettingsSection =
  'modules' | 'units' | 'privacy' | 'nutrition' | 'data-sources';

export interface SettingsFrameProps {
  section: SettingsSection;
  children: ReactNode;
}

interface SettingsTab {
  id: string;
  panelId: string;
  href: string;
  label: string;
  section: SettingsSection;
}

/**
 * Settings chrome shared by Modules and Units.
 * Units, Privacy, and Data sources stay available to every signed-in member.
 * Module enablement and nutrition import controls do not.
 */
export function SettingsFrame({
  section,
  children,
}: SettingsFrameProps): ReactElement | null {
  const router = useRouter();
  const { profile } = useSession();
  const admin = profile.user.role === 'ADMIN';
  if ((section === 'modules' || section === 'nutrition') && !admin) {
    return null;
  }

  const tabs: SettingsTab[] = [];
  if (admin) {
    tabs.push({
      id: 'settings-tab-modules',
      panelId: 'settings-modules',
      href: '/settings',
      label: 'Modules',
      section: 'modules',
    });
    tabs.push({
      id: 'settings-tab-nutrition',
      panelId: 'settings-nutrition',
      href: '/settings/nutrition',
      label: 'Nutrition',
      section: 'nutrition',
    });
  }
  tabs.push({
    id: 'settings-tab-units',
    panelId: 'settings-units',
    href: '/settings/units',
    label: 'Units',
    section: 'units',
  });
  tabs.push({
    id: 'settings-tab-privacy',
    panelId: 'settings-privacy',
    href: '/settings/privacy',
    label: 'Privacy',
    section: 'privacy',
  });
  tabs.push({
    id: 'settings-tab-data-sources',
    panelId: 'settings-data-sources',
    href: '/settings/data-sources',
    label: 'Data sources',
    section: 'data-sources',
  });
  const selected = tabs.find((tab) => tab.section === section) ?? tabs[0];
  if (selected === undefined) {
    return null;
  }

  function openTab(index: number): void {
    const tab = tabs[index];
    if (tab === undefined) {
      return;
    }
    document.getElementById(tab.id)?.focus();
    router.push(tab.href);
  }

  function onTabKeyDown(
    event: KeyboardEvent<HTMLAnchorElement>,
    index: number,
  ): void {
    const next = nextTabIndex(index, tabs.length, event.key);
    if (next === null) {
      return;
    }
    event.preventDefault();
    openTab(next);
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <PageHeader
        title="Settings"
        description={frameDescription(section, admin)}
      />
      <div
        role="tablist"
        aria-label="Settings"
        className="flex flex-wrap border-b border-line"
      >
        {tabs.map((tab, index) => {
          const isSelected = tab.section === selected.section;
          return (
            <Link
              key={tab.id}
              href={tab.href}
              id={tab.id}
              role="tab"
              aria-selected={isSelected}
              aria-controls={isSelected ? selected.panelId : undefined}
              tabIndex={isSelected ? 0 : -1}
              className={`inline-flex min-h-12 items-center px-4 text-base ${
                isSelected
                  ? 'border-b-2 border-foreground font-semibold text-foreground'
                  : 'text-muted'
              }`}
              onKeyDown={(event) => {
                onTabKeyDown(event, index);
              }}
            >
              {tab.label}
            </Link>
          );
        })}
      </div>
      <div
        role="tabpanel"
        id={selected.panelId}
        aria-labelledby={selected.id}
        tabIndex={0}
        className="flex flex-col gap-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        {children}
      </div>
    </div>
  );
}

function frameDescription(section: SettingsSection, admin: boolean): string {
  if (section === 'units' && admin) {
    return 'Choose Imperial or Metric for volume, weight, and length. A module can inherit those defaults or override one dimension.';
  }
  if (section === 'units') {
    return 'Volume, weight, and length for this household. An instance admin can change them.';
  }
  if (section === 'privacy') {
    return 'Access history for your own actions and your Personal records. Hiding the list does not stop recording.';
  }
  if (section === 'nutrition') {
    return 'Import USDA Foundation Foods and SR Legacy for this Vita server. Catalog searches never call USDA.';
  }
  if (section === 'data-sources') {
    return 'Nutrition data credits and a lookup of foods stored on this Vita server.';
  }
  return 'Instance settings for this Vita server.';
}

function nextTabIndex(
  current: number,
  count: number,
  key: string,
): number | null {
  if (count <= 0) {
    return null;
  }
  if (key === 'Home') {
    return 0;
  }
  if (key === 'End') {
    return count - 1;
  }
  if (key === 'ArrowRight') {
    return (current + 1) % count;
  }
  if (key === 'ArrowLeft') {
    return (current - 1 + count) % count;
  }
  return null;
}
