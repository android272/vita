import type { ReactElement } from 'react';
import { ModuleAvailability } from '../../components/module-screen';
import { MealPlanScreen } from '../../modules/meal-plan/meal-plan-screen';

export default function MealPlanPage(): ReactElement {
  return (
    <ModuleAvailability moduleId="meal-planning">
      {(module) => <MealPlanScreen module={module} />}
    </ModuleAvailability>
  );
}
