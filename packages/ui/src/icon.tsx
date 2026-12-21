import type { LucideIcon } from 'lucide-react';
import type { ReactElement } from 'react';

/** One stroke for every Lucide icon in Vita. */
export const ICON_STROKE_WIDTH = 2;

export const ICON_SIZES = [16, 20, 24] as const;

export type IconSize = (typeof ICON_SIZES)[number];

export interface IconProps {
  icon: LucideIcon;
  /** 16, 20, or 24 CSS pixels. */
  size?: IconSize;
  className?: string;
}

/**
 * Decorative Lucide icon. The SVG is `aria-hidden` because the control or
 * the adjacent text carries the accessible name. Do not use this for an
 * icon that is the only content of a control; use `IconButton`.
 */
export function Icon({
  icon: IconComponent,
  size = 20,
  className,
}: IconProps): ReactElement {
  return (
    <IconComponent
      aria-hidden="true"
      className={className}
      focusable="false"
      size={size}
      strokeWidth={ICON_STROKE_WIDTH}
    />
  );
}
