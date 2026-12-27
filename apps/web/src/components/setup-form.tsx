'use client';

import {
  isAbortError,
  type SetupInput,
  type SetupResult,
  type UnitDimensionDefaults,
  type UnitSystem,
} from '@vita/core';
import { Button, Form, Select, type SelectOption } from '@vita/ui';
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactElement,
} from 'react';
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
  browserLocale,
  guessedSetupUnitDefaults,
  regionGuessNote,
  savedUnitSummary,
  setupPresetLabel,
  setupUnitPayload,
  sharedSetupDefault,
  withSetupDimension,
  withSetupPreset,
} from '../lib/setup-units';
import {
  UNIT_DIMENSIONS,
  dimensionLabel,
  readUnitSystem,
  type UnitDimension,
} from '../lib/unit-settings';
import { FieldStack, FormAlert, TextField } from './form-controls';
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

const EMPTY_DRAFT: SetupDraft = {
  displayName: '',
  email: '',
  username: '',
  householdName: '',
  passwordChoice: 'generate',
  password: '',
  confirmPassword: '',
};

const DEFAULT_OPTIONS: readonly SelectOption[] = [
  { value: 'IMPERIAL', label: 'Imperial' },
  { value: 'METRIC', label: 'Metric' },
];

type SetupStep = 'account' | 'units';

export function SetupForm(): ReactElement {
  usePageTitle('Set up');
  const { client, continueAfterSetup } = useVita();
  const [draft, setDraft] = useState<SetupDraft>(EMPTY_DRAFT);
  const [errors, setErrors] = useState<AccountFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<SetupResult | null>(null);
  const [step, setStep] = useState<SetupStep>('account');
  const [account, setAccount] = useState<SetupInput | null>(null);
  const [locale, setLocale] = useState<string | undefined>(undefined);
  const [defaults, setDefaults] = useState<UnitDimensionDefaults | null>(null);
  const [savedDefaults, setSavedDefaults] =
    useState<UnitDimensionDefaults | null>(null);
  const unitsHeadingRef = useRef<HTMLHeadingElement>(null);
  const accountHeadingRef = useRef<HTMLHeadingElement>(null);
  const skipAccountFocus = useRef(true);

  useEffect(() => {
    if (step === 'units') {
      unitsHeadingRef.current?.focus();
      skipAccountFocus.current = false;
      return;
    }
    if (!skipAccountFocus.current) {
      accountHeadingRef.current?.focus();
    }
  }, [step]);

  function update(patch: Partial<SetupDraft>): void {
    setDraft((current) => ({ ...current, ...patch }));
  }

  function onAccountSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const parsed = validateSetupForm(draft);
    if (!parsed.ok) {
      setErrors(parsed.errors);
      setFormError(null);
      return;
    }
    setErrors({});
    setFormError(null);
    setAccount(parsed.value);
    if (defaults === null) {
      const detected = browserLocale();
      setLocale(detected);
      setDefaults(guessedSetupUnitDefaults(detected));
    }
    setStep('units');
  }

  async function onUnitsSubmit(
    event: FormEvent<HTMLFormElement>,
  ): Promise<void> {
    event.preventDefault();
    if (account === null || defaults === null) {
      setFormError('Finish the admin account before choosing units.');
      setStep('account');
      return;
    }
    setFormError(null);
    setSubmitting(true);
    try {
      const detected = locale ?? browserLocale();
      const created = await client.setup({
        ...account,
        ...(detected === undefined ? {} : { locale: detected }),
        ...setupUnitPayload(defaults),
      });
      setSavedDefaults(defaults);
      setResult(created);
    } catch (error: unknown) {
      if (isAbortError(error)) {
        return;
      }
      setFormError(apiErrorMessage(error, 'Could not finish setup.'));
      setSubmitting(false);
    }
  }

  function changePreset(system: UnitSystem): void {
    setDefaults(withSetupPreset(system));
  }

  function changeDefault(dimension: UnitDimension, value: string): void {
    const system = readUnitSystem(value);
    if (system === null) {
      setFormError('Unit system must be Imperial or Metric.');
      return;
    }
    setFormError(null);
    setDefaults((current) =>
      current === null
        ? current
        : withSetupDimension(current, dimension, system),
    );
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
          {savedDefaults === null ? null : (
            <p className="leading-7 text-muted">
              Default units saved: {savedUnitSummary(savedDefaults)}.
            </p>
          )}
        </div>
        {result.password === undefined ? (
          <p>Use the password you chose to sign in.</p>
        ) : (
          <OneTimePassword
            password={result.password}
            accountLabel={result.user.displayName}
          />
        )}
        <Button type="button" onClick={continueAfterSetup}>
          Continue to sign in
        </Button>
      </section>
    );
  }

  if (step === 'units' && defaults !== null) {
    const allSame = sharedSetupDefault(defaults);
    return (
      <Form
        markerMode="none"
        className="flex flex-col gap-6"
        aria-busy={submitting}
        noValidate
        onSubmit={(event) => {
          void onUnitsSubmit(event);
        }}
      >
        <div className="flex flex-col gap-2">
          <h1
            ref={unitsHeadingRef}
            tabIndex={-1}
            className="text-3xl font-semibold tracking-tight"
          >
            Default units
          </h1>
          <p className="leading-7 text-muted">
            Choose Imperial or Metric for volume, weight, and length. You can
            change these later in Settings.
          </p>
          <p className="leading-7 text-muted">{regionGuessNote(locale)}</p>
        </div>
        <FormAlert message={formError} />
        {formError === 'Setup is already complete.' ? (
          <Button type="button" onClick={continueAfterSetup}>
            Continue to sign in
          </Button>
        ) : null}
        <fieldset
          aria-busy={submitting ? true : undefined}
          className="flex flex-col gap-4 border-0 p-0"
        >
          <legend className="sr-only">Default units</legend>
          <div className="flex flex-wrap gap-2">
            <Button
              variant={allSame === 'IMPERIAL' ? 'primary' : 'secondary'}
              aria-pressed={allSame === 'IMPERIAL'}
              disabled={submitting}
              onClick={() => {
                changePreset('IMPERIAL');
              }}
            >
              {setupPresetLabel('IMPERIAL', allSame === 'IMPERIAL')}
            </Button>
            <Button
              variant={allSame === 'METRIC' ? 'primary' : 'secondary'}
              aria-pressed={allSame === 'METRIC'}
              disabled={submitting}
              onClick={() => {
                changePreset('METRIC');
              }}
            >
              {setupPresetLabel('METRIC', allSame === 'METRIC')}
            </Button>
          </div>
          {UNIT_DIMENSIONS.map((dimension) => (
            <Select
              key={dimension}
              id={`setup-${dimension}`}
              label={dimensionLabel(dimension)}
              value={defaults[dimension]}
              options={DEFAULT_OPTIONS}
              disabled={submitting}
              onChange={(value) => {
                changeDefault(dimension, value);
              }}
            />
          ))}
        </fieldset>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            disabled={submitting}
            onClick={() => {
              setFormError(null);
              setStep('account');
            }}
          >
            Back
          </Button>
          <Button type="submit" pending={submitting}>
            {submitting ? 'Creating the account' : 'Create admin account'}
          </Button>
        </div>
      </Form>
    );
  }

  return (
    <Form
      markerMode="none"
      className="flex flex-col gap-6"
      noValidate
      onSubmit={onAccountSubmit}
    >
      <div className="flex flex-col gap-2">
        <h1
          ref={accountHeadingRef}
          tabIndex={-1}
          className="text-3xl font-semibold tracking-tight"
        >
          Set up Vita
        </h1>
        <p className="leading-7 text-muted">
          Create the admin account and name the household. People you add later
          join this household.
        </p>
      </div>
      <FormAlert message={formError} />
      {formError === 'Setup is already complete.' ? (
        <Button type="button" onClick={continueAfterSetup}>
          Continue to sign in
        </Button>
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
      <Button type="submit">Continue</Button>
    </Form>
  );
}
