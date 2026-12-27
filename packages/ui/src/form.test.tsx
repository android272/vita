import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Field, Input } from './field.js';
import { Form, FormMarkerProvider, FormRequiredLegend } from './form.js';
import { Select } from './select.js';

describe('Form marker modes', () => {
  it('marks only optional fields in optional mode', () => {
    render(
      <Form markerMode="optional" aria-label="Pantry item">
        <Input
          id="name"
          label="Name"
          value=""
          required
          onChange={() => undefined}
        />
        <Input
          id="expiry"
          label="Expiry date"
          value=""
          onChange={() => undefined}
        />
      </Form>,
    );

    const name = screen.getByRole('textbox', { name: 'Name' });
    expect(name).toHaveProperty('required', true);
    expect(name.getAttribute('aria-required')).toBe('true');
    expect(screen.queryByText('(required)')).toBeNull();
    expect(screen.getByText('Name').className).not.toContain('text-danger');
    expect(
      screen.getByRole('textbox', { name: 'Expiry date (optional)' }),
    ).toBeTruthy();
    expect(screen.getByText('(optional)').className).toContain('text-muted');
    expect(requiredLegend()).toBeNull();
  });

  it('marks only required fields in required mode and hides the asterisk', () => {
    render(
      <Form markerMode="required" aria-label="Recipe">
        <Input
          id="title"
          label="Title"
          value=""
          required
          onChange={() => undefined}
        />
        <Input id="tags" label="Tags" value="" onChange={() => undefined} />
        <Select
          id="unit"
          label="Unit"
          value="g"
          required
          options={[{ value: 'g', label: 'Grams' }]}
          onChange={() => undefined}
        />
      </Form>,
    );

    const legend = requiredLegend();
    expect(legend).toBeTruthy();
    expect(legend?.querySelector('[aria-hidden="true"]')).toBeTruthy();
    const title = screen.getByRole('textbox', { name: 'Title' });
    expect(title).toHaveProperty('required', true);
    expect(title.getAttribute('aria-required')).toBe('true');
    expect(
      screen
        .getByRole('button', { name: 'Unit' })
        .getAttribute('aria-required'),
    ).toBe('true');
    const marks = screen.getAllByText('*');
    expect(marks.length).toBeGreaterThan(0);
    for (const mark of marks) {
      expect(mark.getAttribute('aria-hidden')).toBe('true');
      expect(mark.className).not.toContain('text-danger');
    }
    expect(screen.getByRole('textbox', { name: 'Tags' })).toBeTruthy();
    expect(screen.queryByText('(optional)')).toBeNull();
    expect(screen.queryByText('(required)')).toBeNull();
  });

  it('skips markers in none mode and still exposes required', () => {
    render(
      <Form markerMode="none" aria-label="Sign in">
        <Input
          id="password"
          label="Password"
          type="password"
          value=""
          required
          onChange={() => undefined}
        />
      </Form>,
    );

    const password = screen.getByLabelText('Password');
    expect(password).toHaveProperty('required', true);
    expect(password.getAttribute('aria-required')).toBe('true');
    expect(screen.queryByText('(required)')).toBeNull();
    expect(screen.queryByText('(optional)')).toBeNull();
    expect(requiredLegend()).toBeNull();
  });

  it('defaults to none when a field is rendered outside a form', () => {
    render(
      <Input id="search" label="Search" value="" onChange={() => undefined} />,
    );

    expect(screen.getByRole('textbox', { name: 'Search' })).toBeTruthy();
    expect(screen.queryByText('(optional)')).toBeNull();
    expect(screen.queryByText('(required)')).toBeNull();
  });

  it('keeps validation errors in danger color', () => {
    render(
      <FormMarkerProvider mode="required">
        <FormRequiredLegend />
        <Field
          id="servings"
          label="Servings"
          required
          error="Servings is required."
        >
          {(field) => <input {...field} />}
        </Field>
      </FormMarkerProvider>,
    );

    const alert = screen.getByRole('alert');
    expect(alert.className).toContain('text-danger');
    expect(alert.textContent).toContain('Servings is required.');
    expect(screen.getByText('Servings').className).not.toContain('text-danger');
  });
});

function requiredLegend(): HTMLElement | null {
  return screen.queryByText((_, element) => {
    return element?.tagName === 'P' && element.textContent === '* Required';
  });
}
