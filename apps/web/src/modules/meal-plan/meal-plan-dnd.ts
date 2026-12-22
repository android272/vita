export type MealPlanDragItem =
  | {
      kind: 'recipe';
      recipeId: string;
      title: string;
      servings: string;
    }
  | {
      kind: 'entry';
      entryId: string;
      title: string;
    };

export interface MealPlanDropTarget {
  date: string;
  slotId: string;
}

export const DROP_DATE_ATTR = 'data-drop-date';
export const DROP_SLOT_ATTR = 'data-drop-slot';

export function dropTargetFromPoint(
  x: number,
  y: number,
): MealPlanDropTarget | null {
  if (typeof document.elementFromPoint !== 'function') {
    return null;
  }
  return dropTargetFromElement(document.elementFromPoint(x, y));
}

export function dropTargetFromElement(
  node: Element | null,
): MealPlanDropTarget | null {
  if (node === null) {
    return null;
  }
  const cell = node.closest(`[${DROP_DATE_ATTR}][${DROP_SLOT_ATTR}]`);
  if (!(cell instanceof HTMLElement)) {
    return null;
  }
  const date = cell.getAttribute(DROP_DATE_ATTR);
  const slotId = cell.getAttribute(DROP_SLOT_ATTR);
  if (date === null || slotId === null || date === '' || slotId === '') {
    return null;
  }
  return { date, slotId };
}

export function dragItemLabel(item: MealPlanDragItem): string {
  return item.title;
}
