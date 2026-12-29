import { render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { useEffect, useState, type ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import {
  UnsavedWorkProvider,
  useUnsavedWork,
  type UnsavedWorkSaveHandler,
} from './unsaved-work';

describe('UnsavedWorkProvider', () => {
  it('saves from the dialog and continues without running discard listeners', async () => {
    const user = userEvent.setup();
    const onDiscard = vi.fn();
    const save = vi.fn<UnsavedWorkSaveHandler>(async () => true);
    render(
      <UnsavedWorkProvider>
        <LeaveHarness save={save} onDiscard={onDiscard} />
      </UnsavedWorkProvider>,
    );

    await user.click(screen.getByRole('button', { name: 'Leave' }));
    expect(
      await screen.findByRole('dialog', { name: 'Save changes?' }),
    ).toBeTruthy();
    expect(
      screen.getByText(
        'You have unsaved changes. Do you want to save them before leaving?',
      ),
    ).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toBe('left');
    });
    expect(save).toHaveBeenCalledOnce();
    expect(onDiscard).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('stays on the page when save fails and keeps the dirty source', async () => {
    const user = userEvent.setup();
    const save = vi.fn<UnsavedWorkSaveHandler>(async () => false);
    render(
      <UnsavedWorkProvider>
        <LeaveHarness save={save} />
      </UnsavedWorkProvider>,
    );

    await user.click(screen.getByRole('button', { name: 'Leave' }));
    await user.click(await screen.findByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(screen.getByRole('status').textContent).toBe('stayed');
    expect(screen.getByText('dirty')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Leave' }));
    expect(
      await screen.findByRole('dialog', { name: 'Save changes?' }),
    ).toBeTruthy();
  });

  it('hides Save when the dirty source has no save handler', async () => {
    const user = userEvent.setup();
    render(
      <UnsavedWorkProvider>
        <LeaveHarness />
      </UnsavedWorkProvider>,
    );

    await user.click(screen.getByRole('button', { name: 'Leave' }));
    expect(
      await screen.findByText(
        'You have unsaved changes. Do you want to discard them before leaving?',
      ),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Stay' }));
    expect(screen.getByRole('status').textContent).toBe('stayed');
    expect(screen.getByText('dirty')).toBeTruthy();
  });

  it('discards through the existing listener and then leaves', async () => {
    const user = userEvent.setup();
    const onDiscard = vi.fn();
    render(
      <UnsavedWorkProvider>
        <LeaveHarness onDiscard={onDiscard} />
      </UnsavedWorkProvider>,
    );

    await user.click(screen.getByRole('button', { name: 'Leave' }));
    await user.click(await screen.findByRole('button', { name: 'Discard' }));
    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toBe('left');
    });
    expect(onDiscard).toHaveBeenCalledOnce();
  });
});

function LeaveHarness({
  save,
  onDiscard,
}: {
  save?: UnsavedWorkSaveHandler;
  onDiscard?: () => void;
}): ReactElement {
  const unsaved = useUnsavedWork();
  const [dirty, setDirty] = useState(true);
  const [result, setResult] = useState('idle');

  useEffect(() => {
    unsaved.setDirty('note', dirty);
    return () => {
      unsaved.setDirty('note', false);
    };
  }, [dirty, unsaved]);

  useEffect(() => {
    if (save === undefined) {
      return;
    }
    return unsaved.registerSave('note', save);
  }, [save, unsaved]);

  useEffect(() => {
    if (onDiscard === undefined) {
      return;
    }
    return unsaved.subscribeDiscard(() => {
      onDiscard();
      setDirty(false);
    });
  }, [onDiscard, unsaved]);

  return (
    <div>
      <p>{dirty ? 'dirty' : 'clean'}</p>
      <p role="status">{result}</p>
      <button
        type="button"
        onClick={() => {
          void unsaved.confirmLeave('navigate').then((allowed) => {
            setResult(allowed ? 'left' : 'stayed');
            if (allowed) {
              setDirty(false);
            }
          });
        }}
      >
        Leave
      </button>
    </div>
  );
}
