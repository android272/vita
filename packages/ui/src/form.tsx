'use client';

import {
  createContext,
  useContext,
  type FormHTMLAttributes,
  type ReactElement,
  type ReactNode,
} from 'react';

export const FORM_MARKER_MODES = ['optional', 'required', 'none'] as const;

export type FormMarkerMode = (typeof FORM_MARKER_MODES)[number];

const FormMarkerContext = createContext<FormMarkerMode>('none');

/**
 * Marker mode for fields in the nearest form. The default is `none`, so a
 * field outside a form does not invent optional or required labels.
 */
export function useFormMarkerMode(): FormMarkerMode {
  return useContext(FormMarkerContext);
}

export interface FormMarkerProviderProps {
  mode: FormMarkerMode;
  children: ReactNode;
}

/**
 * Supplies the marker mode to nested `Field` controls. Prefer `Form` when
 * the page is rendering the `<form>` element itself.
 */
export function FormMarkerProvider({
  mode,
  children,
}: FormMarkerProviderProps): ReactElement {
  return (
    <FormMarkerContext.Provider value={mode}>
      {children}
    </FormMarkerContext.Provider>
  );
}

/**
 * Compact legend for `required` marker mode. The asterisk is decorative;
 * required fields still set `aria-required`.
 */
export function FormRequiredLegend(): ReactElement {
  return (
    <p className="text-sm text-muted">
      <span aria-hidden="true">*</span> Required
    </p>
  );
}

export interface FormProps extends FormHTMLAttributes<HTMLFormElement> {
  markerMode?: FormMarkerMode;
}

/**
 * Form with a minority-set marker mode.
 * `optional` marks only optional fields, `required` marks only required
 * fields and shows the `* Required` legend, and `none` skips markers.
 * Required controls still set `required` and `aria-required`.
 * This component does not write `localStorage`.
 */
export function Form({
  markerMode = 'none',
  children,
  ...props
}: FormProps): ReactElement {
  return (
    <FormMarkerProvider mode={markerMode}>
      <form {...props}>
        {markerMode === 'required' ? <FormRequiredLegend /> : null}
        {children}
      </form>
    </FormMarkerProvider>
  );
}
