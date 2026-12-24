import type { ReactElement } from 'react';
import { ModuleAvailability } from '../../../../components/module-screen';
import { ShoppingScreen } from '../../../../modules/shopping/shopping-screen';

export default async function ShoppingListPage({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<ReactElement> {
  const { id } = await params;
  return (
    <ModuleAvailability moduleId="shopping">
      {(module) => <ShoppingScreen module={module} initialListId={id} />}
    </ModuleAvailability>
  );
}
