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
import { AuthGuard } from '../../auth/auth.guard.js';
import { AuthorizationService } from '../../authorization/authorization.service.js';
import { RequireModule } from '../../registry/require-module.js';
import {
  parseCreateRecipe,
  parseRecipeId,
  parseRecipeSearch,
  parseUpdateRecipe,
} from './recipe-body.js';
import { rethrowRecipe } from './recipe-http.js';
import type { RecipeRecord } from './recipe.js';
import { RecipeService } from './recipe.service.js';

export interface RecipeIngredientBody {
  id: string;
  position: number;
  quantity: string;
  unit: string;
  foodId: string | null;
  name: string;
  note: string | null;
}

export interface RecipeStepBody {
  id: string;
  position: number;
  text: string;
}

export interface RecipeBody {
  id: string;
  householdId: string;
  moduleId: string;
  title: string;
  description: string | null;
  prepMinutes: number | null;
  cookMinutes: number | null;
  servings: string;
  sourceUrl: string | null;
  unitSystem: 'IMPERIAL' | 'METRIC' | null;
  tags: readonly string[];
  ingredients: RecipeIngredientBody[];
  steps: RecipeStepBody[];
  createdById: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * Kitchen recipes. Enablement is `@RequireModule`. Permission is
 * `AuthorizationService`. The household comes from the session.
 * These routes always use moduleId `recipes` inside RecipeService.
 */
@Controller('recipes')
@RequireModule('recipes')
@UseGuards(AuthGuard)
export class RecipesController {
  constructor(
    private readonly recipes: RecipeService,
    private readonly authorization: AuthorizationService,
  ) {}

  @Get()
  async list(
    @Req() request: { user?: unknown },
    @Query() query: { [key: string]: unknown },
  ): Promise<{ recipes: RecipeBody[] }> {
    try {
      const parsed = parseRecipeSearch(query);
      const actor = await this.allow(
        request,
        'recipes:read',
        parsed.clientHouseholdId,
      );
      const recipes = await this.recipes.search(
        { householdId: actor.householdId },
        parsed.filter,
      );
      return { recipes: recipes.map(toBody) };
    } catch (error: unknown) {
      rethrowRecipe(error);
    }
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Req() request: { user?: unknown },
    @Body() body: unknown,
  ): Promise<RecipeBody> {
    try {
      const parsed = parseCreateRecipe(body);
      const actor = await this.allow(
        request,
        'recipes:write',
        parsed.clientHouseholdId,
      );
      const recipe = await this.recipes.create(
        { householdId: actor.householdId },
        parsed.draft,
        actor.userId,
      );
      return toBody(recipe);
    } catch (error: unknown) {
      rethrowRecipe(error);
    }
  }

  @Get(':id')
  async get(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Query('householdId') householdId?: string | string[],
  ): Promise<RecipeBody> {
    try {
      const recipeId = parseRecipeId(id);
      const actor = await this.allow(
        request,
        'recipes:read',
        claimFromQuery(householdId),
      );
      const recipe = await this.recipes.get(
        { householdId: actor.householdId },
        recipeId,
      );
      return toBody(recipe);
    } catch (error: unknown) {
      rethrowRecipe(error);
    }
  }

  @Patch(':id')
  async update(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<RecipeBody> {
    try {
      const recipeId = parseRecipeId(id);
      const parsed = parseUpdateRecipe(body);
      const actor = await this.allow(
        request,
        'recipes:write',
        parsed.clientHouseholdId,
      );
      const recipe = await this.recipes.update(
        { householdId: actor.householdId },
        recipeId,
        parsed.update,
      );
      return toBody(recipe);
    } catch (error: unknown) {
      rethrowRecipe(error);
    }
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Query('householdId') householdId?: string | string[],
  ): Promise<void> {
    try {
      const recipeId = parseRecipeId(id);
      const actor = await this.allow(
        request,
        'recipes:write',
        claimFromQuery(householdId),
      );
      await this.recipes.remove({ householdId: actor.householdId }, recipeId);
    } catch (error: unknown) {
      rethrowRecipe(error);
    }
  }

  private async allow(
    request: { user?: unknown },
    permission: 'recipes:read' | 'recipes:write',
    clientHouseholdId?: string,
  ): Promise<{ householdId: string; userId: string }> {
    const allowance = await this.authorization.authorizeHandler(request, {
      moduleId: 'recipes',
      permission,
      ...(clientHouseholdId === undefined ? {} : { clientHouseholdId }),
    });
    const householdId = allowance.request.householdId;
    if (householdId === null || householdId.trim() === '') {
      throw new Error('Recipes require an active household.');
    }
    return { householdId, userId: allowance.request.userId };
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

function toBody(recipe: RecipeRecord): RecipeBody {
  return {
    id: recipe.id,
    householdId: recipe.householdId,
    moduleId: recipe.moduleId,
    title: recipe.title,
    description: recipe.description,
    prepMinutes: recipe.prepMinutes,
    cookMinutes: recipe.cookMinutes,
    servings: recipe.servings,
    sourceUrl: recipe.sourceUrl,
    unitSystem: recipe.unitSystem,
    tags: recipe.tags,
    ingredients: recipe.ingredients.map((ingredient) => ({
      id: ingredient.id,
      position: ingredient.position,
      quantity: ingredient.quantity,
      unit: ingredient.unit,
      foodId: ingredient.foodId,
      name: ingredient.name,
      note: ingredient.note,
    })),
    steps: recipe.steps.map((step) => ({
      id: step.id,
      position: step.position,
      text: step.text,
    })),
    createdById: recipe.createdById,
    createdAt: recipe.createdAt.toISOString(),
    updatedAt: recipe.updatedAt.toISOString(),
  };
}
