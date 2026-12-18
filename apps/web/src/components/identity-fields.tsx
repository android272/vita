import type { AccountFieldErrors } from '../lib/account-form';
import type { ReactElement } from 'react';
import { TextField } from './form-controls';

export interface IdentityFieldsProps {
  idPrefix: string;
  email: string;
  username: string;
  errors: AccountFieldErrors;
  onEmail: (value: string) => void;
  onUsername: (value: string) => void;
}

export function IdentityFields({
  idPrefix,
  email,
  username,
  errors,
  onEmail,
  onUsername,
}: IdentityFieldsProps): ReactElement {
  const hintId = `${idPrefix}-identity-hint`;
  const errorId = `${idPrefix}-identity-error`;
  const describedBy =
    errors.identity === undefined ? hintId : `${hintId} ${errorId}`;

  return (
    <fieldset className="flex flex-col gap-4" aria-describedby={describedBy}>
      <legend className="text-sm font-medium">Sign-in name</legend>
      <p id={hintId} className="text-sm leading-5 text-muted">
        Enter an email, a username, or both.
      </p>
      {errors.identity === undefined ? null : (
        <p id={errorId} role="alert" className="text-sm font-medium">
          {errors.identity}
        </p>
      )}
      <TextField
        id={`${idPrefix}-email`}
        name="email"
        label="Email"
        type="email"
        autoComplete="email"
        spellCheck={false}
        value={email}
        error={errors.email}
        onChange={onEmail}
      />
      <TextField
        id={`${idPrefix}-username`}
        name="username"
        label="Username"
        autoComplete="username"
        spellCheck={false}
        value={username}
        error={errors.username}
        onChange={onUsername}
      />
    </fieldset>
  );
}
