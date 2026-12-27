'use client';

import {
  isAbortError,
  type CreatedUserResult,
  type PasswordResetResult,
  type UserAccount,
  type UserRole,
} from '@vita/core';
import { ErrorState, Form, LoadingState } from '@vita/ui';
import { useEffect, useState, type FormEvent, type ReactElement } from 'react';
import {
  DISPLAY_NAME_MAX_LENGTH,
  roleLabel,
  validateCreateUserForm,
  validateResetPasswordForm,
  validateUpdateUserForm,
  type AccountFieldErrors,
  type PasswordChoice,
} from '../lib/account-form';
import { apiErrorMessage } from '../lib/api-error-message';
import { usePageTitle } from '../lib/page-title';
import {
  FieldStack,
  FormAlert,
  FormStatus,
  TextField,
  primaryButtonClassName,
  secondaryButtonClassName,
} from './form-controls';
import { IdentityFields } from './identity-fields';
import { OneTimePassword } from './one-time-password';
import { PasswordFields } from './password-fields';
import { useSession } from './vita-context';

interface IssuedPassword {
  accountLabel: string;
  password: string;
}

interface AddDraft {
  displayName: string;
  email: string;
  username: string;
  role: UserRole;
  passwordChoice: PasswordChoice;
  password: string;
  confirmPassword: string;
}

const EMPTY_ADD: AddDraft = {
  displayName: '',
  email: '',
  username: '',
  role: 'MEMBER',
  passwordChoice: 'generate',
  password: '',
  confirmPassword: '',
};

type UserPanel =
  | { kind: 'edit'; id: string }
  | { kind: 'reset'; id: string }
  | { kind: 'deactivate'; id: string };

export function UsersScreen(): ReactElement {
  usePageTitle('Users');
  const { client, profile, refreshProfile } = useSession();
  const [users, setUsers] = useState<readonly UserAccount[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [panel, setPanel] = useState<UserPanel | null>(null);
  const [issued, setIssued] = useState<IssuedPassword | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      setLoading(true);
      try {
        const list = await client.listUsers(controller.signal);
        if (controller.signal.aborted) {
          return;
        }
        setUsers(list);
        setLoadError(null);
      } catch (error: unknown) {
        if (controller.signal.aborted || isAbortError(error)) {
          return;
        }
        setLoadError(apiErrorMessage(error, 'Could not load people.'));
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    })();
    return () => {
      controller.abort();
    };
  }, [client, reloadKey]);

  function replaceUser(next: UserAccount): void {
    setUsers((current) =>
      current === null
        ? [next]
        : current.map((user) => (user.id === next.id ? next : user)),
    );
  }

  async function afterSelfChange(userId: string): Promise<void> {
    if (userId === profile.user.id) {
      await refreshProfile();
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">Users</h1>
        <p className="leading-7 text-muted">
          People who can sign in to this Vita server. Everyone here belongs to
          the household. Inactive people stay on the list and cannot sign in.
        </p>
      </div>
      {issued === null ? null : (
        <div className="flex flex-col gap-3">
          <OneTimePassword
            password={issued.password}
            accountLabel={issued.accountLabel}
          />
          <button
            type="button"
            className={secondaryButtonClassName}
            onClick={() => {
              setIssued(null);
            }}
          >
            Done
          </button>
        </div>
      )}
      <FormStatus message={notice} />
      {adding ? (
        <AddUserForm
          onCancel={() => {
            setAdding(false);
          }}
          onCreated={(created) => {
            setUsers((current) =>
              current === null ? [created.user] : [...current, created.user],
            );
            setAdding(false);
            if (created.password === undefined) {
              setIssued(null);
              setNotice(
                `${created.user.displayName} can sign in with the password you set.`,
              );
            } else {
              setNotice(null);
              setIssued({
                accountLabel: created.user.displayName,
                password: created.password,
              });
            }
          }}
        />
      ) : (
        <button
          type="button"
          className={primaryButtonClassName}
          onClick={() => {
            setNotice(null);
            setAdding(true);
          }}
        >
          Add user
        </button>
      )}
      {loading && users === null ? (
        <LoadingState label="Loading people" />
      ) : null}
      {loadError !== null && users === null ? (
        <ErrorState
          title="Could not load people"
          message={loadError}
          onRetry={() => {
            setReloadKey((current) => current + 1);
          }}
        />
      ) : null}
      {users === null ? null : users.length === 0 ? (
        <p>No accounts yet.</p>
      ) : (
        <ul className="flex flex-col gap-4" aria-label="People">
          {users.map((user) => (
            <UserCard
              key={user.id}
              user={user}
              self={user.id === profile.user.id}
              panel={panel?.id === user.id ? panel.kind : null}
              onEdit={() => {
                setPanel({ kind: 'edit', id: user.id });
              }}
              onReset={() => {
                setPanel({ kind: 'reset', id: user.id });
              }}
              onDeactivate={() => {
                setPanel({ kind: 'deactivate', id: user.id });
              }}
              onClose={() => {
                setPanel(null);
              }}
              onUpdated={async (next) => {
                replaceUser(next);
                setPanel(null);
                await afterSelfChange(next.id);
              }}
              onPasswordReset={(reset) => {
                replaceUser(reset.user);
                setPanel(null);
                if (reset.password === undefined) {
                  setIssued(null);
                  setNotice(
                    `Password updated for ${reset.user.displayName}. Their open sessions were signed out.`,
                  );
                } else {
                  setNotice(null);
                  setIssued({
                    accountLabel: reset.user.displayName,
                    password: reset.password,
                  });
                }
              }}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function AddUserForm({
  onCancel,
  onCreated,
}: {
  onCancel: () => void;
  onCreated: (created: CreatedUserResult) => void;
}): ReactElement {
  const { client } = useSession();
  const [draft, setDraft] = useState<AddDraft>(EMPTY_ADD);
  const [errors, setErrors] = useState<AccountFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function update(patch: Partial<AddDraft>): void {
    setDraft((current) => ({ ...current, ...patch }));
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const parsed = validateCreateUserForm(draft);
    if (!parsed.ok) {
      setErrors(parsed.errors);
      setFormError(null);
      return;
    }
    setErrors({});
    setFormError(null);
    setSubmitting(true);
    try {
      const created = await client.createUser(parsed.value);
      onCreated(created);
    } catch (error: unknown) {
      if (isAbortError(error)) {
        return;
      }
      setFormError(apiErrorMessage(error, 'Could not add that person.'));
      setSubmitting(false);
    }
  }

  return (
    <Form
      markerMode="optional"
      className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-4"
      aria-busy={submitting}
      noValidate
      onSubmit={(event) => {
        void onSubmit(event);
      }}
    >
      <h2 className="text-xl font-semibold">Add user</h2>
      <p className="text-sm leading-5 text-muted">
        They join this household. Leave the password on generate to receive a
        one-time password.
      </p>
      <FormAlert message={formError} />
      <FieldStack>
        <TextField
          id="add-display-name"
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
          idPrefix="add"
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
        <RoleField
          id="add-role"
          value={draft.role}
          error={errors.role}
          onChange={(role) => {
            update({ role });
          }}
        />
        <PasswordFields
          idPrefix="add"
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
      <div className="flex flex-wrap gap-3">
        <button
          type="submit"
          className={primaryButtonClassName}
          disabled={submitting}
        >
          {submitting ? 'Adding user' : 'Add user'}
        </button>
        <button
          type="button"
          className={secondaryButtonClassName}
          onClick={onCancel}
        >
          Cancel
        </button>
      </div>
    </Form>
  );
}

function UserCard({
  user,
  self,
  panel,
  onEdit,
  onReset,
  onDeactivate,
  onClose,
  onUpdated,
  onPasswordReset,
}: {
  user: UserAccount;
  self: boolean;
  panel: UserPanel['kind'] | null;
  onEdit: () => void;
  onReset: () => void;
  onDeactivate: () => void;
  onClose: () => void;
  onUpdated: (user: UserAccount) => Promise<void>;
  onPasswordReset: (result: PasswordResetResult) => void;
}): ReactElement {
  const nameId = `user-${user.id}-name`;
  return (
    <li className="rounded-lg border border-line bg-surface p-4">
      <article aria-labelledby={nameId} className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h2 id={nameId} className="text-xl font-semibold">
            {user.displayName}
            {self ? ' (you)' : ''}
          </h2>
          <p>{user.email ?? 'No email'}</p>
          <p>{user.username ?? 'No username'}</p>
          <p>Role: {roleLabel(user.role)}</p>
          <p>{user.active ? 'Active' : 'Inactive'}</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            className={secondaryButtonClassName}
            onClick={onEdit}
          >
            Edit {user.displayName}
          </button>
          <button
            type="button"
            className={secondaryButtonClassName}
            onClick={onReset}
          >
            Reset password for {user.displayName}
          </button>
          {user.active ? (
            <button
              type="button"
              className={secondaryButtonClassName}
              onClick={onDeactivate}
            >
              Deactivate {user.displayName}
            </button>
          ) : (
            <ReactivateButton user={user} onUpdated={onUpdated} />
          )}
        </div>
        {panel === 'edit' ? (
          <EditUserForm user={user} onCancel={onClose} onUpdated={onUpdated} />
        ) : null}
        {panel === 'reset' ? (
          <ResetPasswordForm
            user={user}
            onCancel={onClose}
            onReset={onPasswordReset}
          />
        ) : null}
        {panel === 'deactivate' ? (
          <DeactivateConfirm
            user={user}
            onCancel={onClose}
            onUpdated={onUpdated}
          />
        ) : null}
      </article>
    </li>
  );
}

function EditUserForm({
  user,
  onCancel,
  onUpdated,
}: {
  user: UserAccount;
  onCancel: () => void;
  onUpdated: (user: UserAccount) => Promise<void>;
}): ReactElement {
  const { client } = useSession();
  const [displayName, setDisplayName] = useState(user.displayName);
  const [role, setRole] = useState<UserRole>(user.role);
  const [errors, setErrors] = useState<AccountFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const parsed = validateUpdateUserForm({ displayName, role });
    if (!parsed.ok) {
      setErrors(parsed.errors);
      setFormError(null);
      return;
    }
    setErrors({});
    setFormError(null);
    setSubmitting(true);
    try {
      const updated = await client.updateUser(user.id, parsed.value);
      await onUpdated(updated);
    } catch (error: unknown) {
      if (isAbortError(error)) {
        return;
      }
      setFormError(apiErrorMessage(error, 'Could not update that person.'));
      setSubmitting(false);
    }
  }

  return (
    <Form
      markerMode="none"
      className="flex flex-col gap-4"
      aria-busy={submitting}
      noValidate
      onSubmit={(event) => {
        void onSubmit(event);
      }}
    >
      <FormAlert message={formError} />
      <TextField
        id={`edit-${user.id}-display-name`}
        name="displayName"
        label="Display name"
        maxLength={DISPLAY_NAME_MAX_LENGTH}
        required
        value={displayName}
        error={errors.displayName}
        onChange={setDisplayName}
      />
      <RoleField
        id={`edit-${user.id}-role`}
        value={role}
        error={errors.role}
        onChange={setRole}
      />
      <div className="flex flex-wrap gap-3">
        <button
          type="submit"
          className={primaryButtonClassName}
          disabled={submitting}
        >
          {submitting ? 'Saving' : `Save ${user.displayName}`}
        </button>
        <button
          type="button"
          className={secondaryButtonClassName}
          onClick={onCancel}
        >
          Cancel
        </button>
      </div>
    </Form>
  );
}

function ResetPasswordForm({
  user,
  onCancel,
  onReset,
}: {
  user: UserAccount;
  onCancel: () => void;
  onReset: (result: PasswordResetResult) => void;
}): ReactElement {
  const { client } = useSession();
  const [choice, setChoice] = useState<PasswordChoice>('generate');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errors, setErrors] = useState<AccountFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const parsed = validateResetPasswordForm({
      passwordChoice: choice,
      password,
      confirmPassword,
    });
    if (!parsed.ok) {
      setErrors(parsed.errors);
      setFormError(null);
      return;
    }
    setErrors({});
    setFormError(null);
    setSubmitting(true);
    try {
      const result = await client.resetUserPassword(user.id, parsed.value);
      onReset(result);
    } catch (error: unknown) {
      if (isAbortError(error)) {
        return;
      }
      setFormError(apiErrorMessage(error, 'Could not reset that password.'));
      setSubmitting(false);
    }
  }

  return (
    <Form
      markerMode="none"
      className="flex flex-col gap-4"
      aria-busy={submitting}
      noValidate
      onSubmit={(event) => {
        void onSubmit(event);
      }}
    >
      <FormAlert message={formError} />
      <p>
        This reset is recorded in {user.displayName}&apos;s access history. It
        does not grant access to their personal records.
      </p>
      <PasswordFields
        idPrefix={`reset-${user.id}`}
        choice={choice}
        password={password}
        confirmPassword={confirmPassword}
        errors={errors}
        onChoice={setChoice}
        onPassword={setPassword}
        onConfirm={setConfirmPassword}
      />
      <div className="flex flex-wrap gap-3">
        <button
          type="submit"
          className={primaryButtonClassName}
          disabled={submitting}
        >
          {submitting ? 'Saving password' : 'Save new password'}
        </button>
        <button
          type="button"
          className={secondaryButtonClassName}
          onClick={onCancel}
        >
          Cancel
        </button>
      </div>
    </Form>
  );
}

function DeactivateConfirm({
  user,
  onCancel,
  onUpdated,
}: {
  user: UserAccount;
  onCancel: () => void;
  onUpdated: (user: UserAccount) => Promise<void>;
}): ReactElement {
  const { client } = useSession();
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function deactivate(): Promise<void> {
    setFormError(null);
    setSubmitting(true);
    try {
      const updated = await client.deactivateUser(user.id);
      await onUpdated(updated);
    } catch (error: unknown) {
      if (isAbortError(error)) {
        return;
      }
      setFormError(apiErrorMessage(error, 'Could not deactivate that person.'));
      setSubmitting(false);
    }
  }

  return (
    <div
      role="group"
      aria-label={`Confirm deactivation of ${user.displayName}`}
    >
      <p className="text-sm leading-5">
        Deactivate {user.displayName}? They will not be able to sign in, and
        their open sessions will end.
      </p>
      <FormAlert message={formError} />
      <div className="mt-3 flex flex-wrap gap-3">
        <button
          type="button"
          className={primaryButtonClassName}
          disabled={submitting}
          onClick={() => {
            void deactivate();
          }}
        >
          {submitting
            ? 'Deactivating'
            : `Confirm deactivation of ${user.displayName}`}
        </button>
        <button
          type="button"
          className={secondaryButtonClassName}
          onClick={onCancel}
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

function ReactivateButton({
  user,
  onUpdated,
}: {
  user: UserAccount;
  onUpdated: (user: UserAccount) => Promise<void>;
}): ReactElement {
  const { client } = useSession();
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function reactivate(): Promise<void> {
    setFormError(null);
    setSubmitting(true);
    try {
      const updated = await client.reactivateUser(user.id);
      await onUpdated(updated);
    } catch (error: unknown) {
      if (isAbortError(error)) {
        return;
      }
      setFormError(apiErrorMessage(error, 'Could not reactivate that person.'));
      setSubmitting(false);
    }
  }

  return (
    <div>
      <button
        type="button"
        className={secondaryButtonClassName}
        disabled={submitting}
        onClick={() => {
          void reactivate();
        }}
      >
        {submitting ? 'Reactivating' : `Reactivate ${user.displayName}`}
      </button>
      <FormAlert message={formError} />
    </div>
  );
}

function RoleField({
  id,
  value,
  error,
  onChange,
}: {
  id: string;
  value: UserRole;
  error?: string;
  onChange: (role: UserRole) => void;
}): ReactElement {
  return (
    <div>
      <label htmlFor={id} className="text-sm font-medium">
        Instance role
      </label>
      <p id={`${id}-hint`} className="mt-1 text-sm leading-5 text-muted">
        Admins manage people and modules for this server. Members use the
        kitchen.
      </p>
      <select
        id={id}
        name="role"
        value={value}
        aria-invalid={error === undefined ? undefined : true}
        aria-describedby={
          error === undefined ? `${id}-hint` : `${id}-hint ${id}-error`
        }
        required
        aria-required="true"
        className="mt-1 min-h-12 w-full rounded-lg border border-line bg-surface px-3 text-base"
        onChange={(event) => {
          const next = event.target.value;
          if (next === 'ADMIN' || next === 'MEMBER') {
            onChange(next);
          }
        }}
      >
        <option value="MEMBER">Member</option>
        <option value="ADMIN">Admin</option>
      </select>
      {error === undefined ? null : (
        <p id={`${id}-error`} role="alert" className="mt-1 text-sm font-medium">
          {error}
        </p>
      )}
    </div>
  );
}
