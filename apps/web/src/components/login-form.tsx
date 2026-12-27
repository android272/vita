'use client';

import { isAbortError } from '@vita/core';
import { Form } from '@vita/ui';
import { useState, type FormEvent, type ReactElement } from 'react';
import { validateLoginForm, type LoginFieldErrors } from '../lib/account-form';
import { loginErrorMessage } from '../lib/api-error-message';
import { safeNextPath } from '../lib/auth-routes';
import { usePageTitle } from '../lib/page-title';
import {
  FieldStack,
  FormAlert,
  TextField,
  primaryButtonClassName,
} from './form-controls';
import { useVita } from './vita-context';

export function LoginForm(): ReactElement {
  usePageTitle('Sign in');
  const { client, signIn } = useVita();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<LoginFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const result = validateLoginForm({ identifier, password });
    if (!result.ok) {
      setErrors(result.errors);
      setFormError(null);
      return;
    }
    setErrors({});
    setFormError(null);
    setSubmitting(true);
    try {
      const signedIn = await client.login(result.value);
      const next =
        safeNextPath(new URLSearchParams(window.location.search).get('next')) ??
        '/';
      signIn(signedIn, next);
    } catch (error: unknown) {
      if (isAbortError(error)) {
        return;
      }
      setFormError(loginErrorMessage(error));
      setSubmitting(false);
    }
  }

  return (
    <Form
      markerMode="none"
      className="flex flex-col gap-6"
      aria-busy={submitting}
      onSubmit={(event) => {
        void onSubmit(event);
      }}
      noValidate
    >
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">Sign in</h1>
        <p className="leading-7 text-muted">
          Use the email or username for your Vita account.
        </p>
      </div>
      <FormAlert message={formError} />
      <FieldStack>
        <TextField
          id="login-identifier"
          name="identifier"
          label="Email or username"
          autoComplete="username"
          spellCheck={false}
          required
          value={identifier}
          error={errors.identifier}
          onChange={setIdentifier}
        />
        <TextField
          id="login-password"
          name="password"
          label="Password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          error={errors.password}
          onChange={setPassword}
        />
      </FieldStack>
      <button
        type="submit"
        className={primaryButtonClassName}
        disabled={submitting}
      >
        {submitting ? 'Signing in' : 'Sign in'}
      </button>
    </Form>
  );
}
