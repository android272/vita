'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import { CircleAlert } from 'lucide-react';
import { classes } from './classes.js';
import { useFormMarkerMode } from './form.js';
import { Icon } from './icon.js';
import {
  growingTextareaClassName,
  inputClassName,
  textareaClassName,
} from './styles.js';

const ALWAYS_RAISED_INPUT_TYPES = new Set([
  'date',
  'time',
  'datetime-local',
  'month',
  'week',
]);

const FieldFloatContext = createContext(false);

export interface FieldBindings {
  id: string;
  required: boolean;
  'aria-invalid': true | undefined;
  'aria-describedby': string | undefined;
  'aria-required': true | undefined;
}

export interface FieldProps {
  id: string;
  label: string;
  /**
   * Extra accessible name text that stays hidden visually, such as a row
   * number. The floating label still shows `label` only.
   */
  labelContext?: string;
  description?: string;
  error?: string;
  required?: boolean;
  /** When set, skips DOM detection. Input and Textarea pass the current value. */
  filled?: boolean;
  /** Date, time, and other controls that always show content. */
  alwaysRaised?: boolean;
  kind?: 'single' | 'multiline';
  children: (field: FieldBindings) => ReactElement;
}

/**
 * True when the floating label is raised because the field is focused,
 * filled, autofilled, or always showing a value.
 */
export function useFieldLabelRaised(): boolean {
  return useContext(FieldFloatContext);
}

/**
 * Label, description, and error for one control.
 * The accessible name is the label, plus any visually hidden `labelContext`.
 * Required controls set `aria-required`.
 * Visual markers follow the nearest form marker mode and never use danger
 * color. The description and error sit below the field and are tied to the
 * control with `aria-describedby`. The label floats: it rests inside an
 * empty unfocused field and rises to the top edge when the field is
 * focused, filled, or autofilled. This component does not write
 * `localStorage`.
 */
export function Field({
  id,
  label,
  labelContext,
  description,
  error,
  required = false,
  filled,
  alwaysRaised = false,
  kind = 'single',
  children,
}: FieldProps): ReactElement {
  const markerMode = useFormMarkerMode();
  const rootRef = useRef<HTMLDivElement>(null);
  const [detected, setDetected] = useState({
    filled: false,
    alwaysRaised: false,
  });
  const labelId = `${id}-label`;
  const descriptionId =
    description === undefined ? undefined : `${id}-description`;
  const errorId = error === undefined ? undefined : `${id}-error`;
  const describedBy = [descriptionId, errorId]
    .filter((value): value is string => value !== undefined)
    .join(' ');

  const syncFromDom = useCallback(() => {
    const root = rootRef.current;
    if (root === null) {
      return;
    }
    const next = readControlFloatState(root);
    setDetected((current) =>
      current.filled === next.filled &&
      current.alwaysRaised === next.alwaysRaised
        ? current
        : next,
    );
  }, []);

  useLayoutEffect(() => {
    syncFromDom();
  }, [alwaysRaised, filled, syncFromDom]);

  useEffect(() => {
    const root = rootRef.current;
    if (root === null) {
      return;
    }
    const onSync = (): void => {
      window.setTimeout(syncFromDom, 0);
    };
    root.addEventListener('change', onSync);
    root.addEventListener('animationstart', onSync);
    const timeoutId = window.setTimeout(onSync, 300);
    return () => {
      root.removeEventListener('change', onSync);
      root.removeEventListener('animationstart', onSync);
      window.clearTimeout(timeoutId);
    };
  }, [syncFromDom]);

  const raised =
    alwaysRaised || detected.alwaysRaised || filled === true || detected.filled;

  return (
    <div>
      <div
        ref={rootRef}
        className={classes(
          'vita-field relative pt-2',
          kind === 'multiline' ? 'vita-field-multiline' : undefined,
        )}
        data-float={raised ? 'raised' : 'resting'}
        onBlur={() => {
          window.setTimeout(syncFromDom, 0);
        }}
      >
        <FieldFloatContext.Provider value={raised}>
          <div className="relative">
            {children({
              id,
              required,
              'aria-invalid': error === undefined ? undefined : true,
              'aria-describedby': describedBy === '' ? undefined : describedBy,
              'aria-required': required ? true : undefined,
            })}
            <label
              id={labelId}
              htmlFor={id}
              data-float={raised ? 'raised' : 'resting'}
              className={floatingLabelClassName(raised, kind)}
            >
              {label}
              {labelContext === undefined || labelContext === '' ? null : (
                <span className="sr-only"> {labelContext}</span>
              )}
              <FieldMarker required={required} mode={markerMode} />
            </label>
          </div>
        </FieldFloatContext.Provider>
      </div>
      {descriptionId === undefined ? null : (
        <p id={descriptionId} className="mt-1 text-sm leading-5 text-muted">
          {description}
        </p>
      )}
      {errorId === undefined || error === undefined ? null : (
        <FieldError id={errorId}>{error}</FieldError>
      )}
    </div>
  );
}

export interface FieldErrorProps {
  id: string;
  children: string;
}

/**
 * Field error. The icon and the sentence both carry the message, so color
 * is not the only signal. `id` is what the control's `aria-describedby` uses.
 * The paragraph has `role="alert"`.
 */
export function FieldError({ id, children }: FieldErrorProps): ReactElement {
  return (
    <p
      id={id}
      role="alert"
      className="mt-1 flex items-start gap-2 text-sm font-medium text-danger"
    >
      <Icon icon={CircleAlert} size={16} className="mt-0.5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

export interface InputProps {
  id: string;
  label: string;
  labelContext?: string;
  value: string;
  onChange: (value: string) => void;
  description?: string;
  error?: string;
  required?: boolean;
  disabled?: boolean;
  name?: string;
  type?: 'text' | 'email' | 'password' | 'search' | 'url';
  autoComplete?: string;
  placeholder?: string;
  maxLength?: number;
  spellCheck?: boolean;
  inputMode?:
    'text' | 'decimal' | 'numeric' | 'tel' | 'email' | 'url' | 'search';
  /** Native datalist id. Suggestions stay optional; any typed value is kept. */
  list?: string;
}

/**
 * Single-line text field. The parent owns the value.
 * Keyboard: the native input. Tab focuses it. Typing changes the value.
 * Empty is an empty string. `error` renders `FieldError` and sets `aria-invalid`.
 * The accessible name is the label, plus any visually hidden `labelContext`.
 * An example placeholder appears only after the floating label has moved up.
 */
export function Input({
  id,
  label,
  labelContext,
  value,
  onChange,
  description,
  error,
  required = false,
  disabled = false,
  name,
  type = 'text',
  autoComplete,
  placeholder,
  maxLength,
  spellCheck,
  inputMode,
  list,
}: InputProps): ReactElement {
  return (
    <Field
      id={id}
      label={label}
      labelContext={labelContext}
      description={description}
      error={error}
      required={required}
      filled={value !== ''}
    >
      {(field) => (
        <FloatingInput
          field={field}
          name={name}
          type={type}
          value={value}
          disabled={disabled}
          autoComplete={autoComplete}
          placeholder={placeholder}
          maxLength={maxLength}
          spellCheck={spellCheck}
          inputMode={inputMode}
          list={list}
          onChange={onChange}
        />
      )}
    </Field>
  );
}

export interface TextareaProps {
  id: string;
  label: string;
  labelContext?: string;
  value: string;
  onChange: (value: string) => void;
  description?: string;
  error?: string;
  required?: boolean;
  disabled?: boolean;
  name?: string;
  rows?: number;
  maxLength?: number;
  placeholder?: string;
  /** Grow with the typed text instead of staying at the initial row count. */
  autoGrow?: boolean;
}

/**
 * Multiline text. The parent owns the value.
 * Keyboard: Tab focuses it. Typing changes the value. Enter inserts a line break.
 * `error` renders `FieldError` and sets `aria-invalid`.
 * The accessible name is the label, plus any visually hidden `labelContext`.
 * `autoGrow` starts at `rows` and expands as the value grows.
 * This component does not write `localStorage`.
 */
export function Textarea({
  id,
  label,
  labelContext,
  value,
  onChange,
  description,
  error,
  required = false,
  disabled = false,
  name,
  rows = 4,
  maxLength,
  placeholder,
  autoGrow = false,
}: TextareaProps): ReactElement {
  return (
    <Field
      id={id}
      label={label}
      labelContext={labelContext}
      description={description}
      error={error}
      required={required}
      filled={value !== ''}
      kind="multiline"
    >
      {(field) => (
        <FloatingTextarea
          field={field}
          name={name}
          rows={rows}
          value={value}
          disabled={disabled}
          placeholder={placeholder}
          maxLength={maxLength}
          autoGrow={autoGrow}
          onChange={onChange}
        />
      )}
    </Field>
  );
}

export function fieldLabelId(id: string): string {
  return `${id}-label`;
}

function FloatingInput({
  field,
  name,
  type,
  value,
  disabled,
  autoComplete,
  placeholder,
  maxLength,
  spellCheck,
  inputMode,
  list,
  onChange,
}: {
  field: FieldBindings;
  name?: string;
  type: NonNullable<InputProps['type']>;
  value: string;
  disabled: boolean;
  autoComplete?: string;
  placeholder?: string;
  maxLength?: number;
  spellCheck?: boolean;
  inputMode?: InputProps['inputMode'];
  list?: string;
  onChange: (value: string) => void;
}): ReactElement {
  return (
    <input
      {...field}
      name={name}
      type={type}
      value={value}
      disabled={disabled}
      autoComplete={autoComplete}
      placeholder={placeholder}
      maxLength={maxLength}
      spellCheck={spellCheck}
      inputMode={inputMode}
      list={list}
      data-vita-control=""
      className={inputClassName}
      onChange={(event) => {
        onChange(event.target.value);
      }}
    />
  );
}

function FloatingTextarea({
  field,
  name,
  rows,
  value,
  disabled,
  placeholder,
  maxLength,
  autoGrow,
  onChange,
}: {
  field: FieldBindings;
  name?: string;
  rows: number;
  value: string;
  disabled: boolean;
  placeholder?: string;
  maxLength?: number;
  autoGrow: boolean;
  onChange: (value: string) => void;
}): ReactElement {
  const ref = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    if (!autoGrow) {
      return;
    }
    const element = ref.current;
    if (element === null) {
      return;
    }
    element.style.height = 'auto';
    element.style.height = `${element.scrollHeight}px`;
  }, [autoGrow, rows, value]);

  return (
    <textarea
      {...field}
      ref={ref}
      name={name}
      rows={rows}
      value={value}
      disabled={disabled}
      placeholder={placeholder}
      maxLength={maxLength}
      data-vita-control=""
      className={autoGrow ? growingTextareaClassName : textareaClassName}
      onChange={(event) => {
        onChange(event.target.value);
      }}
    />
  );
}

function FieldMarker({
  required,
  mode,
}: {
  required: boolean;
  mode: ReturnType<typeof useFormMarkerMode>;
}): ReactElement | null {
  if (mode === 'required' && required) {
    return (
      <span aria-hidden="true" className="text-muted">
        {' '}
        *
      </span>
    );
  }
  if (mode === 'optional' && !required) {
    return <span className="text-muted"> (optional)</span>;
  }
  return null;
}

function floatingLabelClassName(
  raised: boolean,
  kind: 'single' | 'multiline',
): string {
  return classes(
    'pointer-events-none absolute left-3 z-10 max-w-[calc(100%-1.5rem)] truncate bg-surface px-1 font-medium text-muted',
    'motion-safe:transition-[top,transform,font-size,color] motion-safe:duration-150',
    raised
      ? 'top-0 -translate-y-1/2 text-xs'
      : kind === 'multiline'
        ? 'top-4 translate-y-0 text-base'
        : 'top-1/2 -translate-y-1/2 text-base',
  );
}

function readControlFloatState(root: HTMLElement): {
  filled: boolean;
  alwaysRaised: boolean;
} {
  const control = findFloatControl(root);
  if (control === null) {
    return { filled: false, alwaysRaised: false };
  }
  if (control.dataset.float === 'always') {
    return { filled: true, alwaysRaised: true };
  }
  if (control instanceof HTMLInputElement) {
    if (ALWAYS_RAISED_INPUT_TYPES.has(control.type)) {
      return { filled: true, alwaysRaised: true };
    }
    return {
      filled: control.value !== '' || isAutofilled(control),
      alwaysRaised: false,
    };
  }
  if (control instanceof HTMLTextAreaElement) {
    return { filled: control.value !== '', alwaysRaised: false };
  }
  if (control instanceof HTMLSelectElement) {
    return {
      filled: control.value !== '' || control.selectedIndex >= 0,
      alwaysRaised: control.options.length > 0,
    };
  }
  if (control instanceof HTMLButtonElement) {
    if (control.dataset.filled === 'true') {
      return { filled: true, alwaysRaised: false };
    }
    return { filled: false, alwaysRaised: false };
  }
  return { filled: false, alwaysRaised: false };
}

function findFloatControl(root: HTMLElement): HTMLElement | null {
  const preferred = root.querySelector<HTMLElement>('[data-vita-control]');
  if (preferred !== null) {
    return preferred;
  }
  const input = root.querySelector<HTMLElement>(
    'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="file"])',
  );
  if (input !== null) {
    return input;
  }
  const textarea = root.querySelector('textarea');
  if (textarea !== null) {
    return textarea;
  }
  const select = root.querySelector('select');
  if (select !== null) {
    return select;
  }
  return root.querySelector('button[aria-haspopup="listbox"]');
}

function isAutofilled(
  control: HTMLInputElement | HTMLTextAreaElement,
): boolean {
  try {
    return control.matches(':-webkit-autofill') || control.matches(':autofill');
  } catch {
    return false;
  }
}
