import {
  SHOPPING_ITEM_PURCHASED_EVENT,
  SHOPPING_ITEM_UNPURCHASED_EVENT,
} from '@vita/contracts';
import type { EventPublishRegistration } from '../../events/event-types.js';

/**
 * Shopping publishes purchase and reversal events.
 * Pantry subscribes. Shopping does not import Pantry.
 */
export const SHOPPING_EVENT_PUBLISHERS: readonly EventPublishRegistration[] = [
  {
    moduleId: 'shopping',
    contract: SHOPPING_ITEM_PURCHASED_EVENT,
  },
  {
    moduleId: 'shopping',
    contract: SHOPPING_ITEM_UNPURCHASED_EVENT,
  },
];
