import {
  PASSWORD_MIN_LENGTH,
  type AccountFieldErrors,
  type PasswordChoice,
} from '../lib/account-form';
import type { ReactElement } from 'react';
import { TextField } from './form-controls';

export interface PasswordFieldsProps {
  idPrefix: string;
  choice: PasswordChoice;
  password: string;
  confirmPassword: string;
  errors: AccountFieldErrors;
  onChoice: (choice: PasswordChoice) => void;
  onPassword: (value: string) => void;
  onConfirm: (value: string) => void;
}

export function PasswordFields({
  idPrefix,
  choice,
  password,
  confirmPassword,
  errors,
  onChoice,
  onPassword,
  onConfirm,
}: PasswordFieldsProps): ReactElement {
  const generateId = `${idPrefix}-password-generate`;
  const chooseId = `${idPrefix}-password-choose`;

  return (
    <fieldset
      className="flex flex-col gap-3"
      aria-describedby={`${idPrefix}-password-hint`}
    >
      <legend className="text-sm font-medium">Password</legend>
      <p
        id={`${idPrefix}-password-hint`}
        className="text-sm leading-5 text-muted"
      >
        Generate one and Vita shows it once, or set a password of at least{' '}
        {PASSWORD_MIN_LENGTH} characters.
      </p>
      <div className="flex flex-col gap-2">
        <label
          htmlFor={generateId}
          className="flex min-h-12 items-center gap-3"
        >
          <input
            id={generateId}
            type="radio"
            name={`${idPrefix}-password-choice`}
            value="generate"
            checked={choice === 'generate'}
            onChange={() => {
              onChoice('generate');
            }}
          />
          Generate a password and show it once
        </label>
        <label htmlFor={chooseId} className="flex min-h-12 items-center gap-3">
          <input
            id={chooseId}
            type="radio"
            name={`${idPrefix}-password-choice`}
            value="choose"
            checked={choice === 'choose'}
            onChange={() => {
              onChoice('choose');
            }}
          />
          Set a password
        </label>
      </div>
      {choice === 'choose' ? (
        <>
          <TextField
            id={`${idPrefix}-password`}
            name="password"
            label="Password"
            type="password"
            autoComplete="new-password"
            required
            value={password}
            error={errors.password}
            onChange={onPassword}
          />
          <TextField
            id={`${idPrefix}-confirm-password`}
            name="confirmPassword"
            label="Confirm password"
            type="password"
            autoComplete="new-password"
            required
            value={confirmPassword}
            error={errors.confirmPassword}
            onChange={onConfirm}
          />
        </>
      ) : null}
    </fieldset>
  );
}
