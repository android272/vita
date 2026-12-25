import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type {
  CopyMealPlanWeekResponse,
  GenerateShoppingListFromMealPlanResponse,
  MealPlanEntryResponse,
  MealPlanRangeResponse,
  MealSlotListResponse,
  MealSlotResponse,
} from '@vita/types';
import { AuthGuard } from '../../auth/auth.guard.js';
import { AuthorizationService } from '../../authorization/authorization.service.js';
import { parseVisibilityChange } from '../../authorization/visibility-body.js';
import { RequireModule } from '../../registry/require-module.js';
import { allowPantry } from '../pantry/pantry-access.js';
import { allowShopping } from '../shopping/shopping-access.js';
import { toItemResponse } from '../shopping/shopping-http.js';
import { SHOPPING_WRITE } from '../shopping/shopping.js';
import { allowMealPlan } from './meal-plan-access.js';
import {
  parseCopyWeek,
  parseCreateEntry,
  parseCreateSlot,
  parseEntryId,
  parseGenerateShoppingList,
  parseMoveEntry,
  parseRange,
  parseSlotId,
  parseUpdateEntry,
  parseUpdateSlot,
} from './meal-plan-body.js';
import {
  rethrowMealPlan,
  toEntryResponse,
  toSlotResponse,
} from './meal-plan-http.js';
import type { MealPlanEntryRecord } from './meal-plan.js';
import { MealPlanShoppingService } from './meal-plan-shopping.service.js';
import { MealPlanService } from './meal-plan.service.js';

/**
 * Household meal plan. Enablement is `@RequireModule('meal-planning')`.
 * Permission is `AuthorizationService`. The household comes from the session.
 * `POST /meal-plan/copy-week` appends. It does not overwrite the target week.
 */
@Controller('meal-plan')
@RequireModule('meal-planning')
@UseGuards(AuthGuard)
export class MealPlanController {
  constructor(
    private readonly plans: MealPlanService,
    private readonly shoppingLists: MealPlanShoppingService,
    private readonly authorization: AuthorizationService,
  ) {}

  @Get()
  async list(
    @Req() request: { user?: unknown },
    @Query() query: { [key: string]: unknown },
  ): Promise<MealPlanRangeResponse> {
    try {
      const parsed = parseRange(query);
      const actor = await allowMealPlan(
        this.authorization,
        request,
        'meal_plan:read',
        parsed.clientHouseholdId,
      );
      const range = await this.plans.listRange(
        actor.householdId,
        parsed.start,
        parsed.end,
        actor.userId,
      );
      const recipes = await this.plans.recipeSummaries(
        actor.householdId,
        range.entries,
        actor.userId,
      );
      return {
        start: parsed.start,
        end: parsed.end,
        slots: range.slots.map(toSlotResponse),
        entries: range.entries.map((entry) => toEntryResponse(entry, recipes)),
      };
    } catch (error: unknown) {
      rethrowMealPlan(error);
    }
  }

  @Get('slots')
  async listSlots(
    @Req() request: { user?: unknown },
    @Query('householdId') householdId?: string | string[],
  ): Promise<MealSlotListResponse> {
    try {
      const actor = await allowMealPlan(
        this.authorization,
        request,
        'meal_plan:read',
        claimFromQuery(householdId),
      );
      const slots = await this.plans.listSlots(actor.householdId);
      return { slots: slots.map(toSlotResponse) };
    } catch (error: unknown) {
      rethrowMealPlan(error);
    }
  }

  @Post('slots')
  @HttpCode(HttpStatus.CREATED)
  async createSlot(
    @Req() request: { user?: unknown },
    @Body() body: unknown,
  ): Promise<MealSlotResponse> {
    try {
      const parsed = parseCreateSlot(body);
      const actor = await allowMealPlan(
        this.authorization,
        request,
        'meal_plan:write',
        parsed.clientHouseholdId,
      );
      const slot = await this.plans.createSlot(
        actor.householdId,
        parsed.draft,
        actor.userId,
      );
      return toSlotResponse(slot);
    } catch (error: unknown) {
      rethrowMealPlan(error);
    }
  }

  @Patch('slots/:id')
  async updateSlot(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<MealSlotResponse> {
    try {
      const slotId = parseSlotId(id);
      const parsed = parseUpdateSlot(body);
      const actor = await allowMealPlan(
        this.authorization,
        request,
        'meal_plan:write',
        parsed.clientHouseholdId,
      );
      const slot = await this.plans.updateSlot(
        actor.householdId,
        slotId,
        parsed.update,
        actor.userId,
      );
      return toSlotResponse(slot);
    } catch (error: unknown) {
      rethrowMealPlan(error);
    }
  }

  @Delete('slots/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteSlot(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Query('householdId') householdId?: string | string[],
  ): Promise<void> {
    try {
      const slotId = parseSlotId(id);
      const actor = await allowMealPlan(
        this.authorization,
        request,
        'meal_plan:write',
        claimFromQuery(householdId),
      );
      await this.plans.deleteSlot(actor.householdId, slotId, actor.userId);
    } catch (error: unknown) {
      rethrowMealPlan(error);
    }
  }

  @Post('entries')
  @HttpCode(HttpStatus.CREATED)
  async createEntry(
    @Req() request: { user?: unknown },
    @Body() body: unknown,
  ): Promise<MealPlanEntryResponse> {
    try {
      const parsed = parseCreateEntry(body);
      const actor = await allowMealPlan(
        this.authorization,
        request,
        'meal_plan:write',
        parsed.clientHouseholdId,
      );
      const entry = await this.plans.createEntry(
        actor.householdId,
        parsed.draft,
        actor.userId,
      );
      return this.respond(actor, entry);
    } catch (error: unknown) {
      rethrowMealPlan(error);
    }
  }

  @Patch('entries/:id')
  async updateEntry(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<MealPlanEntryResponse> {
    try {
      const entryId = parseEntryId(id);
      const parsed = parseUpdateEntry(body);
      const actor = await allowMealPlan(
        this.authorization,
        request,
        'meal_plan:write',
        parsed.clientHouseholdId,
      );
      const entry = await this.plans.updateEntry(
        actor.householdId,
        entryId,
        parsed.update,
        actor.userId,
      );
      return this.respond(actor, entry);
    } catch (error: unknown) {
      rethrowMealPlan(error);
    }
  }

  @Post('entries/:id/move')
  @HttpCode(HttpStatus.OK)
  async moveEntry(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<MealPlanEntryResponse> {
    try {
      const entryId = parseEntryId(id);
      const parsed = parseMoveEntry(body);
      const actor = await allowMealPlan(
        this.authorization,
        request,
        'meal_plan:write',
        parsed.clientHouseholdId,
      );
      const entry = await this.plans.moveEntry(
        actor.householdId,
        entryId,
        parsed.move,
        actor.userId,
      );
      return this.respond(actor, entry);
    } catch (error: unknown) {
      rethrowMealPlan(error);
    }
  }

  @Post('entries/:id/visibility')
  @HttpCode(HttpStatus.OK)
  async changeVisibility(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<MealPlanEntryResponse> {
    try {
      const entryId = parseEntryId(id);
      const parsed = parseVisibilityChange(body);
      const actor = await allowMealPlan(
        this.authorization,
        request,
        'meal_plan:write',
        parsed.clientHouseholdId,
      );
      const householdRole =
        typeof request.user === 'object' &&
        request.user !== null &&
        'householdRole' in request.user &&
        request.user.householdRole === 'ADMIN'
          ? 'ADMIN'
          : 'MEMBER';
      const entry = await this.plans.changeVisibility(
        actor.householdId,
        entryId,
        actor.userId,
        householdRole,
        parsed.visibility,
        parsed.selectedUserIds,
      );
      return this.respond(actor, entry);
    } catch (error: unknown) {
      rethrowMealPlan(error);
    }
  }

  @Delete('entries/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteEntry(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Query('householdId') householdId?: string | string[],
  ): Promise<void> {
    try {
      const entryId = parseEntryId(id);
      const actor = await allowMealPlan(
        this.authorization,
        request,
        'meal_plan:write',
        claimFromQuery(householdId),
      );
      await this.plans.deleteEntry(actor.householdId, entryId, actor.userId);
    } catch (error: unknown) {
      rethrowMealPlan(error);
    }
  }

  /**
   * `POST /meal-plan/generate-shopping-list`
   * Writes household shopping items for the chosen list and date range.
   * Repeat calls for the same list and range return the visible generated
   * items and do not add duplicates. Hidden items are not revealed or changed.
   */
  @Post('generate-shopping-list')
  @HttpCode(HttpStatus.OK)
  async generateShoppingList(
    @Req() request: { user?: unknown },
    @Body() body: unknown,
  ): Promise<GenerateShoppingListFromMealPlanResponse> {
    try {
      const parsed = parseGenerateShoppingList(body);
      const actor = await allowMealPlan(
        this.authorization,
        request,
        'meal_plan:read',
        parsed.clientHouseholdId,
      );
      await allowShopping(
        this.authorization,
        request,
        SHOPPING_WRITE,
        parsed.clientHouseholdId,
      );
      await this.authorization.authorizeHandler(request, {
        moduleId: 'recipes',
        permission: 'recipes:read',
        ...(parsed.clientHouseholdId === undefined
          ? {}
          : { clientHouseholdId: parsed.clientHouseholdId }),
      });
      if (parsed.subtractPantry) {
        await allowPantry(
          this.authorization,
          request,
          'pantry:read',
          parsed.clientHouseholdId,
        );
      }
      const generated = await this.shoppingLists.generate(
        actor.householdId,
        actor.userId,
        parsed,
      );
      return {
        listId: generated.listId,
        start: generated.start,
        end: generated.end,
        subtractPantry: generated.subtractPantry,
        created: generated.created,
        items: generated.items.map(toItemResponse),
      };
    } catch (error: unknown) {
      rethrowMealPlan(error);
    }
  }

  @Post('copy-week')
  async copyWeek(
    @Req() request: { user?: unknown },
    @Body() body: unknown,
  ): Promise<CopyMealPlanWeekResponse> {
    try {
      const parsed = parseCopyWeek(body);
      const actor = await allowMealPlan(
        this.authorization,
        request,
        'meal_plan:write',
        parsed.clientHouseholdId,
      );
      const copied = await this.plans.copyWeek(
        actor.householdId,
        parsed.sourceWeekStart,
        parsed.targetWeekStart,
        actor.userId,
      );
      const recipes = await this.plans.recipeSummaries(
        actor.householdId,
        copied,
        actor.userId,
      );
      return {
        sourceWeekStart: parsed.sourceWeekStart,
        targetWeekStart: parsed.targetWeekStart,
        copied: copied.map((entry) => toEntryResponse(entry, recipes)),
      };
    } catch (error: unknown) {
      rethrowMealPlan(error);
    }
  }

  private async respond(
    actor: { householdId: string; userId: string },
    entry: MealPlanEntryRecord,
  ): Promise<MealPlanEntryResponse> {
    const recipes = await this.plans.recipeSummaries(
      actor.householdId,
      [entry],
      actor.userId,
    );
    return toEntryResponse(entry, recipes);
  }
}

function claimFromQuery(
  value: string | string[] | undefined,
): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  const householdId = Array.isArray(value) ? value[0] : value;
  if (householdId === undefined) {
    return undefined;
  }
  return householdId;
}
