import type { ApiClient, PantryLocationResponse } from '@vita/core';
import { Button, Form, IconButton, Input, Select, Sheet } from '@vita/ui';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useState, type FormEvent, type ReactElement } from 'react';
import { apiErrorMessage } from '../../lib/api-error-message';
import {
  moveTargetChoices,
  parentChoices,
  reorderedSiblings,
  type LocationDepth,
} from './pantry-display';

type LocationMode =
  | { kind: 'browse' }
  | { kind: 'edit'; location: PantryLocationResponse }
  | { kind: 'delete'; location: PantryLocationResponse };

export function PantryLocationSheet({
  client,
  open,
  rows,
  onClose,
  onChanged,
}: {
  client: ApiClient;
  open: boolean;
  rows: readonly LocationDepth[];
  onClose: () => void;
  onChanged: (message: string) => void;
}): ReactElement {
  const [mode, setMode] = useState<LocationMode>({ kind: 'browse' });
  const [name, setName] = useState('');
  const [parentId, setParentId] = useState('');
  const [moveTo, setMoveTo] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);
  const [nameError, setNameError] = useState<string | undefined>(undefined);
  const [pending, setPending] = useState(false);
  const locations = rows.map((row) => row.location);

  function resetBrowse(): void {
    setMode({ kind: 'browse' });
    setName('');
    setParentId('');
    setMoveTo('');
    setNameError(undefined);
    setError(undefined);
  }

  async function createLocation(
    event: FormEvent<HTMLFormElement>,
  ): Promise<void> {
    event.preventDefault();
    const trimmed = name.trim().replace(/\s+/g, ' ');
    if (trimmed === '') {
      setNameError('Name is required.');
      return;
    }
    setPending(true);
    setError(undefined);
    try {
      await client.createPantryLocation({
        name: trimmed,
        ...(parentId === '' ? {} : { parentId }),
      });
      resetBrowse();
      onChanged(`Added ${trimmed}.`);
    } catch (caught: unknown) {
      setError(apiErrorMessage(caught, 'Could not add that location.'));
    } finally {
      setPending(false);
    }
  }

  async function saveLocation(
    event: FormEvent<HTMLFormElement>,
  ): Promise<void> {
    event.preventDefault();
    if (mode.kind !== 'edit') {
      return;
    }
    const trimmed = name.trim().replace(/\s+/g, ' ');
    if (trimmed === '') {
      setNameError('Name is required.');
      return;
    }
    setPending(true);
    setError(undefined);
    try {
      await client.updatePantryLocation(mode.location.id, {
        name: trimmed,
        parentId: parentId === '' ? null : parentId,
      });
      resetBrowse();
      onChanged(`Saved ${trimmed}.`);
    } catch (caught: unknown) {
      setError(apiErrorMessage(caught, 'Could not save that location.'));
    } finally {
      setPending(false);
    }
  }

  async function move(
    location: PantryLocationResponse,
    direction: 'up' | 'down',
  ): Promise<void> {
    const changes = reorderedSiblings(locations, location.id, direction);
    if (changes === null) {
      return;
    }
    setPending(true);
    setError(undefined);
    try {
      for (const change of changes) {
        await client.updatePantryLocation(change.id, {
          sortOrder: change.sortOrder,
        });
      }
      onChanged(`Moved ${location.name}.`);
    } catch (caught: unknown) {
      setError(apiErrorMessage(caught, 'Could not reorder locations.'));
    } finally {
      setPending(false);
    }
  }

  async function removeLocation(
    event: FormEvent<HTMLFormElement>,
  ): Promise<void> {
    event.preventDefault();
    if (mode.kind !== 'delete') {
      return;
    }
    setPending(true);
    setError(undefined);
    try {
      await client.deletePantryLocation(
        mode.location.id,
        moveTo === '' ? undefined : { moveToLocationId: moveTo },
      );
      const label = mode.location.name;
      resetBrowse();
      onChanged(`Deleted ${label}.`);
    } catch (caught: unknown) {
      setError(
        apiErrorMessage(
          caught,
          'Could not delete that location. Stock was not removed.',
        ),
      );
    } finally {
      setPending(false);
    }
  }

  const editing = mode.kind === 'edit' ? mode.location : null;
  const deleting = mode.kind === 'delete' ? mode.location : null;

  return (
    <Sheet
      open={open}
      title="Storage locations"
      description="Create, rename, reorder, and nest containers. Deleting a location that still holds stock asks where to move it."
      error={error}
      onClose={onClose}
    >
      <div className="flex flex-col gap-4">
        {mode.kind === 'browse' ? (
          <Form
            markerMode="optional"
            className="flex flex-col gap-4"
            aria-label="Add location"
            onSubmit={(event) => void createLocation(event)}
          >
            <Input
              id="pantry-location-name"
              label="Name"
              value={name}
              required
              maxLength={80}
              error={nameError}
              onChange={(value) => {
                setName(value);
                setNameError(undefined);
              }}
            />
            <Select
              id="pantry-location-parent"
              label="Parent location"
              value={parentId}
              options={parentChoices(rows, null)}
              onChange={setParentId}
            />
            <Button type="submit" pending={pending}>
              Add location
            </Button>
          </Form>
        ) : null}
        {editing === null ? null : (
          <Form
            markerMode="optional"
            className="flex flex-col gap-4"
            aria-label={`Edit ${editing.name}`}
            onSubmit={(event) => void saveLocation(event)}
          >
            <Input
              id="pantry-location-edit-name"
              label="Name"
              value={name}
              required
              maxLength={80}
              error={nameError}
              onChange={(value) => {
                setName(value);
                setNameError(undefined);
              }}
            />
            <Select
              id="pantry-location-edit-parent"
              label="Parent location"
              value={parentId}
              options={parentChoices(rows, editing.id)}
              onChange={setParentId}
            />
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button type="submit" pending={pending}>
                Save location
              </Button>
              <Button type="button" variant="secondary" onClick={resetBrowse}>
                Cancel edit
              </Button>
            </div>
          </Form>
        )}
        {deleting === null ? null : (
          <Form
            markerMode="optional"
            className="flex flex-col gap-4"
            aria-label={`Delete ${deleting.name}`}
            onSubmit={(event) => void removeLocation(event)}
          >
            <p>
              Delete {deleting.name}. If it still holds items or nested
              containers, choose where they should go. Stock is not deleted on
              its own.
            </p>
            <Select
              id="pantry-location-move"
              label="Move stock to"
              value={moveTo}
              placeholder="Leave in place"
              options={[
                { value: '', label: 'Leave in place' },
                ...moveTargetChoices(rows, deleting.id),
              ]}
              onChange={setMoveTo}
            />
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button type="submit" variant="danger" pending={pending}>
                Delete location
              </Button>
              <Button type="button" variant="secondary" onClick={resetBrowse}>
                Cancel delete
              </Button>
            </div>
          </Form>
        )}
        <ul aria-label="Storage locations" className="flex flex-col gap-3">
          {rows.map((row) => {
            const siblings = locations.filter(
              (location) => location.parentId === row.location.parentId,
            );
            const ordered = [...siblings].sort(
              (left, right) =>
                left.sortOrder - right.sortOrder ||
                left.name.localeCompare(right.name),
            );
            const index = ordered.findIndex(
              (location) => location.id === row.location.id,
            );
            return (
              <li
                key={row.location.id}
                className="flex flex-col gap-2 border-l border-line py-1 pl-3"
                style={{ marginInlineStart: `${row.depth}rem` }}
              >
                <p className="font-medium">
                  {row.location.name}
                  {row.parentName === null ? null : (
                    <span className="font-normal text-muted">
                      {' '}
                      · Inside {row.parentName}
                    </span>
                  )}
                </p>
                <div className="flex flex-wrap gap-2">
                  <IconButton
                    label={`Move ${row.location.name} up`}
                    icon={ChevronUp}
                    disabled={pending || index <= 0}
                    onClick={() => void move(row.location, 'up')}
                  />
                  <IconButton
                    label={`Move ${row.location.name} down`}
                    icon={ChevronDown}
                    disabled={pending || index === ordered.length - 1}
                    onClick={() => void move(row.location, 'down')}
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      setMode({ kind: 'edit', location: row.location });
                      setName(row.location.name);
                      setParentId(row.location.parentId ?? '');
                      setError(undefined);
                      setNameError(undefined);
                    }}
                  >
                    Rename {row.location.name}
                  </Button>
                  <Button
                    type="button"
                    variant="danger"
                    onClick={() => {
                      setMode({ kind: 'delete', location: row.location });
                      setMoveTo('');
                      setError(undefined);
                    }}
                  >
                    Delete {row.location.name}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </Sheet>
  );
}
