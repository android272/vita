import type { LucideIcon } from 'lucide-react';
import {
  forwardRef,
  type ButtonHTMLAttributes,
  type ReactElement,
} from 'react';
import { Icon, type IconSize } from './icon.js';
import { iconButtonClasses, type ButtonVariant } from './styles.js';

/**
 * Icon-only button. `label` is required and becomes the accessible name.
 * The icon is decorative. The target is 44 by 44 CSS pixels.
 * Keyboard: native button. Enter and Space activate it.
 */
export interface IconButtonProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'aria-label' | 'children'
> {
  label: string;
  icon: LucideIcon;
  variant?: ButtonVariant;
  pending?: boolean;
  iconSize?: IconSize;
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  function IconButton(
    {
      label,
      icon,
      variant = 'secondary',
      pending = false,
      iconSize = 20,
      className,
      type = 'button',
      disabled,
      ...rest
    },
    ref,
  ): ReactElement {
    return (
      <button
        ref={ref}
        type={type}
        className={iconButtonClasses(variant, className)}
        aria-label={label}
        disabled={disabled === true || pending}
        aria-busy={pending ? true : undefined}
        {...rest}
      >
        <Icon icon={icon} size={iconSize} />
      </button>
    );
  },
);
