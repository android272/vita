import {
  forwardRef,
  type ButtonHTMLAttributes,
  type ReactElement,
} from 'react';
import { buttonClasses, type ButtonVariant } from './styles.js';

export type { ButtonVariant } from './styles.js';

/**
 * Text button for a primary action.
 * Use `IconButton` when the only content is an icon.
 * Do not use this for navigation. A link should be a link.
 *
 * Keyboard: native button. Enter and Space activate it. Disabled and pending
 * buttons do not activate. Focus uses the global `:focus-visible` outline.
 * The accessible name is the button text.
 */
export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  /** Shows a busy state and ignores activation. */
  pending?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  function Button(
    {
      variant = 'primary',
      pending = false,
      className,
      type = 'button',
      disabled,
      children,
      ...rest
    },
    ref,
  ): ReactElement {
    return (
      <button
        ref={ref}
        type={type}
        className={buttonClasses(variant, className)}
        disabled={disabled === true || pending}
        aria-busy={pending ? true : undefined}
        {...rest}
      >
        {children}
      </button>
    );
  },
);
