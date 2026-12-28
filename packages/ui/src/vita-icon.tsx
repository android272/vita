import {
  Archive,
  BookOpen,
  Box,
  Calendar,
  ChevronLeft,
  ChevronRight,
  GalleryHorizontalEnd,
  Home,
  LayoutGrid,
  Pin,
  PinOff,
  Search,
  Settings,
  ShoppingCart,
  Utensils,
  X,
  type LucideIcon,
} from 'lucide-react';
import type { ReactElement } from 'react';

const ICONS: Readonly<Record<string, LucideIcon>> = {
  archive: Archive,
  'book-open': BookOpen,
  box: Box,
  calendar: Calendar,
  'chevron-left': ChevronLeft,
  'chevron-right': ChevronRight,
  'gallery-horizontal-end': GalleryHorizontalEnd,
  home: Home,
  'layout-grid': LayoutGrid,
  pin: Pin,
  'pin-off': PinOff,
  search: Search,
  settings: Settings,
  'shopping-cart': ShoppingCart,
  utensils: Utensils,
  x: X,
};

export interface VitaIconProps {
  name: string;
  /** Set when the icon is the only content of a control. Otherwise it is decorative. */
  label?: string;
  size?: 16 | 20 | 24;
}

/** Lucide icon from a manifest name. Unknown names use `box`. */
export function VitaIcon({
  name,
  label,
  size = 20,
}: VitaIconProps): ReactElement {
  const Icon = ICONS[name] ?? Box;
  if (label !== undefined) {
    return <Icon aria-label={label} size={size} strokeWidth={2} />;
  }
  return <Icon aria-hidden size={size} strokeWidth={2} />;
}
