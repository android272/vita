'use client';

import { isAbortError, type SetupResult } from '@vita/core';
import { Form } from '@vita/ui';
import { useState, type FormEvent, type ReactElement } from 'react';
import {
  DISPLAY_NAME_MAX_LENGTH,
  HOUSEHOLD_NAME_MAX_LENGTH,
  validateSetupForm,
  type AccountFieldErrors,
  type PasswordChoice,
} from '../lib/account-form';
import { apiErrorMessage } from '../lib/api-error-message';
import { usePageTitle } from '../lib/page-title';
import {
  FieldStack,
  FormAlert,
  TextField,
  primaryButtonClassName,
} from './form-controls';
import { IdentityFields } from './identity-fields';
import { OneTimePassword } from './one-time-password';
import { PasswordFields } from './password-fields';
import { useVita } from './vita-context';

interface SetupDraft {
  displayName: string;
  email: string;
  username: string;
  householdName: string;
  passwordChoice: PasswordChoice;
  password: string;
  confirmPassword: string;
}

function browserLocale(): string | undefined {
  if (typeof navigator === 'undefined') {
    return undefined;
  }
  const language = navigator.language;
  if (typeof language !== 'string') {
    return undefined;
  }
  const trimmed = language.trim();
  return trimmed === '' ? undefined : trimmed;
}

const EMPTY_DRAFT: SetupDraft = {
  displayName: '',
  email: '',
  username: '',
  householdName: '',
  passwordChoice: 'generate',
  password: '',
  confirmPassword: '',
};

export function SetupForm(): ReactElement {
  usePageTitle('Set up');
  const { client, continueAfterSetup } = useVita();
  const [draft, setDraft] = useState<SetupDraft>(EMPTY_DRAFT);
  const [errors, setErrors] = useState<AccountFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<SetupResult | null>(null);

  function update(patch: Partial<SetupDraft>): void {
    setDraft((current) => ({ ...current, ...patch }));
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const parsed = validateSetupForm(draft);
    if (!parsed.ok) {
      setErrors(parsed.errors);
      setFormError(null);
      return;
    }
    setErrors({});
    setFormError(null);
    setSubmitting(true);
    try {
      const locale = browserLocale();
      const created = await client.setup(
        locale === undefined ? parsed.value : { ...parsed.value, locale },
      );
      setResult(created);
    } catch (error: unknown) {
      if (isAbortError(error)) {
        return;
      }
      setFormError(apiErrorMessage(error, 'Could not finish setup.'));
      setSubmitting(false);
    }
  }

  if (result !== null) {
    return (
      <section className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl font-semibold tracking-tight">
            Vita is ready
          </h1>
          <p className="leading-7 text-muted">
            {result.user.displayName} is the admin for {result.household.name}.
            Sign in next. This server has one household.
          </p>
        </div>
        {result.password === undefined ? (
          <p>Use the password you chose to sign in.</p>
        ) : (
          <OneTimePassword
            password={result.password}
            accountLabel={result.user.displayName}
          />
        )}
        <button
          type="button"
          className={primaryButtonClassName}
          onClick={continueAfterSetup}
        >
          Continue to sign in
        </button>
      </section>
    );
  }

  return (
    <Form
      markerMode="none"
      className="flex flex-col gap-6"
      aria-busy={submitting}
      noValidate
      onSubmit={(event) => {
        void onSubmit(event);
      }}
    >
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">Set up Vita</h1>
        <p className="leading-7 text-muted">
          Create the admin account and name the household. People you add later
          join this household.
        </p>
      </div>
      <FormAlert message={formError} />
      {formError === 'Setup is already complete.' ? (
        <button
          type="button"
          className={primaryButtonClassName}
          onClick={continueAfterSetup}
        >
          Continue to sign in
        </button>
      ) : null}
      <FieldStack>
        <TextField
          id="setup-display-name"
          name="displayName"
          label="Display name"
          autoComplete="name"
          maxLength={DISPLAY_NAME_MAX_LENGTH}
          required
          value={draft.displayName}
          error={errors.displayName}
          onChange={(displayName) => {
            update({ displayName });
          }}
        />
        <IdentityFields
          idPrefix="setup"
          email={draft.email}
          username={draft.username}
          errors={errors}
          onEmail={(email) => {
            update({ email });
          }}
          onUsername={(username) => {
            update({ username });
          }}
        />
        <TextField
          id="setup-household-name"
          name="householdName"
          label="Household name"
          hint="The name of the kitchen this Vita server keeps."
          autoComplete="organization"
          maxLength={HOUSEHOLD_NAME_MAX_LENGTH}
          required
          value={draft.householdName}
          error={errors.householdName}
          onChange={(householdName) => {
            update({ householdName });
          }}
        />
        <PasswordFields
          idPrefix="setup"
          choice={draft.passwordChoice}
          password={draft.password}
          confirmPassword={draft.confirmPassword}
          errors={errors}
          onChoice={(passwordChoice) => {
            update({ passwordChoice });
          }}
          onPassword={(password) => {
            update({ password });
          }}
          onConfirm={(confirmPassword) => {
            update({ confirmPassword });
          }}
        />
      </FieldStack>
      <button
        type="submit"
        className={primaryButtonClassName}
        disabled={submitting}
      >
        {submitting ? 'Creating the account' : 'Create admin account'}
      </button>
    </Form>
  );
}
