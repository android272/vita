import type { ReactElement } from 'react';

export interface ProgressBarProps {
  /** Integer from 0 to 100. Values outside that range are clamped. */
  value: number;
  /** Accessible name for the bar. */
  label: string;
}

/**
 * Determinate progress for a task the user is waiting on.
 * The fill uses the foreground token so it stays visible in light and dark.
 * Pair it with a text stage label. Color is not the only status.
 *
 * This is not a control. Keyboard focus does not land on the bar.
 * The accessible name is `label`. `aria-valuenow` is the clamped percent.
 */
export function ProgressBar({ value, label }: ProgressBarProps): ReactElement {
  const percent = clampPercent(value);
  return (
    <div
      role="progressbar"
      aria-valuenow={percent}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
      className="h-2 w-full overflow-hidden rounded-full border border-line bg-background"
    >
      <div className="h-full bg-foreground" style={{ width: `${percent}%` }} />
    </div>
  );
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(100, Math.max(0, Math.round(value)));
}
