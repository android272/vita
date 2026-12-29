import { classes } from './classes.js';

/** Minimum primary target: 44 by 44 CSS pixels. */
export const hitTarget = 'min-h-[44px] min-w-[44px]';

export type ButtonVariant = 'primary' | 'secondary' | 'danger';

function variantClass(variant: ButtonVariant): string {
  if (variant === 'primary') {
    return 'bg-foreground text-background';
  }
  if (variant === 'danger') {
    return 'border border-danger bg-surface text-danger';
  }
  return 'border border-line bg-surface text-foreground';
}

export function buttonClasses(
  variant: ButtonVariant,
  className?: string,
): string {
  return classes(
    hitTarget,
    'inline-flex items-center justify-center gap-2 rounded-lg px-4 text-base font-medium disabled:opacity-60',
    variantClass(variant),
    className,
  );
}

export function iconButtonClasses(
  variant: ButtonVariant,
  className?: string,
): string {
  return classes(
    'inline-flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] items-center justify-center rounded-lg disabled:opacity-60',
    variantClass(variant),
    className,
  );
}

export const inputClassName =
  'min-h-[52px] w-full rounded-lg border border-line bg-surface px-3 pb-2 pt-5 text-base text-foreground disabled:opacity-60';

export const textareaClassName = `${inputClassName} min-h-[7.5rem] py-2 pt-6`;

/** Two-line note that grows with its content. Pair with `Textarea` `autoGrow`. */
export const growingTextareaClassName =
  'min-h-[5.5rem] w-full resize-none overflow-hidden rounded-lg border border-line bg-surface px-3 pb-2 pt-6 text-base text-foreground disabled:opacity-60';

export const popupClassName =
  'absolute z-30 mt-1 max-h-60 w-full overflow-y-auto rounded-lg border border-line bg-surface p-1 text-foreground';

export const optionClassName =
  'flex min-h-[44px] w-full items-center justify-between gap-2 rounded-lg px-3 text-left text-base text-foreground disabled:opacity-60';

export const dialogBackdropClassName =
  'fixed inset-0 z-50 flex items-center justify-center bg-foreground/40 p-4';

export const dialogPanelClassName =
  'max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto rounded-lg border border-line bg-surface p-4 text-foreground';

export const dialogActionsClassName = 'mt-4 flex flex-wrap justify-end gap-2';

export const sheetBackdropClassName =
  'fixed inset-0 z-50 flex justify-end bg-foreground/40';

export const sheetPanelClassName =
  'flex h-dvh w-full max-w-full flex-col overflow-hidden border-l border-line bg-surface p-4 text-foreground md:max-w-md';
