import type { ReactElement } from 'react';
import { RecipeDetailScreen } from '../../../modules/recipes/recipe-detail';

export default async function RecipeDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<ReactElement> {
  const { id } = await params;
  return <RecipeDetailScreen recipeId={id} />;
}
