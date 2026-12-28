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
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import type {
  RecipeCookResponse,
  RecipeListResponse,
  RecipeNutritionResponse,
  RecipeResponse,
} from '@vita/types';
import { AuthGuard } from '../../auth/auth.guard.js';
import { AuthorizationService } from '../../authorization/authorization.service.js';
import { parseVisibilityChange } from '../../authorization/visibility-body.js';
import { parseSensitivityChange } from '../../authorization/sensitivity-body.js';
import {
  declaredMime,
  FileAssetInputError,
} from '../../files/file-asset-http.js';
import { ImageUploadInterceptor, readUpload } from '../../files/file-upload.js';
import { RequireModule } from '../../registry/require-module.js';
import {
  parseCookRecipe,
  parseCreateRecipe,
  parseNutritionQuery,
  parseRecipeId,
  parseRecipeSearch,
  parseRecordCooked,
  parseUpdateRecipe,
} from './recipe-body.js';
import { RecipeCookService } from './recipe-cook.service.js';
import { rethrowRecipe } from './recipe-http.js';
import { toRecipeResponse } from './recipe-response.js';
import type { RecipeRecord } from './recipe.js';
import { RecipeService } from './recipe.service.js';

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
    private readonly cookRecipes: RecipeCookService,
    private readonly authorization: AuthorizationService,
  ) {}

  @Get()
  async list(
    @Req() request: { user?: unknown },
    @Query() query: { [key: string]: unknown },
  ): Promise<RecipeListResponse> {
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
        actor.userId,
      );
      const photos = await this.recipes.readPhotos(actor, recipes);
      return {
        recipes: recipes.map((recipe) => {
          const photo = photos.get(recipe.id);
          if (photo === undefined) {
            throw new Error(`Recipe ${recipe.id} photo was not loaded.`);
          }
          return toRecipeResponse(recipe, photo);
        }),
      };
    } catch (error: unknown) {
      rethrowRecipe(error);
    }
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Req() request: { user?: unknown },
    @Body() body: unknown,
  ): Promise<RecipeResponse> {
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
      return this.respond(actor, recipe);
    } catch (error: unknown) {
      rethrowRecipe(error);
    }
  }

  @Get(':id')
  async get(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Query('householdId') householdId?: string | string[],
  ): Promise<RecipeResponse> {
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
        actor.userId,
      );
      return this.respond(actor, recipe);
    } catch (error: unknown) {
      rethrowRecipe(error);
    }
  }

  @Post(':id/cook')
  @HttpCode(HttpStatus.OK)
  async cook(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<RecipeCookResponse> {
    try {
      const recipeId = parseRecipeId(id);
      const parsed = parseCookRecipe(body);
      const actor = await this.allow(
        request,
        'recipes:read',
        parsed.clientHouseholdId,
      );
      await this.allowPantry(
        request,
        parsed.mode === 'apply' ? 'pantry:write' : 'pantry:read',
        parsed.clientHouseholdId,
      );
      if (parsed.createFoodLog) {
        await this.allowFoodLog(request, parsed.clientHouseholdId);
      }
      return await this.cookRecipes.cook(
        { householdId: actor.householdId },
        recipeId,
        {
          servings: parsed.servings,
          mode: parsed.mode,
          createFoodLog: parsed.createFoodLog,
        },
        actor,
      );
    } catch (error: unknown) {
      rethrowRecipe(error);
    }
  }

  @Post(':id/cooked')
  @HttpCode(HttpStatus.OK)
  async recordCooked(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<RecipeResponse> {
    try {
      const recipeId = parseRecipeId(id);
      const parsed = parseRecordCooked(body);
      const actor = await this.allow(
        request,
        'recipes:read',
        parsed.clientHouseholdId,
      );
      const recipe = await this.recipes.recordCooked(
        { householdId: actor.householdId },
        recipeId,
        actor.userId,
        parsed.cookedAt,
      );
      return this.respond(actor, recipe);
    } catch (error: unknown) {
      rethrowRecipe(error);
    }
  }

  @Get(':id/nutrition')
  async nutrition(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Query() query: { [key: string]: unknown },
  ): Promise<RecipeNutritionResponse> {
    try {
      const recipeId = parseRecipeId(id);
      const parsed = parseNutritionQuery(query);
      const actor = await this.allow(
        request,
        'recipes:read',
        parsed.clientHouseholdId,
      );
      return await this.recipes.nutrition(
        { householdId: actor.householdId },
        recipeId,
        parsed.servings,
        actor.userId,
      );
    } catch (error: unknown) {
      rethrowRecipe(error);
    }
  }

  @Patch(':id')
  async update(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<RecipeResponse> {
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
        actor.userId,
      );
      return this.respond(actor, recipe);
    } catch (error: unknown) {
      rethrowRecipe(error);
    }
  }

  @Post(':id/photo')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(ImageUploadInterceptor)
  async attachPhoto(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @UploadedFile() file: unknown,
    @Query('householdId') householdId?: string | string[],
  ): Promise<RecipeResponse> {
    try {
      const recipeId = parseRecipeId(id);
      const actor = await this.allow(
        request,
        'recipes:write',
        claimFromQuery(householdId),
      );
      const upload = requireUpload(file);
      const recipe = await this.recipes.attachPhoto(
        { householdId: actor.householdId },
        recipeId,
        actor.userId,
        {
          bytes: upload.buffer,
          declaredMime: declaredMime(upload.mimetype),
        },
      );
      return this.respond(actor, recipe);
    } catch (error: unknown) {
      rethrowRecipe(error);
    }
  }

  @Delete(':id/photo')
  async removePhoto(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Query('householdId') householdId?: string | string[],
  ): Promise<RecipeResponse> {
    try {
      const recipeId = parseRecipeId(id);
      const actor = await this.allow(
        request,
        'recipes:write',
        claimFromQuery(householdId),
      );
      const recipe = await this.recipes.removePhoto(
        { householdId: actor.householdId },
        recipeId,
        actor.userId,
      );
      return this.respond(actor, recipe);
    } catch (error: unknown) {
      rethrowRecipe(error);
    }
  }

  @Post(':id/visibility')
  @HttpCode(HttpStatus.OK)
  async changeVisibility(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<RecipeResponse> {
    try {
      const recipeId = parseRecipeId(id);
      const parsed = parseVisibilityChange(body);
      const actor = await this.allow(
        request,
        'recipes:write',
        parsed.clientHouseholdId,
      );
      const recipe = await this.recipes.changeVisibility(
        { householdId: actor.householdId },
        recipeId,
        actor.userId,
        actor.householdRole,
        parsed.visibility,
        parsed.selectedUserIds,
      );
      return this.respond(actor, recipe);
    } catch (error: unknown) {
      rethrowRecipe(error);
    }
  }

  @Post(':id/sensitivity')
  @HttpCode(HttpStatus.OK)
  async changeSensitivity(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<RecipeResponse> {
    try {
      const recipeId = parseRecipeId(id);
      const parsed = parseSensitivityChange(body);
      const actor = await this.allow(
        request,
        'recipes:write',
        parsed.clientHouseholdId,
      );
      const recipe = await this.recipes.changeSensitivity(
        { householdId: actor.householdId },
        recipeId,
        actor.userId,
        parsed.sensitivity,
      );
      return this.respond(actor, recipe);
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
      await this.recipes.remove(
        { householdId: actor.householdId },
        recipeId,
        actor.userId,
      );
    } catch (error: unknown) {
      rethrowRecipe(error);
    }
  }

  private async allow(
    request: { user?: unknown },
    permission: 'recipes:read' | 'recipes:write',
    clientHouseholdId?: string,
  ): Promise<{
    householdId: string;
    userId: string;
    householdRole: 'ADMIN' | 'MEMBER';
  }> {
    const allowance = await this.authorization.authorizeHandler(request, {
      moduleId: 'recipes',
      permission,
      ...(clientHouseholdId === undefined ? {} : { clientHouseholdId }),
    });
    const householdId = allowance.request.householdId;
    if (householdId === null || householdId.trim() === '') {
      throw new Error('Recipes require an active household.');
    }
    const householdRole =
      typeof request.user === 'object' &&
      request.user !== null &&
      'householdRole' in request.user &&
      request.user.householdRole === 'ADMIN'
        ? 'ADMIN'
        : 'MEMBER';
    return { householdId, userId: allowance.request.userId, householdRole };
  }

  private async allowPantry(
    request: { user?: unknown },
    permission: 'pantry:read' | 'pantry:write',
    clientHouseholdId?: string,
  ): Promise<void> {
    await this.authorization.authorizeHandler(request, {
      moduleId: 'pantry',
      permission,
      ...(clientHouseholdId === undefined ? {} : { clientHouseholdId }),
    });
  }

  private async allowFoodLog(
    request: { user?: unknown },
    clientHouseholdId?: string,
  ): Promise<void> {
    await this.authorization.authorizeHandler(request, {
      moduleId: 'food-log',
      permission: 'food_log:write',
      ...(clientHouseholdId === undefined ? {} : { clientHouseholdId }),
    });
  }

  private async respond(
    actor: { userId: string; householdId: string },
    recipe: RecipeRecord,
  ): Promise<RecipeResponse> {
    const photo = await this.recipes.readPhoto(actor, recipe);
    return toRecipeResponse(recipe, photo);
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

function requireUpload(file: unknown): { buffer: Buffer; mimetype: string } {
  try {
    return readUpload(file);
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : 'Choose a JPEG, PNG, or WebP image.';
    throw new FileAssetInputError(message);
  }
}
