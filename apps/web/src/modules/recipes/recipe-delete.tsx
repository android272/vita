'use client';

import { clearSessionDraft, Button, Dialog, Icon, Menu } from '@vita/ui';
import { EllipsisVertical, Trash2 } from 'lucide-react';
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
  const dialog = useRecipeDeleteDialog({ recipeId, recipeTitle, onDeleted });

  return (
    <>
      <Button
        type="button"
        variant="danger"
        onClick={() => {
          dialog.openDialog();
        }}
      >
        <Icon icon={Trash2} size={20} />
        Delete
      </Button>
      {dialog.dialog}
    </>
  );
}

/**
 * Three-dot recipe actions. The only item is Delete recipe, which opens
 * the same confirmation dialog as `RecipeDeleteControl`.
 */
export function RecipeDeleteMenu({
  recipeId,
  recipeTitle,
  disabled = false,
  onDeleted,
}: {
  recipeId: string;
  recipeTitle: string;
  disabled?: boolean;
  onDeleted?: () => void;
}): ReactElement {
  const dialog = useRecipeDeleteDialog({ recipeId, recipeTitle, onDeleted });

  return (
    <>
      <Menu
        label="Recipe actions"
        icon={EllipsisVertical}
        disabled={disabled}
        items={[
          {
            id: 'delete',
            label: 'Delete recipe',
            onSelect: () => {
              dialog.openDialog();
            },
          },
        ]}
      />
      {dialog.dialog}
    </>
  );
}

function useRecipeDeleteDialog({
  recipeId,
  recipeTitle,
  onDeleted,
}: {
  recipeId: string;
  recipeTitle: string;
  onDeleted?: () => void;
}): {
  openDialog: () => void;
  dialog: ReactElement;
} {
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

  return {
    openDialog: () => {
      setError(undefined);
      setOpen(true);
    },
    dialog: (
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
    ),
  };
}
