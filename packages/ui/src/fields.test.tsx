import { render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { describe, expect, it } from 'vitest';
import { Checkbox } from './checkbox.js';
import { Field, FieldError } from './field.js';
import { Input, Textarea } from './field.js';
import { Form } from './form.js';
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

describe('Floating labels', () => {
  it('rests inside an empty field and rises on focus, fill, and blur with a value', async () => {
    const user = userEvent.setup();
    render(<NameField />);

    const input = screen.getByRole('textbox', { name: /Name/ });
    const label = floatingLabel('name');
    expect(label.getAttribute('data-float')).toBe('resting');
    expect(input.getAttribute('placeholder')).toBe('Your name');

    await user.click(input);
    expect(document.activeElement).toBe(input);
    await user.keyboard('O');
    expect(
      (screen.getByRole('textbox', { name: /Name/ }) as HTMLInputElement).value,
    ).toBe('O');
    await user.keyboard('ats');
    await user.tab();
    expect(floatingLabel('name').getAttribute('data-float')).toBe('raised');
    expect(
      (screen.getByRole('textbox', { name: /Name/ }) as HTMLInputElement).value,
    ).toBe('Oats');
  });

  it('shows an example placeholder only after the label has moved up', async () => {
    const user = userEvent.setup();
    render(
      <Input
        id="expiry"
        label="Expiry date"
        value=""
        placeholder="YYYY-MM-DD"
        onChange={() => undefined}
      />,
    );

    const input = screen.getByRole('textbox', { name: 'Expiry date' });
    expect(input.getAttribute('placeholder')).toBe('YYYY-MM-DD');
    expect(floatingLabel('expiry').getAttribute('data-float')).toBe('resting');
    await user.click(input);
    expect(document.activeElement).toBe(input);
    expect(input.closest('.vita-field')).toBeTruthy();
  });

  it('raises the label for a filled field and keeps the optional marker', () => {
    render(
      <Form markerMode="optional" aria-label="Pantry">
        <Input
          id="note"
          label="Note"
          value="Use soon"
          onChange={() => undefined}
        />
      </Form>,
    );

    const label = floatingLabel('note');
    expect(label.getAttribute('data-float')).toBe('raised');
    expect(label.textContent).toContain('Note');
    expect(label.textContent).toContain('(optional)');
    expect(
      screen.getByRole('textbox', { name: 'Note (optional)' }),
    ).toBeTruthy();
  });

  it('keeps the required marker on the floating label', () => {
    render(
      <Form markerMode="required" aria-label="Recipe">
        <Input
          id="title"
          label="Title"
          value=""
          required
          onChange={() => undefined}
        />
      </Form>,
    );

    const label = floatingLabel('title');
    expect(label.getAttribute('data-float')).toBe('resting');
    expect(label.textContent).toContain('*');
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveProperty(
      'required',
      true,
    );
  });

  it('raises the label when the control is autofilled', async () => {
    render(
      <Field id="email" label="Email">
        {(field) => <input {...field} defaultValue="" autoComplete="email" />}
      </Field>,
    );

    const input = screen.getByRole('textbox', {
      name: 'Email',
    }) as HTMLInputElement;
    expect(floatingLabel('email').getAttribute('data-float')).toBe('resting');
    input.value = 'cook@example.com';
    input.dispatchEvent(new Event('change', { bubbles: true }));
    expect(await screen.findByDisplayValue('cook@example.com')).toBeTruthy();
    await waitFor(() => {
      expect(floatingLabel('email').getAttribute('data-float')).toBe('raised');
    });
  });

  it('keeps the label raised for a date control that always shows content', () => {
    render(
      <Field id="day" label="Day" alwaysRaised>
        {(field) => <input {...field} type="date" defaultValue="2026-12-28" />}
      </Field>,
    );

    expect(floatingLabel('day').getAttribute('data-float')).toBe('raised');
    expect(screen.getByLabelText('Day')).toBeTruthy();
  });

  it('hides a select placeholder until the label rises', async () => {
    const user = userEvent.setup();
    render(<EmptyLocationField />);

    const button = screen.getByRole('button', { name: 'Location' });
    expect(floatingLabel('empty-location').getAttribute('data-float')).toBe(
      'resting',
    );
    expect(button.querySelector('.vita-field-placeholder')?.textContent).toBe(
      'Choose a location',
    );

    await user.click(button);
    expect(screen.getByRole('listbox')).toBeTruthy();
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Location' }));
    await user.keyboard('{Enter}');
    expect(floatingLabel('empty-location').getAttribute('data-float')).toBe(
      'raised',
    );
    expect(
      screen.getByRole('button', { name: 'Location' }).textContent,
    ).toContain('Pantry');
  });

  it('keeps a row number in the accessible name without changing the visible label', () => {
    render(
      <Input
        id="quantity"
        label="Quantity"
        labelContext="for ingredient 1"
        value=""
        onChange={() => undefined}
      />,
    );

    const label = floatingLabel('quantity');
    expect(label.childNodes[0]?.textContent).toBe('Quantity');
    expect(label.querySelector('.sr-only')?.textContent).toBe(
      ' for ingredient 1',
    );
    expect(
      screen.getByRole('textbox', { name: 'Quantity for ingredient 1' }),
    ).toBeTruthy();
  });

  it('grows an auto-grow textarea from two rows as the value lengthens', () => {
    const { rerender } = render(
      <Textarea
        id="note"
        label="Note"
        value=""
        rows={2}
        autoGrow
        onChange={() => undefined}
      />,
    );

    const note = screen.getByRole('textbox', {
      name: 'Note',
    }) as HTMLTextAreaElement;
    expect(note.getAttribute('rows')).toBe('2');
    Object.defineProperty(note, 'scrollHeight', {
      configurable: true,
      get: () => 96,
    });
    rerender(
      <Textarea
        id="note"
        label="Note"
        value={'Line one\nLine two\nLine three'}
        rows={2}
        autoGrow
        onChange={() => undefined}
      />,
    );
    expect(
      (screen.getByRole('textbox', { name: 'Note' }) as HTMLTextAreaElement)
        .style.height,
    ).toBe('96px');
  });

  it('moves the description below the field so it does not sit on the label', () => {
    render(
      <Input
        id="servings"
        label="Servings"
        value=""
        description="A number or fraction, such as 1 1/2."
        onChange={() => undefined}
      />,
    );

    const field = document.getElementById('servings')?.closest('.vita-field');
    const description = document.getElementById('servings-description');
    expect(field).toBeTruthy();
    expect(description).toBeTruthy();
    if (field === undefined || field === null || description === null) {
      throw new Error('Expected the servings field and its description.');
    }
    expect(
      Boolean(
        field.compareDocumentPosition(description) &
        Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true);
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

function floatingLabel(id: string): HTMLElement {
  const label = document.getElementById(`${id}-label`);
  if (label === null) {
    throw new Error(`Missing floating label for ${id}.`);
  }
  return label;
}

function NameField(): ReactElement {
  const [value, setValue] = useState('');
  return (
    <Input
      id="name"
      label="Name"
      value={value}
      onChange={setValue}
      description="Shown on the recipe."
      placeholder="Your name"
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

function EmptyLocationField(): ReactElement {
  const [value, setValue] = useState('');
  return (
    <Select
      id="empty-location"
      label="Location"
      value={value}
      options={locations}
      placeholder="Choose a location"
      onChange={setValue}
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
