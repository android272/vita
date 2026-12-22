import type { ReactElement } from 'react';
import { RecipeEditScreen } from '../../../../modules/recipes/recipe-editor';

export default async function EditRecipePage({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<ReactElement> {
  const { id } = await params;
  return <RecipeEditScreen recipeId={id} />;
}
