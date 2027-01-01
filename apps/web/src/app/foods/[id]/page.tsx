import type { ReactElement } from 'react';
import { FoodDetailsScreen } from '../../../components/food-details-screen';

export default async function FoodDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<ReactElement> {
  const { id } = await params;
  return <FoodDetailsScreen key={id} foodId={id} />;
}
