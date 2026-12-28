import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { describe, expect, it } from 'vitest';
import { Checkbox } from './checkbox.js';
import { FieldError } from './field.js';
import { Input, Textarea } from './field.js';
import { Select, type SelectOption } from './select.js';
import { Switch } from './switch.js';

describe('Input', () => {
  it('types a value and clears the error', async () => {
    const user = userEvent.setup();
    render(<NameField />);

    const input = screen.getByRole('textbox', { name: /Name/ });
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-required')).toBe('true');
    expect(screen.queryByText('(required)')).toBeNull();
    expect(screen.getByRole('alert').textContent).toContain(
      'Name is required.',
    );
    expect(
      screen
        .getByRole('alert')
        .querySelector('svg')
        ?.getAttribute('aria-hidden'),
    ).toBe('true');

    await user.click(input);
    await user.keyboard('Oats');
    expect(
      (screen.getByRole('textbox', { name: /Name/ }) as HTMLInputElement).value,
    ).toBe('Oats');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('passes a datalist id through to the native input', () => {
    render(
      <Input
        id="time-name"
        label="Time name"
        value=""
        list="time-names"
        onChange={() => undefined}
      />,
    );
    expect(
      screen.getByRole('combobox', { name: /Time name/ }).getAttribute('list'),
    ).toBe('time-names');
  });
});

describe('Textarea', () => {
  it('types a value and clears the error', async () => {
    const user = userEvent.setup();
    render(<NoteField />);

    const input = screen.getByRole('textbox', { name: /Notes/ });
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-required')).toBe('true');
    expect(screen.queryByText('(required)')).toBeNull();
    expect(screen.getByRole('alert').textContent).toContain(
      'Notes are required.',
    );
    await user.click(input);
    await user.keyboard('Simmer{Enter}the chili');
    expect(
      (screen.getByRole('textbox', { name: /Notes/ }) as HTMLTextAreaElement)
        .value,
    ).toBe('Simmer\nthe chili');
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('FieldError', () => {
  it('pairs an icon with the error sentence', () => {
    render(<FieldError id="name-error">Name is required.</FieldError>);
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Name is required.');
    expect(alert.querySelector('svg')?.getAttribute('aria-hidden')).toBe(
      'true',
    );
  });
});

describe('Select', () => {
  it('chooses an option from the keyboard', async () => {
    const user = userEvent.setup();
    render(<LocationField options={locations} />);

    await user.click(screen.getByRole('button', { name: 'Location' }));
    expect(
      screen
        .getByRole('option', { name: /Pantry/ })
        .getAttribute('aria-selected'),
    ).toBe('true');
    await user.keyboard('{ArrowDown}');
    await user.keyboard('{Enter}');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Location' }).textContent,
    ).toContain('Fridge');
  });

  it('shows an empty list and a field error without changing the value', async () => {
    const user = userEvent.setup();
    render(<LocationField options={[]} error="Choose a location." />);

    expect(screen.getByRole('alert').textContent).toContain(
      'Choose a location.',
    );
    await user.click(screen.getByRole('button', { name: 'Location' }));
    expect(screen.getByRole('status').textContent).toContain('No options.');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Location' }).textContent,
    ).toContain('No options');
  });
});

describe('Checkbox', () => {
  it('toggles from the keyboard and shows an error', async () => {
    const user = userEvent.setup();
    render(<StockField />);

    const box = screen.getByRole('checkbox', { name: 'In stock' });
    expect(screen.getByRole('alert').textContent).toContain(
      'Choose a stock state.',
    );
    box.focus();
    await user.keyboard(' ');
    expect(
      (screen.getByRole('checkbox', { name: 'In stock' }) as HTMLInputElement)
        .checked,
    ).toBe(true);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('Switch', () => {
  it('toggles from the keyboard and shows an error', async () => {
    const user = userEvent.setup();
    render(<RestockField />);

    const control = screen.getByRole('switch', { name: /Restock pantry/ });
    expect(control.getAttribute('aria-checked')).toBe('false');
    expect(control.textContent).toContain('Off');
    expect(screen.getByRole('alert').textContent).toContain(
      'Could not save restock.',
    );
    await user.tab();
    await user.keyboard('{Enter}');
    expect(
      screen
        .getByRole('switch', { name: /Restock pantry/ })
        .getAttribute('aria-checked'),
    ).toBe('true');
    expect(
      screen.getByRole('switch', { name: /Restock pantry/ }).textContent,
    ).toContain('On');
  });
});

const locations: readonly SelectOption[] = [
  { value: 'pantry', label: 'Pantry' },
  { value: 'fridge', label: 'Fridge' },
];

function NameField(): ReactElement {
  const [value, setValue] = useState('');
  return (
    <Input
      id="name"
      label="Name"
      value={value}
      onChange={setValue}
      description="Shown on the recipe."
      required
      error={value === '' ? 'Name is required.' : undefined}
    />
  );
}

function NoteField(): ReactElement {
  const [value, setValue] = useState('');
  return (
    <Textarea
      id="notes"
      label="Notes"
      value={value}
      onChange={setValue}
      required
      error={value === '' ? 'Notes are required.' : undefined}
    />
  );
}

function LocationField({
  options,
  error,
}: {
  options: readonly SelectOption[];
  error?: string;
}): ReactElement {
  const [value, setValue] = useState(options[0]?.value ?? '');
  return (
    <Select
      id="location"
      label="Location"
      value={value}
      options={options}
      onChange={setValue}
      error={error}
    />
  );
}

function StockField(): ReactElement {
  const [checked, setChecked] = useState(false);
  return (
    <Checkbox
      id="stock"
      label="In stock"
      checked={checked}
      onChange={setChecked}
      error={checked ? undefined : 'Choose a stock state.'}
    />
  );
}

function RestockField(): ReactElement {
  const [checked, setChecked] = useState(false);
  return (
    <Switch
      id="restock"
      label="Restock pantry"
      checked={checked}
      onChange={setChecked}
      error="Could not save restock."
    />
  );
}
