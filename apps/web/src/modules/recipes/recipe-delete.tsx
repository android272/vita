'use client';

import { clearSessionDraft, Button, Dialog, Icon } from '@vita/ui';
import { Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type ReactElement } from 'react';
import { useModules } from '../../components/modules-context';
import { apiErrorMessage } from '../../lib/api-error-message';
import { isRecipeDraftId } from './recipe-form-state';

export function RecipeDeleteControl({
  recipeId,
  recipeTitle,
  onDeleted,
}: {
  recipeId: string;
  recipeTitle: string;
  onDeleted?: () => void;
}): ReactElement {
  const { client } = useModules();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const name = recipeTitle.trim() === '' ? 'this recipe' : recipeTitle.trim();

  async function confirm(): Promise<void> {
    if (client === null) {
      setError('API base URL is not configured.');
      return;
    }
    setPending(true);
    setError(undefined);
    try {
      await client.deleteRecipe(recipeId);
      if (isRecipeDraftId(recipeId)) {
        clearSessionDraft('recipes', recipeId);
      }
      onDeleted?.();
      router.push('/recipes');
    } catch (caught: unknown) {
      setError(apiErrorMessage(caught, 'Could not delete this recipe.'));
      setPending(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="danger"
        onClick={() => {
          setError(undefined);
          setOpen(true);
        }}
      >
        <Icon icon={Trash2} size={20} />
        Delete
      </Button>
      <Dialog
        open={open}
        title="Delete this recipe?"
        description={`This removes "${name}" from the household cookbook.`}
        error={error}
        onClose={() => {
          if (!pending) {
            setOpen(false);
          }
        }}
      >
        <Button
          type="button"
          variant="danger"
          pending={pending}
          onClick={() => {
            void confirm();
          }}
        >
          Delete recipe
        </Button>
      </Dialog>
    </>
  );
}
