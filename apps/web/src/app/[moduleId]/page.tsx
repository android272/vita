import type { ReactElement } from 'react';
import { ModuleScreen } from '../../components/module-screen';

export default async function ModulePage({
  params,
}: {
  params: Promise<{ moduleId: string }>;
}): Promise<ReactElement> {
  const { moduleId } = await params;
  return <ModuleScreen moduleId={moduleId} />;
}
