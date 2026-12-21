import { SHOPPING_ITEM_PURCHASED_EVENT } from '@vita/contracts';
import type { EventPublishRegistration } from '../../events/event-types.js';

/**
 * Shopping may publish `shopping.item.purchased` version 1.
 * The pantry subscriber is issue #36 and is not registered here.
 */
export const SHOPPING_EVENT_PUBLISHERS: readonly EventPublishRegistration[] = [
  {
    moduleId: 'shopping',
    contract: SHOPPING_ITEM_PURCHASED_EVENT,
  },
];
